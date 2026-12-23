import { GameError } from "./types";

export function loadImage(src: Blob | string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = typeof src === "string" ? src : URL.createObjectURL(src); const i = new Image();
    i.onload = () => { if (typeof src !== "string") setTimeout(() => URL.revokeObjectURL(url), 5000); res(i); };
    i.onerror = () => rej(new GameError("Ce fichier n'est pas une image lisible. Essaie en PNG ou en JPEG.", "BAD_INPUT")); i.src = url;
  });
}
export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return [c, c.getContext("2d", { willReadFrequently: true })!];
}
export async function avatarFrom(file: Blob): Promise<string> {
  const i = await loadImage(file); const s = Math.min(i.naturalWidth, i.naturalHeight); const [c, x] = canvas(160, 160);
  x.fillStyle = "#1d2668"; x.fillRect(0, 0, 160, 160);
  x.drawImage(i, (i.naturalWidth - s) / 2, (i.naturalHeight - s) / 2, s, s, 0, 0, 160, 160); return c.toDataURL("image/jpeg", .85);
}
export interface Rect { x: number; y: number; w: number; h: number }
/** Découpe et masque, puis ré-encode : ce qui est caché n'existe plus dans le fichier obtenu, ni les métadonnées. */
export function flatten(i: HTMLImageElement, crop: Rect, masks: Rect[]): string {
  let k = Math.min(1, 1200 / crop.w, 1500 / crop.h);
  for (let q = .9; ; q -= .12) {
    const [c, x] = canvas(crop.w * k, crop.h * k); x.fillStyle = "#313338"; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(i, crop.x, crop.y, crop.w, crop.h, 0, 0, c.width, c.height); x.fillStyle = "#000";
    for (const m of masks) x.fillRect((m.x - crop.x) * k, (m.y - crop.y) * k, m.w * k, m.h * k);
    const u = c.toDataURL("image/jpeg", Math.max(.4, q)); if (u.length < 700_000 || k < .2) return u; if (q < .6) k *= .75;
  }
}
