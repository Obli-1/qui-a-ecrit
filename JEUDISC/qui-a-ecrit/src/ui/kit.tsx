import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Icon } from "./icons";
import { GameError } from "../lib/types";

// ---------- Messages courts ----------
type T = { id: number; text: string; bad: boolean };
let toasts: T[] = []; const subs = new Set<() => void>(); let tid = 0;
const emit = () => subs.forEach((f) => f());
export function toast(text: string, bad = false) {
  if (toasts.some((t) => t.text === text)) return;
  const id = ++tid; toasts = [...toasts.slice(-2), { id, text, bad }]; emit();
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); emit(); }, bad ? 5000 : 2800);
}
export const toastError = (e: unknown) => toast(e instanceof GameError ? e.message : "Quelque chose a coincé. Réessaie.", true);
export function Toasts() {
  const list = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => toasts);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[80] flex flex-col items-center gap-2 px-3" role="status" aria-live="polite">
      <AnimatePresence>{list.map((t) => (
        <motion.p key={t.id} layout initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -30, opacity: 0 }}
          className={`max-w-md rounded-xl px-4 py-3 font-semibold shadow-xl ${t.bad ? "bg-bad" : "bg-white text-night"}`}>{t.text}</motion.p>
      ))}</AnimatePresence>
    </div>
  );
}

// ---------- Fenêtres ----------
export function Modal({ title, onClose, children, wide, side }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; side?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null; box.current?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close.current(); }
      if (e.key === "Tab" && box.current) {
        const f = [...box.current.querySelectorAll<HTMLElement>("button:not(:disabled),input,select,textarea,a[href]")].filter((x) => x.offsetParent);
        if (!f.length) return; const i = f.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener("keydown", k); const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = o; before?.focus?.(); };
  }, []);
  return (
    <motion.div className={`fixed inset-0 z-50 flex bg-deep/80 ${side ? "justify-end" : "items-end justify-center sm:items-center sm:p-6"}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .15 }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div ref={box} role="dialog" aria-modal aria-label={title} tabIndex={-1}
        initial={side ? { x: 80 } : { y: 40 }} animate={{ x: 0, y: 0 }} exit={side ? { x: 80 } : { y: 40 }} transition={{ type: "spring", damping: 30, stiffness: 380 }}
        className={`flex flex-col overflow-hidden bg-panel outline-none ${side ? "h-full w-full max-w-xl" : `max-h-[94dvh] w-full rounded-t-2xl sm:rounded-2xl ${wide ? "max-w-5xl" : "max-w-lg"}`}`}>
        <header className="flex items-center justify-between gap-3 border-b border-line py-3 pr-3 pl-5">
          <h2 className="title text-xl">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><Icon n="close" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
      </motion.div>
    </motion.div>
  );
}

let ask: ((q: { title: string; text: string; yes: string; bad?: boolean }) => Promise<boolean>) | null = null;
export const confirmBox = (title: string, text: string, yes: string, bad = true) => ask ? ask({ title, text, yes, bad }) : Promise.resolve(true);
export function ConfirmHost() {
  const [q, set] = useState<{ title: string; text: string; yes: string; bad?: boolean; done: (v: boolean) => void } | null>(null);
  useEffect(() => { ask = (x) => new Promise((done) => set({ ...x, done })); return () => { ask = null; }; }, []);
  const end = (v: boolean) => { q?.done(v); set(null); };
  return (
    <AnimatePresence>{q && (
      <Modal title={q.title} onClose={() => end(false)}>
        <p className="text-mist">{q.text}</p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button className="btn btn-dark" onClick={() => end(false)}>Annuler</button>
          <button className={`btn ${q.bad ? "btn-bad" : ""}`} onClick={() => end(true)}>{q.yes}</button>
        </div>
      </Modal>
    )}</AnimatePresence>
  );
}

// ---------- Champs ----------
export function Stepper({ label, value, set, min, max, step = 1, unit, disabled }: { label: string; value: number; set: (n: number) => void; min: number; max: number; step?: number; unit?: string; disabled?: boolean }) {
  const [txt, setTxt] = useState(String(value)); useEffect(() => setTxt(String(value)), [value]);
  const go = (n: number) => set(Math.min(max, Math.max(min, Number.isFinite(n) ? Math.round(n) : value)));
  return (
    <label className={`flex items-center justify-between gap-3 ${disabled ? "opacity-50" : ""}`}>
      <span className="font-semibold">{label}</span>
      <span className="flex items-center rounded-xl bg-deep">
        <button type="button" className="icon-btn text-xl font-bold" disabled={disabled || value <= min} onClick={() => go(value - step)} aria-label={`${label} : moins`}>−</button>
        <input className="w-16 bg-transparent text-center text-base font-bold" inputMode="numeric" disabled={disabled} value={txt} aria-label={label}
          onChange={(e) => setTxt(e.target.value.replace(/\D/g, ""))} onBlur={() => { go(Number(txt || value)); setTxt(String(value)); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        {unit && <span className="-ml-2 text-mist">{unit}</span>}
        <button type="button" className="icon-btn text-xl font-bold" disabled={disabled || value >= max} onClick={() => go(value + step)} aria-label={`${label} : plus`}>+</button>
      </span>
    </label>
  );
}
export function Switch({ label, on, set, disabled }: { label: string; on: boolean; set: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => set(!on)} className="flex min-h-11 w-full items-center justify-between gap-3 text-left font-semibold disabled:opacity-50">
      {label}
      <span className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors ${on ? "justify-end bg-volt" : "justify-start bg-deep"}`}><motion.span layout className="size-6 rounded-full bg-white" transition={{ type: "spring", stiffness: 600, damping: 34 }} /></span>
    </button>
  );
}
export async function copyText(t: string, done: string) {
  try { await navigator.clipboard.writeText(t); toast(done); return; } catch { /* repli ci-dessous */ }
  const a = document.createElement("textarea"); a.value = t; a.style.position = "fixed"; a.style.opacity = "0"; document.body.append(a); a.select();
  const ok = document.execCommand("copy"); a.remove(); toast(ok ? done : `À copier à la main : ${t}`, !ok);
}
