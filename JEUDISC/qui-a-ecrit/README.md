# Qui a écrit cette merde ??

Jeu de soirée multijoueur. Un message Discord anonymisé s'affiche avec un faux pseudo et une fausse photo, les joueurs votent pour trouver qui l'a écrit, et le classement bouge à chaque manche.

## Mettre le site en ligne avec GitHub Pages

Le site est déjà construit dans le dossier `docs`. Tu n'as rien à installer.

1. Sur GitHub, crée un dépôt **public** (GitHub Pages est gratuit sur les dépôts publics).
2. Clique sur **Add file**, puis **Upload files**. Glisse tout le contenu de ce dossier, puis clique sur **Commit changes**.
3. Ouvre **Settings**, puis **Pages**. Sous « Build and deployment », choisis **Deploy from a branch**, la branche **main** et le dossier **/docs**. Clique sur **Save**.
4. Attends une à deux minutes. L'adresse de ton site s'affiche en haut de cette même page, sous la forme `https://ton-pseudo.github.io/nom-du-depot/`.

Pour le strict minimum, seul le dossier `docs` est nécessaire au site.

> Le dépôt est public : n'y mets ni tes captures, ni une sélection exportée. Elles contiennent les réponses.

## Jouer

1. **Créer une partie**, puis **Nouvelle sélection**.
2. Ajoute les suspects : les personnes dont tu utilises les messages.
3. Dépose tes captures Discord, une ou plusieurs à la fois. Le site lit le texte, retire le pseudo, la photo et la date, puis invente un faux pseudo et une fausse photo. Tu vérifies, tu indiques le vrai auteur et tu enregistres.
4. Règle la partie, ouvre le lobby et partage le code, le lien ou le QR code.
5. Lance quand tout le monde est là.

Les captures sont lues dans ton navigateur. Elles ne sont envoyées nulle part. Pour un mème ou une photo, « Découper la capture » garde un morceau de l'image et noircit ce qui dépasse.

### Vidéos et GIF

Dépose le fichier comme une capture, ou joins-le à un message avec « Joindre une image, un GIF, une vidéo ». Sur Discord, enregistre d'abord le fichier sur ton appareil : un lien ne suffit pas.

- **Vidéos** : MP4, MOV ou WebM, 60 secondes au plus. Au-delà de 4 Mo, le site les allège, ce qui prend au plus la durée de la vidéo. Laisse la page au premier plan pendant ce temps.
- **GIF** : 12 Mo au plus.
- La date, le lieu et l'appareil cachés dans un fichier vidéo sont effacés. Ce qui se voit à l'image reste : vérifie qu'aucun pseudo n'apparaît.
- La durée de la vidéo s'ajoute au chronomètre. La manche suivante se charge pendant celle en cours.
- Le son suit le bouton son en haut de l'écran. Si vous êtes dans la même pièce, coupez-le sur les téléphones.

## Les photos de profil Discord

**Suspects : rien à régler.** Quand tu déposes une capture, le site découpe la photo à gauche du pseudo et la donne au suspect, s'il n'en a pas déjà une. Prends donc tes captures avec la photo visible. Le faux pseudo et la fausse photo du message ne changent pas : la vraie photo n'apparaît que dans la liste des réponses et à la révélation.

**Joueurs : le bouton « Se connecter avec Discord ».** Il reprend le pseudo et la photo de leur compte. Il est facultatif, et n'apparaît qu'une fois ton application Discord déclarée (gratuit) :

1. Ouvre <https://discord.com/developers/applications> et crée une application. Son nom sera affiché à tes amis au moment de se connecter.
2. Dans **OAuth2**, ajoute l'adresse exacte de ton site dans **Redirects**, avec le `/` final : `https://ton-pseudo.github.io/nom-du-depot/`. Enregistre.
3. Sur la même page, copie le **Client ID**. Il est fait pour être public. N'utilise jamais le Client Secret : le site n'en a pas besoin.
4. Sur GitHub, ouvre `docs/config.js`, clique sur le crayon et colle l'identifiant dans `discordClientId`. Enregistre.

Si Discord affiche « redirect_uri invalide », l'adresse de l'étape 2 n'est pas identique à celle du site.

Le site demande seulement l'accès au pseudo et à la photo, pas aux messages ni aux serveurs. L'accès sert une fois et n'est pas enregistré. L'adresse d'une photo Discord contient l'identifiant du compte : les joueurs d'une même partie peuvent donc le voir.

Un suspect sans photo prend aussi celle du joueur connecté qui porte le même nom.

## Les deux façons de faire tourner les parties

### Mode direct (par défaut, sans compte)

L'onglet de l'animateur sert de serveur. Les téléphones s'y connectent directement, et ne reçoivent la bonne réponse qu'au moment de la révélation.

- L'animateur garde sa page ouverte pendant toute la partie. S'il la ferme, la partie se met en pause et reprend à son retour.
- Un ordinateur est préférable pour animer : un téléphone met les pages en veille.
- La mise en relation passe par le service public et gratuit de PeerJS. S'il est en panne, ou si un réseau (entreprise, école, certaines 4G) bloque les connexions directes, passe en mode Supabase.
- Les sélections restent dans le navigateur de l'animateur. « Exporter cette sélection » en fait une copie.

### Mode Supabase (plus solide, compte gratuit)

La partie vit dans une base de données : elle continue même si l'animateur ferme sa page, et tes sélections te suivent d'un appareil à l'autre.

1. Crée un projet sur [supabase.com](https://supabase.com).
2. Ouvre **SQL Editor**, colle tout le contenu de `supabase/schema.sql`, puis clique sur **Run**. Refais-le après chaque mise à jour du jeu : tes données sont gardées.
3. Dans la fenêtre **Connect** du projet, copie l'adresse du projet et la clé **publishable** (`sb_publishable_...`).
4. Sur GitHub, ouvre `docs/config.js`, clique sur le crayon et colle les deux valeurs. Enregistre.

La clé publishable est faite pour être visible. Ne mets jamais la clé secrète (`sb_secret_...`) dans ce fichier.

Un projet Supabase gratuit s'endort après une période sans activité : ouvre ton tableau de bord avant une soirée pour vérifier qu'il est actif.

## Ce qui protège les réponses

- Avant la révélation, le serveur n'envoie ni l'auteur, ni les votes des autres, à personne. Même l'écran de l'animateur ne les reçoit pas, pour pouvoir être projeté.
- Un vote par joueur et par manche, vérifié côté serveur, comme les points et la fin du chronomètre.
- Avec Supabase, les tables sont dans un schéma privé, fermé à l'API publique. Seules les fonctions `jeu_*` y accèdent, après vérification de la clé animateur ou du jeton du joueur.
- Le faux pseudo est tiré au hasard. Il ne dépend pas de l'auteur.

## Modifier le code

Il faut [Node.js](https://nodejs.org) 20 ou plus récent.

```
npm install
npm run dev      # essayer en local
npm test         # rejouer le scénario de test du moteur
npm run build    # reconstruire docs/
```

`npm run build` recopie `public/config.js` dans `docs/` : mets donc aussi tes réglages (Discord, Supabase) dans `public/config.js`.

| Dossier | Contenu |
| --- | --- |
| `src/screens` | Les écrans : accueil, espace animateur, lobby, manche, podium |
| `src/ui` | Les éléments communs : carte de message, photos de profil, classement |
| `src/lib/engine.ts` | Le moteur du mode direct : votes, points, révélation |
| `src/lib/capture.ts` | La lecture des captures Discord |
| `src/lib/discord.ts` | La connexion Discord des joueurs |
| `src/lib/media.ts` | Les vidéos et GIF : allègement, métadonnées, envoi |
| `supabase/schema.sql` | Le serveur Supabase : tables, droits, votes, points |
