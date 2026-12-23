import { Peer, type DataConnection, type PeerOptions } from "peerjs";
import { Engine, type EngineData } from "./engine";
import { engineStore, kvGet } from "./storage";
import { pull, type Chunk } from "./media";
import { GameError, type Api, type Creds, type GameRef, type GameState, type HistoryRound, type Joined, type MessageInput, type PackFile, type Settings } from "./types";

/**
 * Mode direct : l'onglet de l'animateur est le serveur, les téléphones s'y connectent en WebRTC.
 * Le service public de PeerJS ne sert qu'à mettre les appareils en relation.
 */
const PREFIX = "qui-a-ecrit-";
type Req = { id: number; m: string; a: unknown[] };
type Res = { id: number; ok?: unknown; err?: string; hint?: string } | { ev: "change" };
const NET = () => new GameError("Liaison avec l'animateur perdue. Reconnexion en cours…", "NETWORK");
const STEP = 128 * 1024; // petit, pour que les votes passent entre deux morceaux de vidéo
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Côté animateur : répond aux joueurs, uniquement pour les actions de joueur. */
class PeerHost {
  private peer: Peer | null = null;
  private conns = new Set<DataConnection>();
  private dead = false;
  ok = false;
  links = new Set<(ok: boolean) => void>();
  constructor(private code: string, private gameId: () => string, private engine: Engine, private opts: PeerOptions) {}

  /** « ok » : joignable. « taken » : code déjà utilisé ailleurs. « off » : pas de réseau. */
  open(): Promise<"ok" | "taken" | "off"> {
    return new Promise((res) => {
      const p = (this.peer = new Peer(PREFIX + this.code, this.opts));
      const t = setTimeout(() => res("off"), 9000);
      p.on("open", () => { clearTimeout(t); this.set(true); res("ok"); });
      p.on("connection", (c) => this.accept(c));
      p.on("disconnected", () => { this.set(false); if (!this.dead) setTimeout(() => { if (!this.dead && !p.destroyed) p.reconnect(); }, 1500); });
      p.on("error", (e) => {
        clearTimeout(t);
        if (e.type === "unavailable-id") { this.set(false); p.destroy(); res("taken"); }
        else if (p.destroyed || ["network", "server-error", "socket-error", "browser-incompatible"].includes(e.type)) { this.set(false); res("off"); }
      });
    });
  }
  /** Après un rechargement de page : le code peut rester réservé quelques secondes. */
  async keepOpen() {
    while (!this.dead) { if ((await this.open()) === "ok") return; this.peer?.destroy(); await sleep(3000); }
  }
  private set(ok: boolean) { this.ok = ok; this.links.forEach((f) => f(ok)); }
  private accept(c: DataConnection) {
    c.on("open", () => this.conns.add(c));
    c.on("close", () => this.conns.delete(c));
    c.on("error", () => this.conns.delete(c));
    c.on("data", async (d) => {
      const { id, m, a } = d as Req; if (typeof id !== "number" || !Array.isArray(a)) return;
      try { void c.send({ id, ok: (await this.run(m, a.map(String), a)) ?? null }); }
      catch (e) { void c.send({ id, err: e instanceof GameError ? e.message : "Action impossible.", hint: e instanceof GameError ? e.hint : "BAD_INPUT" }); }
    });
  }
  private run(m: string, s: string[], raw: unknown[]): unknown {
    const E = this.engine, g = this.gameId();
    // La clé animateur n'est jamais acceptée à distance : seul le jeton joueur compte ici.
    if (m === "join") return E.join(this.code, s[0], Number(raw[1]), raw[2] === true, raw[3] ? s[3] : null);
    const token = s[0];
    if (m === "state") return E.state(g, { token });
    if (m === "vote") return E.vote(g, token, s[1], s[2]);
    if (m === "replay") return E.replay(g, token);
    if (m === "leave") return E.leave(g, token);
    if (m === "chunk") return E.roundMedia(g, { token }, s[1]).then(async (b): Promise<Chunk | null> => {
      const n = Math.max(0, Math.floor(Number(raw[2]) || 0)); return b && { type: b.type, size: b.size, data: await b.slice(n * STEP, (n + 1) * STEP).arrayBuffer() };
    });
    if (m === "avatars") return E.avatars(g, { token });
    if (m === "history") return E.history(g, { token });
    throw new GameError("Action inconnue.", "BAD_INPUT");
  }
  changed() { this.conns.forEach((c) => { if (c.open) void c.send({ ev: "change" }); }); }
  close() { this.dead = true; this.peer?.destroy(); }
}

/** Côté joueur : une liaison par code de partie, rétablie toute seule. */
class PeerGuest {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private opening: Promise<DataConnection> | null = null;
  private wait = new Map<number, { ok: (v: unknown) => void; no: (e: Error) => void }>();
  private n = 0;
  changes = new Set<() => void>();
  links = new Set<(ok: boolean) => void>();
  constructor(private code: string, private opts: PeerOptions) {}

  private link(ok: boolean) { this.links.forEach((f) => f(ok)); }
  private drop() {
    this.conn = null; this.opening = null; this.peer?.destroy(); this.peer = null;
    this.wait.forEach((w) => w.no(NET())); this.wait.clear(); this.link(false);
  }
  private connect(): Promise<DataConnection> {
    if (this.conn?.open) return Promise.resolve(this.conn);
    return (this.opening ??= new Promise<DataConnection>((res, rej) => {
      const no = (e: GameError) => { clearTimeout(t); this.drop(); rej(e); };
      const t = setTimeout(() => no(NET()), 12_000);
      const p = (this.peer = new Peer(this.opts));
      p.on("error", (e) => {
        if (e.type === "peer-unavailable") no(new GameError("Aucune partie ouverte avec ce code. Vérifie que l'animateur a bien gardé son écran ouvert.", "HOST_AWAY"));
        else if (!this.conn?.open) no(new GameError("Connexion impossible. Vérifie ton réseau et réessaie.", "NETWORK"));
      });
      p.on("open", () => {
        const c = p.connect(PREFIX + this.code, { reliable: true });
        c.on("open", () => { clearTimeout(t); this.conn = c; this.opening = null; this.link(true); res(c); });
        c.on("close", () => { if (this.conn === c) this.drop(); });
        c.on("data", (d) => {
          const m = d as Res;
          if ("ev" in m) return this.changes.forEach((f) => f());
          const w = this.wait.get(m.id); if (!w) return; this.wait.delete(m.id);
          if (m.err) w.no(new GameError(m.err, m.hint)); else w.ok(m.ok);
        });
      });
    }));
  }
  async call<T>(m: string, ...a: unknown[]): Promise<T> {
    const c = await this.connect(); const id = ++this.n;
    return new Promise<T>((ok, no) => {
      const t = setTimeout(() => { if (this.wait.delete(id)) { no(NET()); if (this.conn === c) this.drop(); } }, 9000);
      this.wait.set(id, { ok: (v) => { clearTimeout(t); ok(v as T); }, no: (e) => { clearTimeout(t); no(e); } });
      void c.send({ id, m, a } satisfies Req);
    });
  }
  close() { this.changes.clear(); this.links.clear(); this.drop(); }
}

export class DirectApi implements Api {
  mode = "direct" as const;
  private eng: Promise<Engine> | null = null;
  private engine: Engine | null = null;
  private hosts = new Map<string, PeerHost>();
  private guests = new Map<string, PeerGuest>();
  private subs = new Map<string, Set<() => void>>();
  constructor(public multiDevice: boolean, private opts: PeerOptions = {}) {}

  /** Un seul onglet tient le rôle de serveur, sinon deux onglets se contrediraient. */
  private async own(): Promise<boolean> {
    if (!navigator.locks) return true;
    for (let i = 0; i < 5; i++) {
      const got = await new Promise<boolean>((res) => {
        try {
          navigator.locks.request("qui-a-ecrit", { ifAvailable: true }, (l) => { res(!!l); return l ? new Promise(() => {}) : undefined; }).catch(() => res(true));
        } catch { res(true); }
      });
      if (got) return true; await sleep(400);
    }
    return false;
  }
  private E(): Promise<Engine> {
    return (this.eng ??= (async () => {
      if (!(await this.own())) { this.eng = null; throw new GameError("L'espace animateur est déjà ouvert dans un autre onglet. Continue là-bas, ou ferme-le.", "OTHER_TAB"); }
      const e = new Engine(await kvGet<EngineData>("data"), engineStore);
      e.d.games.forEach((g) => g.players.forEach((p) => { p.last_seen = Date.now(); }));
      e.onChange((id) => { this.subs.get(id)?.forEach((f) => f()); this.hosts.get(id)?.changed(); });
      setInterval(() => e.tick(), 250);
      return (this.engine = e);
    })());
  }
  private here(g: GameRef) { return !!this.engine?.d.games.some((x) => x.id === g.id); }
  private guest(code: string) {
    const c = code.trim().toUpperCase(); let x = this.guests.get(c);
    if (!x) this.guests.set(c, (x = new PeerGuest(c, this.opts))); return x;
  }

  async ensureKey() { return (await this.E()).d.key; }
  async useKey(_key: string) { throw new GameError("En mode direct, tes sélections restent sur cet appareil. Exporte-les pour les transférer.", "BAD_KEY"); }
  async packs() { return (await this.E()).packs(); }
  async pack(id: string) { return (await this.E()).pack(id); }
  async savePack(id: string | null, name: string) { return (await this.E()).savePack(id, name); }
  async deletePack(id: string) { (await this.E()).deletePack(id); }
  async importPack(f: PackFile, demo?: boolean) { return (await this.E()).importPack(f, demo); }
  async exportPack(id: string) { return (await this.E()).exportPack(id); }
  async saveAuthor(p: string, a: { id?: string; name: string; avatar: string | null }) { return (await this.E()).saveAuthor(p, a); }
  async deleteAuthor(id: string) { (await this.E()).deleteAuthor(id); }
  async saveMessage(p: string, m: MessageInput) { return (await this.E()).saveMessage(p, m); }
  async deleteMessage(id: string) { (await this.E()).deleteMessage(id); }
  async reorder(p: string, ids: string[]) { (await this.E()).reorder(p, ids); }
  async messageMedia(id: string) { return (await this.E()).messageMedia(id); }
  async games() { return (await this.E()).games(); }
  async createGame(packId: string, s: Settings) {
    const e = await this.E(); let code = e.newCode(); let id = "";
    if (this.multiDevice) for (let i = 0; i < 4; i++) {
      const h = new PeerHost(code, () => id, e, this.opts); const r = await h.open();
      if (r === "ok") { const g = e.createGame(packId, s, code); id = g.id; this.hosts.set(id, h); return g; }
      h.close(); if (r === "off") break; code = e.newCode();
    }
    return e.createGame(packId, s, code);
  }
  async updateGame(g: string, p: string, s: Settings) { (await this.E()).updateGame(g, p, s); }
  async host(g: string, a: "start" | "next" | "reveal" | "end" | "restart" | "bot") { (await this.E()).host(g, a); }
  async kick(g: string, p: string) { (await this.E()).kick(g, p); }

  async join(code: string, nick: string, seed: number, spec: boolean, avatar: string | null = null): Promise<Joined> {
    const c = code.trim().toUpperCase();
    if (this.engine?.d.games.some((g) => g.code === c && g.status !== "finished")) return this.engine.join(c, nick, seed, spec, avatar);
    if (!this.multiDevice) throw new GameError("Dans cette démo, seules les parties créées sur cet appareil existent.", "GAME_NOT_FOUND");
    return this.guest(c).call<Joined>("join", nick, seed, spec, avatar);
  }
  private async at<T>(g: GameRef, c: Creds, here: (e: Engine) => T | Promise<T>, m: string, ...a: unknown[]): Promise<T> {
    if (c.key) return here(await this.E());
    if (this.here(g)) return here(this.engine!);
    return this.guest(g.code).call<T>(m, c.token, ...a);
  }
  state(g: GameRef, c: Creds) { return this.at<GameState>(g, c, (e) => e.state(g.id, c), "state"); }
  vote(g: GameRef, t: string, r: string, a: string) { return this.at<void>(g, { token: t }, (e) => e.vote(g.id, t, r, a), "vote", r, a); }
  replay(g: GameRef, t: string) { return this.at<void>(g, { token: t }, (e) => e.replay(g.id, t), "replay"); }
  leave(g: GameRef, t: string) { return this.at<void>(g, { token: t }, (e) => e.leave(g.id, t), "leave"); }
  async roundMedia(g: GameRef, c: Creds, r: string, onProgress?: (f: number) => void): Promise<Blob | null> {
    if (c.key || this.here(g)) return (await this.E()).roundMedia(g.id, c, r);
    return pull((n) => this.guest(g.code).call<Chunk | null>("chunk", c.token, r, n), STEP, onProgress);
  }
  avatars(g: GameRef, c: Creds) { return this.at<Record<string, string>>(g, c, (e) => e.avatars(g.id, c), "avatars"); }
  history(g: GameRef, c: Creds) { return this.at<HistoryRound[]>(g, c, (e) => e.history(g.id, c), "history"); }

  subscribe(g: GameRef, onChange: () => void, onLink: (ok: boolean) => void) {
    if (this.here(g)) {
      let s = this.subs.get(g.id); if (!s) this.subs.set(g.id, (s = new Set())); s.add(onChange);
      if (!this.multiDevice) { onLink(true); return () => { s.delete(onChange); }; }
      let h = this.hosts.get(g.id);
      if (!h) { this.hosts.set(g.id, (h = new PeerHost(g.code, () => g.id, this.engine!, this.opts))); void h.keepOpen(); }
      h.links.add(onLink); onLink(h.ok);
      return () => { s.delete(onChange); h.links.delete(onLink); };
    }
    const p = this.guest(g.code); p.changes.add(onChange); p.links.add(onLink);
    return () => { p.changes.delete(onChange); p.links.delete(onLink); if (!p.changes.size) { p.close(); this.guests.delete(g.code); } };
  }
  pollMs() { return 2500; }
}
