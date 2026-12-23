import { local, readJson } from "./storage";
import { GameError } from "./types";

/**
 * Connexion Discord sans serveur : code d'autorisation + PKCE, donc aucune clé secrète.
 * On ne demande que « identify » (pseudo et photo). Le jeton sert une seule fois et n'est jamais enregistré.
 */
export interface DiscordUser { id: string; name: string; avatar: string }
interface Pending { state: string; verifier: string; back: string; at: number; mode: "code" | "token" }

const cfg = (window as unknown as { QUI_CONFIG?: { discordClientId?: string } }).QUI_CONFIG ?? {};
const clientId = String(cfg.discordClientId ?? "").trim();
export const discordReady = /^\d{15,22}$/.test(clientId);
export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, "");

export const account = {
  get: () => readJson<DiscordUser | null>(local, "qui.discord", null),
  clear: () => local.del("qui.discord"),
};
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const rand = () => b64(crypto.getRandomValues(new Uint8Array(32)));

async function go(mode: Pending["mode"], back: string, silent = false) {
  const p: Pending = { state: rand(), verifier: rand(), back, at: Date.now(), mode };
  // Mémoire locale et non de l'onglet : sur téléphone, l'appli Discord peut revenir dans un nouvel onglet.
  local.set("qui.oauth", JSON.stringify(p));
  const q = new URLSearchParams({ client_id: clientId, response_type: mode, redirect_uri: redirectUri(), scope: "identify", state: p.state });
  if (mode === "code") { q.set("code_challenge", b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(p.verifier))))); q.set("code_challenge_method", "S256"); }
  if (silent) q.set("prompt", "none");
  location.assign("https://discord.com/oauth2/authorize?" + q);
}
export const login = () => go("code", location.hash.slice(1));

function photo(u: { id: string; avatar: string | null }): string {
  if (u.avatar) return `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128`;
  return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(u.id) >> 22n) % 6n)}.png`;
}
async function whoami(token: string): Promise<DiscordUser> {
  const r = await fetch("https://discord.com/api/users/@me", { headers: { Authorization: `Bearer ${token}` } }); if (!r.ok) throw new Error("users/@me " + r.status);
  const u = await r.json(); const d = { id: String(u.id), name: String(u.global_name || u.username), avatar: photo(u) };
  local.set("qui.discord", JSON.stringify(d)); return d;
}

/** À appeler au chargement. Renvoie l'ancre à rouvrir, ou null si on ne revient pas de Discord. */
export async function finishLogin(): Promise<{ back: string; user: DiscordUser | null } | null> {
  const query = new URLSearchParams(location.search), frag = new URLSearchParams(location.hash.slice(1));
  const got = query.get("state") ? query : frag.get("state") ? frag : null; if (!got) return null;
  // Le code et le jeton quittent l'adresse tout de suite.
  history.replaceState(null, "", redirectUri());
  const p = readJson<Pending | null>(local, "qui.oauth", null); local.del("qui.oauth");
  if (!p || p.state !== got.get("state") || Date.now() - p.at > 15 * 60e3) return { back: "", user: null };
  if (got.get("error")) return { back: p.back, user: null };
  try {
    if (p.mode === "token") return { back: p.back, user: await whoami(got.get("access_token") ?? "") };
    let token = "";
    try {
      const r = await fetch("https://discord.com/api/oauth2/token", { method: "POST", body: new URLSearchParams({ client_id: clientId, grant_type: "authorization_code", code: got.get("code") ?? "", redirect_uri: redirectUri(), code_verifier: p.verifier }) });
      if (r.ok) token = (await r.json()).access_token;
    } catch { /* échange refusé au navigateur : voir ci-dessous */ }
    // Secours : l'autorisation vient d'être donnée, Discord renvoie donc le jeton sans rien redemander.
    if (!token) { await go("token", p.back, true); return new Promise(() => {}); }
    return { back: p.back, user: await whoami(token) };
  } catch { throw Object.assign(new GameError("Discord n'a pas répondu. Tu peux jouer avec un pseudo, ou réessayer."), { back: p.back }); }
}
