import { canvas } from "./image";
import { GameError, type MediaKind } from "./types";

/** Images, GIF et vidéos des messages : contrôle, allègement, effacement des métadonnées, transport par morceaux. */
export const MAX_BYTES = 12 * 1024 * 1024;
export const MAX_SECONDS = 60;
export const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "video/mp4", "video/webm"];
export const kindOf = (type: string): MediaKind => (type.startsWith("video/") ? "video" : "image");
export const isMedia = (f: File) => f.type === "image/gif" || f.type.startsWith("video/") || /\.(gif|mp4|webm|mov|m4v)$/i.test(f.name);

export async function toDataUrl(b: Blob): Promise<string> {
  const a = new Uint8Array(await b.arrayBuffer()); let s = "";
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000));
  return `data:${b.type || "application/octet-stream"};base64,${btoa(s)}`;
}
export function fromBase64(s: string): Uint8Array<ArrayBuffer> { const t = atob(s), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a; }
export function fromDataUrl(u: string): Blob {
  const m = /^data:([a-z]+\/[a-z0-9.+-]+)[^,]*;base64,/i.exec(u); if (!m || !TYPES.includes(m[1])) throw new GameError("Ce fichier contient une image ou une vidéo illisible.", "BAD_INPUT");
  return new Blob([fromBase64(u.slice(m[0].length))], { type: m[1] });
}

export interface Chunk { type: string; size: number; data: ArrayBuffer | Uint8Array<ArrayBuffer> }
/** Télécharge morceau par morceau : les votes passent entre deux morceaux, et on peut afficher l'avancement. */
export async function pull(get: (n: number) => Promise<Chunk | null>, step: number, onProgress?: (f: number) => void): Promise<Blob | null> {
  const retry = async (n: number) => { for (let i = 0; ; i++) try { return await get(n); } catch (e) { if (i >= 4) throw e; await new Promise((r) => setTimeout(r, 700 * (i + 1))); } };
  const first = await retry(0); if (!first) return null;
  const total = Math.max(1, Math.ceil(first.size / step)), parts: BlobPart[] = [first.data]; let next = 1, done = 1; onProgress?.(done / total);
  const lane = async () => { while (next < total) { const n = next++; const c = await retry(n); if (!c) throw new GameError("Média introuvable."); parts[n] = c.data; onProgress?.(++done / total); } };
  await Promise.all([lane(), lane()]); return new Blob(parts, { type: first.type });
}

/** Un MP4 garde souvent la date, l'appareil et parfois le lieu. On les efface sur place, sans toucher à l'image. */
export function scrubMp4(buf: ArrayBuffer): ArrayBuffer {
  const v = new DataView(buf), name = (p: number) => String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3));
  const walk = (p: number, end: number) => {
    while (p + 8 <= end) {
      let size = v.getUint32(p), head = 8; const t = name(p + 4);
      if (size === 1 && p + 16 <= end) { size = Number(v.getBigUint64(p + 8)); head = 16; } else if (size === 0) size = end - p;
      if (size < head || p + size > end) return;
      if (t === "udta" || t === "meta" || t === "uuid") { v.setUint32(p + 4, 0x66726565); new Uint8Array(buf, p + head, size - head).fill(0); }
      else if (["moov", "trak", "mdia"].includes(t)) walk(p + head, p + size);
      else if (["mvhd", "tkhd", "mdhd"].includes(t)) new Uint8Array(buf, p + head + 4, v.getUint8(p + head) === 1 ? 16 : 8).fill(0);
      p += size;
    }
  };
  try { walk(0, buf.byteLength); } catch { /* structure inattendue : le fichier reste tel quel */ } return buf;
}

function open(file: Blob): Promise<HTMLVideoElement> {
  return new Promise((ok, no) => {
    const v = document.createElement("video"); v.preload = "auto"; v.playsInline = true; v.muted = true;
    const bad = () => no(new GameError("Cette vidéo n'est pas lisible ici. Convertis-la en MP4 et réessaie.", "BAD_INPUT")); const t = setTimeout(bad, 15_000);
    v.onerror = () => { clearTimeout(t); bad(); };
    v.onloadeddata = () => {
      const end = () => { clearTimeout(t); v.ondurationchange = null; ok(v); }; if (!v.videoWidth) return bad();
      // Une vidéo enregistrée par un navigateur n'annonce pas sa durée : aller à la fin la révèle.
      if (Number.isFinite(v.duration)) end(); else { v.ondurationchange = () => { if (Number.isFinite(v.duration)) { v.currentTime = 0; end(); } }; v.currentTime = 1e7; }
    };
    v.src = URL.createObjectURL(file);
  });
}
const RECORD = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4;codecs=avc1.42E01F,opus", "video/mp4", "video/webm;codecs=vp8,opus", "video/webm"];

/** Rejoue la vidéo en petit et l'enregistre : prend le temps de la vidéo, mais marche partout sans rien installer. */
async function shrink(v: HTMLVideoElement, secs: number, onProgress: (f: number) => void): Promise<Blob> {
  const type = typeof MediaRecorder === "undefined" ? undefined : RECORD.find((t) => MediaRecorder.isTypeSupported(t)); if (!type) throw new Error("pas d'enregistreur");
  const k = Math.min(1, 854 / Math.max(v.videoWidth, v.videoHeight)), even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2);
  const [c, x] = canvas(even(v.videoWidth), even(v.videoHeight)); const stream = c.captureStream(30); let ac: AudioContext | null = null;
  try {
    ac = new AudioContext(); await Promise.race([ac.resume(), new Promise((r) => setTimeout(r, 600))]);
    // Le son va dans l'enregistrement, pas dans les haut-parleurs.
    if (ac.state === "running") { const out = ac.createMediaStreamDestination(); ac.createMediaElementSource(v).connect(out); out.stream.getAudioTracks().forEach((t) => stream.addTrack(t)); v.muted = false; }
  } catch { v.muted = true; }
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 1_100_000, audioBitsPerSecond: 96_000 }), parts: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); }; const stopped = new Promise<void>((r) => { rec.onstop = () => r(); });
  if (v.currentTime > 0) { v.currentTime = 0; await new Promise((r) => { v.onseeked = r; setTimeout(r, 1500); }); }
  x.drawImage(v, 0, 0, c.width, c.height); rec.start(500); await v.play(); let last = -1, still = 0;
  try {
    await new Promise<void>((ok, no) => {
      const t = setInterval(() => {
        x.drawImage(v, 0, 0, c.width, c.height); onProgress(Math.min(1, v.currentTime / secs)); still = v.currentTime === last ? still + 1 : 0; last = v.currentTime;
        if (v.ended || v.currentTime >= secs) { clearInterval(t); ok(); } else if (still > 300) { clearInterval(t); no(new Error("lecture bloquée")); }
      }, 33);
    });
  } finally { v.pause(); rec.stop(); await stopped; stream.getTracks().forEach((t) => t.stop()); void ac?.close(); }
  return new Blob(parts, { type: type.split(";")[0] });
}

export interface Prepared { blob: Blob; duration: number; note?: string }
export async function prepareMedia(f: File, onProgress: (f: number) => void): Promise<Prepared> {
  const mo = (n: number) => `${Math.round(n / 1048576)} Mo`;
  if (f.type === "image/gif" || (!f.type && /\.gif$/i.test(f.name))) {
    if (f.size > MAX_BYTES) throw new GameError(`Ce GIF pèse ${mo(f.size)}. La limite est de 12 Mo : enregistre-le plutôt en vidéo.`, "BAD_INPUT");
    return { blob: new Blob([f], { type: "image/gif" }), duration: 0 };
  }
  const v = await open(f);
  try {
    const secs = Math.min(MAX_SECONDS, v.duration), long = v.duration > MAX_SECONDS + .5; const raw = await f.slice(0, Math.min(f.size, 60 * 1048576)).arrayBuffer();
    // HEVC (iPhone récents) : illisible sur une partie des appareils, donc toujours converti.
    const mp4 = f.type === "video/mp4", hevc = mp4 && /hvc1|hev1/.test(new TextDecoder("latin1").decode(new Uint8Array(raw, 0, Math.min(raw.byteLength, 2_000_000))) + new TextDecoder("latin1").decode(raw.slice(Math.max(0, raw.byteLength - 2_000_000))));
    const portable = (mp4 && !hevc) || f.type === "video/webm"; const keep = () => ({ blob: new Blob([mp4 ? scrubMp4(raw) : raw], { type: f.type }), duration: Math.ceil(secs) });
    if (portable && f.size <= 4 * 1048576 && !long) return keep();
    try {
      const b = await shrink(v, secs, onProgress); if (b.size < 2000) throw new Error("vide");
      if (portable && !long && f.size <= MAX_BYTES && b.size >= f.size) return keep();
      if (b.size > MAX_BYTES) throw new Error("trop lourd"); return { blob: b, duration: Math.ceil(secs), note: long ? "Vidéo trop longue : on garde la première minute." : undefined };
    } catch {
      if (portable && !long && f.size <= MAX_BYTES) return keep();
      throw new GameError(`Cette vidéo (${mo(f.size)}) n'a pas pu être allégée ici. Raccourcis-la ou convertis-la en MP4 de moins de 12 Mo.`, "BAD_INPUT");
    }
  } finally { URL.revokeObjectURL(v.src); v.removeAttribute("src"); }
}
