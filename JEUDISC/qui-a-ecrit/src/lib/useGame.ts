import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { GameError, type Creds, type GameState, type MediaKind } from "./types";
import type { MediaState } from "../ui/Media";
import type { Session } from "./session";

export interface Live { state: GameState | null; creds: Creds; linked: boolean; offset: number; error: string | null; refresh: () => void }

/** Suit une partie : relecture à chaque signal, aux échéances du chronomètre, et à intervalle régulier en secours. */
export function useGame(s: Session, key: string | null, onLost: (msg: string) => void): Live {
  const [state, setState] = useState<GameState | null>(null);
  const [linked, setLinked] = useState(true); const [offset, setOffset] = useState(0); const [error, setError] = useState<string | null>(null);
  const creds = useRef<Creds>({}); creds.current = { key: s.host ? key : null, token: s.token };
  const ready = !s.host || !!key; const lost = useRef(onLost); lost.current = onLost;
  const busy = useRef(false), again = useRef(false), last = useRef(0), alive = useRef(true), best = useRef(Infinity);

  const refresh = useCallback(async () => {
    if (!ready) return; if (busy.current) { again.current = true; return; }
    busy.current = true; const t0 = Date.now();
    try {
      const n = await api.state(s.game, creds.current); if (!alive.current) return; const rtt = Date.now() - t0;
      if (n.now >= last.current) {
        last.current = n.now; setState(n); setError(null);
        // L'horloge du serveur fait foi : on garde la mesure faite avec le moins de latence.
        if (rtt <= best.current + 20) { best.current = rtt; setOffset(n.now + rtt / 2 - Date.now()); }
      }
    } catch (e) {
      if (!alive.current) return; const g = e instanceof GameError ? e : new GameError("Connexion perdue. Reconnexion en cours…", "NETWORK");
      if (["KICKED", "GAME_NOT_FOUND", "BAD_KEY"].includes(g.hint)) lost.current(g.message); else setError(g.hint === "HOST_AWAY" ? "L'animateur n'est plus connecté. On réessaie…" : g.message);
    } finally { busy.current = false; if (again.current && alive.current) { again.current = false; void refresh(); } }
  }, [s.game, ready]);

  useEffect(() => {
    alive.current = true; if (!ready) return; let stop = () => {}; let gone = false;
    void refresh().then(() => { if (!gone) stop = api.subscribe(s.game, refresh, setLinked); });
    const wake = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", wake); window.addEventListener("online", wake);
    return () => { gone = true; alive.current = false; stop(); document.removeEventListener("visibilitychange", wake); window.removeEventListener("online", wake); };
  }, [refresh, ready, s.game]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) void refresh(); }, api.pollMs(linked)); return () => clearInterval(t); }, [refresh, linked]);

  const r = state?.round, voting = state?.game.status === "voting", fast = voting && state.players.some((p) => p.bot);
  useEffect(() => {
    if (!voting || !r) return; const now = Date.now() + offset;
    const ts = [r.starts_at, r.ends_at].filter((t): t is number => !!t && t > now).map((t) => setTimeout(refresh, t - now + 120));
    const b = fast && api.mode === "supabase" ? setInterval(refresh, 1200) : 0;
    return () => { ts.forEach(clearTimeout); clearInterval(b); };
  }, [voting, fast, r?.id, r?.starts_at, r?.ends_at, offset, refresh]);

  return { state, creds: creds.current, linked, offset, error, refresh };
}

/** Garde l'écran allumé pendant la partie, quand l'appareil le permet. */
export function useAwake() {
  useEffect(() => {
    let l: { release(): Promise<void> } | null = null, off = false;
    const go = async () => { try { if (!document.hidden && !off) l = await navigator.wakeLock.request("screen"); } catch { /* pas disponible */ } };
    void go(); document.addEventListener("visibilitychange", go);
    return () => { off = true; document.removeEventListener("visibilitychange", go); void l?.release().catch(() => {}); };
  }, []);
}

/** Médias déjà reçus, les plus récents d'abord. Au-delà de huit, on libère la mémoire. */
type Entry = { p: Promise<string | null>; url: string | null; progress: number; subs: Set<() => void> };
const media = new Map<string, Entry>();
function fetchMedia(s: Session, c: Creds, id: string): Entry {
  const had = media.get(id); if (had) { media.delete(id); media.set(id, had); return had; }
  const e: Entry = { p: Promise.resolve(null), url: null, progress: 0, subs: new Set() }; const tell = () => e.subs.forEach((f) => f());
  e.p = api.roundMedia(s.game, c, id, (f) => { e.progress = f; tell(); }).then((b) => { e.url = b && URL.createObjectURL(b); if (!b) media.delete(id); tell(); return e.url; }).catch(() => { media.delete(id); tell(); return null; });
  media.set(id, e);
  for (const [k, o] of media) { if (media.size <= 8) break; if (o.subs.size || !o.url || k === id) continue; URL.revokeObjectURL(o.url); media.delete(k); }
  return e;
}
export function useRoundMedia(s: Session, creds: Creds, r: { id: string; media: MediaKind | null; duration: number } | null, next: string | null = null): MediaState | null {
  const [, redraw] = useState(0); const [n, retry] = useState(0); const c = useRef(creds); c.current = creds; const id = r?.media ? r.id : null;
  const cur = useRef<{ id: string; e: Entry } | null>(null);
  useEffect(() => {
    if (!id) { cur.current = null; return; } const e = fetchMedia(s, c.current, id); cur.current = { id, e }; const f = () => redraw((x) => x + 1); e.subs.add(f); f(); let on = true, t = 0;
    void e.p.then((u) => { if (!u && on) t = window.setTimeout(() => retry((x) => x + 1), 2000); });
    return () => { on = false; clearTimeout(t); e.subs.delete(f); };
  }, [id, n, s]);
  // La manche suivante se charge pendant celle-ci, une fois le média en cours arrivé.
  useEffect(() => { if (!next) return; let on = true; void (id ? media.get(id)?.p : Promise.resolve(null))?.then(() => { if (on) fetchMedia(s, c.current, next); }); return () => { on = false; }; }, [id, next, s]);
  if (!r?.media) return null; const e = cur.current?.id === id ? cur.current?.e : null; return { kind: r.media, duration: r.duration, url: e?.url ?? null, progress: e?.progress ?? 0 };
}
/** Les identifiants d'auteurs changent à chaque lancement : on recharge les photos si l'un d'eux est inconnu. */
export function useAvatars(s: Session, live: Live): Record<string, string> {
  const [map, set] = useState<Record<string, string>>({}); const k = live.state?.round ? `${live.state.game.match}` : "";
  const c = useRef(live.creds); c.current = live.creds;
  useEffect(() => { if (!k) return; let on = true; api.avatars(s.game, c.current).then((m) => { if (on) set(m); }).catch(() => {}); return () => { on = false; }; }, [k, s.game]);
  return map;
}
