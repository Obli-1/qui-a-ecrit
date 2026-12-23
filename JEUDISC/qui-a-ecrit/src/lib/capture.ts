import type { Worker } from "tesseract.js";
import { canvas, type Rect } from "./image";

/** Lecture d'une capture Discord : tout se passe dans le navigateur, l'image ne part nulle part. */
/** `first` : largeur du premier mot, pour distinguer un retour à la ligne voulu d'un simple manque de place. */
export interface Line { text: string; conf: number; box: Rect; first: number }
export interface Found { who: string; text: string; box: Rect; head: Rect | null; photo?: string | null }

// « Pseudo  Aujourd'hui à 14:32 », « Pseudo — 21/03/2024 09:15 », « Pseudo Hier à 18h02 »…
const WHEN = /(?:[-—–|•·]\s*)?(?:aujourd.?\s?hui|hier|today|yesterday|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}\s+\p{L}{3,9}\.?\s+\d{4})?\s*(?:[àaâá@]t?|,)?\s*\b\d{1,2}\s?[:h.]\s?\d{2}\b(?:\s?[ap]m)?\s*$/iu;
const DAY = /(?:aujourd.?\s?hui|hier|today|yesterday)\b.*$/i;

export function headerOf(t: string): string | null {
  const s = t.trim(); const m = s.match(WHEN) ?? s.match(DAY); if (!m || m.index === undefined) return null;
  const strong = /aujourd|hier|today|yester|\d[\/.\-]\d/i.test(m[0]);
  const who = s.slice(0, m.index).replace(/\b(APP|BOT|OP)\b/g, "").replace(/[\s\-—–|•·:,]+$/, "").trim();
  // « on se voit à 14:30 » est un message, pas un en-tête.
  if (!strong && (who.split(/\s+/).length > 3 || /[.!?,]$|\sà$/.test(who))) return null;
  return who || strong ? who : null;
}
export function parseCapture(lines: Line[], width: number): Found[] {
  const edge = Math.max(0, ...lines.map((l) => l.box.x + l.box.w)), wrapped = edge > width * .82;
  const out: Found[] = []; let cur: { who: string; lines: Line[]; head: Line | null } = { who: "", lines: [], head: null };
  const flush = () => {
    const ls = cur.lines.filter((l) => /[\p{L}\p{N}]/u.test(l.text) && !/^[^\p{L}]{1,8}$/u.test(l.text) || /^\d+$/.test(l.text) && l.conf > 80 && cur.lines.length === 1);
    const text = ls.map((l, i) => { const p = ls[i - 1]; return (p ? (wrapped && p.box.x + p.box.w + l.first + p.box.h * .3 > edge ? " " : "\n") : "") + l.text; }).join("").replace(/\s*\((modifié|edited)\)\s*$/i, "").trim();
    if (cur.head || text) {
      const all = ls.length ? ls : cur.lines; const top = cur.head ? cur.head.box.y + cur.head.box.h : Math.min(...all.map((l) => l.box.y));
      const left = Math.min(...[...(cur.head ? [cur.head] : []), ...all].map((l) => l.box.x));
      const bottom = Math.max(top, ...all.map((l) => l.box.y + l.box.h));
      out.push({ who: cur.who, text, head: cur.head?.box ?? null, box: { x: left, y: top, w: 0, h: bottom - top } });
    }
  };
  for (const l of lines) {
    const h = headerOf(l.text);
    if (h !== null) { if (cur.head) flush(); cur = { who: h, lines: [], head: l }; } else cur.lines.push(l);
  }
  flush(); return out;
}
export const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Même nom à une lettre près : la lecture d'une capture se trompe parfois. */
export function near(a: string, b: string): boolean {
  if (a === b) return true; if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++; let j = 0; while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}

let worker: Promise<Worker> | null = null;
export function ocrWorker(): Promise<Worker> {
  return (worker ??= (async () => {
    const { createWorker } = await import("tesseract.js"); const at = (f: string) => new URL("ocr/" + f, document.baseURI).href;
    const w = await createWorker("fra", 1, { workerPath: at("worker.min.js"), corePath: at("tesseract-core-simd-lstm.wasm.js"), langPath: at("").replace(/\/$/, ""), cacheMethod: "none", errorHandler: () => {} });
    await w.setParameters({ tessedit_pageseg_mode: "6" as never, preserve_interword_spaces: "0" }); return w;
  })().catch((e) => { worker = null; throw e; }));
}
/** Agrandit, passe en gris et inverse le thème sombre : la lecture y gagne beaucoup. */
function prepare(i: HTMLImageElement): { c: HTMLCanvasElement; k: number } {
  const k = Math.min(3, Math.max(1, 2200 / i.naturalWidth), 4200 / i.naturalHeight); const [c, x] = canvas(i.naturalWidth * k, i.naturalHeight * k);
  x.imageSmoothingQuality = "high"; x.drawImage(i, 0, 0, c.width, c.height); const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  const h = new Uint32Array(256); for (let n = 0; n < p.length; n += 4) { const g = (p[n] * 77 + p[n + 1] * 150 + p[n + 2] * 29) >> 8; p[n] = g; h[g]++; }
  let bg = 0; for (let v = 1; v < 256; v++) if (h[v] > h[bg]) bg = v; const dark = bg < 128;
  for (let n = 0; n < p.length; n += 4) { const g = dark ? 255 - Math.max(0, p[n] - bg) * 255 / (255 - bg) * 1.25 : 255 - Math.max(0, bg - p[n]) * 255 / bg * 1.25; p[n] = p[n + 1] = p[n + 2] = Math.max(0, g); }
  x.putImageData(d, 0, 0); return { c, k };
}
/** La photo de profil : la forme ronde juste à gauche du pseudo, découpée sur la couleur du fond. */
export function photoBeside(i: HTMLImageElement, head: Rect): string | null {
  const W = Math.floor(head.x) - 1, H = i.naturalHeight, h = Math.max(8, head.h); if (W < 20) return null;
  const y0 = Math.max(0, Math.floor(head.y - h * 2)), y1 = Math.min(H, Math.ceil(head.y + h * 7)), n = y1 - y0; const [, x] = canvas(W, n);
  x.drawImage(i, 0, y0, W, n, 0, 0, W, n); const d = x.getImageData(0, 0, W, n).data; const mid = Math.min(n - 1, Math.round(head.y - y0 + h));
  const at = (cx: number, cy: number) => (cy * W + cx) * 4, b = at(W - 1, mid);
  const ink = (cx: number, cy: number) => { const p = at(cx, cy); return Math.abs(d[p] - d[b]) + Math.abs(d[p + 1] - d[b + 1]) + Math.abs(d[p + 2] - d[b + 2]) > 26; };
  const row = (cy: number, a: number, z: number) => { for (let c = a; c <= z; c++) if (ink(c, cy)) return true; return false; };
  const col = (cx: number, a: number, z: number) => { for (let r = a; r <= z; r++) if (ink(cx, r)) return true; return false; };
  // Colonnes, sur une bande autour du pseudo, puis lignes, puis colonnes exactes.
  const a0 = Math.max(0, mid - Math.round(h * .6)), a1 = Math.min(n - 1, mid + Math.round(h * .9));
  const find = (gap: number) => {
    const run = (from: number, step: number, end: number, hit: (v: number) => boolean) => { let last = from; for (let v = from + step; v !== end + step && Math.abs(v - last) <= gap + 1; v += step) if (hit(v)) last = v; return last; };
    let r = W - 1; while (r > 0 && !col(r, a0, a1)) r--; let l = run(r, -1, 0, (v) => col(v, a0, a1));
    const t = run(mid, -1, 0, (v) => row(v, l, r)), z = run(mid, 1, n - 1, (v) => row(v, l, r));
    r = run(r, 1, W - 1, (v) => col(v, t, z)); l = run(l, -1, 0, (v) => col(v, t, z)); return { l, t, w: r - l + 1, hh: z - t + 1 };
  };
  // Une photo fait environ trois fois la hauteur du pseudo. On tolère de plus en plus de trous : photo sombre, rayures…
  const size = (v: number) => v >= 18 && v > h * 1.8 && v < h * 5; const all = [0, .25, .45].map((g) => find(Math.round(h * g)));
  let f = all.find((v) => size(v.w) && size(v.hh) && Math.max(v.w, v.hh) / Math.min(v.w, v.hh) < 1.2);
  if (!f) {
    // Moitié fondue dans le fond : la largeur suffit, le haut de la photo est aligné sur le pseudo.
    const v = all.find((q) => size(q.w)); if (!v) return null; const top = Math.round(head.y - y0 - h * .25);
    f = { l: v.l, t: Math.max(0, Math.abs(v.t - top) < h * .5 ? v.t : top), w: v.w, hh: v.w };
  }
  const { l, t, w, hh } = f;
  const s = Math.min(w, hh) * .96, out = Math.min(160, Math.round(s)); const [c, o] = canvas(out, out); o.imageSmoothingQuality = "high";
  o.drawImage(i, l + (w - s) / 2, y0 + t + (hh - s) / 2, s, s, 0, 0, out, out); return c.toDataURL("image/jpeg", .92);
}

export async function readCapture(i: HTMLImageElement): Promise<Found[]> {
  const w = await ocrWorker(); const { c, k } = prepare(i);
  const { data } = await w.recognize(c, {}, { blocks: true, text: false }); const lines: Line[] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
    let ws = l.words.filter((v) => v.text.trim() && (v.confidence > 45 || (v.confidence > 12 && /[\p{L}\p{N}]{2}/u.test(v.text) && v.text.length > 2)));
    // La photo de profil est lue comme un ou deux signes, loin devant le premier mot.
    while (ws.length > 1 && ws[0].text.length <= 2 && ws[1].bbox.x0 - ws[0].bbox.x1 > (ws[1].bbox.y1 - ws[1].bbox.y0) * 1.1) ws = ws.slice(1);
    // Les émojis deviennent des signes isolés.
    ws = ws.filter((v, i) => !/^[@©®~°¢£¥§*|]+$/.test(v.text) && !(v.text === "&" && (i === 0 || i === ws.length - 1)));
    if (!ws.length) continue; const x0 = ws[0].bbox.x0, x1 = ws[ws.length - 1].bbox.x1;
    // Hauteur des mots seuls : la ligne du pseudo englobe sinon toute la photo.
    const top = Math.min(...ws.map((v) => v.bbox.y0)), end = Math.max(...ws.map((v) => v.bbox.y1));
    lines.push({ text: ws.map((v) => v.text).join(" "), conf: l.confidence, box: { x: x0 / k, y: top / k, w: (x1 - x0) / k, h: (end - top) / k }, first: (ws[0].bbox.x1 - ws[0].bbox.x0) / k });
  }
  return parseCapture(lines, i.naturalWidth).map((f) => ({ ...f, photo: f.head && photoBeside(i, f.head) }));
}
