import { useEffect, useRef } from "react";
const C = ["#2e5bff", "#ffd233", "#ff5d8f", "#23c9a4", "#ffffff", "#8b5cff"];
/** Deux canons depuis les bords, puis une pluie légère. S'arrête seul. */
export function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const c = ref.current!, x = c.getContext("2d")!; let W = 0, H = 0, raf = 0; const t0 = performance.now(); let last = t0;
    const fit = () => { W = c.width = innerWidth; H = c.height = innerHeight; }; fit(); addEventListener("resize", fit);
    type P = { x: number; y: number; vx: number; vy: number; r: number; vr: number; w: number; h: number; c: string };
    const ps: P[] = []; const add = (px: number, py: number, vx: number, vy: number) => ps.push({ x: px, y: py, vx, vy, r: Math.random() * 6, vr: (Math.random() - .5) * 9, w: 7 + Math.random() * 7, h: 5 + Math.random() * 5, c: C[Math.floor(Math.random() * C.length)] });
    const burst = () => { for (let i = 0; i < 70; i++) for (const s of [0, 1]) add(s * W, H * .75, (s ? -1 : 1) * (.25 + Math.random() * .75) * Math.min(900, W), -(.6 + Math.random() * .7) * H * 1.1); };
    burst(); const b2 = setTimeout(burst, 900);
    const step = (t: number) => {
      const d = Math.min(.04, (t - last) / 1000); last = t; const age = t - t0;
      if (age < 7000 && ps.length < 260) add(Math.random() * W, -10, (Math.random() - .5) * 60, 60 + Math.random() * 80);
      x.clearRect(0, 0, W, H);
      for (let i = ps.length - 1; i >= 0; i--) { const p = ps[i]; p.vy += 620 * d; p.vx *= 1 - 1.3 * d; p.vy *= 1 - 1.5 * d; p.x += p.vx * d; p.y += p.vy * d; p.r += p.vr * d; if (p.y > H + 20) { ps.splice(i, 1); continue; } x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.scale(1, Math.cos(p.r * 2)); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore(); }
      if (ps.length || age < 7000) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step); return () => { cancelAnimationFrame(raf); clearTimeout(b2); removeEventListener("resize", fit); };
  }, []);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-40" aria-hidden />;
}
