import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { play } from "../lib/sound";
import type { Live } from "../lib/useGame";
import type { Session } from "../lib/session";
import type { PlayerView } from "../lib/types";
import { Confetti } from "../ui/Confetti";
import { Leaderboard, ranked } from "../ui/Leaderboard";
import { Avatar } from "../ui/Avatar";

const list = (a: string[]) => a.length < 2 ? a[0] ?? "" : `${a.slice(0, -1).join(", ")} et ${a[a.length - 1]}`;

export function Final({ live, s, act, menu, history }: { live: Live; s: Session; act: (f: () => Promise<unknown>) => Promise<void>; menu: () => void; history: () => void }) {
  const st = live.state!; const all = ranked(st.players.filter((p) => !p.spectator)) as PlayerView[]; const top = all[0]?.score ?? 0; const win = all.filter((p) => p.rank === 1);
  const steps = [2, 1, 3].map((r) => ({ r, who: top > 0 ? all.filter((p) => p.rank === r && p.score > 0) : [] })); const want = st.players.filter((p) => p.replay).length;
  const [party, setParty] = useState(false);
  useEffect(() => { if (top <= 0) return; const t = setTimeout(() => { setParty(true); play("win"); }, 1900); return () => clearTimeout(t); }, []); // eslint-disable-line
  const mine = st.players.find((p) => p.id === st.me?.id);
  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-20 pb-16">
      {party && <Confetti />}
      {top > 0 ? <>
        <div className="text-center">
          <motion.h1 initial={{ opacity: 0, scale: .6 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.8, type: "spring", stiffness: 240, damping: 14 }} className="title text-[clamp(2.4rem,9vw,4rem)] break-words">{list(win.map((p) => p.nickname))} {win.length > 1 ? "gagnent !" : "gagne !"}</motion.h1>
          {win.length > 1 && <p className="mt-2 text-lg text-mist">Égalité parfaite : {win.length} vainqueurs à {top.toLocaleString("fr-FR")} points.</p>}
        </div>
        <div className="mt-8 grid grid-cols-3 items-end gap-2 sm:gap-4">
          {steps.map(({ r, who }) => {
            const wait = { 3: .2, 2: .7, 1: 1.3 }[r]!;
            return (
              <div key={r} className="min-w-0">
                <motion.div className="mb-3 flex justify-center gap-2" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: wait + .3, type: "spring", stiffness: 280, damping: 20 }}>
                  {who.slice(0, 3).map((p) => <div key={p.id} className="min-w-0 text-center"><Avatar seed={p.seed} src={p.avatar} size={who.length > 1 ? 48 : r === 1 ? 84 : 64} /><b className="mt-1 block truncate">{p.nickname}</b></div>)}
                </motion.div>
                <motion.div className={`overflow-hidden rounded-t-xl text-center ${r === 1 ? "bg-gold text-night" : "bg-volt"}`} initial={{ height: 0 }} animate={{ height: who.length ? { 1: 150, 2: 108, 3: 80 }[r] : 6 }} transition={{ delay: wait, type: "spring", stiffness: 200, damping: 24 }}>
                  {who.length > 0 && <p className="pt-3 text-xl font-bold"><span className="block text-3xl" aria-label={`${r}e place`}>{["", "🥇", "🥈", "🥉"][r]}</span>{who[0].score.toLocaleString("fr-FR")}{who.length > 3 && <span className="block text-sm">et {who.length - 3} autres</span>}</p>}
                </motion.div>
              </div>);
          })}
        </div>
      </> : <div className="text-center"><h1 className="title text-4xl sm:text-5xl">{st.game.round ? "Aucun gagnant" : "Partie fermée"}</h1><p className="mt-2 text-lg text-mist">{st.game.round ? "Personne n'a marqué de point." : "L'animateur a fermé la partie avant la première manche."}</p></div>}

      <div className="mt-7 flex flex-wrap justify-center gap-3">
        {s.host ? <button className="btn btn-gold" onClick={() => act(() => api.host(st.game.id, "restart"))}>Rejouer</button>
          : mine && <button className="btn btn-gold" disabled={mine.replay} onClick={() => act(() => api.replay(s.game, s.token!))}>{mine.replay ? "L'animateur est prévenu" : "Rejouer"}</button>}
        <button className="btn btn-dark" onClick={menu}>Retour au menu</button>
        {st.game.round > 0 && <button className="btn btn-dark" onClick={history}>Revoir les manches</button>}
      </div>
      {want > 0 && <p className="mt-3 text-center text-mist" role="status">{want} joueur{want > 1 ? "s veulent" : " veut"} rejouer.</p>}
      {all.length > 0 && st.game.round > 0 && <section className="mt-10"><h2 className="title mb-3 text-2xl">Classement complet</h2><Leaderboard players={st.players} meId={st.me?.id} full /></section>}
    </main>
  );
}
