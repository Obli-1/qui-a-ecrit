import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { GameError, type Api, type Creds, type GameRef, type MessageInput, type Pack, type PackFile, type Settings } from "./types";
import { fromBase64, fromDataUrl, pull, toDataUrl, type Chunk } from "./media";

const STEP = 1024 * 1024;
type Raw = { type: string; size: number; data: string } | null;
const chunk = (r: Raw): Chunk | null => r && { type: r.type, size: r.size, data: fromBase64(r.data) };

/** Toute la logique est dans supabase/schema.sql : ici, on ne fait qu'appeler les fonctions. */
export class SupabaseApi implements Api {
  mode = "supabase" as const;
  multiDevice = true;
  private sb: SupabaseClient;
  constructor(url: string, key: string, private keyStore: { get(): string | null; set(v: string): void }) {
    this.sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  private async rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await this.sb.rpc("jeu_" + fn, args);
    if (error) {
      if (error.code === "P0001") throw new GameError(error.message, error.hint ?? "");
      if (error.code === "PGRST202" || error.code === "42883") throw new GameError("Le fichier supabase/schema.sql n'a pas encore été exécuté dans Supabase.", "NOT_READY");
      throw new GameError("Connexion au serveur impossible. Nouvel essai en cours…", "NETWORK");
    }
    return data as T;
  }
  private get key() { return this.keyStore.get(); }
  async ensureKey() {
    const k = this.key; if (k && (await this.rpc<boolean>("check_key", { p_key: k }))) return k;
    const n = await this.rpc<string>("create_admin"); this.keyStore.set(n); return n;
  }
  async useKey(key: string) {
    if (!(await this.rpc<boolean>("check_key", { p_key: key.trim() }))) throw new GameError("Cette clé n'existe pas.", "BAD_KEY");
    this.keyStore.set(key.trim());
  }
  private admin<T>(fn: string, args: Record<string, unknown> = {}) { return this.rpc<T>(fn, { p_key: this.key, ...args }); }
  packs() { return this.admin<never>("packs"); }
  pack(id: string) { return this.admin<never>("pack", { p_pack: id }); }
  savePack(id: string | null, name: string, demo = false) { return this.admin<string>("save_pack", { p_pack: id, p_name: name, p_demo: demo }); }
  deletePack(id: string) { return this.admin<void>("delete_pack", { p_pack: id }); }
  async importPack(f: PackFile, isDemo = false) {
    const id = await this.savePack(null, f.name, isDemo); const ids: string[] = [];
    for (const a of f.authors) ids.push(await this.saveAuthor(id, a));
    for (const m of f.messages) await this.saveMessage(id, { content: m.content, alias: m.alias, seed: m.seed, duration: m.duration, media: m.media ?? m.image ? fromDataUrl((m.media ?? m.image)!) : null, author_id: m.author == null ? null : ids[m.author] ?? null });
    return id;
  }
  async exportPack(id: string): Promise<PackFile> {
    const p = await (this.pack(id) as Promise<Pack>);
    const messages: PackFile["messages"] = [];
    for (const m of p.messages) {
      const i = p.authors.findIndex((a) => a.id === m.author_id);
      const b = m.media ? await this.messageMedia(m.id) : null;
      messages.push({ author: i < 0 ? null : i, content: m.content, alias: m.alias, seed: m.seed, media: b && (await toDataUrl(b)), duration: m.duration });
    }
    return { format: "qui-a-ecrit", version: 1, name: p.name, authors: p.authors.map(({ name, avatar }) => ({ name, avatar })), messages };
  }
  saveAuthor(packId: string, a: { id?: string; name: string; avatar: string | null }) {
    return this.admin<string>("save_author", { p_pack: packId, p_id: a.id ?? null, p_name: a.name, p_avatar: a.avatar });
  }
  deleteAuthor(id: string) { return this.admin<void>("delete_author", { p_id: id }); }
  async saveMessage(packId: string, m: MessageInput) {
    let media: string | null = null;
    if (m.media) {
      media = await this.admin<string>("media_new", { p_type: m.media.type, p_size: m.media.size });
      for (let n = 0; n * STEP < m.media.size; n++) await this.admin<void>("media_put", { p_media: media, p_n: n, p_data: (await toDataUrl(m.media.slice(n * STEP, (n + 1) * STEP))).split(",")[1] });
    }
    return this.admin<string>("save_message", {
      p_pack: packId, p_id: m.id ?? null, p_author: m.author_id, p_content: m.content, p_alias: m.alias, p_seed: m.seed,
      p_media: media, p_keep: m.media === undefined, p_duration: Math.round(m.duration ?? 0),
    });
  }
  deleteMessage(id: string) { return this.admin<void>("delete_message", { p_id: id }); }
  reorder(packId: string, ids: string[]) { return this.admin<void>("reorder", { p_pack: packId, p_ids: ids }); }
  messageMedia(id: string) { return pull(async (n) => chunk(await this.admin<Raw>("message_chunk", { p_id: id, p_n: n })), STEP); }
  games() { return this.admin<never>("games"); }
  createGame(packId: string, s: Settings) { return this.admin<GameRef>("create_game", { p_pack: packId, p_settings: s }); }
  updateGame(gameId: string, packId: string, s: Settings) { return this.admin<void>("update_game", { p_game: gameId, p_pack: packId, p_settings: s }); }
  host(gameId: string, action: string) { return this.admin<void>("host", { p_game: gameId, p_action: action }); }
  kick(gameId: string, playerId: string) { return this.admin<void>("kick", { p_game: gameId, p_player: playerId }); }

  join(code: string, nickname: string, seed: number, spectator: boolean, avatar: string | null = null) {
    return this.rpc<never>("join", { p_code: code, p_nickname: nickname, p_seed: seed, p_spectator: spectator, p_avatar: avatar });
  }
  private who(g: GameRef, c: Creds) { return { p_game: g.id, p_key: c.key ?? null, p_token: c.token ?? null }; }
  state(g: GameRef, c: Creds) { return this.rpc<never>("state", this.who(g, c)); }
  vote(g: GameRef, token: string, roundId: string, authorId: string) { return this.rpc<void>("vote", { p_game: g.id, p_token: token, p_round: roundId, p_choice: authorId }); }
  replay(g: GameRef, token: string) { return this.rpc<void>("replay", { p_game: g.id, p_token: token }); }
  leave(g: GameRef, token: string) { return this.rpc<void>("leave", { p_game: g.id, p_token: token }); }
  roundMedia(g: GameRef, c: Creds, roundId: string, onProgress?: (f: number) => void) {
    return pull(async (n) => chunk(await this.rpc<Raw>("round_chunk", { ...this.who(g, c), p_round: roundId, p_n: n })), STEP, onProgress);
  }
  avatars(g: GameRef, c: Creds) { return this.rpc<Record<string, string>>("avatars", this.who(g, c)); }
  history(g: GameRef, c: Creds) { return this.rpc<never>("history", this.who(g, c)); }

  subscribe(g: GameRef, onChange: () => void, onLink: (ok: boolean) => void) {
    const ch = this.sb.channel("jeu:" + g.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "jeu_signal", filter: `game_id=eq.${g.id}` }, onChange)
      .subscribe((s) => { onLink(s === "SUBSCRIBED"); if (s === "SUBSCRIBED") onChange(); });
    return () => { void this.sb.removeChannel(ch); };
  }
  // Le temps réel prévient tout de suite. Cette relecture prend le relais s'il coupe.
  pollMs(linked: boolean) { return linked ? 4000 : 1500; }
}
