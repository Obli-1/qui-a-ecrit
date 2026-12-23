import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { randomAlias, randomSeed } from "../lib/alias";
import { near, norm, readCapture, type Found } from "../lib/capture";
import { flatten, loadImage, type Rect } from "../lib/image";
import { fromDataUrl, isMedia, kindOf, prepareMedia } from "../lib/media";
import { local, readJson } from "../lib/storage";
import { play } from "../lib/sound";
import type { Message, Pack } from "../lib/types";
import { CropTool } from "../ui/CropTool";
import { DiscordCard } from "../ui/DiscordCard";
import { Avatar, hash } from "../ui/Avatar";
import { Icon } from "../ui/icons";
import { Modal, toast, toastError } from "../ui/kit";

interface Draft { id?: string; author: string | null; who: string; content: string; alias: string; seed: number; /** undefined : média déjà enregistré, inchangé */ media: Blob | null | undefined; duration: number; shot: HTMLImageElement | null; crop: Rect | null; photo?: string | null }
type Names = Record<string, string>;

export function MessageEditor({ pack, edit, files, onClose, onSaved }: { pack: Pack; edit: Message | null; files: File[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const taken = () => pack.messages.map((m) => m.alias);
  const blank = (): Draft => ({ author: null, who: "", content: "", alias: randomAlias(taken()), seed: randomSeed(), media: null, duration: 0, shot: null, crop: null });
  const [q, setQ] = useState<Draft[]>(() => [edit ? { id: edit.id, author: edit.author_id, who: "", content: edit.content, alias: edit.alias, seed: edit.seed, media: undefined, duration: edit.duration, shot: null, crop: null } : blank()]);
  const [total, setTotal] = useState(1); const [reading, setReading] = useState(0); const [cropping, setCropping] = useState(false); const [saving, setSaving] = useState(false); const [over, setOver] = useState(false);
  const [stored, setStored] = useState<Blob | null>(null); const [prep, setPrep] = useState<number | null>(null); const pick = useRef<HTMLInputElement>(null), attach = useRef<HTMLInputElement>(null); const d = q[0];
  const put = (p: Partial<Draft>) => setQ((x) => [{ ...x[0], ...p }, ...x.slice(1)]);
  useEffect(() => { if (edit?.media) api.messageMedia(edit.id).then(setStored).catch(toastError); }, [edit]);

  const known = (who: string): string | null => {
    const n = norm(who); if (!n) return null; const names = readJson<Names>(local, "qui.names", {}); const said = norm(names[n] ?? "");
    return pack.authors.find((a) => near(norm(a.name), n) || (said && norm(a.name) === said))?.id ?? pack.authors.find((a) => norm(a.name).length > 3 && n.includes(norm(a.name)))?.id ?? null;
  };
  async function add(list: File[]) {
    const files = list.filter((f) => f.type.startsWith("image/") || isMedia(f)); if (!files.length) { toast("Dépose une image, un GIF ou une vidéo.", true); return; }
    if (edit && isMedia(files[0])) return join(files[0]);
    const out: Draft[] = []; setCropping(false);
    for (const f of files) {
      if (isMedia(f)) { const m = await ready(f); if (m) out.push({ ...blank(), media: m.blob, duration: m.duration }); continue; }
      setReading((n) => n + 1);
      try {
        const shot = await loadImage(f); let found: Found[] = [];
        try { found = await readCapture(shot); } catch { toast("La lecture automatique n'a pas marché ici. Tape le texte, ou garde un morceau de l'image.", true); }
        const full = { x: 0, y: 0, w: shot.naturalWidth, h: shot.naturalHeight };
        for (const b of found.length ? found : [null]) {
          const x = b ? Math.max(0, b.box.x - 6) : 0, y = b ? Math.max(0, b.box.y) : 0;
          // Une image seule dans le message : le cadre descend jusqu'en bas de la capture.
          const h = b && b.text && found.length > 1 ? b.box.h + 12 : full.h - y;
          out.push({ ...blank(), author: b ? known(b.who) : null, who: b?.who ?? "", content: b?.text ?? "", photo: b?.photo, shot, crop: b && full.h - y > 20 ? { x, y, w: full.w - x, h: Math.min(h, full.h - y) } : full });
        }
      } catch (e) { toastError(e); } finally { setReading((n) => n - 1); }
    }
    if (!out.length) return;
    const empty = !q[0].content && !q[0].media && !q[0].shot && !q[0].id;
    if (edit) { put({ content: out[0].content || d.content, shot: out[0].shot, crop: out[0].crop, who: out[0].who, photo: out[0].photo, author: d.author ?? out[0].author }); if (!out[0].content) setCropping(true); }
    else { setQ((x) => (empty ? out : [...x, ...out])); setTotal(empty ? out.length : total + out.length); if (empty && !out[0].content && !out[0].media) setCropping(true); }
    play("pop");
  }
  async function ready(f: File) {
    setPrep(0);
    try { const m = await prepareMedia(f, setPrep); if (m.note) toast(m.note); return m; } catch (e) { toastError(e); return null; } finally { setPrep(null); }
  }
  /** Ajoute une image, un GIF ou une vidéo au message affiché. */
  async function join(f: File) {
    setCropping(false);
    if (isMedia(f)) { const m = await ready(f); if (m) { put({ media: m.blob, duration: m.duration }); play("pop"); } return; }
    try { const i = await loadImage(f); put({ media: fromDataUrl(flatten(i, { x: 0, y: 0, w: i.naturalWidth, h: i.naturalHeight }, [])), duration: 0 }); play("pop"); } catch (e) { toastError(e); }
  }
  const addRef = useRef(add); addRef.current = add;
  useEffect(() => {
    if (files.length) void addRef.current(files);
    const paste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith("image/")); if (f.length) { e.preventDefault(); void addRef.current(f); } };
    document.addEventListener("paste", paste); return () => document.removeEventListener("paste", paste);
  }, []); // eslint-disable-line

  // La photo vue sur la capture sert de photo au suspect qui n'en a pas.
  const owner = pack.authors.find((a) => a.id === d.author); const lend = d.photo && owner && !owner.avatar ? owner : null;
  const blob = d.media === undefined ? stored : d.media; const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { if (!blob) { setUrl(null); return; } const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [blob]);
  const media = blob && url ? { kind: kindOf(blob.type), url, progress: 1, duration: d.duration } : null;
  // Un pseudo oublié dans le texte donnerait la réponse.
  const leaks = [...new Set([...pack.authors.map((a) => a.name).filter((n) => n.length > 2 && d.content.toLowerCase().includes(n.toLowerCase())), ...(d.who.length > 2 && d.content.toLowerCase().includes(d.who.toLowerCase()) ? [d.who] : []), ...(d.content.match(/@[\p{L}\p{N}_.]+/gu) ?? [])])];
  const hide = () => put({ content: leaks.reduce((t, l) => t.replace(new RegExp(l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), (m) => "█".repeat(Math.min(8, Math.max(4, m.length)))), d.content) });

  function next() {
    setCropping(false);
    if (q.length > 1) { setQ(q.slice(1)); if (!q[1].content && !q[1].media) setCropping(true); } else if (edit || total > 1) onClose(); else { setQ([{ ...blank() }]); }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (cropping) { toast("Termine d'abord le cadrage de l'image.", true); return; }
    if (!d.author) { toast("Indique qui a écrit ce message.", true); document.getElementById("auteurs")?.scrollIntoView({ block: "center" }); return; }
    setSaving(true);
    try {
      await api.saveMessage(pack.id, { id: d.id, author_id: d.author, content: d.content, alias: d.alias, seed: d.seed, media: d.media, duration: d.duration });
      if (d.who && !known(d.who)) { const a = pack.authors.find((x) => x.id === d.author); if (a) local.set("qui.names", JSON.stringify({ ...readJson<Names>(local, "qui.names", {}), [norm(d.who)]: a.name })); }
      if (lend) await api.saveAuthor(pack.id, { id: lend.id, name: lend.name, avatar: d.photo! });
      await onSaved(); toast(edit ? "Message modifié" : "Message ajouté"); play("vote"); next();
    } catch (x) { toastError(x); } finally { setSaving(false); }
  }
  async function newAuthor(name: string, avatar: string | null = null) { try { const id = await api.saveAuthor(pack.id, { name, avatar }); await onSaved(); put({ author: id }); } catch (e) { toastError(e); } }
  const [typed, setTyped] = useState("");

  return (
    <Modal title={edit ? "Modifier le message" : total > 1 ? `Message ${total - q.length + 1} sur ${total}` : "Ajouter un message"} onClose={onClose} wide>
      <form onSubmit={save} className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          {prep !== null ? (
            <div className="rounded-xl bg-raise p-4" role="status"><b>Préparation de la vidéo</b><p className="text-sm text-mist">On l'allège pour qu'elle arrive vite sur les téléphones. Ça prend au plus la durée de la vidéo.</p><span className="mt-3 block h-2 overflow-hidden rounded-full bg-night"><span className="block h-full rounded-full bg-gold transition-[width]" style={{ width: `${Math.max(3, prep * 100)}%` }} /></span></div>
          ) : reading > 0 ? (
            <div className="flex items-center gap-4 rounded-2xl bg-volt p-4" role="status"><span className="size-7 shrink-0 animate-spin rounded-full border-4 border-white/30 border-t-white" /><p><b>Lecture de la capture…</b><br />Le pseudo et la date seront retirés.</p></div>
          ) : (
            <button type="button" onClick={() => pick.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }}
              className={`flex w-full items-center gap-4 rounded-2xl border-2 border-dashed p-4 text-left transition-colors ${over ? "border-gold bg-raise" : "border-line hover:border-volt hover:bg-raise"}`}>
              <Icon n="image" size={34} className="shrink-0 text-gold" /><span><b className="block text-lg">{d.shot ? "Ajouter d'autres fichiers" : "Capture Discord, GIF ou vidéo"}</b><span className="text-mist">Dépose un ou plusieurs fichiers, clique pour les choisir, ou colle avec Ctrl+V.</span></span>
            </button>
          )}
          <input ref={pick} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) void add(f); }} />
          {cropping && d.shot && d.crop && <CropTool img={d.shot} start={d.crop} onDone={(u) => { put({ media: fromDataUrl(u), duration: 0 }); setCropping(false); }} onCancel={() => setCropping(false)} />}
          <div>
            <label htmlFor="texte" className="mb-1.5 block font-semibold">Texte du message</label>
            <textarea id="texte" className="field min-h-28 leading-snug" maxLength={2000} value={d.content} onChange={(e) => put({ content: e.target.value })} placeholder="Tape le message, ou laisse la capture le remplir." />
            {d.shot && d.content && <p className="mt-1 text-sm text-mist">Relis bien : les émojis sont souvent mal lus sur une capture.</p>}
            {leaks.length > 0 && <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bad/25 p-3"><p className="min-w-0 flex-1 basis-40">Ça peut trahir l'auteur : <b>{leaks.join(", ")}</b></p><button type="button" className="btn btn-sm btn-bad" onClick={hide}>Noircir</button></div>}
          </div>
          {!cropping && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-sm btn-dark" disabled={prep !== null} onClick={() => attach.current?.click()}><Icon n="plus" size={18} />{media ? "Remplacer l'image ou la vidéo" : "Joindre une image, un GIF, une vidéo"}</button>
              {d.shot && <button type="button" className="btn btn-sm btn-dark" onClick={() => setCropping(true)}>Découper la capture</button>}
              {media && <button type="button" className="btn btn-sm btn-dark" onClick={() => put({ media: null, duration: 0 })}>Retirer</button>}
            </div>
          )}
          <input ref={attach} type="file" accept="image/*,video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void join(f); }} />
          {media?.kind === "video" && <p className="text-sm text-mist">Vérifie que la vidéo ne montre ni pseudo ni nom de compte. Sa durée ({d.duration} s) s'ajoute au chronomètre.</p>}
          <fieldset id="auteurs"><legend className="mb-2 font-semibold">Qui l'a vraiment écrit ?</legend>
            <div className="flex flex-wrap gap-2">
              {pack.authors.map((a) => <button key={a.id} type="button" aria-pressed={d.author === a.id} onClick={() => put({ author: a.id })} className={`flex min-h-11 items-center gap-2 rounded-full py-1 pr-4 pl-1.5 font-semibold ${d.author === a.id ? "bg-white text-night" : "bg-raise hover:brightness-125"}`}><Avatar seed={hash(a.name)} src={a.avatar} size={32} />{a.name}</button>)}
              {d.who && !d.author && !pack.authors.some((a) => norm(a.name) === norm(d.who)) && <button type="button" className="flex min-h-11 items-center gap-2 rounded-full bg-volt px-4 font-semibold" onClick={() => newAuthor(d.who.slice(0, 40), d.photo)}>{d.photo ? <Avatar seed={1} src={d.photo} size={32} className="-ml-2.5" /> : <Icon n="plus" size={18} />}Créer « {d.who} »</button>}
            </div>
            <div className="mt-2 flex gap-2"><input className="field" aria-label="Nom d'un nouvel auteur" placeholder="Nouvel auteur" maxLength={40} value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (typed.trim()) { void newAuthor(typed); setTyped(""); } } }} /><button type="button" className="btn btn-sm btn-dark shrink-0" disabled={!typed.trim()} onClick={() => { void newAuthor(typed); setTyped(""); }}>Ajouter</button></div>
            {lend && <div className="mt-3 flex items-center gap-3 rounded-xl bg-raise p-2.5"><Avatar seed={1} src={d.photo} size={44} /><p className="min-w-0 flex-1 text-sm">Photo trouvée sur la capture. Elle deviendra celle de <b>{lend.name}</b>.</p><button type="button" className="btn btn-sm btn-dark" onClick={() => put({ photo: null })}>Ne pas l'utiliser</button></div>}
          </fieldset>
        </div>
        <div className="space-y-4 lg:sticky lg:top-0 lg:self-start">
          <p className="font-semibold">Ce que verront les joueurs</p>
          <DiscordCard alias={d.alias || "Anonyme"} seed={d.seed} content={d.content || (media ? "" : "…")} media={media} />
          <div className="flex items-end gap-2">
            <label className="flex-1"><span className="mb-1.5 block font-semibold">Faux pseudo</span><input className="field" maxLength={40} value={d.alias} onChange={(e) => put({ alias: e.target.value })} /></label>
            <button type="button" className="btn btn-dark !px-3" onClick={() => { put({ alias: randomAlias(taken()), seed: randomSeed() }); play("pop"); }} aria-label="Tirer un autre pseudo et une autre photo" title="Autre pseudo, autre photo"><Icon n="dice" /></button>
          </div>
          <div className="flex flex-wrap gap-3 pt-2">
            <button className="btn flex-1" disabled={saving || reading > 0 || prep !== null}>{saving ? "Enregistrement…" : edit ? "Enregistrer" : q.length > 1 ? "Ajouter et passer au suivant" : "Ajouter ce message"}</button>
            {q.length > 1 && <button type="button" className="btn btn-dark" onClick={next}>Ignorer</button>}
          </div>
        </div>
      </form>
    </Modal>
  );
}
