import { AnimatePresence } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { current, forget, type Session } from "../lib/session";
import { play } from "../lib/sound";
import type { Creds, GameState, HistoryRound } from "../lib/types";
import { useAvatars, useAwake, useGame, useRoundMedia } from "../lib/useGame";
import { DiscordCard } from "../ui/DiscordCard";
import { Leaderboard, ranked } from "../ui/Leaderboard";
import { Icon } from "../ui/icons";
import { Modal, confirmBox, toast, toastError } from "../ui/kit";
import { Final } from "./Final";
import { Lobby } from "./Lobby";
import { Round } from "./Round";

export function Game({ session, setSession, quit, bar }: { session: Session; setSession: (s: Session) => void; quit: () => void; bar: (x: React.ReactNode) => void }) {
  const [key, setKey] = useState<string | null>(null); const [drawer, setDrawer] = useState<"rank" | "history" | null>(null); const [fail, setFail] = useState<string | null>(null);
  useEffect(() => { if (session.host) api.ensureKey().then(setKey).catch((e) => setFail(e.message)); }, [session.host]);
  const live = useGame(session, key, (m) => { toast(m, true); forget(session.game.id); quit(); }); useAwake();
  const st = live.state; const media = useRoundMedia(session, live.creds, st?.round ?? null, st?.next ?? null); const avatars = useAvatars(session, live);
  const act = async (f: () => Promise<unknown>) => { try { await f(); } catch (e) { toastError(e); } live.refresh(); };
  const n = st?.players.length ?? 0, was = useRef(0); useEffect(() => { if (st?.game.status === "lobby" && n > was.current && was.current > 0) play("join"); was.current = n; }, [n]); // eslint-disable-line
  const status = st?.game.status;
  useEffect(() => { window.scrollTo(0, 0); }, [status === "reveal" ? "voting" : status, st?.round?.id]); // eslint-disable-line

  async function leave() {
    const mid = status && status !== "finished";
    if (session.host) {
      if (mid && !(await confirmBox("Quitter l'écran d'animation ?", api.mode === "direct" ? "La partie se met en pause pour tout le monde tant que tu n'es pas revenu. Tu la retrouveras dans tes parties récentes." : "La partie t'attend dans tes parties récentes.", "Quitter", false))) return;
    } else if (mid) { if (!(await confirmBox("Quitter la partie ?", status === "lobby" ? "Tu pourras revenir avec le même code." : "Tes points sont gardés : tu pourras reprendre depuis l'accueil.", "Quitter"))) return; if (session.token) await api.leave(session.game, session.token).catch(() => {}); if (status === "lobby") forget(session.game.id); }
    if (status === "finished") forget(session.game.id);
    quit();
  }
  const end = async () => { if (await confirmBox(status === "lobby" ? "Fermer la partie ?" : "Terminer maintenant ?", status === "lobby" ? "Les joueurs présents seront prévenus." : "On passe tout de suite au podium avec les scores actuels.", status === "lobby" ? "Fermer" : "Terminer")) void act(() => api.host(session.game.id, "end")); };

  useEffect(() => {
    bar(<>
      {status && status !== "lobby" && status !== "finished" && <span className="mr-1 rounded-lg bg-panel px-2.5 py-1.5 text-sm font-bold whitespace-nowrap">{st!.game.round}<span className="text-mist"> / {st!.game.rounds}</span></span>}
      <button className="icon-btn" onClick={() => setDrawer("rank")} aria-label="Classement" title="Classement"><Icon n="rank" /></button>
      {status !== "lobby" && <button className="icon-btn" onClick={() => setDrawer("history")} aria-label="Historique des manches" title="Historique"><Icon n="history" /></button>}
      {session.host && status && status !== "finished" && <button className="btn btn-sm btn-dark mx-1 !hidden sm:!inline-flex" onClick={end}>{status === "lobby" ? "Fermer la partie" : "Terminer"}</button>}
      <button className="icon-btn" onClick={leave} aria-label="Quitter" title="Quitter"><Icon n="exit" /></button>
    </>);
    return () => bar(null);
  }, [status, st?.game.round, session]); // eslint-disable-line

  if (fail || !st) return (
    <main className="grid min-h-dvh place-items-center px-5 text-center"><div><p className="title text-3xl">{fail || live.error ? "On n'y est pas encore" : "Connexion…"}</p><p className="mt-3 max-w-md text-lg text-mist" role="status">{fail ?? live.error ?? `Partie ${session.game.code}`}</p>{(fail || live.error) && <button className="btn btn-dark mt-6" onClick={quit}>Retour à l'accueil</button>}</div></main>);
  return (
    <>
      {live.error && <p className="fixed inset-x-0 top-16 z-30 bg-gold px-4 py-2 text-center font-semibold text-night" role="status">{live.error}</p>}
      {!live.error && !st.is_host && !st.game.host_online && status !== "finished" && status !== "lobby" && <p className="fixed inset-x-0 top-16 z-30 bg-raise px-4 py-2 text-center font-semibold" role="status">L'animateur est déconnecté, on l'attend.</p>}
      {status === "lobby" && <Lobby live={live} s={session} act={act} onJoined={(token, nickname) => { const s = { ...session, token, nickname }; current.set(s); setSession(s); }} />}
      {(status === "voting" || status === "reveal") && st.round && <Round key={st.round.id} live={live} s={session} media={media} avatars={avatars} act={act} />}
      {status === "finished" && <Final live={live} s={session} act={act} menu={leave} history={() => setDrawer("history")} />}
      <AnimatePresence>
        {drawer === "rank" && <Modal key="r" side title="Classement" onClose={() => setDrawer(null)}><Leaderboard players={st.players} meId={st.me?.id} full />{session.host && status !== "finished" && <button className="btn btn-dark mt-6 w-full sm:hidden" onClick={() => { setDrawer(null); void end(); }}>{status === "lobby" ? "Fermer la partie" : "Terminer la partie"}</button>}</Modal>}
        {drawer === "history" && <Modal key="h" side title="Historique des manches" onClose={() => setDrawer(null)}><History s={session} creds={live.creds} st={st} /></Modal>}
      </AnimatePresence>
    </>
  );
}

function History({ s, creds, st }: { s: Session; creds: Creds; st: GameState }) {
  const [h, set] = useState<HistoryRound[] | null>(null); useEffect(() => { api.history(s.game, creds).then(set).catch(toastError); }, [st.game.round, st.game.status]); // eslint-disable-line
  const ps = ranked(st.players.filter((p) => !p.spectator));
  if (!h) return <p className="text-mist">Chargement…</p>; if (!h.length) return <p className="text-mist">Aucune manche terminée pour l'instant.</p>;
  return (
    <div className="space-y-8">
      <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr className="text-mist"><th className="py-2 pr-3 font-semibold">Joueur</th>{h.map((r) => <th key={r.number} className="px-2 text-center font-semibold whitespace-nowrap">M{r.number}</th>)}<th className="pl-3 text-right font-semibold">Total</th></tr></thead>
        <tbody>{ps.map((p) => <tr key={p.id} className="border-t border-line"><th className="max-w-36 truncate py-2 pr-3 font-bold">{p.nickname}</th>{h.map((r) => { const v = r.results.find((x) => x.player_id === p.id); return <td key={r.number} className={`px-2 text-center font-semibold tabular-nums ${v?.correct ? "text-[#5ff0be]" : "text-mist"}`}>{v?.points ?? 0}</td>; })}<td className="pl-3 text-right font-bold tabular-nums">{p.score}</td></tr>)}</tbody></table></div>
      {h.map((r) => <section key={r.number}><h3 className="mb-2 text-lg font-bold">Manche {r.number} : {r.author}, trouvé par {r.pct} %</h3><Item r={r} s={s} creds={creds} /></section>)}
    </div>
  );
}
function Item({ r, s, creds }: { r: HistoryRound; s: Session; creds: Creds }) {
  const ref = useMemo(() => ({ id: r.round_id, media: r.media, duration: r.duration }), [r]); const m = useRoundMedia(s, creds, ref);
  return <DiscordCard alias={r.alias} seed={r.seed} content={r.content} media={m} />;
}
