import type { PackFile } from "./types";
import { randomAlias, randomSeed } from "./alias";
import { toDataUrl } from "./media";

// Personnages et messages inventés, pour tester une partie.
const AUTHORS = ["Tata Monique", "Dylan Muscu", "Sarah Startup", "Théo Ranked", "Prof Bertrand", "Jade Astro"];
const LINES: [number, string][] = [
  [0, "BONJOUR GOOGLE COMMENT ON ENLEVE LES MAJUSCULES MERCI D'AVANCE BISOUS"],
  [0, "qui a mis une photo de moi sur internet ??\nah non c'est la caméra"],
  [0, "Je suis dans le salon vocal depuis 40 min il n'y a personne c'est très reposant"],
  [1, "rupture, boulot, fin du monde : y'a rien qu'une séance dos peut pas régler 💪"],
  [1, "j'ai mis du riz dans mon riz"],
  [1, "je peux pas ce soir j'ai jambes\ndemain non plus j'aurai plus de jambes"],
  [2, "Ce matin mon boulanger n'avait plus de croissants. Voici 7 leçons de leadership que j'en ai tirées 👇"],
  [2, "J'ai viré mon réveil. Trop de process, pas assez d'impact."],
  [2, "on peut décaler l'apéro ? j'ai un point pour préparer le point de demain"],
  [3, "c'est pas moi qui suis nul c'est le serveur qui croit pas en moi"],
  [3, "ma mère a dit « mets sur pause » à une partie en ligne. je sais même pas par où commencer"],
  [3, "ok dernière game\n(il est 4h12)"],
  [4, "« Si j'aurais su. »\nVoilà. Ma soirée est fichue."],
  [4, "42 copies, 39 fois le mot « genre ». Je bois une camomille et je recommencerai à croire en l'humanité demain."],
  [4, "Merci de ne plus écrire « sa va » dans ce salon. Je vois tout."],
  [5, "ma machine à laver a lâché pile en Mercure rétrograde. réveillez-vous."],
  [5, "il m'a dit qu'il était Gémeaux. j'ai demandé lequel des deux"],
  [5, "je suis pas en retard je suis alignée sur un autre fuseau énergétique ✨"],
];

/** Un GIF et une vidéo dessinés pour la démo. */
const CLIPS: [number, string, string, number][] = [[1, "", "derniere.mp4", 5], [3, "moi", "lundi.gif", 0]];

export async function demoPackWithClips(): Promise<PackFile> {
  const f = demoPack(); f.messages = f.messages.map((m) => ({ m, r: Math.random() })).sort((a, b) => a.r - b.r).map((x) => x.m);
  for (const [i, [author, content, name, duration]] of CLIPS.entries()) try {
    const r = await fetch(new URL("demo/" + name, document.baseURI)); if (!r.ok) continue;
    const media = await toDataUrl(new Blob([await r.arrayBuffer()], { type: name.endsWith("gif") ? "image/gif" : "video/mp4" }));
    f.messages.splice(i * 2, 0, { author, content, alias: randomAlias(f.messages.map((m) => m.alias)), seed: randomSeed(), media, duration });
  } catch { /* la démo marche aussi sans eux */ }
  return f;
}
export function demoPack(): PackFile {
  const used: string[] = [];
  return {
    format: "qui-a-ecrit", version: 1, name: "Démo : le serveur des zinzins",
    authors: AUTHORS.map((name) => ({ name, avatar: null })),
    messages: LINES.map(([author, content]) => {
      const alias = randomAlias(used); used.push(alias);
      return { author, content, alias, seed: randomSeed(), media: null };
    }),
  };
}
export const BOT_NAMES = ["Botrand", "Robotine", "Mégaoctet", "Clippyette", "Ctrl-Alt-Suzanne", "Jean-Bot", "Pixelle", "Toastbot"];
