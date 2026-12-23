import type { EngineStore } from "./engine";
import { fromDataUrl } from "./media";

/** Mémoire du navigateur, qui se contente de la mémoire vive si le stockage est bloqué. */
function safe(area: () => Storage) {
  const mem = new Map<string, string>();
  return {
    get(k: string): string | null { try { return area().getItem(k) ?? mem.get(k) ?? null; } catch { return mem.get(k) ?? null; } },
    set(k: string, v: string) { mem.set(k, v); try { area().setItem(k, v); } catch { /* mémoire vive seulement */ } },
    del(k: string) { mem.delete(k); try { area().removeItem(k); } catch { /* rien */ } },
  };
}
export const local = safe(() => window.localStorage);
export const tab = safe(() => window.sessionStorage);
export function readJson<T>(s: { get(k: string): string | null }, k: string, d: T): T {
  try { const v = s.get(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; }
}

/** IndexedDB : la bibliothèque et les images de l'animateur, sur son appareil. */
const mem = new Map<string, unknown>();
let dbp: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  return (dbp ??= new Promise((res) => {
    try {
      const r = indexedDB.open("qui-a-ecrit", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null);
    } catch { res(null); }
  }));
}
export async function kvGet<T>(k: string): Promise<T | null> {
  const d = await db(); if (!d) return (mem.get(k) as T) ?? null;
  return new Promise((res) => { const q = d.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res((q.result as T) ?? null); q.onerror = () => res(null); });
}
export async function kvSet(k: string, v: unknown) {
  const d = await db(); if (!d) { if (v == null) mem.delete(k); else mem.set(k, v); return; }
  try { const s = d.transaction("kv", "readwrite").objectStore("kv"); if (v == null) s.delete(k); else s.put(v, k); } catch { mem.set(k, v); }
}
export const engineStore: EngineStore = {
  save: (d) => { void kvSet("data", d); },
  setMedia: (id, v) => { void kvSet("img:" + id, v); },
  // Les premières versions rangeaient les images sous forme de texte.
  getMedia: async (id) => { const v = await kvGet<string | Blob>("img:" + id); return typeof v === "string" ? fromDataUrl(v) : v; },
};
