import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { play } from "../lib/sound";
import type { Live } from "../lib/useGame";
import type { Session } from "../lib/session";
import { DiscordCard } from "../ui/DiscordCard";
import { Leaderboard } from "../ui/Leaderboard";
import { Avatar, hash } from "../ui/Avatar";
import type { MediaState } from "../ui/Media";
import { Icon } from "../ui/icons";
import { toastError } from "../ui/kit";

/** Couleurs des réponses. Le vert et le rouge sont réservés à la révélation. */
const TILE = ["#2e5bff", "#c2388f", "#7a45e6", "#0c7f97", "#c25a10", "#4753a8"];

function useNow(offset: number, on: boolean) {
  const [n, set] = useState(() => Date.now() + offset);
  useEffect(() => { if (!on) return; const f = () => set(Date.now() + offset); f(); const t = setInterval(f, 100); return () => clearInterval(t); }, [offset, on]);
  return n;
}

function Timer({ start, end, now }: { start: number; end: number; now: number }) {
  const left = Math.max(0, end - Math.max(now, start)), f = left / (end - start), sec = Math.ceil(left / 1000);
  const last = useRef(sec); useEffect(() => { if (sec !== last.current && sec <= 5 && sec > 0) play("tick"); last.current = sec; }, [sec]);
  return (
    <div className="flex items-center gap-3" role="timer" aria-label={`${sec} secondes restantes`}>
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-panel"><div className={`h-full origin-left rounded-full transition-[transform,background-color] duration-100 ease-linear ${sec <= 5 ? "bg-bad" : sec <= 10 ? "bg-gold" : "bg-volt"}`} style={{ transform: `scaleX(${f})` }} /></div>
      <motion.b key={sec <= 5 ? sec : "x"} initial={sec <= 5 ? { scale: 1.6 } : false} animate={{ scale: 1 }} className={`w-9 text-right text-2xl tabular-nums ${sec <= 5 ? "text-[#ff8398]" : ""}`}>{sec}</motion.b>
    </div>
  );
}

export function Round({ live, s, media, avatars, act }: { live: Live; s: Session; media: MediaState | null; avatars: Record<string, string>; act: (f: () => Promise<unknown>) => Promise<void> }) {
  const st = live.state!, g = st.game, r = st.round!, me = st.me, rv = g.status === "reveal" ? st.reveal : null;
  const now = useNow(live.offset, !rv); const waiting = !rv && now < r.starts_at;
  const [sel, setSel] = useState<string | null>(null); const [sent, setSent] = useState<string | null>(null); const [sending, setSending] = useState(false);
  // Roulement de tambour seulement si on a vu la manche se jouer, pas après un rechargement.
  const live0 = useRef(!rv); const [drummed, setDrummed] = useState(false); const [spot, setSpot] = useState(0); const drum = !!rv && live0.current && !drummed;
  const vote = me?.vote ?? sent; const canVote = !!me && !me.spectator && !vote && !rv && !waiting;

  useEffect(() => { if (!rv) play("round"); }, []); // eslint-disable-line
  useEffect(() => {
    if (!rv || !live0.current) return; play("drum"); window.scrollTo({ top: 0, behavior: "smooth" });
    const a = setInterval(() => setSpot((x) => x + 1 + Math.floor(Math.random() * 2)), 130); const b = setTimeout(() => { clearInterval(a); setDrummed(true); }, 1800); return () => { clearInterval(a); clearTimeout(b); };
  }, [!!rv]); // eslint-disable-line
  const shown = !!rv && !drum; const mine = rv?.results.find((x) => x.player_id === me?.id);
  useEffect(() => { if (shown && live0.current && me && !me.spectator) play(mine?.correct ? "good" : "bad"); else if (shown && live0.current) play("good"); }, [shown]); // eslint-disable-line

  async function send() {
    if (!sel || !s.token || sending) return; setSending(true);
    try { await api.vote(s.game, s.token, r.id, sel); setSent(sel); play("vote"); } catch (e) { toastError(e); } finally { setSending(false); live.refresh(); }
  }

  if (waiting) return (
    <main className="grid min-h-dvh place-items-center px-5 text-center">
      <div>
        <h1 className="title text-5xl sm:text-6xl">Manche {r.number}<span className="text-mist"> / {g.rounds}</span></h1>
        <motion.b key={Math.ceil((r.starts_at - now) / 1000)} initial={{ scale: 1.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mt-6 block text-7xl font-extrabold text-gold">{Math.ceil((r.starts_at - now) / 1000)}</motion.b>
        {r.media && !media?.url && <p className="mt-6 text-mist" role="status">{r.media === "video" ? "La vidéo arrive" : "L'image arrive"}, {Math.round((media?.progress ?? 0) * 100)} %</p>}
      </div>
    </main>
  );

  const author = shown ? rv!.author : null; const isHost = s.host;
  const cols = r.options.length > 8 ? "sm:grid-cols-3" : r.options.length > 4 ? "sm:grid-cols-3 lg:grid-cols-2" : "";
  return (
    <main className={`mx-auto w-full max-w-6xl px-4 pt-20 sm:px-6 ${isHost || !rv ? "pb-32" : "pb-10"}`}>
      {!rv && (r.ends_at ? <Timer start={r.starts_at} end={r.ends_at} now={now} /> : <p className="text-mist">Sans chronomètre : la manche se termine quand tout le monde a voté.</p>)}
      {shown && (
        <motion.div initial={{ opacity: 0, scale: .94 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 22 }} className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-4" role="status">
          <div className="flex min-w-0 flex-1 basis-72 items-center gap-4">
            <Avatar seed={hash(author!.name)} src={avatars[author!.id]} size={76} />
            <div className="min-w-0"><p className="text-mist">Le message a été écrit par</p><h1 className="title text-4xl break-words sm:text-5xl">{author!.name} !</h1></div>
          </div>
          <p className="flex items-center gap-3 text-lg">{mine && <b className={`rounded-lg px-3 py-1.5 ${mine.correct ? "bg-good text-[#00261a]" : "bg-bad"}`}>{mine.correct ? `Bien vu, +${mine.points}` : mine.choice ? "Raté, +0" : "Pas de réponse, +0"}</b>}<span><b>{rv!.pct} %</b> ont trouvé</span></p>
        </motion.div>)}

      <div className={`grid gap-6 *:min-w-0 lg:items-start ${shown ? "grid-cols-[minmax(0,1fr)] lg:grid-cols-3" : "mt-6 grid-cols-[minmax(0,1fr)] lg:grid-cols-2"}`}>
        <div><DiscordCard alias={r.alias} seed={r.seed} content={r.content} media={media} play={!rv} big={!shown} author={author ? { name: author.name, avatar: avatars[author.id] } : null} />
          {!shown && <p className="mt-3 text-mist" role="status"><b className="text-white">{r.voted}</b> sur <b className="text-white">{r.expected}</b> {r.voted > 1 ? "ont" : "a"} voté</p>}
        </div>

        <div>
          <h2 className="title mb-3 text-2xl">{shown ? "Les votes" : drum ? "Et le coupable est…" : "Qui a écrit ce message ?"}</h2>
          <div className={`grid grid-cols-2 gap-2.5 *:min-w-0 sm:gap-3 ${shown ? "!grid-cols-[minmax(0,1fr)]" : cols}`} role={canVote ? "group" : undefined}>
            {r.options.map((o, i) => {
              const right = shown && o.id === author!.id, picked = vote === o.id, wrong = shown && picked && !right, on = sel === o.id && canVote, lit = drum && spot % r.options.length === i;
              const voters = shown ? rv!.results.filter((x) => x.choice === o.id) : [];
              const bg = right ? "var(--color-good)" : wrong ? "var(--color-bad)" : shown ? "var(--color-panel)" : TILE[i % TILE.length];
              const dim = drum ? !lit : !shown && (vote ? !picked : !!sel && canVote && !on);
              return (
                <motion.button key={o.id} type="button" disabled={!canVote} aria-pressed={canVote ? on : undefined} onClick={() => { if (on) void send(); else { setSel(o.id); play("tap"); } }}
                  initial={{ opacity: 0 }} animate={{ opacity: dim ? .42 : 1 }} whileTap={canVote ? { scale: .97 } : undefined}
                  transition={{ type: "spring", stiffness: 420, damping: 24, opacity: { duration: .15 } }}
                  className={`relative flex items-center gap-3 rounded-xl p-3 text-left font-semibold disabled:cursor-default ${shown ? "min-h-13 !py-2" : "min-h-16 sm:min-h-20 sm:text-lg"} ${on ? "outline-3 outline-white" : ""} ${right ? "text-[#00261a]" : "text-white"}`} style={{ background: bg }}>
                  <Avatar seed={hash(o.name)} src={avatars[o.id]} size={shown ? 34 : 42} />
                  <span className="min-w-0 flex-1 leading-tight break-words">{o.name}{picked && <span className="block text-sm font-semibold opacity-90">Ton vote</span>}</span>
                  {shown && voters.length > 0 && <span className="flex items-center" title={voters.map((v) => st.players.find((p) => p.id === v.player_id)?.nickname).join(", ")}>{voters.slice(0, 5).map((v) => { const p = st.players.find((q) => q.id === v.player_id); return p && <Avatar key={p.id} seed={p.seed} src={p.avatar} size={28} className="-ml-2 ring-2 ring-night" />; })}<b className="ml-2">{voters.length}</b></span>}
                  {on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute -top-2.5 -right-2.5 grid size-8 place-items-center rounded-full bg-white text-night"><Icon n="check" size={18} /></motion.span>}
                </motion.button>
              );
            })}
          </div>
          {!rv && !vote && !canVote && <p className="mt-5 text-mist">{me?.spectator ? "Tu regardes la partie : seuls les joueurs votent." : "Les joueurs votent sur leur écran."}</p>}
        </div>

        {shown && (
          <div>
            <h2 className="title mb-3 text-2xl">Classement</h2><Leaderboard players={st.players} reveal={live0.current ? rv : null} meId={me?.id} limit={8} />
          </div>)}
      </div>

      {(isHost || canVote || (!rv && vote)) && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-night p-3"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-end gap-3">
          {!rv && vote && <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="flex min-h-12 flex-1 basis-40 items-center leading-tight gap-3 font-semibold sm:text-lg" role="status"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-gold text-night"><Icon n="check" size={18} /></span>Vote enregistré, en attente des autres joueurs…</motion.p>}
          {canVote && <button className="btn min-w-0 flex-1 basis-36 sm:max-w-md" disabled={!sel || sending} onClick={send}><span className="truncate">{sel ? `Valider : ${r.options.find((o) => o.id === sel)?.name}` : "Choisis un suspect"}</span></button>}
          {isHost && !rv && <button className="btn btn-dark" onClick={() => act(() => api.host(g.id, "reveal"))}><span>Révéler<span className="hidden sm:inline"> maintenant</span></span></button>}
          {isHost && rv && <button className="btn btn-gold w-full sm:w-auto sm:px-8" disabled={!shown} onClick={() => act(() => api.host(g.id, "next"))}>{g.round >= g.rounds ? "Voir le podium" : "Manche suivante"}</button>}
        </div></div>)}
    </main>
  );
}
