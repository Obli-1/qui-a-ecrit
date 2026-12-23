import { AnimatePresence, motion } from "motion/react";
import qrcode from "qrcode-generator";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type { Live } from "../lib/useGame";
import { account } from "../lib/discord";
import { me, type Session } from "../lib/session";
import type { PackSummary, Settings } from "../lib/types";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/icons";
import { Modal, copyText, toastError } from "../ui/kit";
import { SettingsForm } from "./SettingsForm";

function Qr({ text }: { text: string }) {
  const { d, n } = useMemo(() => { const q = qrcode(0, "M"); q.addData(text); q.make(); const n = q.getModuleCount(); let d = ""; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; return { d, n }; }, [text]);
  return <svg viewBox={`-3 -3 ${n + 6} ${n + 6}`} className="w-full rounded-lg bg-white" role="img" aria-label="QR code pour rejoindre la partie" shapeRendering="crispEdges"><path d={d} fill="#0a0f33" /></svg>;
}

export function Lobby({ live, s, act, onJoined }: { live: Live; s: Session; act: (f: () => Promise<unknown>) => Promise<void>; onJoined: (token: string, nick: string) => void }) {
  const st = live.state!; const g = st.game; const players = st.players.filter((p) => !p.spectator), specs = st.players.filter((p) => p.spectator);
  const link = `${location.origin}${location.pathname}#rejoindre-${g.code}`; const [edit, setEdit] = useState(false); const [play, setPlay] = useState(false); const [nick, setNick] = useState(me.name());
  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-20 pb-32">
      <div className="flex items-center justify-between gap-8">
        <div className="min-w-0">
          <p className="text-mist">{s.host ? "Donne ce code à tes amis" : "Tu es dans la partie"}</p>
          <h1 className="title text-[clamp(3.2rem,16vw,5.5rem)] !tracking-[.06em]" aria-label={`Code ${g.code.split("").join(" ")}`}>{g.code}</h1>
          <div className="mt-3 flex flex-wrap gap-3">
            <button className="btn btn-sm" onClick={() => copyText(g.code, "Code copié")}><Icon n="copy" size={18} />Copier le code</button>
            {api.multiDevice && <button className="btn btn-sm btn-dark" onClick={() => copyText(link, "Lien copié")}>Copier le lien</button>}
          </div>
        </div>
        {s.host && api.multiDevice && <div className="hidden w-40 shrink-0 sm:block"><Qr text={link} /></div>}
      </div>
      <p className="mt-6" role="status">
        {s.host ? (players.length ? "Lobby ouvert. Lance quand tout le monde est là." : "Lobby ouvert. En attente des joueurs.") : g.host_online ? "Lobby ouvert. L'animateur va lancer la partie." : "L'animateur est déconnecté, on l'attend."}</p>
      {s.host && api.mode === "direct" && api.multiDevice && <p className={`mt-1 text-sm ${live.linked ? "text-mist" : "font-semibold text-gold"}`}>{live.linked ? "Garde cette page ouverte pendant toute la partie : c'est elle qui fait tourner le jeu." : "Les autres appareils ne peuvent pas encore se connecter. Vérifie ta connexion internet, on réessaie."}</p>}

      <h2 className="title mt-8 text-2xl">{players.length} joueur{players.length > 1 ? "s" : ""}</h2>
      <ul className="mt-4 grid grid-cols-3 gap-x-2 gap-y-5 sm:grid-cols-5">
        <AnimatePresence mode="popLayout">{players.map((p) => (
          <motion.li key={p.id} layout initial={{ scale: .5, opacity: 0 }} animate={{ scale: 1, opacity: p.online ? 1 : .45 }} exit={{ scale: .5, opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 26 }} className="relative flex min-w-0 flex-col items-center gap-2 text-center">
            <Avatar seed={p.seed} src={p.avatar} size={72} className={p.id === st.me?.id ? "outline-3 outline-offset-2 outline-gold" : ""} />
            <span className="max-w-full truncate font-semibold" title={p.id === st.me?.id ? `${p.nickname} (toi)` : p.nickname}>{p.nickname}</span>
            {s.host && <button className="absolute -top-2 left-1/2 ml-5 grid size-8 place-items-center rounded-full bg-raise text-mist hover:bg-bad hover:text-white" onClick={() => act(() => api.kick(g.id, p.id))} aria-label={`Retirer ${p.nickname}`} title="Retirer"><Icon n="close" size={15} /></button>}
          </motion.li>
        ))}</AnimatePresence>
      </ul>
      {specs.length > 0 && <p className="mt-5 text-mist">Dans le public : {specs.map((p) => p.nickname).join(", ")}</p>}
      <p className="mt-5 text-mist">{g.rounds} manche{g.rounds > 1 ? "s" : ""}, {g.settings.points} points par bonne réponse, {g.settings.timer ? `${g.settings.timer} secondes pour voter` : "sans chronomètre"}.</p>

      {s.host && (
        <div className="mt-5 flex flex-wrap gap-3">
          {!s.token && <button className="btn btn-sm btn-dark" onClick={() => setPlay(true)}>Jouer aussi sur cet écran</button>}
          <button className="btn btn-sm btn-dark" onClick={() => act(() => api.host(g.id, "bot"))}>Ajouter un bot</button>
          <button className="btn btn-sm btn-dark" onClick={() => setEdit(true)}>Régler la partie</button>
        </div>
      )}
      {s.host && <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-night p-3"><div className="mx-auto max-w-3xl"><button className="btn btn-gold w-full" disabled={!players.length} onClick={() => act(() => api.host(g.id, "start"))}>{players.length ? "Lancer la partie" : "En attente de joueurs"}</button></div></div>}

      <AnimatePresence>
        {edit && <GameSettings key="e" live={live} onClose={() => setEdit(false)} act={act} />}
        {play && <Modal key="p" title="Jouer aussi" onClose={() => setPlay(false)}>
          <p className="text-mist">Tu votes et tu animes depuis le même écran. Si tu as préparé les messages toi-même, tu connais déjà les réponses !</p>
          <form className="mt-4 flex gap-3" onSubmit={(e) => { e.preventDefault(); api.join(g.code, nick, me.seed() || 7, false, account.get()?.avatar).then((j) => { me.setName(nick.trim()); onJoined(j.token, nick.trim()); setPlay(false); }).catch(toastError); }}>
            <input className="field" aria-label="Ton pseudo" placeholder="Ton pseudo" maxLength={18} autoFocus value={nick} onChange={(e) => setNick(e.target.value)} /><button className="btn shrink-0" disabled={!nick.trim()}>Rejoindre</button>
          </form></Modal>}
      </AnimatePresence>
    </main>
  );
}

function GameSettings({ live, onClose, act }: { live: Live; onClose: () => void; act: (f: () => Promise<unknown>) => Promise<void> }) {
  const g = live.state!.game; const [s, setS] = useState<Settings>(g.settings); const [packs, setPacks] = useState<PackSummary[]>([]); const [pack, setPack] = useState(g.pack?.id ?? "");
  useEffect(() => { api.packs().then(setPacks).catch(toastError); }, []); const p = packs.find((x) => x.id === pack);
  return (
    <Modal title="Régler la partie" onClose={onClose}>
      <label className="mb-4 block"><span className="mb-1.5 block font-semibold">Sélection de messages</span><select className="field" value={pack} onChange={(e) => setPack(e.target.value)}>{packs.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.messages})</option>)}</select></label>
      <SettingsForm s={s} set={setS} playable={p?.messages ?? g.pack?.playable ?? 1} authors={p?.authors ?? 0} />
      <button className="btn mt-6 w-full" disabled={!pack} onClick={() => act(async () => { await api.updateGame(g.id, pack, { ...s, rounds: Math.min(s.rounds, p?.messages ?? s.rounds) }); onClose(); })}>Enregistrer</button>
    </Modal>
  );
}
