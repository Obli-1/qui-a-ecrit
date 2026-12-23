import { useEffect, useMemo, useState } from "react";
import { api, demoOnly } from "../lib/api";
import { randomSeed } from "../lib/alias";
import { demoPackWithClips } from "../lib/demo";
import { account, discordReady, login, type DiscordUser } from "../lib/discord";
import { me, recents, type Session } from "../lib/session";
import { play } from "../lib/sound";
import { DEFAULT_SETTINGS } from "../lib/types";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/icons";
import { toast, toastError } from "../ui/kit";

export function Home({ code: initial, user, setUser, onEnter, onHost }: { code: string; user: DiscordUser | null; setUser: (u: DiscordUser | null) => void; onEnter: (s: Session) => void; onHost: () => void }) {
  const [name, setName] = useState(me.name() || user?.name.slice(0, 18) || ""); const [code, setCode] = useState(initial); const [seed, setSeed] = useState(() => me.seed() || randomSeed());
  const [spec, setSpec] = useState(false); const [busy, setBusy] = useState<"" | "join" | "demo">("");
  const past = useMemo(() => recents()[0] ?? null, []);
  useEffect(() => { me.setSeed(seed); }, [seed]); useEffect(() => { if (initial) setCode(initial); }, [initial]);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { toast("Choisis d'abord un pseudo.", true); document.getElementById("pseudo")?.focus(); return; }
    if (code.length !== 6) { toast("Le code fait 6 caractères.", true); document.getElementById("code")?.focus(); return; }
    me.setName(name.trim()); setBusy("join");
    try { const j = await api.join(code, name, seed, spec, user?.avatar); play("join"); onEnter({ game: j.game, host: false, token: j.token, nickname: name.trim(), at: Date.now() }); }
    catch (x) { toastError(x); } finally { setBusy(""); }
  }
  async function demo() {
    setBusy("demo");
    try {
      await api.ensureKey(); const packs = await api.packs(); const old = packs.find((p) => p.is_demo && p.messages >= 20)?.id; const pack = old ?? (await api.importPack(await demoPackWithClips(), true));
      // Première démo : la vidéo et le GIF passent dans les premières manches.
      const g = await api.createGame(pack, { ...DEFAULT_SETTINGS, rounds: 5, random: !!old }); for (let i = 0; i < 4; i++) await api.host(g.id, "bot");
      const nick = name.trim() || "Toi"; const j = await api.join(g.code, nick, seed, false, user?.avatar); play("join");
      onEnter({ game: g, host: true, token: j.token, nickname: nick, at: Date.now() });
    } catch (x) { toastError(x); } finally { setBusy(""); }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 pt-20 pb-10">
      <h1 className="title text-[clamp(2.4rem,11vw,3.2rem)]">Qui a écrit cette merde&nbsp;??</h1>
      <p className="mt-3 text-lg text-mist">Un message Discord anonymisé. Vote pour trouver qui l'a écrit.</p>
      {past && (
        <button className="mt-6 flex w-full items-center gap-3 rounded-xl bg-panel p-3 text-left hover:bg-raise" onClick={() => onEnter(past)}>
          <Icon n="history" className="shrink-0 text-gold" /><span className="min-w-0"><b className="block">Reprendre la partie {past.game.code}</b><span className="text-mist">{past.host ? "Tu en es l'animateur" : `En tant que ${past.nickname}`}</span></span>
        </button>
      )}
      <form onSubmit={join} className="mt-6 space-y-4">
        {discordReady && (user
          ? <p className="flex min-h-11 flex-wrap items-center justify-between gap-x-3"><span>Connecté avec Discord : <b>{user.name}</b></span><button type="button" className="link" onClick={() => { account.clear(); setUser(null); }}>Se déconnecter</button></p>
          : <button type="button" className="btn btn-dark w-full" disabled={!!busy} onClick={() => { if (name.trim()) me.setName(name.trim()); login().catch(toastError); }}>Se connecter avec Discord</button>)}
        <div>
          <label htmlFor="pseudo" className="mb-1.5 block font-semibold">Ton pseudo</label>
          <div className="flex items-center gap-3">
            {user ? <Avatar seed={seed} src={user.avatar} size={48} /> : <button type="button" className="shrink-0 rounded-full" onClick={() => { setSeed(randomSeed()); play("pop"); }} aria-label="Changer de photo" title="Changer de photo"><Avatar seed={seed} size={48} className="block" /></button>}
            <input id="pseudo" className="field" maxLength={18} autoComplete="nickname" placeholder="Ex. Hugo" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor="code" className="mb-1.5 block font-semibold">Code de la partie</label>
          <input id="code" className="field text-center !text-xl font-bold tracking-[.2em] uppercase" maxLength={6} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABC234"
            value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" className="size-5 accent-volt" checked={spec} onChange={(e) => setSpec(e.target.checked)} />Regarder sans jouer</label>
        <button className="btn w-full" disabled={!!busy}>{busy === "join" ? "Connexion…" : "Rejoindre la partie"}</button>
      </form>
      <button className="btn btn-gold mt-3 w-full" disabled={!!busy} onClick={() => { if (name.trim()) me.setName(name.trim()); onHost(); }}>Créer une partie</button>
      <button className="link mt-2 justify-center" disabled={!!busy} onClick={demo}>{busy === "demo" ? "Préparation…" : "Essayer la démo contre des bots"}</button>
      {demoOnly && <p className="text-center text-sm text-mist">Aperçu sur un seul appareil. À plusieurs, ça se joue sur ton site.</p>}
    </main>
  );
}
