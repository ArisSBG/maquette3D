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
| minio | 9000 (S3), 9001 (console) | Stockage S3 local, buckets `chart-public` et `chart-private` créés par `minio-init` |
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

## Tests

```bash
pnpm test
```

```bash
pnpm test:e2e
```

Les tests E2E (Playwright) démarrent leur propre serveur sur le port 3100 et tournent en **desktop** et en **mobile (Pixel 7)**.
Ils supposent la base démarrée et le seed appliqué. Premier lancement : `pnpm exec playwright install chromium`.

## Sécurité (résumé)

- Chaque page, Server Action et route admin revérifie l'utilisateur **en base** et ses droits (`src/lib/permissions.ts`,
  `src/server/auth-guard.ts`) : un compte désactivé perd l'accès immédiatement.
- CSP avec nonce posée par `src/proxy.ts`, compatible WebGL (WebAssembly, workers `blob:`, textures générées).
  Conséquence : les pages sont rendues à la demande (pas de pages statiques).
- Limites de débit stockées dans Postgres (`src/server/ratelimit.ts`) : connexion, uploads, exports, devis.
- Journal d'audit des actions staff (`AuditLog`).

## Ajouter un nouveau produit 3D de A à Z

_Rédigé à l'étape 3 (back office produits + éditeur de zones)._
