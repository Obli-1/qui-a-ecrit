export type Status = "lobby" | "voting" | "reveal" | "finished";

export type MediaKind = "image" | "video";

export interface Author { id: string; name: string; avatar: string | null; position: number }

/** Un message Discord de la bibliothèque. `alias` et `seed` sont le faux pseudo et la fausse photo. */
export interface Message {
  id: string; author_id: string | null; content: string; /** un GIF compte comme une image */ media: MediaKind | null; /** secondes, pour une vidéo */ duration: number;
  alias: string; seed: number; position: number;
}
export interface MessageInput {
  id?: string; author_id: string | null; content: string; alias: string; seed: number;
  /** undefined : média inchangé. null : pas de média. */
  media?: Blob | null; duration?: number;
}
export interface PackSummary { id: string; name: string; authors: number; messages: number; updated_at: number; is_demo: boolean }
export interface Pack { id: string; name: string; is_demo: boolean; authors: Author[]; messages: Message[] }

export interface PackFile {
  format: "qui-a-ecrit"; version: 1; name: string;
  authors: { name: string; avatar: string | null }[];
  messages: { author: number | null; content: string; alias: string; seed: number; media?: string | null; duration?: number; /** anciens fichiers */ image?: string | null }[];
}

export interface Settings {
  rounds: number; points: number;
  /** secondes, ou null si le chronomètre est désactivé */
  timer: number | null;
  random: boolean;
  /** nombre d'auteurs proposés, ou null pour tous */
  choices: number | null;
}
export const DEFAULT_SETTINGS: Settings = { rounds: 10, points: 100, timer: 30, random: true, choices: null };

export interface PlayerView {
  id: string; nickname: string; seed: number; /** photo Discord, si le joueur s'est connecté */ avatar: string | null; spectator: boolean; bot: boolean; online: boolean;
  score: number; correct: number; seen: number; rank: number; voted: boolean; replay: boolean;
}
export interface Option { id: string; name: string }
export interface RoundView {
  id: string; number: number; content: string; media: MediaKind | null; duration: number; alias: string; seed: number;
  options: Option[]; starts_at: number; ends_at: number | null; voted: number; expected: number;
}
export interface RevealView {
  author: Option; pct: number;
  results: { player_id: string; choice: string | null; correct: boolean; points: number }[];
}
export interface GameState {
  now: number;
  game: {
    id: string; code: string; status: Status; round: number; rounds: number; settings: Settings;
    host_online: boolean; match: number;
    /** réservé à l'animateur */
    pack: { id: string; name: string; playable: number } | null;
  };
  is_host: boolean;
  me: { id: string; nickname: string; seed: number; spectator: boolean; vote: string | null } | null;
  round: RoundView | null;
  reveal: RevealView | null;
  /** manche suivante, si elle a un média à charger d'avance */
  next: string | null;
  players: PlayerView[];
}
export interface HistoryRound {
  number: number; content: string; alias: string; seed: number; media: MediaKind | null; duration: number; round_id: string;
  author: string; pct: number;
  results: { player_id: string; points: number; correct: boolean; choice: string | null }[];
}
export interface GameRef { id: string; code: string }
export interface GameSummary extends GameRef { status: Status; pack: string; players: number; created_at: number; winner: string | null }
export interface Joined { game: GameRef; player_id: string; token: string }
/** Qui demande : la clé animateur, le jeton joueur, ou les deux sur le même appareil. */
export interface Creds { key?: string | null; token?: string | null }

export class GameError extends Error {
  hint: string;
  constructor(message: string, hint = "") { super(message); this.hint = hint; }
}

export interface Api {
  mode: "direct" | "supabase";
  /** Vrai si d'autres appareils peuvent rejoindre. */
  multiDevice: boolean;
  // Bibliothèque (animateur)
  ensureKey(): Promise<string>;
  useKey(key: string): Promise<void>;
  packs(): Promise<PackSummary[]>;
  pack(id: string): Promise<Pack>;
  savePack(id: string | null, name: string): Promise<string>;
  deletePack(id: string): Promise<void>;
  importPack(file: PackFile, isDemo?: boolean): Promise<string>;
  exportPack(id: string): Promise<PackFile>;
  saveAuthor(packId: string, a: { id?: string; name: string; avatar: string | null }): Promise<string>;
  deleteAuthor(id: string): Promise<void>;
  saveMessage(packId: string, m: MessageInput): Promise<string>;
  deleteMessage(id: string): Promise<void>;
  reorder(packId: string, ids: string[]): Promise<void>;
  messageMedia(id: string): Promise<Blob | null>;
  // Partie (animateur)
  games(): Promise<GameSummary[]>;
  createGame(packId: string, s: Settings): Promise<GameRef>;
  updateGame(gameId: string, packId: string, s: Settings): Promise<void>;
  host(gameId: string, action: "start" | "next" | "reveal" | "end" | "restart" | "bot"): Promise<void>;
  kick(gameId: string, playerId: string): Promise<void>;
  // Joueurs
  join(code: string, nickname: string, seed: number, spectator: boolean, avatar?: string | null): Promise<Joined>;
  state(game: GameRef, c: Creds): Promise<GameState>;
  vote(game: GameRef, token: string, roundId: string, authorId: string): Promise<void>;
  replay(game: GameRef, token: string): Promise<void>;
  leave(game: GameRef, token: string): Promise<void>;
  roundMedia(game: GameRef, c: Creds, roundId: string, onProgress?: (f: number) => void): Promise<Blob | null>;
  avatars(game: GameRef, c: Creds): Promise<Record<string, string>>;
  history(game: GameRef, c: Creds): Promise<HistoryRound[]>;
  /** Appelle `onChange` dès que la partie bouge, `onLink` quand la liaison change. Renvoie la fonction d'arrêt. */
  subscribe(game: GameRef, onChange: () => void, onLink: (ok: boolean) => void): () => void;
  /** Intervalle de relecture de secours, en ms. */
  pollMs(linked: boolean): number;
}
