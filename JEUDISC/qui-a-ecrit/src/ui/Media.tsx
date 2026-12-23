import { useEffect, useRef, useState } from "react";
import { onSound, setSound, soundOn } from "../lib/sound";
import type { MediaKind } from "../lib/types";
import { Icon } from "./icons";

export interface MediaState { kind: MediaKind; url: string | null; progress: number; duration: number }

/** Image, GIF ou vidéo d'un message. `play` lance la vidéo ; le son suit le bouton son du site. */
export function Media({ m, big, play }: { m: MediaState; big?: boolean; play?: boolean }) {
  const size = big ? "max-h-[32dvh] sm:max-h-[46dvh]" : "max-h-56";
  if (!m.url) return (
    <div className="mt-2 grid aspect-video w-full max-w-md place-items-center rounded-lg bg-chat-side p-6" role="status">
      <div className="w-full max-w-52 text-center text-sm font-semibold text-chat-mute">{m.kind === "video" ? "Chargement de la vidéo" : "Chargement de l'image"}
        <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-black/40"><span className="block h-full rounded-full bg-volt transition-[width]" style={{ width: `${Math.max(4, m.progress * 100)}%` }} /></span></div>
    </div>);
  if (m.kind === "image") return <img src={m.url} alt="Image du message" className={`mt-2 max-w-full rounded-lg ${size}`} />;
  return <Video key={m.url} url={m.url} play={!!play} loop={m.duration <= 8} size={size} />;
}

function Video({ url, play, loop, size }: { url: string; play: boolean; loop: boolean; size: string }) {
  const r = useRef<HTMLVideoElement>(null); const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    const v = r.current; if (!v) return; if (!play) { v.pause(); return; }
    v.muted = !soundOn(); setQuiet(v.muted);
    // Sans geste récent, le navigateur refuse le son : on lance en muet, avec un bouton pour l'activer.
    v.play().catch(() => { v.muted = true; setQuiet(true); v.play().catch(() => {}); });
    const off = onSound(() => { v.muted = !soundOn(); setQuiet(v.muted); }); return () => { off(); v.pause(); };
  }, [play, url]);
  return (
    <div className="relative mt-2 w-fit max-w-full">
      <video ref={r} src={url} className={`max-w-full rounded-lg bg-black ${size}`} playsInline controls loop={loop} preload="auto" controlsList="nodownload noremoteplayback" disablePictureInPicture aria-label="Vidéo du message" />
      {play && quiet && <button type="button" className="btn btn-sm absolute top-2 left-2" onClick={() => { const v = r.current; if (!v) return; if (!soundOn()) setSound(true); v.muted = false; setQuiet(false); void v.play().catch(() => {}); }}><Icon n="sound" size={18} />Activer le son</button>}
    </div>
  );
}
