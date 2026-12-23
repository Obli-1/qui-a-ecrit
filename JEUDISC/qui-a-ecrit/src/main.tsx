import "./fonts.css";
import "./index.css";
import { MotionConfig } from "motion/react";
import { StrictMode, useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { account, discordReady, finishLogin, type DiscordUser } from "./lib/discord";
import { current, me, recents, type Session } from "./lib/session";
import { onSound, setSound, soundOn } from "./lib/sound";
import { Admin } from "./screens/Admin";
import { Game } from "./screens/Game";
import { Home } from "./screens/Home";
import { PackEditor } from "./screens/PackEditor";
import { Icon, Logo } from "./ui/icons";
import { ConfirmHost, Toasts, toast, toastError } from "./ui/kit";

let fresh: DiscordUser | null = null, trouble: unknown = null;
const hash = () => location.hash.slice(1);
/** Les liens d'invitation et le bouton retour du navigateur passent par l'ancre de l'adresse. */
function useHash(): [string, (h: string, replace?: boolean) => void] {
  const [h, set] = useState(hash);
  useEffect(() => { const f = () => set(hash()); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const go = useCallback((n: string, replace = false) => { try { history[replace ? "replaceState" : "pushState"](null, "", n ? "#" + n : location.pathname + location.search); } catch { location.hash = n; } set(n); window.scrollTo(0, 0); }, []);
  return [h, go];
}

function App() {
  const [h, go] = useHash(); const [session, setS] = useState<Session | null>(current.get); const [bar, setBar] = useState<ReactNode>(null);
  const sound = useSyncExternalStore(onSound, soundOn); const [user, setUser] = useState<DiscordUser | null>(() => discordReady ? account.get() : null);
  useEffect(() => { if (fresh) { toast(`Salut ${fresh.name} !`); fresh = null; } else if (trouble) { toastError(trouble); trouble = null; } }, []);
  const enter = (s: Session) => { current.set(s); setS(s); go("partie"); };
  const quit = useCallback(() => { current.set(null); setS(null); go("", true); }, [go]);
  const host = async (g: { id: string; code: string }) => { const r = recents().find((x) => x.game.id === g.id && x.host); enter({ game: g, host: true, token: r?.token ?? null, nickname: r?.nickname ?? null, at: Date.now() }); };
  const code = /^rejoindre-([a-z0-9]{6})$/i.exec(h)?.[1]?.toUpperCase() ?? ""; const pack = /^selection-([0-9a-f-]{36})$/.exec(h)?.[1];
  const inGame = h === "partie" && session;
  useEffect(() => { if (h === "partie" && !session) go("", true); }, [h, session, go]);
  useEffect(() => { document.title = inGame ? `Partie ${session.game.code}` : "Qui a écrit cette merde ??"; }, [inGame, session]);
  return (
    <>
      <header className="absolute inset-x-0 top-0 z-30 flex h-16 items-center justify-between gap-2 px-4">
        {inGame ? <span className="flex items-center gap-2.5"><Logo size={36} /><b className="hidden tracking-wider sm:block">{session.game.code}</b></span> : <a href="#" onClick={(e) => { e.preventDefault(); go(""); }} className="flex min-h-11 items-center gap-2.5 rounded-xl" aria-label="Accueil"><Logo size={42} /></a>}
        <div className="flex items-center">{inGame && bar}<button className="icon-btn" onClick={() => setSound(!sound)} aria-pressed={sound} aria-label={sound ? "Couper les sons" : "Activer les sons"} title={sound ? "Couper les sons" : "Activer les sons"}><Icon n={sound ? "sound" : "mute"} /></button></div>
      </header>
      {inGame ? <Game key={session.game.id} session={session} setSession={setS} quit={quit} bar={setBar} />
        : h === "animateur" ? <Admin openPack={(id) => go(`selection-${id}`)} resume={host} home={() => go("")} />
        : pack ? <PackEditor key={pack} id={pack} back={() => go("animateur")} onGame={(g) => enter({ game: g, host: true, token: null, nickname: null, at: Date.now() })} />
        : <Home code={code} user={user} setUser={setUser} onEnter={enter} onHost={() => go("animateur")} />}
      <Toasts /><ConfirmHost />
    </>
  );
}
// Retour de Discord : on finit la connexion avant d'afficher la page, puis on rouvre l'invitation.
if (discordReady) try {
  const r = await finishLogin();
  if (r) { if (r.back) history.replaceState(null, "", "#" + r.back); if (r.user) { fresh = r.user; me.setName(r.user.name.slice(0, 18)); } }
} catch (e) { trouble = e; const b = (e as { back?: string }).back; if (b) history.replaceState(null, "", "#" + b); }
createRoot(document.getElementById("root")!).render(<StrictMode><MotionConfig reducedMotion="user"><App /></MotionConfig></StrictMode>);
