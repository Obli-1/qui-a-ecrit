import { local } from "./storage";

/** Sons fabriqués à la volée : aucun fichier à charger. */
let ctx: AudioContext | null = null;
let on = local.get("qui.sound") !== "off";
const subs = new Set<() => void>();
export const soundOn = () => on;
export const onSound = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function setSound(v: boolean) { on = v; local.set("qui.sound", v ? "on" : "off"); subs.forEach((f) => f()); if (v) play("pop"); }
function ac(): AudioContext | null {
  if (!on) return null;
  try { ctx ??= new AudioContext(); if (ctx.state === "suspended") void ctx.resume(); return ctx; } catch { return null; }
}
// Les navigateurs exigent un geste avant le premier son.
if (typeof window !== "undefined") window.addEventListener("pointerdown", () => ac(), { once: true });

function note(f: number, at: number, len: number, type: OscillatorType = "triangle", vol = 0.16, to?: number) {
  const c = ac(); if (!c) return; const t = c.currentTime + at; const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + len + 0.02);
}
function noise(at: number, len: number, vol: number) {
  const c = ac(); if (!c) return; const b = c.createBuffer(1, c.sampleRate * len, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1400;
  s.buffer = b; g.gain.value = vol; s.connect(f).connect(g).connect(c.destination); s.start(c.currentTime + at);
}
export type Sound = "pop" | "join" | "tap" | "vote" | "tick" | "round" | "drum" | "good" | "bad" | "win";
export function play(s: Sound) {
  if (!on) return;
  if (s === "pop") note(520, 0, .1, "sine", .15, 780);
  if (s === "join") { note(392, 0, .1, "sine", .14, 660); note(784, .08, .14, "sine", .12); }
  if (s === "tap") note(330, 0, .06, "square", .05, 440);
  if (s === "vote") { note(440, 0, .09, "triangle", .16); note(660, .08, .16, "triangle", .16); }
  if (s === "tick") note(980, 0, .05, "square", .05);
  if (s === "round") { note(262, 0, .12); note(330, .11, .12); note(392, .22, .22); }
  if (s === "drum") for (let i = 0; i < 26; i++) noise(i * .065, .07, .1 + i * .007);
  if (s === "good") [523, 659, 784, 1047].forEach((f, i) => note(f, i * .08, .22, "triangle", .15));
  if (s === "bad") { note(220, 0, .22, "sawtooth", .08, 160); note(150, .2, .4, "sawtooth", .08, 90); }
  if (s === "win") [523, 523, 523, 698, 880, 784, 880, 1047].forEach((f, i) => note(f, [0, .12, .24, .36, .54, .72, .84, .96][i], i === 7 ? .7 : .2, "triangle", .16));
}
