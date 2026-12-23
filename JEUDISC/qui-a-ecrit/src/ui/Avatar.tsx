import { useEffect, useMemo, useState } from "react";

/** Visages dessinés à partir d'un nombre : photos de profil inventées, joueurs et auteurs sans photo. */
const SKIN = ["#ff8a3d", "#ffd233", "#38d6d0", "#ff74b1", "#a884ff", "#8fe05f", "#62b6ff", "#ff7466"];
const HAIR = ["#ffffff", "#ffd233", "#2e5bff", "#ff5d8f", "#23c9a4", "#8b5cff", "#ff8a1f", "#1b2030"];
const INK = "#10132b";

export function hash(s: string): number { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0)!; h = Math.imul(h, 16777619); } return (h >>> 0) % 1_000_000_000; }
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function look(seed: number) {
  const r = rng(seed); for (let i = 0; i < 3; i++) r();
  const n = (k: number) => Math.floor(r() * k);
  const skin = n(SKIN.length);
  return { skin: SKIN[skin], hair: HAIR[(skin + 3 + n(4)) % HAIR.length], head: n(4), top: n(9), eyes: n(5), mouth: n(6), extra: n(6) };
}

function Face({ seed }: { seed: number }) {
  const l = useMemo(() => look(seed), [seed]);
  const head = [
    <circle key="h" cx="60" cy="58" r="33" />, <rect key="h" x="30" y="20" width="60" height="74" rx="28" />,
    <rect key="h" x="22" y="30" width="76" height="60" rx="27" />, <path key="h" d="M60 20c18 0 24 18 29 40 5 20-9 33-29 33S26 80 31 60c5-22 11-40 29-40Z" />,
  ][l.head];
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {l.top === 5 && <path d="M34 34 22 10l24 14M86 34l12-24-24 14" fill={l.skin} stroke={l.skin} strokeWidth="6" />}
      {l.top === 8 && <path d="M24 60c-8-52 80-52 72 0l4 30H84V56H36v34H20Z" fill={l.hair} stroke={INK} strokeWidth="2.5" />}
      <g fill={l.skin}>{head}</g>
      {l.top === 1 && <path d="M60 24V8M60 8a5 5 0 1 0 .1 0Z" stroke={l.hair} strokeWidth="5" fill={l.hair} />}
      {l.top === 2 && <path d="M30 42 34 16l12 14L58 8l8 20 14-14 2 18 10-2-6 16Q60 24 30 42Z" fill={l.hair} stroke={INK} strokeWidth="2.5" />}
      {l.top === 3 && <path d="M25 52C22 10 98 10 95 52q-35-14-70 0Z" fill={l.hair} stroke={INK} strokeWidth="2.5" />}
      {l.top === 4 && <path d="M27 42C28 8 92 8 93 42h18q3 8-6 8H27Z" fill={l.hair} stroke={INK} strokeWidth="2.5" />}
      {l.top === 6 && <><circle cx="60" cy="14" r="12" fill={l.hair} stroke={INK} strokeWidth="2.5" /><path d="M28 44C30 16 90 16 92 44Q60 26 28 44Z" fill={l.hair} stroke={INK} strokeWidth="2.5" /></>}
      {l.top === 7 && <g fill={l.hair} stroke={INK} strokeWidth="2.5">{[[34, 34], [46, 22], [60, 18], [74, 22], [86, 34]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="11" />)}</g>}
      <g style={{ transformOrigin: "60px 55px" }}>
        {l.eyes === 0 && <g fill={INK}><circle cx="47" cy="55" r="5" /><circle cx="73" cy="55" r="5" /></g>}
        {l.eyes === 1 && <><circle cx="60" cy="54" r="14" fill="#fff" stroke={INK} strokeWidth="2.5" /><circle cx="62" cy="55" r="6" fill={INK} /></>}
        {l.eyes === 2 && <><g fill="#fff" stroke={INK} strokeWidth="2.5"><circle cx="46" cy="54" r="10" /><circle cx="74" cy="54" r="10" /></g><g fill={INK}><circle cx="49" cy="55" r="4.5" /><circle cx="71" cy="55" r="4.5" /></g></>}
        {l.eyes === 3 && <path d="M39 56q8 6 15 0M66 56q8 6 15 0" stroke={INK} strokeWidth="4.5" fill="none" />}
        {l.eyes === 4 && <><g fill={INK}><circle cx="47" cy="57" r="5" /><circle cx="73" cy="57" r="5" /></g><path d="M37 44l16 5M83 44l-16 5" stroke={INK} strokeWidth="4.5" /></>}
      </g>
      {l.mouth === 0 && <path d="M48 74q12 11 24 0" stroke={INK} strokeWidth="4.5" fill="none" />}
      {l.mouth === 1 && <path d="M50 77h20" stroke={INK} strokeWidth="4.5" />}
      {l.mouth === 2 && <path d="M45 71h30q-3 14-15 14T45 71Z" fill="#fff" stroke={INK} strokeWidth="3" />}
      {l.mouth === 3 && <ellipse cx="60" cy="77" rx="6" ry="7.5" fill={INK} />}
      {l.mouth === 4 && <><path d="M47 73q13 9 26 0" stroke={INK} strokeWidth="4.5" fill="none" /><path d="M61 78h10v5a5 5 0 0 1-10 0Z" fill="#ff4d79" stroke={INK} strokeWidth="2" /></>}
      {l.mouth === 5 && <path d="M49 80q11-10 22 0" stroke={INK} strokeWidth="4.5" fill="none" />}
      {l.extra === 0 && <g fill="none" stroke={INK} strokeWidth="3.5"><circle cx="46" cy="55" r="13" /><circle cx="74" cy="55" r="13" /><path d="M59 54h2" /></g>}
      {l.extra === 1 && <path d="M60 68c-6-6-16-3-18 4 8 3 14 1 18-2 4 3 10 5 18 2-2-7-12-10-18-4Z" fill={INK} />}
      {l.extra === 2 && <g fill="#ff4d79" fillOpacity=".45"><circle cx="37" cy="68" r="6" /><circle cx="83" cy="68" r="6" /></g>}
    </g>
  );
}

/** Photo ronde : la vraie si on l'a, sinon un visage dessiné. Une photo qui ne charge plus revient au dessin. */
export function Avatar({ seed, src, size = 40, className = "" }: { seed: number; src?: string | null; size?: number | string; className?: string }) {
  const [bad, setBad] = useState(false); useEffect(() => setBad(false), [src]);
  const bg = ["#24307f", "#4b2a8c", "#0d5c74", "#7a2756", "#1f6b46", "#7a4412"][seed % 6];
  return (
    <span className={`inline-block shrink-0 overflow-hidden rounded-full ${className}`} style={{ width: size, height: size, background: bg }}>
      {src && !bad ? <img src={src} alt="" className="size-full object-cover" onError={() => setBad(true)} /> : <svg viewBox="10 2 100 100" className="size-full" aria-hidden><Face seed={seed} /></svg>}
    </span>
  );
}
