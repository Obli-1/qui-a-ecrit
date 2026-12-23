import { local, readJson, tab } from "./storage";
import type { GameRef } from "./types";

export interface Session { game: GameRef; host: boolean; token: string | null; nickname: string | null; at: number }
/** L'onglet en cours garde sa partie au rechargement ; la liste sert à la retrouver après fermeture. */
export const current = {
  get: () => readJson<Session | null>(tab, "qui.session", null),
  set(s: Session | null) { if (s) { tab.set("qui.session", JSON.stringify(s)); remember(s); } else tab.del("qui.session"); },
};
export const recents = () => readJson<Session[]>(local, "qui.recent", []).filter((s) => Date.now() - s.at < 24 * 3600e3);
const write = (l: Session[]) => local.set("qui.recent", JSON.stringify(l.slice(0, 5)));
export function remember(s: Session) { write([{ ...s, at: Date.now() }, ...recents().filter((x) => x.game.id !== s.game.id || (x.token !== s.token && !!x.token && !!s.token))]); }
export function forget(id: string) { write(recents().filter((x) => x.game.id !== id)); }
export const me = {
  name: () => local.get("qui.name") ?? "", setName: (v: string) => local.set("qui.name", v),
  seed: () => Number(local.get("qui.seed")) || 0, setSeed: (v: number) => local.set("qui.seed", String(v)),
};
