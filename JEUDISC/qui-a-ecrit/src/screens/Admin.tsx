import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { demoPackWithClips } from "../lib/demo";
import type { GameSummary, PackFile, PackSummary } from "../lib/types";
import { GameError } from "../lib/types";
import { Icon } from "../ui/icons";
import { confirmBox, copyText, toast, toastError } from "../ui/kit";

const STATUS = { lobby: "Dans le lobby", voting: "En cours", reveal: "En cours", finished: "Terminée" } as const;
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;

export function Admin({ openPack, resume, home }: { openPack: (id: string) => void; resume: (g: { id: string; code: string }) => void; home: () => void }) {
  const [packs, setPacks] = useState<PackSummary[] | null>(null); const [games, setGames] = useState<GameSummary[]>([]);
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [key, setKey] = useState(""); const file = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    try { await api.ensureKey(); const [p, g] = [await api.packs(), await api.games()]; setPacks(p); setGames(g); setErr(null); }
    catch (e) { setErr(e instanceof GameError ? e.message : "Impossible d'ouvrir l'espace animateur."); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const act = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); await load(); } catch (e) { toastError(e); } finally { setBusy(false); } };

  if (err) return <main className="mx-auto max-w-lg px-5 pt-28 text-center"><h1 className="title text-4xl">Espace animateur fermé</h1><p className="mt-3 text-mist">{err}</p><div className="mt-6 flex justify-center gap-3"><button className="btn" onClick={load}>Réessayer</button><button className="btn btn-dark" onClick={home}>Retour à l'accueil</button></div></main>;
  return (
    <main className="mx-auto max-w-3xl px-5 pt-20 pb-16">
      <h1 className="title text-4xl">Tes sélections</h1>
      <p className="mt-2 max-w-[60ch] text-mist">Une sélection, c'est une liste de suspects et leurs messages. Tu la prépares une fois et tu la rejoues quand tu veux.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button className="btn btn-gold" disabled={busy} onClick={() => act(async () => openPack(await api.savePack(null, "Nouvelle sélection")))}><Icon n="plus" />Nouvelle sélection</button>
        <button className="btn btn-dark" disabled={busy} onClick={() => act(async () => openPack(await api.importPack(await demoPackWithClips(), true)))}>Charger la démo</button>
        <button className="btn btn-dark" disabled={busy} onClick={() => file.current?.click()}><Icon n="upload" />Importer un fichier</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void act(async () => {
          let d: PackFile; try { d = JSON.parse(await f.text()); } catch { throw new GameError("Ce fichier n'est pas une sélection exportée."); }
          if (d?.format !== "qui-a-ecrit" || !Array.isArray(d.authors) || !Array.isArray(d.messages)) throw new GameError("Ce fichier n'est pas une sélection exportée.");
          await api.importPack(d); toast("Sélection importée");
        }); }} />
      </div>

      {packs === null ? <p className="mt-10 text-mist">Chargement…</p> : packs.length === 0 ? (
        <p className="mt-10 max-w-[55ch] text-mist">Aucune sélection pour l'instant. Crée la première avec les messages de tes amis, ou charge la démo pour voir comment ça marche.</p>
      ) : (
        <ul className="mt-8 divide-y divide-line border-y border-line">{packs.map((p) => (
          <li key={p.id} className="flex items-center gap-1 py-1.5">
            <button className="min-w-0 flex-1 rounded-lg px-2 py-2 text-left hover:bg-panel" onClick={() => openPack(p.id)}><b className="block text-lg leading-tight break-words">{p.name}</b><span className="text-mist">{plural(p.messages, "message")}, {plural(p.authors, "suspect")}</span></button>
            <button className="icon-btn" title="Dupliquer" aria-label={`Dupliquer ${p.name}`} disabled={busy} onClick={() => act(async () => { const f = await api.exportPack(p.id); await api.importPack({ ...f, name: `${f.name} (copie)`.slice(0, 60) }); toast("Sélection dupliquée"); })}><Icon n="copy" size={20} /></button>
            <button className="icon-btn" title="Supprimer" aria-label={`Supprimer ${p.name}`} disabled={busy} onClick={async () => { if (await confirmBox("Supprimer la sélection ?", `« ${p.name} » et ses ${plural(p.messages, "message")} seront effacés pour de bon.`, "Supprimer")) void act(() => api.deletePack(p.id)); }}><Icon n="trash" size={20} /></button>
          </li>
        ))}</ul>
      )}

      {games.length > 0 && (
        <section className="mt-12"><h2 className="title text-2xl">Parties récentes</h2>
          <ul className="mt-4 divide-y divide-line">{games.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 py-3">
              <b className="w-20 tracking-wider">{g.code}</b>
              <span className="min-w-0 flex-1 basis-48">{g.pack}<span className="block text-mist">{STATUS[g.status]}, {plural(g.players, "joueur")}{g.winner ? `. Gagné par ${g.winner}` : ""}</span></span>
              <button className={`btn btn-sm ${g.status === "finished" ? "btn-dark" : ""}`} onClick={() => resume(g)}>{g.status === "finished" ? "Revoir" : "Reprendre"}</button>
            </li>
          ))}</ul>
        </section>
      )}

      {api.mode === "supabase" ? (
        <details className="mt-12 rounded-2xl bg-panel p-5"><summary className="cursor-pointer font-bold">Ouvrir mon espace sur un autre appareil</summary>
          <p className="mt-3 max-w-[60ch] text-mist">Ta clé animateur donne accès à tes sélections. Garde-la pour toi : elle contient toutes les réponses.</p>
          <div className="mt-4 flex flex-wrap gap-3"><button className="btn btn-sm btn-dark" onClick={async () => copyText(await api.ensureKey(), "Clé copiée")}><Icon n="copy" size={18} />Copier ma clé</button></div>
          <form className="mt-4 flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); void act(async () => { await api.useKey(key); setKey(""); toast("Espace retrouvé"); }); }}><input className="field max-w-md flex-1" aria-label="Clé animateur" placeholder="Coller une clé venant d'un autre appareil" value={key} onChange={(e) => setKey(e.target.value)} /><button className="btn btn-sm" disabled={!key.trim() || busy}>Utiliser cette clé</button></form>
        </details>
      ) : <p className="mt-12 max-w-[65ch] text-sm text-mist">Tes sélections sont enregistrées dans ce navigateur. Exporte-les depuis leur page pour en garder une copie ou les ouvrir sur un autre appareil.</p>}
    </main>
  );
}
