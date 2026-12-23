import { AnimatePresence, Reorder, useDragControls } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { avatarFrom } from "../lib/image";
import { local, readJson } from "../lib/storage";
import { DEFAULT_SETTINGS, type Author, type GameRef, type Message, type Pack, type Settings } from "../lib/types";
import { Avatar, hash } from "../ui/Avatar";
import { DiscordCard } from "../ui/DiscordCard";
import { Icon } from "../ui/icons";
import { Modal, Switch, confirmBox, copyText, toast, toastError } from "../ui/kit";
import { MessageEditor } from "./MessageEditor";
import { SettingsForm } from "./SettingsForm";

export function PackEditor({ id, back, onGame }: { id: string; back: () => void; onGame: (g: GameRef) => void }) {
  const [pack, setPack] = useState<Pack | null>(null); const [name, setName] = useState(""); const [discreet, setDiscreet] = useState(false);
  const [msg, setMsg] = useState<{ edit: Message | null; files: File[] } | null>(null); const [author, setAuthor] = useState<Author | "new" | null>(null); const [show, setShow] = useState<Message | null>(null);
  const [s, setS] = useState<Settings>(() => readJson(local, "qui.settings", DEFAULT_SETTINGS)); const [busy, setBusy] = useState(false); const [over, setOver] = useState(false);
  const load = useCallback(async () => { const p = await api.pack(id); setPack(p); return p; }, [id]);
  useEffect(() => { let on = true; api.ensureKey().then(load).then((p) => { if (on) setName(p.name); }).catch((e) => { toastError(e); back(); }); return () => { on = false; }; }, [load]); // eslint-disable-line
  useEffect(() => { local.set("qui.settings", JSON.stringify(s)); }, [s]);
  if (!pack) return <main className="px-5 pt-28 text-center text-mist">Chargement…</main>;

  const playable = pack.messages.filter((m) => m.author_id).length; const ready = playable > 0 && pack.authors.length > 1;
  const who = (m: Message) => pack.authors.find((a) => a.id === m.author_id);
  const move = (ids: string[]) => { setPack({ ...pack, messages: ids.map((i) => pack.messages.find((m) => m.id === i)!) }); api.reorder(pack.id, ids).catch(toastError); };
  const launch = async () => { setBusy(true); try { onGame(await api.createGame(pack.id, { ...s, rounds: Math.min(s.rounds, playable) })); } catch (e) { toastError(e); } finally { setBusy(false); } };
  async function download() {
    const f = await api.exportPack(id); const text = JSON.stringify(f); const file = `${pack!.name.normalize("NFD").replace(/[^\w ]/g, "").trim().replace(/ +/g, "-") || "selection"}.json`;
    if ("claude" in window) { void copyText(text, "Sélection copiée : colle-la dans un fichier .json"); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast("Fichier exporté. Il contient les réponses, ne le partage pas.");
  }

  return (
    <main className="mx-auto max-w-6xl px-5 pt-20 pb-28 lg:pb-16" onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }} onDragLeave={(e) => { if (e.target === e.currentTarget) setOver(false); }}
      onDrop={(e) => { if (e.defaultPrevented) return; e.preventDefault(); setOver(false); if (!msg) setMsg({ edit: null, files: [...e.dataTransfer.files] }); }}>
      <button className="link gap-1" onClick={back}><Icon n="back" size={18} />Toutes les sélections</button>
      <input aria-label="Nom de la sélection" className="title mt-1 w-full rounded-lg bg-transparent text-[clamp(1.5rem,6vw,2.25rem)]" maxLength={60} value={name} onChange={(e) => setName(e.target.value)}
        onBlur={() => { if (!name.trim()) setName(pack.name); else if (name.trim() !== pack.name) api.savePack(id, name).then(load).then(() => toast("Nom enregistré")).catch(toastError); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-10">
          <section>
            <h2 className="title text-2xl">Suspects</h2>
            <p className="text-mist">Les personnes parmi lesquelles les joueurs devront choisir.</p>
            <ul className="mt-4 flex flex-wrap gap-2.5">
              {pack.authors.map((a) => <li key={a.id}><button className="flex min-h-12 items-center gap-2.5 rounded-full bg-panel py-1.5 pr-4 pl-2 font-semibold hover:bg-raise" onClick={() => setAuthor(a)} aria-label={`Modifier ${a.name}`}><Avatar seed={hash(a.name)} src={a.avatar} size={36} />{a.name}<Icon n="edit" size={16} className="text-mist" /></button></li>)}
              <li><button className="flex min-h-12 items-center gap-2 rounded-full border-2 border-dashed border-line px-4 font-semibold hover:border-volt" onClick={() => setAuthor("new")}><Icon n="plus" size={18} />Ajouter un suspect</button></li>
            </ul>
          </section>
          <section>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div><h2 className="title text-2xl">Messages</h2><p className="text-mist">{s.random ? "Ils sortiront dans un ordre aléatoire." : "Ils sortiront dans cet ordre. Fais-les glisser pour le changer."}</p></div>
              <button className="btn" onClick={() => setMsg({ edit: null, files: [] })}><Icon n="plus" />Ajouter un message</button>
            </div>
            {pack.messages.length > 0 && <div className="mt-3 max-w-xs"><Switch label="Cacher les auteurs à l'écran" on={discreet} set={setDiscreet} /></div>}
            {pack.messages.length === 0 ? (
              <button onClick={() => setMsg({ edit: null, files: [] })} className={`mt-4 w-full rounded-2xl border-2 border-dashed p-8 text-center ${over ? "border-gold bg-raise" : "border-line hover:border-volt"}`}><Icon n="image" size={40} className="mx-auto text-gold" /><b className="mt-3 block text-lg">Dépose ici une capture Discord, un GIF ou une vidéo</b><span className="text-mist">Sur une capture, le pseudo, la photo et la date sont remplacés tout seuls.</span></button>
            ) : (
              <Reorder.Group axis="y" values={pack.messages.map((m) => m.id)} onReorder={(ids) => setPack({ ...pack, messages: (ids as string[]).map((i) => pack.messages.find((m) => m.id === i)!) })} className={`mt-3 space-y-2 rounded-2xl ${over ? "outline-3 outline-gold" : ""}`}>
                {pack.messages.map((m, i) => <Row key={m.id} m={m} author={who(m)} discreet={discreet} drop={() => move(pack.messages.map((x) => x.id))}
                  up={i > 0 ? () => { const ids = pack.messages.map((x) => x.id); [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; move(ids); } : undefined}
                  down={i < pack.messages.length - 1 ? () => { const ids = pack.messages.map((x) => x.id); [ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]; move(ids); } : undefined}
                  edit={() => setMsg({ edit: m, files: [] })} preview={() => setShow(m)}
                  del={async () => { if (await confirmBox("Supprimer ce message ?", m.content.slice(0, 120) || "Son image ou sa vidéo sera effacée.", "Supprimer")) api.deleteMessage(m.id).then(load).catch(toastError); }} />)}
              </Reorder.Group>
            )}
          </section>
        </div>
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <div className="rounded-2xl bg-panel p-5"><h2 className="title mb-3 text-xl">La partie</h2>
            <SettingsForm s={s} set={setS} playable={playable} authors={pack.authors.length} />
            <button className="btn btn-gold mt-5 hidden w-full lg:inline-flex" disabled={!ready || busy} onClick={launch}>{busy ? "Ouverture du lobby…" : "Ouvrir le lobby"}</button>
            {!ready && <p className="mt-3 text-sm text-mist">{pack.authors.length < 2 ? "Ajoute au moins deux suspects." : "Ajoute au moins un message avec son auteur."}</p>}
          </div>
          <button className="link mt-3 gap-2" onClick={() => download().catch(toastError)}><Icon n="download" size={18} />Exporter cette sélection</button>
        </aside>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-night p-3 lg:hidden"><button className="btn btn-gold w-full" disabled={!ready || busy} onClick={launch}>{busy ? "Ouverture du lobby…" : "Ouvrir le lobby"}</button></div>

      <AnimatePresence>
        {msg && <MessageEditor key="m" pack={pack} edit={msg.edit} files={msg.files} onClose={() => setMsg(null)} onSaved={async () => { await load(); }} />}
        {author && <AuthorEditor key="a" pack={pack} author={author === "new" ? null : author} onClose={() => setAuthor(null)} onSaved={async () => { await load(); }} />}
        {show && <Modal key="p" title="Vu par les joueurs" onClose={() => setShow(null)}><Preview m={show} /></Modal>}
      </AnimatePresence>
    </main>
  );
}

function Preview({ m }: { m: Message }) {
  const [url, set] = useState<string | null>(null);
  useEffect(() => { if (!m.media) return; let u = "", on = true; api.messageMedia(m.id).then((b) => { if (b && on) set((u = URL.createObjectURL(b))); }).catch(toastError); return () => { on = false; if (u) URL.revokeObjectURL(u); }; }, [m]);
  return <DiscordCard alias={m.alias} seed={m.seed} content={m.content} media={m.media && { kind: m.media, url, progress: 0, duration: m.duration }} play big />;
}

function Row({ m, author, discreet, up, down, edit, del, preview, drop }: { m: Message; author?: Author; discreet: boolean; up?: () => void; down?: () => void; edit: () => void; del: () => void; preview: () => void; drop: () => void }) {
  const c = useDragControls();
  return (
    <Reorder.Item value={m.id} dragListener={false} dragControls={c} onDragEnd={drop} className="flex items-stretch gap-1 rounded-2xl bg-panel p-2 sm:gap-2">
      <span className="hidden cursor-grab touch-none items-center px-1 text-mist active:cursor-grabbing sm:flex" onPointerDown={(e) => c.start(e)} aria-hidden><Icon n="grip" /></span>
      <span className="flex flex-col justify-center"><button className="icon-btn !h-9 !w-9" disabled={!up} onClick={up} aria-label="Monter"><Icon n="up" size={18} /></button><button className="icon-btn !h-9 !w-9" disabled={!down} onClick={down} aria-label="Descendre"><Icon n="down" size={18} /></button></span>
      <button className="min-w-0 flex-1 rounded-xl px-2 py-1 text-left hover:bg-raise" onClick={edit} aria-label="Modifier le message">
        <span className="line-clamp-2 break-words whitespace-pre-line">{m.content || (m.media === "video" ? "Vidéo seule" : "Image seule")}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-mist"><Avatar seed={m.seed} size={20} />{m.alias}
          {author ? discreet ? <span className="h-3 w-20 rounded-[2px] bg-black" role="img" aria-label="auteur caché" /> : <span>en vrai <b className="text-white">{author.name}</b></span> : <b className="text-gold">Auteur à choisir</b>}{m.media && <Icon n={m.media === "video" ? "play" : "image"} size={16} />}</span>
      </button>
      <span className="flex flex-col justify-center sm:flex-row sm:items-center"><button className="icon-btn !h-9 sm:!h-11" onClick={preview} aria-label="Aperçu" title="Aperçu"><Icon n="eye" size={20} /></button><button className="icon-btn !h-9 sm:!h-11" onClick={del} aria-label="Supprimer" title="Supprimer"><Icon n="trash" size={20} /></button></span>
    </Reorder.Item>
  );
}

function AuthorEditor({ pack, author, onClose, onSaved }: { pack: Pack; author: Author | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(author?.name ?? ""); const [pic, setPic] = useState(author?.avatar ?? null); const [busy, setBusy] = useState(false); const f = useRef<HTMLInputElement>(null);
  const n = pack.messages.filter((m) => m.author_id === author?.id).length;
  const save = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); try { await api.saveAuthor(pack.id, { id: author?.id, name, avatar: pic }); await onSaved(); toast(author ? "Suspect modifié" : `${name.trim()} rejoint les suspects`); if (author) onClose(); else { setName(""); setPic(null); document.getElementById("nom-suspect")?.focus(); } } catch (x) { toastError(x); } finally { setBusy(false); } };
  return (
    <Modal title={author ? "Modifier le suspect" : "Ajouter un suspect"} onClose={onClose}>
      <form onSubmit={save}>
        <div className="flex items-center gap-4"><Avatar seed={hash(name.trim() || "?")} src={pic} size={84} />
          <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-sm btn-dark" onClick={() => f.current?.click()}>{pic ? "Changer la photo" : "Ajouter une photo"}</button>{pic && <button type="button" className="btn btn-sm btn-dark" onClick={() => setPic(null)}>Retirer</button>}</div>
          <input ref={f} type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) avatarFrom(x).then(setPic).catch(toastError); }} /></div>
        <label className="mt-4 block"><span className="mb-1.5 block font-semibold">Nom ou pseudo</span><input id="nom-suspect" className="field" maxLength={40} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Maxime" /></label>
        <p className="mt-2 text-sm text-mist">Sans photo, on prend celle de ses captures Discord, ou de son compte s'il joue connecté sous ce nom. Sinon, on lui dessine une tête.</p>
        <div className="mt-6 flex flex-wrap justify-between gap-3">
          {author ? <button type="button" className="btn btn-dark" onClick={async () => { if (await confirmBox(`Retirer ${author.name} ?`, n ? `Il faudra choisir un autre auteur pour ${n} message${n > 1 ? "s" : ""}.` : "Aucun message ne lui est associé.", "Retirer")) { try { await api.deleteAuthor(author.id); await onSaved(); onClose(); } catch (x) { toastError(x); } } }}><Icon n="trash" size={18} />Retirer</button> : <button type="button" className="btn btn-dark" onClick={onClose}>Terminé</button>}
          <button className="btn" disabled={!name.trim() || busy}>{author ? "Enregistrer" : "Ajouter"}</button>
        </div>
      </form>
    </Modal>
  );
}
