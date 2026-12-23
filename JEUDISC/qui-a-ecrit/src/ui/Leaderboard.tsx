import { animate, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { PlayerView, RevealView } from "../lib/types";
import { Avatar } from "./Avatar";

export const ranked = <T extends { id: string; score: number; nickname: string }>(l: T[]) => {
  const s = [...l].sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname, "fr"));
  return s.map((p) => ({ ...p, rank: 1 + s.filter((q) => q.score > p.score).length }));
};
export const pct = (p: PlayerView) => (p.seen ? Math.round((100 * p.correct) / p.seen) : 0);
const MEDAL = ["", "🥇", "🥈", "🥉"], NTH = ["", "Premier", "Deuxième", "Troisième"];

export function Count({ to }: { to: number }) {
  const r = useRef<HTMLSpanElement>(null), from = useRef(to);
  useEffect(() => { const c = animate(from.current, to, { duration: .7, onUpdate: (v) => { if (r.current) r.current.textContent = Math.round(v).toLocaleString("fr-FR"); } }); from.current = to; return () => c.stop(); }, [to]);
  return <span ref={r} className="tabular-nums">{to.toLocaleString("fr-FR")}</span>;
}

/** Avec `reveal`, la liste part de l'ancien classement puis glisse vers le nouveau. */
export function Leaderboard({ players, meId, reveal, full, limit }: { players: PlayerView[]; meId?: string | null; reveal?: RevealView | null; full?: boolean; limit?: number }) {
  const [after, setAfter] = useState(!reveal);
  useEffect(() => { if (!reveal) return; const t = setTimeout(() => setAfter(true), 1100); return () => clearTimeout(t); }, [reveal?.author.id]); // eslint-disable-line
  const res = (id: string) => reveal?.results.find((r) => r.player_id === id), gain = (id: string) => res(id)?.points ?? 0;
  const base = players.filter((p) => !p.spectator);
  const old = ranked(base.map((p) => ({ ...p, score: p.score - gain(p.id) })));
  let list = after ? ranked(base) : old;
  if (limit && list.length > limit) { const mine = list.find((p) => p.id === meId); list = list.slice(0, limit); if (mine && !list.some((p) => p.id === mine.id)) list[limit - 1] = mine; }
  if (!list.length) return <p className="text-mist">Personne ne joue encore.</p>;
  return (
    <ol className="space-y-2">{list.map((p) => {
      const was = old.find((o) => o.id === p.id)!.rank, up = after && reveal ? was - p.rank : 0;
      return (
        <motion.li key={p.id} layout="position" transition={{ type: "spring", stiffness: 260, damping: 28 }}
          className={`flex items-center gap-3 rounded-xl px-3 py-2 ${p.id === meId ? "bg-volt" : "bg-panel"} ${p.online ? "" : "opacity-55"}`}>
          <span className="w-7 shrink-0 text-center text-lg font-bold" title={NTH[p.rank]}>{p.score > 0 && MEDAL[p.rank] || p.rank}</span>
          <Avatar seed={p.seed} src={p.avatar} size={36} />
          <span className="min-w-0 flex-1"><b className="block truncate">{p.nickname}</b>
            <span className={`block text-sm ${p.id === meId ? "text-white/85" : "text-mist"}`}>{p.correct} bonne{p.correct > 1 ? "s" : ""} réponse{p.correct > 1 ? "s" : ""}{full ? `, ${pct(p)}\u00a0% de\u00a0réussite` : ""}{p.online ? "" : ", déconnecté"}</span></span>
          {up !== 0 && <motion.b initial={{ scale: 0 }} animate={{ scale: 1 }} className="text-sm" aria-label={up > 0 ? `gagne ${up} place${up > 1 ? "s" : ""}` : `perd ${-up} place${up < -1 ? "s" : ""}`}>{up > 0 ? "▲" : "▼"}{Math.abs(up)}</motion.b>}
          {reveal && res(p.id) && <b className={`rounded-md px-2 py-0.5 text-sm ${res(p.id)!.correct ? "bg-good text-[#00261a]" : "bg-bad text-white"}`} aria-label={`${res(p.id)!.points} points gagnés`}>+{res(p.id)!.points}</b>}
          <span className="shrink-0 text-lg font-bold"><Count to={p.score} /></span>
        </motion.li>
      );
    })}</ol>
  );
}
