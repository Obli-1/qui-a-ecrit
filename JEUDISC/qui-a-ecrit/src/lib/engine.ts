import {
  GameError, type Author, type Creds, type GameRef, type GameState, type GameSummary, type HistoryRound, type Joined,
  type MediaKind, type Message, type MessageInput, type Pack, type PackFile, type PackSummary, type Settings, type Status,
} from "./types";
import { BOT_NAMES } from "./demo";
import { randomAlias, randomSeed } from "./alias";
import { MAX_BYTES, TYPES, fromDataUrl, kindOf, toDataUrl } from "./media";

/**
 * Le « serveur » du mode direct. Il tourne uniquement dans l'onglet de l'animateur.
 * Les téléphones des joueurs n'en reçoivent que ce que renvoie `state()`, où l'auteur
 * n'apparaît qu'une fois la manche révélée. Même logique que supabase/schema.sql.
 */
export const LEAD_MS = 3500;       // annonce « Manche n » avant l'ouverture des votes
const OFFLINE_MS = 12_000;         // affiché comme déconnecté
const GIVE_UP_MS = 40_000;         // on n'attend plus son vote
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Le média est rangé à part, sous `media_id`. Message et manche peuvent partager le même. */
type EMessage = Message & { media_id: string | null };
interface EPack { id: string; name: string; is_demo: boolean; updated_at: number; authors: Author[]; messages: EMessage[] }
interface EVote { choice: string; correct: boolean; points: number }
interface ERound {
  id: string; number: number; message_id: string; content: string; media: MediaKind | null; media_id: string | null; duration: number; alias: string; seed: number;
  author: string; options: string[]; starts_at: number; ends_at: number | null; revealed_at: number | null; pct: number;
  votes: Record<string, EVote>;
}
interface EPlayer {
  id: string; token: string; nickname: string; seed: number; avatar?: string | null; spectator: boolean; bot: boolean;
  score: number; correct: number; seen: number; last_seen: number; left: boolean; replay: boolean; bot_at: number;
}
interface EGame {
  id: string; code: string; pack_id: string; pack_name: string; status: Status; settings: Settings; current: number;
  rounds: ERound[]; authors: { id: string; name: string; avatar: string | null }[]; players: EPlayer[];
  played: string[]; match: number; created_at: number; host_seen: number;
}
export interface EngineData { key: string; packs: EPack[]; games: EGame[] }
export interface EngineStore { save(d: EngineData): void; setMedia(id: string, v: Blob | null): void; getMedia(id: string): Promise<Blob | null> }

const uid = () => crypto.randomUUID();
export const secret = () => [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, "0")).join("");
function shuffle<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}
const fail = (msg: string, hint: string): never => { throw new GameError(msg, hint); };
const IMG = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
/** Seules les photos servies par Discord sont acceptées : pas d'image venue d'ailleurs. */
export const DISCORD_IMG = /^https:\/\/cdn\.discordapp\.com\/(avatars\/\d{5,25}\/[A-Za-z0-9_]{1,64}\.png\?size=128|embed\/avatars\/[0-5]\.png)$/;
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const clamp = (n: unknown, lo: number, hi: number, d: number) => { const v = Math.round(Number(n)); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
export function cleanSettings(s: Settings): Settings {
  return {
    rounds: clamp(s.rounds, 1, 100, 10), points: clamp(s.points, 1, 10_000, 100),
    timer: s.timer == null ? null : clamp(s.timer, 5, 300, 30), random: !!s.random,
    choices: s.choices == null ? null : clamp(s.choices, 2, 60, 4),
  };
}

export class Engine {
  d: EngineData;
  private listeners = new Set<(gameId: string) => void>();
  constructor(data: EngineData | null, private store: EngineStore) {
    this.d = data ?? { key: secret(), packs: [], games: [] };
    if (!data) this.save();
    // Sélections et parties enregistrées avant l'arrivée des vidéos.
    type Old = { id: string; has_image?: boolean } & Partial<EMessage>;
    for (const o of [...this.d.packs.flatMap((p) => p.messages), ...this.d.games.flatMap((g) => g.rounds)] as unknown as Old[])
      if (o.media === undefined) Object.assign(o, { media: o.has_image ? "image" : null, media_id: o.has_image ? o.id : null, duration: 0 });
  }
  onChange(fn: (gameId: string) => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private save() { this.store.save(this.d); }
  /** Efface un média que plus aucun message ni aucune manche n'utilise. */
  private free(id: string | null) {
    if (id && !this.d.packs.some((p) => p.messages.some((m) => m.media_id === id)) && !this.d.games.some((g) => g.rounds.some((r) => r.media_id === id))) this.store.setMedia(id, null);
  }
  private bump(g: EGame) { this.save(); this.listeners.forEach((f) => f(g.id)); }

  // ---------- Bibliothèque ----------
  private p(id: string): EPack { return this.d.packs.find((p) => p.id === id) ?? fail("Cette sélection n'existe plus.", "BAD_INPUT"); }
  private touch(p: EPack) { p.updated_at = Date.now(); this.save(); }
  packs(): PackSummary[] {
    return [...this.d.packs].sort((a, b) => b.updated_at - a.updated_at)
      .map((p) => ({ id: p.id, name: p.name, authors: p.authors.length, messages: p.messages.length, updated_at: p.updated_at, is_demo: p.is_demo }));
  }
  pack(id: string): Pack {
    const p = this.p(id);
    return structuredClone({ id: p.id, name: p.name, is_demo: p.is_demo, authors: p.authors, messages: [...p.messages].sort((a, b) => a.position - b.position).map(({ media_id: _m, ...m }) => m) });
  }
  savePack(id: string | null, name: string): string {
    const n = name.trim().slice(0, 60) || fail("Donne un nom à ta sélection.", "BAD_INPUT");
    if (id) { const p = this.p(id); p.name = n; this.touch(p); return id; }
    const p: EPack = { id: uid(), name: n, is_demo: false, updated_at: Date.now(), authors: [], messages: [] };
    this.d.packs.push(p); this.save(); return p.id;
  }
  deletePack(id: string) {
    const old = this.p(id).messages; this.d.packs = this.d.packs.filter((p) => p.id !== id); old.forEach((m) => this.free(m.media_id)); this.save();
  }
  importPack(f: PackFile, isDemo = false): string {
    const id = this.savePack(null, f.name); const p = this.p(id); p.is_demo = isDemo;
    const ids = f.authors.map((a) => this.saveAuthor(id, a));
    f.messages.forEach((m) => this.saveMessage(id, { content: m.content, alias: m.alias, seed: m.seed, duration: m.duration, media: m.media ?? m.image ? fromDataUrl((m.media ?? m.image)!) : null, author_id: m.author == null ? null : ids[m.author] ?? null }));
    return id;
  }
  async exportPack(id: string): Promise<PackFile> {
    const p = this.p(id); const list = [...p.messages].sort((a, b) => a.position - b.position);
    return {
      format: "qui-a-ecrit", version: 1, name: p.name, authors: p.authors.map(({ name, avatar }) => ({ name, avatar })),
      messages: await Promise.all(list.map(async (m) => {
        const i = p.authors.findIndex((a) => a.id === m.author_id);
        const b = m.media_id ? await this.store.getMedia(m.media_id) : null;
        return { author: i < 0 ? null : i, content: m.content, alias: m.alias, seed: m.seed, media: b && (await toDataUrl(b)), duration: m.duration };
      })),
    };
  }
  saveAuthor(packId: string, a: { id?: string; name: string; avatar: string | null }): string {
    const p = this.p(packId); const name = a.name.trim().slice(0, 40) || fail("Donne un nom à cet auteur.", "BAD_INPUT");
    if (a.avatar && !IMG.test(a.avatar)) fail("Cette photo n'est pas lisible.", "BAD_INPUT");
    if (p.authors.some((x) => x.id !== a.id && x.name.toLowerCase() === name.toLowerCase())) fail(`« ${name} » est déjà dans la liste.`, "BAD_INPUT");
    const old = p.authors.find((x) => x.id === a.id);
    if (old) { old.name = name; old.avatar = a.avatar; this.touch(p); return old.id; }
    const n: Author = { id: uid(), name, avatar: a.avatar, position: p.authors.length };
    p.authors.push(n); this.touch(p); return n.id;
  }
  deleteAuthor(id: string) {
    const p = this.d.packs.find((x) => x.authors.some((a) => a.id === id)); if (!p) return;
    p.authors = p.authors.filter((a) => a.id !== id);
    p.messages.forEach((m) => { if (m.author_id === id) m.author_id = null; });
    this.touch(p);
  }
  saveMessage(packId: string, m: MessageInput): string {
    const p = this.p(packId); const content = m.content.trim().slice(0, 2000);
    const old = p.messages.find((x) => x.id === m.id);
    if (m.media && (!TYPES.includes(m.media.type) || m.media.size > MAX_BYTES)) fail("Ce fichier n'est pas lisible, ou dépasse 12 Mo.", "BAD_INPUT");
    const keep = m.media === undefined, gone = keep ? null : old?.media_id ?? null;
    const pic = keep ? { media: old?.media ?? null, media_id: old?.media_id ?? null, duration: old?.duration ?? 0 }
      : { media: m.media ? kindOf(m.media.type) : null, media_id: m.media ? uid() : null, duration: m.media ? clamp(m.duration ?? 0, 0, 90, 0) : 0 };
    if (!content && !pic.media) fail("Écris le message, ou ajoute une image, un GIF ou une vidéo.", "BAD_INPUT");
    if (m.author_id && !p.authors.some((a) => a.id === m.author_id)) fail("Choisis un auteur de la liste.", "BAD_INPUT");
    const alias = m.alias.trim().slice(0, 40) || randomAlias();
    let id: string;
    if (old) { Object.assign(old, { author_id: m.author_id, content, ...pic, alias, seed: m.seed }); id = old.id; }
    else {
      id = uid();
      p.messages.push({ id, author_id: m.author_id, content, ...pic, alias, seed: m.seed, position: Math.max(-1, ...p.messages.map((x) => x.position)) + 1 });
    }
    if (m.media && pic.media_id) this.store.setMedia(pic.media_id, m.media);
    this.free(gone);
    this.touch(p); return id;
  }
  deleteMessage(id: string) {
    const p = this.d.packs.find((x) => x.messages.some((m) => m.id === id)); if (!p) return;
    const m = p.messages.find((x) => x.id === id)!; p.messages = p.messages.filter((x) => x !== m); this.free(m.media_id); this.touch(p);
  }
  async messageMedia(id: string): Promise<Blob | null> {
    const m = this.d.packs.flatMap((p) => p.messages).find((x) => x.id === id); return m?.media_id ? this.store.getMedia(m.media_id) : null;
  }
  reorder(packId: string, ids: string[]) {
    const p = this.p(packId); p.messages.forEach((m) => { const i = ids.indexOf(m.id); if (i >= 0) m.position = i; }); this.touch(p);
  }

  // ---------- Partie, côté animateur ----------
  private g(id: string): EGame { return this.d.games.find((g) => g.id === id) ?? fail("Cette partie n'existe plus.", "GAME_NOT_FOUND"); }
  private playable(p: EPack | undefined) { return p ? p.messages.filter((m) => m.author_id).length : 0; }
  games(): GameSummary[] {
    return [...this.d.games].sort((a, b) => b.created_at - a.created_at).slice(0, 12).map((g) => {
      const top = Math.max(0, ...g.players.map((p) => p.score));
      return {
        id: g.id, code: g.code, status: g.status, pack: g.pack_name, players: g.players.filter((p) => !p.spectator).length, created_at: g.created_at,
        winner: g.status === "finished" && top > 0 ? g.players.filter((p) => p.score === top && !p.spectator).map((p) => p.nickname).join(", ") : null,
      };
    });
  }
  createGame(packId: string, s: Settings, code?: string): GameRef {
    const p = this.p(packId);
    const old = this.d.games.filter((g) => g.created_at < Date.now() - 30 * 864e5);
    old.forEach((g) => this.dropRounds(g));
    this.d.games = this.d.games.filter((g) => !old.includes(g));
    const g: EGame = {
      id: uid(), code: code ?? this.newCode(), pack_id: packId, pack_name: p.name, status: "lobby", settings: cleanSettings(s), current: 0,
      rounds: [], authors: [], players: [], played: [], match: 1, created_at: Date.now(), host_seen: Date.now(),
    };
    this.d.games.push(g); this.save(); return { id: g.id, code: g.code };
  }
  newCode(): string {
    for (;;) {
      const c = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHABET[b % ALPHABET.length]).join("");
      if (!this.d.games.some((g) => g.code === c)) return c;
    }
  }
  updateGame(id: string, packId: string, s: Settings) {
    const g = this.g(id); if (g.status !== "lobby") fail("Les réglages se changent dans le lobby.", "NOT_READY");
    const p = this.p(packId); g.pack_id = p.id; g.pack_name = p.name; g.settings = cleanSettings(s); this.bump(g);
  }
  kick(id: string, playerId: string) {
    const g = this.g(id); g.players = g.players.filter((p) => p.id !== playerId);
    g.rounds.forEach((r) => { delete r.votes[playerId]; }); this.bump(g); this.tick(g);
  }
  host(id: string, action: "start" | "next" | "reveal" | "end" | "restart" | "bot") {
    const g = this.g(id); g.host_seen = Date.now();
    if (action === "start") this.start(g);
    else if (action === "next") {
      if (g.status !== "reveal") return;
      if (g.current >= g.rounds.length) g.status = "finished"; else this.open(g, g.current + 1);
      this.bump(g);
    } else if (action === "reveal") this.reveal(g);
    else if (action === "end") {
      if (g.status === "finished") return;
      g.status = "finished"; this.bump(g);
    } else if (action === "restart") {
      this.dropRounds(g); g.current = 0; g.status = "lobby"; g.match++;
      g.players = g.players.filter((p) => !p.left);
      g.players.forEach((p) => Object.assign(p, { score: 0, correct: 0, seen: 0, replay: false }));
      this.bump(g);
    } else if (action === "bot") {
      const n = g.players.filter((p) => p.bot).length; if (n >= BOT_NAMES.length) fail("Il y a déjà assez de bots.", "NOT_READY");
      const name = BOT_NAMES.find((b) => !g.players.some((p) => p.nickname === b))!;
      g.players.push(this.newPlayer(name, randomSeed(), false, true)); this.bump(g);
    }
  }
  private dropRounds(g: EGame) { const old = g.rounds; g.rounds = []; old.forEach((r) => this.free(r.media_id)); }
  private start(g: EGame) {
    if (g.status !== "lobby") return;
    const p = this.p(g.pack_id);
    if (p.authors.length < 2) fail("Il faut au moins deux auteurs dans la sélection.", "NOT_READY");
    let pool = p.messages.filter((m) => m.author_id).sort((a, b) => a.position - b.position);
    if (!pool.length) fail("Il faut au moins un message avec son auteur.", "NOT_READY");
    if (!g.players.some((x) => !x.spectator)) fail("Il faut au moins un joueur dans le lobby.", "NOT_READY");
    const n = Math.min(g.settings.rounds, pool.length);
    if (g.settings.random) {
      // Les messages pas encore joués dans cette partie passent d'abord.
      const fresh = shuffle(pool.filter((m) => !g.played.includes(m.id)));
      pool = shuffle([...fresh, ...shuffle(pool.filter((m) => g.played.includes(m.id)))].slice(0, n));
    }
    pool = pool.slice(0, n);
    const map = new Map(p.authors.map((a) => [a.id, uid()]));
    // Un suspect sans photo prend celle du joueur du même nom connecté avec Discord.
    const seen = (n: string) => g.players.find((x) => x.avatar && plain(n) && plain(x.nickname) === plain(n))?.avatar ?? null;
    g.authors = p.authors.map((a) => ({ id: map.get(a.id)!, name: a.name, avatar: a.avatar ?? seen(a.name) }));
    this.dropRounds(g);
    g.rounds = pool.map((m, i) => {
      const author = map.get(m.author_id!)!;
      const others = shuffle(g.authors.map((a) => a.id).filter((x) => x !== author));
      const keep = new Set([author, ...(g.settings.choices ? others.slice(0, g.settings.choices - 1) : others)]);
      return {
        id: uid(), number: i + 1, message_id: m.id, content: m.content, media: m.media, media_id: m.media_id, duration: m.duration, alias: m.alias, seed: m.seed, author,
        options: g.authors.map((a) => a.id).filter((x) => keep.has(x)), starts_at: 0, ends_at: null, revealed_at: null, pct: 0, votes: {},
      };
    });
    g.played = [...new Set([...g.played, ...pool.map((m) => m.id)])];
    this.open(g, 1); this.bump(g);
  }
  private open(g: EGame, n: number) {
    const r = g.rounds[n - 1]; const t = g.settings.timer;
    g.current = n; g.status = "voting"; // Première manche avec média : un peu plus d'avance pour le charger. Une vidéo allonge le chronomètre de sa durée.
    r.starts_at = Date.now() + LEAD_MS + (n === 1 && r.media ? 2500 : 0); r.ends_at = t ? r.starts_at + (t + r.duration) * 1000 : null;
    const span = Math.max(1, Math.min(9, (t ?? 12) - 3));
    g.players.forEach((p) => { p.bot_at = r.starts_at + r.duration * 1000 + 1500 + Math.random() * span * 1000; });
  }
  private reveal(g: EGame) {
    if (g.status !== "voting") return;
    const r = g.rounds[g.current - 1]; const active = g.players.filter((p) => !p.spectator && !p.left);
    let good = 0;
    g.players.forEach((p) => {
      const v = r.votes[p.id]; if (!v) return;
      v.correct = v.choice === r.author; v.points = v.correct ? g.settings.points : 0;
      p.score += v.points; if (v.correct) { p.correct++; good++; }
    });
    active.forEach((p) => p.seen++);
    r.pct = active.length ? Math.round((100 * good) / active.length) : 0;
    r.revealed_at = Date.now(); g.status = "reveal"; this.bump(g);
  }
  /** Votes des bots, fin du chronomètre, tout le monde a voté. */
  tick(only?: EGame) {
    for (const g of only ? [only] : this.d.games) {
      if (g.status !== "voting") continue;
      const now = Date.now(); const r = g.rounds[g.current - 1];
      if (now < r.starts_at) continue;
      let moved = false;
      for (const p of g.players) if (p.bot && !r.votes[p.id] && now >= p.bot_at) {
        r.votes[p.id] = { choice: Math.random() < 0.45 ? r.author : shuffle(r.options)[0], correct: false, points: 0 }; moved = true;
      }
      const wait = g.players.filter((p) => !p.spectator && !p.left && !r.votes[p.id] && (p.bot || now - p.last_seen < GIVE_UP_MS));
      if ((r.ends_at && now >= r.ends_at) || (!wait.length && Object.keys(r.votes).length)) this.reveal(g);
      else if (moved) this.bump(g);
    }
  }

  // ---------- Joueurs ----------
  private newPlayer(nickname: string, seed: number, spectator: boolean, bot: boolean): EPlayer {
    return { id: uid(), token: secret(), nickname, seed, spectator, bot, score: 0, correct: 0, seen: 0, last_seen: Date.now(), left: false, replay: false, bot_at: 0 };
  }
  join(code: string, nickname: string, seed: number, spectator: boolean, avatar: string | null = null): Joined {
    const g = this.d.games.find((x) => x.code === code.trim().toUpperCase() && x.status !== "finished") ?? fail("Aucune partie ouverte avec ce code.", "GAME_NOT_FOUND");
    const name = String(nickname).replace(/\s+/g, " ").trim().slice(0, 18) || fail("Choisis un pseudo.", "NICK_BAD");
    const same = g.players.find((p) => p.nickname.toLowerCase() === name.toLowerCase());
    if (same && same.left && g.status === "lobby") g.players = g.players.filter((p) => p !== same);
    else if (same) fail(`« ${name} » est déjà pris dans cette partie.`, "NICK_TAKEN");
    if (g.players.length >= 60) fail("La partie est complète (60 joueurs).", "NOT_READY");
    const p = this.newPlayer(name, clamp(seed, 0, 1e9, randomSeed()), !!spectator, false);
    p.avatar = avatar && DISCORD_IMG.test(avatar) ? avatar : null;
    g.players.push(p); this.bump(g);
    return { game: { id: g.id, code: g.code }, player_id: p.id, token: p.token };
  }
  private who(gameId: string, c: Creds): { g: EGame; host: boolean; me: EPlayer | null } {
    const g = this.g(gameId); const host = !!c.key && c.key === this.d.key;
    const me = c.token ? g.players.find((p) => p.token === c.token) ?? null : null;
    if (c.token && !me && !host) fail("Tu as été retiré de cette partie.", "KICKED");
    if (!host && !me) fail("Accès refusé.", "BAD_KEY");
    return { g, host, me };
  }
  vote(gameId: string, token: string, roundId: string, choice: string) {
    const { g, me } = this.who(gameId, { token }); this.tick(g);
    const r = g.rounds[g.current - 1]; const now = Date.now();
    if (me!.spectator) fail("Les spectateurs ne votent pas.", "VOTE_CLOSED");
    if (g.status !== "voting" || r.id !== roundId || now < r.starts_at) fail("Les votes sont fermés.", "VOTE_CLOSED");
    if (r.votes[me!.id]) fail("Tu as déjà voté pour cette manche.", "ALREADY_VOTED");
    if (!r.options.includes(choice)) fail("Ce choix n'existe pas.", "BAD_CHOICE");
    r.votes[me!.id] = { choice, correct: false, points: 0 }; me!.last_seen = now; this.bump(g); this.tick(g);
  }
  replay(gameId: string, token: string) { const { g, me } = this.who(gameId, { token }); me!.replay = true; this.bump(g); }
  leave(gameId: string, token: string) {
    const { g, me } = this.who(gameId, { token });
    if (g.status === "lobby") g.players = g.players.filter((p) => p !== me); else me!.left = true;
    this.bump(g); this.tick(g);
  }
  /** Manche en cours, manches passées, et la suivante pour la charger d'avance. */
  async roundMedia(gameId: string, c: Creds, roundId: string): Promise<Blob | null> {
    const { g } = this.who(gameId, c); const r = g.rounds.find((x) => x.id === roundId); const ahead = g.status === "voting" || g.status === "reveal" ? 1 : 0;
    return !r?.media_id || r.number > g.current + ahead ? null : this.store.getMedia(r.media_id);
  }
  avatars(gameId: string, c: Creds): Record<string, string> {
    const { g } = this.who(gameId, c); return Object.fromEntries(g.authors.filter((a) => a.avatar).map((a) => [a.id, a.avatar!]));
  }
  state(gameId: string, c: Creds): GameState {
    const { g, host, me } = this.who(gameId, c); const now = Date.now();
    if (host) g.host_seen = now;
    if (me) { me.last_seen = now; if (me.left) { me.left = false; this.bump(g); } }
    this.tick(g);
    const r = g.current ? g.rounds[g.current - 1] : null;
    const name = (id: string) => ({ id, name: g.authors.find((a) => a.id === id)?.name ?? "?" });
    const ranked = g.players.filter((p) => !p.spectator);
    const voters = ranked.filter((p) => !p.left);
    const pk = this.d.packs.find((p) => p.id === g.pack_id);
    return {
      now, is_host: host,
      game: {
        id: g.id, code: g.code, status: g.status, round: g.current, rounds: g.rounds.length || g.settings.rounds, settings: g.settings,
        host_online: now - g.host_seen < OFFLINE_MS, match: g.match,
        pack: host && pk ? { id: pk.id, name: pk.name, playable: this.playable(pk) } : null,
      },
      me: me && { id: me.id, nickname: me.nickname, seed: me.seed, spectator: me.spectator, vote: r?.votes[me.id]?.choice ?? null },
      round: r && {
        id: r.id, number: r.number, content: r.content, media: r.media, duration: r.duration, alias: r.alias, seed: r.seed, options: r.options.map(name),
        starts_at: r.starts_at, ends_at: r.ends_at, voted: voters.filter((p) => r.votes[p.id]).length, expected: voters.length,
      },
      reveal: r?.revealed_at ? {
        author: name(r.author), pct: r.pct,
        results: ranked.filter((p) => !p.left || r.votes[p.id]).map((p) => ({ player_id: p.id, choice: r.votes[p.id]?.choice ?? null, correct: !!r.votes[p.id]?.correct, points: r.votes[p.id]?.points ?? 0 })),
      } : null,
      next: (g.status === "voting" || g.status === "reveal") && g.rounds[g.current]?.media ? g.rounds[g.current].id : null,
      players: g.players.filter((p) => !p.left || p.seen > 0).map((p) => ({
        id: p.id, nickname: p.nickname, seed: p.seed, avatar: p.avatar ?? null, spectator: p.spectator, bot: p.bot, online: p.bot || (!p.left && now - p.last_seen < OFFLINE_MS),
        score: p.score, correct: p.correct, seen: p.seen, rank: p.spectator ? 0 : 1 + ranked.filter((q) => q.score > p.score).length,
        voted: !!r?.votes[p.id], replay: p.replay,
      })),
    };
  }
  history(gameId: string, c: Creds): HistoryRound[] {
    const { g } = this.who(gameId, c); const name = (id: string) => g.authors.find((a) => a.id === id)?.name ?? "?";
    return g.rounds.filter((r) => r.revealed_at).map((r) => ({
      number: r.number, content: r.content, alias: r.alias, seed: r.seed, media: r.media, duration: r.duration, round_id: r.id, author: name(r.author), pct: r.pct,
      results: Object.entries(r.votes).map(([player_id, v]) => ({ player_id, points: v.points, correct: v.correct, choice: name(v.choice) })),
    }));
  }
}
