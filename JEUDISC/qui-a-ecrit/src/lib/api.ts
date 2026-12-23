import type { Api } from "./types";
import type { PeerOptions } from "peerjs";
import { DirectApi } from "./directApi";
import { SupabaseApi } from "./supabaseApi";
import { local } from "./storage";

interface Config { supabaseUrl?: string; supabaseKey?: string; demoOnly?: boolean; peer?: PeerOptions }
const cfg: Config = (window as unknown as { QUI_CONFIG?: Config }).QUI_CONFIG ?? {};

export const demoOnly = !!cfg.demoOnly;
export const api: Api = cfg.supabaseUrl && cfg.supabaseKey
  ? new SupabaseApi(cfg.supabaseUrl.trim(), cfg.supabaseKey.trim(), { get: () => local.get("qui.key"), set: (v) => local.set("qui.key", v) })
  : new DirectApi(!demoOnly, cfg.peer);
