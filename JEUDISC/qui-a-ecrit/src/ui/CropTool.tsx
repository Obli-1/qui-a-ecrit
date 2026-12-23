import { useEffect, useRef, useState } from "react";
import { flatten, type Rect } from "../lib/image";
import { Icon } from "./icons";

/** Garder un morceau de la capture et noircir ce qui identifie l'auteur. */
export function CropTool({ img, start, onDone, onCancel }: { img: HTMLImageElement; start: Rect; onDone: (url: string) => void; onCancel: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<"crop" | "mask">("crop");
  const [crop, setCrop] = useState(start); const [masks, setMasks] = useState<Rect[]>([]);
  const [drag, setDrag] = useState<{ a: [number, number]; b: [number, number] } | null>(null);
  const W = img.naturalWidth, H = img.naturalHeight;
  const rect = (d: { a: [number, number]; b: [number, number] }): Rect => ({ x: Math.min(d.a[0], d.b[0]), y: Math.min(d.a[1], d.b[1]), w: Math.abs(d.a[0] - d.b[0]), h: Math.abs(d.a[1] - d.b[1]) });
  useEffect(() => {
    const c = cv.current!; c.width = W; c.height = H; const x = c.getContext("2d")!; x.drawImage(img, 0, 0);
    x.fillStyle = "#000"; for (const m of [...masks, ...(drag && mode === "mask" ? [rect(drag)] : [])]) x.fillRect(m.x, m.y, m.w, m.h);
    const k = drag && mode === "crop" ? rect(drag) : crop; x.fillStyle = "rgba(6,10,38,.72)";
    x.fillRect(0, 0, W, k.y); x.fillRect(0, k.y + k.h, W, H); x.fillRect(0, k.y, k.x, k.h); x.fillRect(k.x + k.w, k.y, W, k.h);
    x.strokeStyle = "#ffd233"; x.lineWidth = Math.max(2, W / 300); x.strokeRect(k.x, k.y, k.w, k.h);
  }, [img, crop, masks, drag, mode, W, H]);
  const at = (e: React.PointerEvent): [number, number] => {
    const b = cv.current!.getBoundingClientRect();
    return [Math.min(W, Math.max(0, ((e.clientX - b.left) / b.width) * W)), Math.min(H, Math.max(0, ((e.clientY - b.top) / b.height) * H))];
  };
  const up = () => {
    if (drag) { const r = rect(drag); if (r.w > W / 60 && r.h > H / 60) { if (mode === "crop") setCrop(r); else setMasks([...masks, r]); } }
    setDrag(null);
  };
  return (
    <div className="space-y-3 rounded-2xl bg-night p-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Outil">
        {([["crop", "Cadrer"], ["mask", "Noircir"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className={`btn btn-sm ${mode === k ? "" : "btn-dark"}`}>{l}</button>)}
        <button type="button" className="btn btn-sm btn-dark" disabled={!masks.length} onClick={() => setMasks(masks.slice(0, -1))}>Annuler le dernier cache</button>
      </div>
      <p className="text-sm text-mist">{mode === "crop" ? "Trace un rectangle autour de ce que tu gardes." : "Trace un rectangle sur chaque détail à cacher : pseudo, photo, date."}</p>
      <canvas ref={cv} className="max-h-[46dvh] w-full touch-none rounded-lg object-contain object-top select-none" style={{ aspectRatio: `${W}/${H}`, width: `min(100%, calc(46dvh * ${W / H}))`, cursor: "crosshair" }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); setDrag({ a: p, b: p }); }} onPointerMove={(e) => drag && setDrag({ ...drag, b: at(e) })} onPointerUp={up} onPointerCancel={() => setDrag(null)} />
      <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-sm" onClick={() => onDone(flatten(img, crop, masks))}><Icon n="check" size={18} />Garder ce morceau</button><button type="button" className="btn btn-sm btn-dark" onClick={onCancel}>Sans image</button></div>
    </div>
  );
}
