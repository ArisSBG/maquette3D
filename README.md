# CHART Studio 3D

Configurateur de maquettes 3D et back office de CHART (design graphique et impression, Ouagadougou).
Ce site remplace le module « maquettes » du site Laravel.

- **Site public** : catalogue → produit en 3D → logos et textes placés sur le modèle → prix indicatif → devis ou WhatsApp.
- **Back office** (`/admin`) : produits 3D, zones d'impression, couleurs, options, prix, maquettes clients, devis.

Le plan complet (architecture, schéma, étapes) est dans [PLAN.md](PLAN.md).

## Stack

Next.js 16 (App Router) · React 19 · TypeScript strict · Tailwind CSS v4 + shadcn/ui · PostgreSQL 16 + Prisma 7 ·
Auth.js v5 · zod · three.js + React Three Fiber + drei · S3 (MinIO en local, Cloudflare R2 en prod) · pg-boss ·
Vitest + Playwright · Docker Compose · pnpm.

## Prérequis

- Node.js 22 ou plus (testé avec Node 24)
- pnpm 10 : `npm i -g pnpm@10` (ou `corepack enable` avec les droits administrateur)
- Docker Desktop (Compose v2)

## Installation

```bash
pnpm install
```

```bash
cp .env.example .env
```

Puis générer un `AUTH_SECRET` (toutes les variables sont documentées dans [.env.example](.env.example)) :

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## Services Docker

`docker/docker-compose.yml` démarre :

| Service | Port(s) | Rôle |
|---|---|---|
| postgres | 5433 | Base de données (5433 pour éviter un conflit avec un Postgres local) |
| minio | 9000 (S3), 9002 (console) | Stockage S3 local, buckets `chart-public` et `chart-private` créés par `minio-init` |
| mailpit | 1025 (SMTP), 8025 (web) | Boîte mail de test : http://localhost:8025 |

```bash
pnpm docker:up
```

## Base de données et seed

```bash
pnpm db:migrate
```

```bash
pnpm db:seed
```

Le seed est idempotent (relançable sans doublons). Il crée 3 produits de démonstration (t-shirt, mug, carte de visite)
avec leurs zones d'impression, couleurs, options et paliers de prix, ainsi que deux demandes de devis d'exemple.

### Comptes de test (développement uniquement)

Les identifiants sont définis en tête de [prisma/seed.ts](prisma/seed.ts) :

| Rôle | Email | Droits |
|---|---|---|
| ROOT | `root@chart.test` | tout |
| OWNER | `owner@chart.test` | tout sauf la gestion des comptes root |
| WORKER | `worker@chart.test` | maquettes et devis |

## Lancer le site

```bash
pnpm dev
```

- Site : http://localhost:3000
- Back office : http://localhost:3000/admin (redirige vers `/connexion`)

## Modèles de démonstration

`pnpm assets:placeholders` génère dans `assets/placeholders/` un t-shirt, un mug et une carte de visite procéduraux
(conformes aux conventions ci-dessous). Le seed les optimise et les publie dans MinIO.

## Tests

```bash
pnpm test
```

```bash
pnpm test:e2e
```

Les tests E2E (Playwright) démarrent leur propre serveur sur le port 3100 et tournent en **desktop** et en **mobile (Pixel 7)**.
Ils supposent la base et MinIO démarrés et le seed appliqué. Premier lancement : `pnpm exec playwright install chromium`,
ou `E2E_CHANNEL=chrome pnpm test:e2e` pour utiliser le Chrome installé.

## Maquettes clients : enregistrement, partage, export

- **Enregistrer** : les logos partent dans le bucket privé (`POST /api/uploads` : type vérifié par signature, image décodée et réencodée en PNG,
  limite de débit), puis la maquette est créée avec une référence `MQ-XXXXXXXX` et un lien `/m/<jeton>`. Le prix enregistré est recalculé par le serveur.
- **Droits sans compte** : un cookie httpOnly identifie le navigateur ; seule son empreinte est stockée. Le créateur peut modifier et exporter ;
  un autre visiteur du lien voit la maquette et peut en enregistrer une copie.
- **Export des 4 vues** : rendues dans le navigateur à résolution fixe, envoyées au serveur qui garde les vues propres en privé (équipe CHART)
  et renvoie les versions **filigranées par le serveur**. ZIP sur ordinateur, partage natif ou ZIP sur iPhone, images séparées sur Android.
  La vue avant filigranée sert d'image Open Graph au lien partagé.
- **SVG** : rasterisés en PNG 4000 px dans le navigateur ; le serveur n'accepte ni ne sert jamais de SVG.
- **Cloudflare R2 en production** : autoriser en CORS l'origine du site (méthodes GET et PUT) sur les deux buckets,
  sinon le navigateur ne peut pas relire les logos et les vues.

## Sécurité (résumé)

- Chaque page, Server Action et route admin revérifie l'utilisateur **en base** et ses droits (`src/lib/permissions.ts`,
  `src/server/auth-guard.ts`) : un compte désactivé perd l'accès immédiatement.
- CSP avec nonce posée par `src/proxy.ts`, compatible WebGL (WebAssembly, workers `blob:`, textures générées).
  Conséquence : les pages sont rendues à la demande (pas de pages statiques).
- Limites de débit stockées dans Postgres (`src/server/ratelimit.ts`) : connexion, uploads, exports, devis.
- Journal d'audit des actions staff (`AuditLog`).

## Ajouter un nouveau produit 3D de A à Z

### 1. Préparer le modèle (Blender ou autre)

- Échelle réelle : **1 unité = 1 mètre**, Y vers le haut, face avant vers +Z, produit posé au sol (y = 0) et centré.
- Le matériau du support s'appelle **`base`** : c'est lui qui prend la couleur choisie par le client.
- Chaque surface imprimable est un objet séparé nommé **`print_zone_<code>`** (`print_zone_front`, `print_zone_back`, `print_zone_recto`…),
  légèrement au-dessus de la surface (1 à 2 mm), avec des **UV qui remplissent le carré 0-1** :
  (0,0) = coin bas-gauche de la zone vue de l'extérieur, (1,1) = coin haut-droit.
- Export : *Fichier › Exporter › glTF 2.0*, format **glTF Binary (.glb)**.

Vérification locale avant envoi (même code que le serveur) :

```bash
pnpm assets:inspect chemin/vers/modele.glb
```

### 2. Créer le produit dans le back office

1. `/admin/produits` › **Nouveau produit** : nom, catégorie, prix de base (FCFA), quantité minimale. Le produit est créé en brouillon.
2. Onglet **Modèle 3D** : glissez le `.glb`. Il est conservé tel quel (stockage privé), optimisé (meshopt, textures WebP,
   simplification si plus de 50 000 triangles) puis publié. Le rapport affiche le poids et les triangles avant/après,
   les zones trouvées et les alertes. Une alerte rouge empêche la publication.
3. Onglet **Zones d'impression** : au premier envoi, une zone est créée pour chaque `print_zone_*`, avec sa taille réelle
   **mesurée sur le modèle**. Vérifiez le nom affiché au client et les dimensions, ajoutez fond perdu, marge de sécurité
   et supplément éventuel, puis enregistrez.
4. Onglet **Couleurs** : ajoutez les couleurs du support et choisissez la couleur par défaut.
5. Onglet **Tester** : le configurateur client sur ce produit, même en brouillon. Ajoutez un logo test sur chaque zone et
   vérifiez qu'il apparaît au bon endroit et dans le bon sens sur le modèle 3D.
6. **Publier dans le catalogue** : le bouton est actif quand il ne reste aucun blocage (modèle, zone, couleur).

### Comment le client personnalise (configurateur)

Inspiré des éditeurs de type Pacdora : à gauche les outils (zones, ajout de logo ou de texte, éléments, réglages),
au centre le **gabarit 2D** de la zone à l'échelle réelle (grille millimétrée, marge de sécurité, fond perdu, traits de coupe),
à droite l'**aperçu 3D synchronisé**. Le même moteur de dessin produit le gabarit et la texture plaquée sur le modèle :
ce qui est placé sur le gabarit est exactement ce qui apparaît sur le produit. Les logos peuvent aussi être déplacés
directement sur le modèle 3D. Sur mobile, une bascule « Gabarit / Aperçu 3D » remplace les colonnes.
