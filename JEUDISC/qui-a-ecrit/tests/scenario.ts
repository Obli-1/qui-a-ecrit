/**
 * Le même scénario sur les deux serveurs : le moteur du mode direct et le schéma Supabase.
 * npm test                    -> moteur direct
 * SUPABASE_URL=... SUPABASE_KEY=... npm test  -> les deux
 */
import assert from "node:assert/strict";
import { Engine } from "../src/lib/engine";
import { SupabaseApi } from "../src/lib/supabaseApi";
import { demoPack } from "../src/lib/demo";
import { fromDataUrl, scrubMp4 } from "../src/lib/media";
import type { Api, Settings } from "../src/lib/types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const base: Settings = { rounds: 3, points: 100, timer: null, random: false, choices: null };
let n = 0; const ok = (m: string) => { n++; console.log("  ✓", m); };
const refuses = async (p: Promise<unknown>, hint: string, m: string) => { await assert.rejects(p, (e: { hint?: string }) => { assert.equal(e.hint, hint, `${m} : ${JSON.stringify(e)}`); return true; }); ok(m); };

function engineApi(): Api {
  const img = new Map<string, Blob>(); let saved = "";
  const e = new Engine(null, { save: (d) => { saved = JSON.stringify(d); }, setMedia: (i, v) => { if (v) img.set(i, v); else img.delete(i); }, getMedia: async (i) => img.get(i) ?? null });
  void saved; setInterval(() => e.tick(), 200).unref();
  return new Proxy({}, { get: (_t, k: string) => {
    if (k === "then") return undefined;
    if (k === "ensureKey") return async () => e.d.key;
    if (k === "stored") return () => img.size;
    if (["state", "vote", "replay", "leave", "roundMedia", "avatars", "history"].includes(k))
      return async (g: { id: string }, ...a: unknown[]) => (e as never as Record<string, (...x: unknown[]) => unknown>)[k](g.id, ...a);
    return async (...a: unknown[]) => (e as never as Record<string, (...x: unknown[]) => unknown>)[k](...a);
  } }) as Api;
}

const same = async (b: Blob | null, want: Blob) => { assert.ok(b); assert.equal(b.type, want.type); assert.ok(Buffer.from(await b.arrayBuffer()).equals(Buffer.from(await want.arrayBuffer()))); };
const PIC = fromDataUrl(PX);
// 2,6 Mo de données au hasard : plusieurs morceaux dans les deux modes.
const CLIP = new Blob([Uint8Array.from({ length: 2_600_000 }, () => Math.random() * 256)], { type: "video/mp4" });

async function run(name: string, api: Api) {
  console.log("\n" + name);
  const key = await api.ensureKey();
  const pid = await api.savePack(null, "Test");
  const [lu, th, hu] = [await api.saveAuthor(pid, { name: "Lucas", avatar: PX }), await api.saveAuthor(pid, { name: "Thomas", avatar: null }), await api.saveAuthor(pid, { name: "Hugo", avatar: null })];
  await refuses(api.saveAuthor(pid, { name: "lucas", avatar: null }), "BAD_INPUT", "deux auteurs ne peuvent pas porter le même nom");
  await refuses(api.saveAuthor(pid, { name: "X", avatar: "data:image/svg+xml;base64,PHN2Zz4=" }), "BAD_INPUT", "les images SVG sont refusées");
  await refuses(api.saveMessage(pid, { author_id: lu, content: "  ", alias: "a", seed: 1 }), "BAD_INPUT", "un message vide est refusé");
  const m1 = await api.saveMessage(pid, { author_id: lu, content: "message de Lucas", alias: "Pigeon Turbo", seed: 1 });
  const m2 = await api.saveMessage(pid, { author_id: th, content: "message de Thomas", alias: "Quiche Ninja", seed: 2, media: PIC });
  const m3 = await api.saveMessage(pid, { author_id: hu, content: "message de Hugo", alias: "Poney Vexé", seed: 3 });
  await api.saveMessage(pid, { author_id: null, content: "sans auteur", alias: "Cactus", seed: 4 });
  await api.saveMessage(pid, { id: m2, author_id: th, content: "message de Thomas !", alias: "Quiche Ninja", seed: 2 });
  await same(await api.messageMedia(m2), PIC); ok("modifier le texte garde l'image");
  await refuses(api.saveMessage(pid, { author_id: lu, content: "", alias: "a", seed: 1, media: new Blob(["<svg/>"], { type: "image/svg+xml" }) }), "BAD_INPUT", "un type de fichier inconnu est refusé");
  await refuses(api.saveMessage(pid, { author_id: lu, content: "", alias: "a", seed: 1, media: new Blob([new Uint8Array(12 * 1048576 + 1)], { type: "video/mp4" }) }), "BAD_INPUT", "au-delà de 12 Mo, refusé");
  await api.reorder(pid, [m2, m1, m3]);
  let p = await api.pack(pid); assert.deepEqual(p.messages.slice(0, 3).map((m) => m.id), [m2, m1, m3]); ok("l'ordre des messages est enregistré");
  const copy = await api.importPack(await api.exportPack(pid)); p = await api.pack(copy);
  assert.equal(p.messages.length, 4); assert.equal(p.authors.find((a) => a.id === p.messages[0].author_id)?.name, "Thomas"); await same(await api.messageMedia(p.messages[0].id), PIC);
  await api.deletePack(copy); ok("export puis import rendent la même sélection");

  const g = await api.createGame(pid, base); assert.match(g.code, /^[A-Z2-9]{6}$/);
  await refuses(api.host(g.id, "start"), "NOT_READY", "pas de lancement sans joueur");
  await refuses(api.join("ZZZZZZ", "Ana", 1, false), "GAME_NOT_FOUND", "code inconnu refusé");
  const A = await api.join(g.code.toLowerCase(), "Ana", 1, false), B = await api.join(g.code, "Bob", 2, false), S = await api.join(g.code, "Spec", 3, true);
  await refuses(api.join(g.code, "ANA", 1, false), "NICK_TAKEN", "pseudo déjà pris refusé");
  const st = (t: string) => api.state(g, { token: t }), hs = () => api.state(g, { key });
  assert.equal((await hs()).game.pack?.playable, 3); assert.equal((await st(A.token)).game.pack, null);
  await refuses(api.state(g, { key: "faux" }), "BAD_KEY", "sans clé ni jeton valide, aucune lecture");
  await refuses(api.state(g, { token: "faux" }), "KICKED", "un jeton inventé est refusé");

  await api.host(g.id, "start");
  let s = await st(A.token); assert.equal(s.game.status, "voting"); const opt = (nm: string) => s.round!.options.find((o) => o.name === nm)!.id;
  assert.equal(s.round!.content, "message de Thomas !"); ok("l'ordre choisi par l'animateur est respecté");
  await refuses(api.vote(g, A.token, s.round!.id, opt("Thomas")), "VOTE_CLOSED", "pas de vote pendant l'annonce de la manche");
  await sleep(Math.max(0, s.round!.starts_at - s.now) + 100);
  await refuses(api.vote(g, S.token, s.round!.id, opt("Thomas")), "VOTE_CLOSED", "un spectateur ne vote pas");
  await refuses(api.vote(g, A.token, s.round!.id, crypto.randomUUID()), "BAD_CHOICE", "un choix hors liste est refusé");
  await api.vote(g, A.token, s.round!.id, opt("Thomas"));
  await refuses(api.vote(g, A.token, s.round!.id, opt("Lucas")), "ALREADY_VOTED", "un seul vote par manche, non modifiable");
  for (const [who, x] of [["joueur", await st(B.token)], ["spectateur", await st(S.token)], ["animateur", await hs()]] as const) {
    const raw = JSON.stringify(x); assert.equal(x.reveal, null); assert.equal(x.round!.voted, 1); assert.equal(x.me?.vote ?? null, null);
    assert.ok(!/choice"|author"|correct":true|message_id/.test(raw), raw); assert.ok(x.players.every((q) => q.score === 0));
    assert.deepEqual(await api.history(g, who === "animateur" ? { key } : { token: who === "joueur" ? B.token : S.token }), []);
  }
  ok("avant la révélation, rien n'indique l'auteur ni les votes des autres (joueur, spectateur, animateur)");
  await same(await api.roundMedia(g, { token: B.token }, s.round!.id), PIC); ok("l'image de la manche en cours est servie");
  assert.equal(Object.keys(await api.avatars(g, { token: B.token })).length, 1);
  await api.vote(g, B.token, s.round!.id, opt("Hugo"));
  s = await st(B.token); assert.equal(s.game.status, "reveal"); assert.equal(s.reveal!.author.name, "Thomas"); assert.equal(s.reveal!.pct, 50);
  assert.deepEqual(s.players.map((q) => [q.nickname, q.score, q.rank]), [["Ana", 100, 1], ["Bob", 0, 2], ["Spec", 0, 0]]); ok("tout le monde a voté : révélation, +100 et +0, classement à jour");

  await api.host(g.id, "next"); s = await st(A.token); await sleep(s.round!.starts_at - s.now + 100);
  await api.vote(g, B.token, s.round!.id, opt("Lucas")); await api.host(g.id, "reveal");
  s = await st(A.token); assert.deepEqual(s.players.map((q) => q.score), [100, 100, 0]); assert.deepEqual(s.players.map((q) => q.rank), [1, 1, 0]); ok("absence de réponse : 0 point, et les ex æquo partagent leur rang");
  await api.host(g.id, "next"); s = await st(A.token); await sleep(s.round!.starts_at - s.now + 100);
  await api.leave(g, B.token); await api.vote(g, A.token, s.round!.id, opt("Hugo"));
  s = await st(A.token); assert.equal(s.game.status, "reveal"); assert.equal(s.reveal!.pct, 100); ok("un joueur parti ne bloque pas la manche");
  s = await st(B.token); assert.equal(s.me!.nickname, "Bob"); assert.equal(s.players.find((q) => q.id === B.player_id)!.score, 100); ok("il revient avec ses points");
  await api.host(g.id, "next"); s = await hs(); assert.equal(s.game.status, "finished");
  const h = await api.history(g, { token: A.token }); assert.deepEqual(h.map((r) => r.author), ["Thomas", "Lucas", "Hugo"]); assert.deepEqual(h.map((r) => r.pct), [50, 50, 100]); ok("historique complet des manches");
  assert.equal((await api.games()).find((x) => x.id === g.id)!.winner, "Ana");
  await refuses(api.join(g.code, "Tard", 1, false), "GAME_NOT_FOUND", "on ne rejoint pas une partie terminée");
  await api.replay(g, B.token); assert.ok((await hs()).players.find((q) => q.id === B.player_id)!.replay);

  await api.host(g.id, "restart"); s = await hs(); assert.equal(s.game.status, "lobby"); assert.equal(s.game.match, 2); assert.ok(s.players.every((q) => q.score === 0 && !q.replay)); ok("relancer remet les scores à zéro et garde les joueurs");
  await api.updateGame(g.id, pid, { ...base, rounds: 1, points: 250, timer: 5, choices: 2, random: true }); await api.host(g.id, "bot"); await api.host(g.id, "bot");
  await api.kick(g.id, B.player_id); await refuses(st(B.token), "KICKED", "un joueur retiré perd l'accès");
  await api.host(g.id, "start"); s = await st(A.token); assert.equal(s.round!.options.length, 2); assert.equal(s.round!.ends_at! - s.round!.starts_at, 5000);
  await refuses(api.updateGame(g.id, pid, base), "NOT_READY", "réglages verrouillés pendant la partie");
  await sleep(s.round!.ends_at! - s.now + 400); s = await st(A.token);
  assert.equal(s.game.status, "reveal"); assert.equal(s.reveal!.results.find((r) => r.player_id === A.player_id)!.points, 0); assert.equal(s.players.filter((q) => q.bot && q.voted).length, 2); ok("à zéro, le chronomètre ferme les votes et révèle. Les bots ont voté");
  assert.ok(s.reveal!.results.filter((r) => r.correct).every((r) => r.points === 250)); await api.host(g.id, "end"); ok("points par bonne réponse réglables, fin de partie à la demande");

  const CDN = "https://cdn.discordapp.com/avatars/80351110224678912/8342729096ea3675442027381ff50dfe.png?size=128";
  const d = await api.createGame(pid, base); const J = await api.join(d.code, "H.U.G.O", 1, false, CDN); await api.join(d.code, "Pirate", 1, false, "https://exemple.fr/espion.png");
  await api.join(d.code, "LUCAS", 1, false, "https://cdn.discordapp.com/embed/avatars/3.png"); await api.host(d.id, "start"); s = await api.state(d, { token: J.token });
  assert.deepEqual(s.players.map((q) => q.avatar), [CDN, null, "https://cdn.discordapp.com/embed/avatars/3.png"]); ok("photo Discord acceptée, image venue d'ailleurs refusée");
  const av = await api.avatars(d, { token: J.token }), of = (nm: string) => av[s.round!.options.find((o) => o.name === nm)!.id];
  assert.equal(of("Hugo"), CDN); assert.equal(of("Lucas"), PX); assert.equal(of("Thomas"), undefined); ok("un suspect sans photo prend celle du joueur du même nom, sans remplacer une photo choisie");

  const vp = await api.savePack(null, "Vidéos"); const va = await api.saveAuthor(vp, { name: "Ana", avatar: null }); await api.saveAuthor(vp, { name: "Bob", avatar: null });
  await api.saveMessage(vp, { author_id: va, content: "", alias: "v1", seed: 1, media: CLIP, duration: 7 });
  await api.saveMessage(vp, { author_id: va, content: "texte", alias: "v2", seed: 1 });
  const gif = new Blob([new Uint8Array([71, 73, 70, 56, 57, 97, 1, 2, 3])], { type: "image/gif" }); const v3 = await api.saveMessage(vp, { author_id: va, content: "", alias: "v3", seed: 1, media: gif });
  const vg = await api.createGame(vp, { ...base, timer: 20 }), V = await api.join(vg.code, "Vic", 1, false); await api.host(vg.id, "start"); s = await api.state(vg, { token: V.token });
  assert.deepEqual([s.round!.media, s.round!.duration, s.round!.ends_at! - s.round!.starts_at, s.next], ["video", 7, 27000, null]); ok("la durée de la vidéo s'ajoute au chronomètre");
  const steps: number[] = []; await same(await api.roundMedia(vg, { token: V.token }, s.round!.id, (f) => steps.push(f)), CLIP); ok("une vidéo de plusieurs morceaux arrive intacte");
  await api.host(vg.id, "reveal"); await api.host(vg.id, "next"); s = await api.state(vg, { token: V.token }); assert.equal(s.round!.media, null); assert.ok(s.next);
  await same(await api.roundMedia(vg, { token: V.token }, s.next!), gif); ok("le média de la manche suivante se charge d'avance");
  await api.saveMessage(vp, { id: v3, author_id: va, content: "remplacé", alias: "v3", seed: 1, media: null }); await same(await api.roundMedia(vg, { token: V.token }, s.next!), gif); ok("modifier la sélection ne casse pas la partie en cours");
  await api.host(vg.id, "end"); await refuses(api.roundMedia(vg, { token: "faux" }, s.next!), "KICKED", "pas de média sans jeton valide");
  assert.equal(await api.roundMedia(vg, { token: V.token }, s.next!), null); ok("une manche jamais jouée reste fermée");

  const demo = await api.importPack(demoPack(), true); let early = 0, first = "";
  for (let i = 0; i < 6; i++) { const x = await api.createGame(demo, { ...base, rounds: 18, random: true }); await api.join(x.code, "Zoé", 1, false); await api.host(x.id, "start"); const c = (await api.state(x, { key })).round!.content; if (first && c !== first) early++; first = c; }
  assert.ok(early > 0); ok("ordre aléatoire : le premier message change d'une partie à l'autre");
}

await run("Moteur du mode direct", engineApi());
// Un MP4 minimal : ftyp + moov(mvhd daté, udta avec un lieu) + mdat.
{
  const box = (t: string, ...c: Uint8Array[]) => { const n = 8 + c.reduce((a, x) => a + x.length, 0), o = new Uint8Array(n); new DataView(o.buffer).setUint32(0, n); o.set(new TextEncoder().encode(t), 4); let p = 8; for (const x of c) { o.set(x, p); p += x.length; } return o; };
  const txt = (x: string) => new TextEncoder().encode(x), hd = new Uint8Array(20); hd.fill(7, 4);
  const f = box("ftyp", txt("isom")), v = Uint8Array.from([...f, ...box("moov", box("mvhd", hd), box("udta", txt("+44.77-000.61/ iPhone de Julien"))), ...box("mdat", txt("images"))]);
  const out = Buffer.from(scrubMp4(v.slice().buffer)).toString("latin1"); console.log("\nMétadonnées");
  assert.equal(out.length, v.length); assert.ok(!/44\.77|Julien/.test(out)); assert.ok(out.includes("images") && out.includes("free")); assert.equal(out.slice(out.indexOf("mvhd") + 8, out.indexOf("mvhd") + 16), "\0".repeat(8)); ok("date, lieu et appareil effacés d'un MP4");
}
const { SUPABASE_URL: u, SUPABASE_KEY: k } = process.env;
if (u && k) { let key: string | null = null; await run("Schéma Supabase", new SupabaseApi(u, k, { get: () => key, set: (v) => { key = v; } })); }
console.log(`\n${n} vérifications réussies`); process.exit(0);
