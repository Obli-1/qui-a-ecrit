// Faux pseudos : toujours tirés au hasard, jamais calculés à partir de l'auteur.
const M = ["Pigeon", "Cornichon", "Tabouret", "Grille-pain", "Yaourt", "Poney", "Flamant", "Radiateur", "Croissant", "Tonton", "Poulpe", "Canapé", "Hamster", "Camembert", "Mollusque", "Parpaing", "Kebab", "Homard", "Paillasson", "Cactus"];
const F = ["Raclette", "Mouette", "Baguette", "Chaussette", "Tondeuse", "Biscotte", "Loutre", "Moufle", "Courgette", "Passoire", "Quiche", "Crevette", "Trottinette", "Huître", "Merguez", "Perruque", "Tartine", "Marmotte", "Brouette", "Mamie"];
const A: [string, string][] = [
  ["Furtif", "Furtive"], ["Anonyme", "Anonyme"], ["Turbo", "Turbo"], ["Cosmique", "Cosmique"], ["Suspect", "Suspecte"],
  ["Enragé", "Enragée"], ["Sous Caféine", "Sous Caféine"], ["du Dimanche", "du Dimanche"], ["Clandestin", "Clandestine"],
  ["Interdit", "Interdite"], ["Quantique", "Quantique"], ["en Cavale", "en Cavale"], ["Ninja", "Ninja"], ["Vexé", "Vexée"],
  ["Légendaire", "Légendaire"], ["Douteux", "Douteuse"], ["Bluetooth", "Bluetooth"], ["en RTT", "en RTT"],
  ["Sans Wifi", "Sans Wifi"], ["Premium", "Premium"], ["de l'Ombre", "de l'Ombre"], ["Mal Réveillé", "Mal Réveillée"],
];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export const randomSeed = () => Math.floor(Math.random() * 1_000_000_000);
export function randomAlias(taken: Iterable<string> = []): string {
  const used = new Set(taken);
  for (let i = 0; i < 60; i++) {
    const fem = Math.random() < 0.5;
    const s = `${pick(fem ? F : M)} ${pick(A)[fem ? 1 : 0]}`;
    if (!used.has(s)) return s;
  }
  return `${pick(M)} n°${Math.floor(Math.random() * 900 + 100)}`;
}
