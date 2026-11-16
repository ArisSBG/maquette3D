# CHART Studio 3D — Plan (à valider)

> Rien n'est codé. Ce plan s'appuie sur la lecture de `../Chartwebsite/chart-website` (branche `dev-3D`).
> **Le chemin donné dans la mission (`../chart-website`) n'existe pas** : le projet Laravel est dans `../Chartwebsite/chart-website`.

---

## 0. Constats sur l'existant (utiles pour la suite)

| Sujet | Ce que fait Laravel aujourd'hui | Conséquence pour la refonte |
|---|---|---|
| Positions des calques | `design_config` = `{color, textLayers, imageLayers:[{x,y,w,h,angle,opacity}]}` en **pixels d'un « stage » dont la taille varie avec l'écran** et **n'est pas enregistrée** | Impossible de reconstruire fidèlement les anciennes configs → elles sont importées en lecture seule (voir §7) |
| Texture | `computeGlobalUVBounds` + `normalizeUVs` sur tous les meshes, puis `uv_flip_horizontal/vertical` par modèle | La zone `full_wrap` reproduira exactement ça (normalisation + flips enregistrés dans la zone) |
| Filigrane | `preview_watermarked` est **déjà** filigrané par le serveur (Intervention/GD) ; mais les 4 vues propres sont envoyées en clair sur le disque **public** (`mockup-previews-clean/`) | Les vues propres passent dans le bucket privé ; les 4 vues filigranées sont produites par le serveur |
| Invités | Droit de modifier = IDs gardés en session PHP | Remplacé par un **token public** (`/m/<token>`) + un **jeton d'édition** secret (cookie httpOnly) |
| Comptes clients | Rôle `user` + page « Mes maquettes » pour les clients connectés | Voir question Q2 |
| Statuts | `user_mockup.status` = draft/exported/delivered ; `whatsapp_requests.status` = pending/sent/failed (pas de `rejected`) | Enums Prisma + mêmes enums zod partagés client/serveur/admin |
| Rôles | `root`, `owner`, `worker`, `user` (enum PHP) | Repris tels quels ; mots de passe bcrypt `$2y$` réutilisables (voir §7) |
| Fichiers locaux | `storage/app/public` est **vide** dans ce clone, pas de `.env` | Le script de migration doit être testé sur un dump MySQL + une copie du storage de prod (voir Q5) |
| Outils locaux | Node 24, Docker 29, Compose v5, git OK ; **pnpm absent** | `corepack enable` au début de l'étape 1 |

---

## 1. Choix de stack que je conteste (à trancher AVANT de coder)

1. **Next.js 15 → je propose Next.js 16.** C'est la version majeure actuelle (App Router identique, Turbopack par défaut, React 19.2). Partir en 15 sur un projet neuf impose une migration dans quelques mois. *Je reste en 15 si tu préfères.*
2. **Textures KTX2 → WebP par défaut, KTX2 en option.** L'encodage KTX2 exige le binaire `toktx` (KTX-Software, pas sur npm, pénible sous Windows) et le client doit télécharger le transcodeur Basis (WASM ~250 Ko) — coûteux en 3G. WebP est lu nativement par Chrome Android et réduit déjà fortement le poids. Le pipeline utilisera KTX2 seulement si `toktx` est présent (`ASSET_TEXTURE_FORMAT=ktx2`).
3. **Meshopt plutôt que Draco** pour la géométrie : décodeur ~15 Ko au lieu de ~300 Ko pour Draco, décodage plus rapide sur mobile. Draco reste disponible via une option.
4. **Ajout de `@napi-rs/canvas` (Skia) pour les fichiers de production.** sharp ne sait pas bien dessiner du texte avec rotation, alignement et polices précises. Avec un **compositeur de zone partagé** (même code Canvas 2D dans le navigateur — `OffscreenCanvas` — et dans le worker — `@napi-rs/canvas`), l'aperçu et le fichier 300 DPI sortent du même code. sharp reste utilisé pour le filigrane, les métadonnées DPI, les miniatures et la conversion ; pdf-lib pour le PDF (TrimBox/BleedBox).
5. **Polices : liste fermée auto-hébergée** (Montserrat, Poppins, Roboto, Oswald, Playfair Display, Bebas Neue, Pacifico… ~10). Les mêmes fichiers sont servis au navigateur et chargés dans le worker → aucun écart de rendu entre l'aperçu et l'impression. L'ancien éditeur proposait des polices système : elles seront remplacées par la plus proche.
6. **Rasterisation PDF : poppler (`pdftoppm`) dans l'image Docker du worker**, pas `mupdf.js` (licence AGPL). En dev Windows, le worker tourne donc dans Docker (ou poppler installé localement).
7. **Rate limit sans Redis** : `rate-limiter-flexible` avec stockage Postgres (une dépendance en moins).
8. **Prix « calculé par le serveur »** : la même fonction pure `computePrice()` (dans `src/lib/pricing`) sert à l'affichage instantané côté client (pas d'aller-retour réseau en 3G) **et** est recalculée par le serveur à chaque sauvegarde et devis ; c'est la valeur serveur qui est enregistrée et affichée à l'équipe.
9. **Hébergement** : pg-boss demande un processus Node permanent → **pas de Vercel serverless**. Je propose un VPS avec Docker Compose (Next en mode `standalone` + conteneur worker + Postgres), R2 pour les fichiers. Voir Q4.
10. **Monorepo inutile** : un seul package pnpm avec `src/` (Next) et `worker/` (pg-boss) qui partagent `src/lib`. Plus simple à maintenir pour une petite équipe.

---

## 2. Arborescence

```
maquette 3D/
├─ .claude/skills/r3f-product-mockup/SKILL.md      # skill 3D (étape 2)
├─ docker/
│  ├─ docker-compose.yml          # postgres16, minio (+ init buckets), mailpit, worker
│  └─ worker.Dockerfile           # node + poppler-utils + fonts
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/
│  └─ seed.ts                     # comptes de test, catégories, 3 produits démo, prix
├─ public/fonts/                  # polices de la liste fermée (woff2 + ttf pour le worker)
├─ scripts/
│  ├─ make-placeholders.ts        # génère tshirt.glb, mug.glb, carte.glb procéduraux
│  ├─ optimize-glb.ts             # CLI du pipeline (même code que le job)
│  └─ migrate-legacy/             # pnpm migrate:legacy (MySQL → Postgres + fichiers → S3)
├─ worker/
│  ├─ index.ts                    # boot pg-boss, enregistre les handlers
│  └─ jobs/ optimize-model.ts · render-production.ts · watermark-views.ts
│            rasterize-pdf.ts · send-email.ts · cleanup-orphans.ts
├─ src/
│  ├─ app/
│  │  ├─ (site)/                  # public, rendu serveur
│  │  │  ├─ page.tsx                       # accueil / catalogue
│  │  │  ├─ catalogue/[category]/page.tsx
│  │  │  ├─ produit/[slug]/page.tsx        # SSR + OG, charge le configurateur en dynamic(ssr:false)
│  │  │  ├─ m/[token]/page.tsx             # maquette partagée (OG = vue avant filigranée)
│  │  │  └─ devis/merci/page.tsx
│  │  ├─ admin/                   # back office (auth obligatoire)
│  │  │  ├─ page.tsx                       # tableau de bord
│  │  │  ├─ produits/ (liste, nouveau, [id]/{general,modele,zones,couleurs,options,prix})
│  │  │  ├─ categories/ · maquettes/[id] · devis/[id] · filigrane · reglages
│  │  │  └─ utilisateurs/ · journal/
│  │  ├─ connexion/page.tsx
│  │  └─ api/
│  │     ├─ auth/[...nextauth]/route.ts
│  │     ├─ uploads/route.ts               # POST public : init upload (contrôles + URL pré-signée)
│  │     ├─ uploads/[id]/complete/route.ts # vérif vrai MIME / taille / SVG assaini / PDF→job
│  │     ├─ mockups/route.ts               # POST créer · /[token] GET, PATCH (jeton d'édition)
│  │     ├─ mockups/[token]/export/route.ts# reçoit 4 vues propres → filigrane serveur → URLs
│  │     ├─ quotes/route.ts                # POST devis (rate limit) · whatsapp/route.ts
│  │     ├─ og/[token]/route.tsx           # image OG
│  │     └─ admin/**                       # téléchargements signés (logos, vues propres, prod)
│  ├─ components/
│  │  ├─ ui/                      # shadcn
│  │  ├─ site/ · admin/
│  │  └─ three/                   # cf. §5
│  ├─ features/
│  │  ├─ configurator/            # store zustand, panneaux, vue 2D, export, partage
│  │  ├─ zone-editor/             # éditeur de zones admin
│  │  └─ quotes/ · products/ · mockups/
│  ├─ lib/
│  │  ├─ schemas/                 # zod partagés (config maquette, devis, produit, enums)
│  │  ├─ pricing/                 # computePrice() pur + tests
│  │  ├─ compositor/              # renderZone(ctx, zone, layers, pxPerMm) partagé client/worker
│  │  ├─ storage/                 # S3 client, buckets, URLs pré-signées
│  │  ├─ auth/ · permissions.ts   # can(user, action) — vérifié dans chaque action serveur
│  │  ├─ ratelimit.ts · audit.ts · reference.ts (MQ-XXXXXXXX) · money.ts (« 12 500 FCFA »)
│  │  └─ assets/                  # pipeline gltf-transform, inspection GLB
│  └─ server/actions/             # Server Actions admin (zod + can() + audit)
├─ tests/ unit/ · e2e/ (Playwright desktop + Pixel 7)
├─ .env.example · README.md · PLAN.md
```

---

## 3. Schéma Prisma (point de départ)

```prisma
enum Role            { ROOT OWNER WORKER }
enum ProductStatus   { DRAFT PUBLISHED ARCHIVED }
enum AssetKind       { MODEL_SOURCE MODEL_OPTIMIZED THUMBNAIL PRODUCT_IMAGE CUSTOMER_UPLOAD VIEW_CLEAN VIEW_WATERMARKED PRODUCTION_PNG PRODUCTION_PDF WATERMARK_LOGO OG_IMAGE }
enum Bucket          { PUBLIC PRIVATE }
enum PrintMethod     { DECAL UV }
enum MockupStatus    { DRAFT EXPORTED DELIVERED }
enum QuoteStatus     { NEW IN_PROGRESS QUOTE_SENT ACCEPTED REJECTED DELIVERED }
enum QuoteChannel    { WEB WHATSAPP }
enum JobState        { PENDING RUNNING DONE FAILED }
enum ViewAngle       { FRONT RIGHT BACK LEFT }

model User {
  id String @id @default(cuid())
  email String @unique
  name String
  passwordHash String
  role Role
  active Boolean @default(true)
  legacyId Int? @unique                 // id Laravel
  assignedQuotes QuoteRequest[]
  auditLogs AuditLog[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

model ProductCategory {
  id String @id @default(cuid())
  name String
  slug String @unique
  description String?
  active Boolean @default(true)
  sortOrder Int @default(0)
  legacyId Int? @unique
  products Product[]
}

model Product {
  id String @id @default(cuid())
  categoryId String
  category ProductCategory @relation(fields:[categoryId], references:[id])
  name String
  slug String @unique
  description String?
  status ProductStatus @default(DRAFT)
  basePrice Int                          // FCFA, entier
  minQuantity Int @default(1)
  sortOrder Int @default(0)
  modelAssetId String?  @unique          // GLB optimisé servi au client
  sourceAssetId String? @unique          // GLB d'origine (privé)
  thumbnailAssetId String? @unique
  cameraPreset Json?                     // position/cible des 4 vues + vue initiale
  legacyId Int? @unique
  zones PrintZone[]
  colors ProductColor[]
  options ProductOption[]
  pricingRule PricingRule?
  mockups Mockup[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@index([status, categoryId])
}

model Asset {
  id String @id @default(cuid())
  kind AssetKind
  bucket Bucket
  key String @unique                     // clé S3
  mime String
  bytes Int
  width Int?  height Int?  dpi Int?
  triangles Int?
  sha256 String?
  meta Json?                             // rapport d'optimisation, avertissements, page PDF…
  createdAt DateTime @default(now())
  @@index([kind])
}

model PrintZone {
  id String @id @default(cuid())
  productId String
  product Product @relation(fields:[productId], references:[id], onDelete: Cascade)
  slug String                            // "front", "back", "full_wrap"…
  name String                            // « Devant »
  meshName String                        // print_zone_<slug> (UV) ou mesh cible (decal)
  method PrintMethod
  widthMm Float
  heightMm Float
  targetDpi Int @default(300)
  bleedMm Float @default(3)
  safeMarginMm Float @default(0)
  projector Json?                        // DECAL : position, normale, rotation, profondeur (en m)
  uvTransform Json?                      // full_wrap legacy : bornes UV + flips
  defaultTransform Json?                 // placement par défaut du 1er logo
  surcharge Int @default(0)              // FCFA par pièce si la zone est utilisée
  sortOrder Int @default(0)
  @@unique([productId, slug])
}

model ProductColor {
  id String @id @default(cuid())
  productId String
  product Product @relation(fields:[productId], references:[id], onDelete: Cascade)
  name String
  hex String
  material Json?                         // roughness, metalness, sheen… (zod)
  isDefault Boolean @default(false)
  sortOrder Int @default(0)
  legacyId Int? @unique
}

model ProductOption {                     // ex. « Taille », « Finition », « Grammage »
  id String @id @default(cuid())
  productId String
  product Product @relation(fields:[productId], references:[id], onDelete: Cascade)
  code String                            // "size", "finish"…
  label String
  required Boolean @default(true)
  sortOrder Int @default(0)
  values OptionValue[]
  @@unique([productId, code])
}

model OptionValue {
  id String @id @default(cuid())
  optionId String
  option ProductOption @relation(fields:[optionId], references:[id], onDelete: Cascade)
  label String
  priceModifier Int @default(0)          // FCFA par pièce (peut être négatif)
  priceMultiplier Float?                 // optionnel, ex. 1.15
  isDefault Boolean @default(false)
  sortOrder Int @default(0)
}

model PricingRule {
  id String @id @default(cuid())
  productId String @unique
  product Product @relation(fields:[productId], references:[id], onDelete: Cascade)
  tiers Json        // zod : [{ minQty, unitPrice? | discountPct? }]
  extras Json?      // ex. supplément par couleur d'encre, frais fixes (calage)
  updatedAt DateTime @updatedAt
}

model Mockup {
  id String @id @default(cuid())
  reference String @unique               // MQ-XXXXXXXX (conservé à la migration)
  publicToken String @unique             // /m/<token> (lecture)
  editTokenHash String?                  // jeton d'édition invité (cookie httpOnly), haché
  productId String
  product Product @relation(fields:[productId], references:[id])
  colorId String?
  title String?
  config Json                            // MockupConfig (zod, versionnée : { v: 2, … })
  legacyConfig Json?                     // design_config Laravel brut, lecture seule
  isLegacy Boolean @default(false)
  quantity Int @default(1)
  indicativePrice Int?                   // calculé serveur
  status MockupStatus @default(DRAFT)
  views MockupView[]
  uploads MockupUpload[]
  productionFiles ProductionFile[]
  quotes QuoteRequest[]
  legacyId Int? @unique
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@index([status, createdAt])
}

model MockupView {
  id String @id @default(cuid())
  mockupId String
  mockup Mockup @relation(fields:[mockupId], references:[id], onDelete: Cascade)
  angle ViewAngle
  watermarked Boolean
  assetId String @unique
  @@unique([mockupId, angle, watermarked])
}

model MockupUpload {                      // logos originaux du client (bucket privé)
  id String @id @default(cuid())
  mockupId String?
  mockup Mockup? @relation(fields:[mockupId], references:[id], onDelete: SetNull)
  originalAssetId String @unique         // fichier tel qu'envoyé
  previewAssetId String? @unique         // PNG/WebP utilisable (SVG assaini, PDF rasterisé)
  originalName String
  status JobState @default(PENDING)
  createdAt DateTime @default(now())
}

model ProductionFile {
  id String @id @default(cuid())
  mockupId String
  mockup Mockup @relation(fields:[mockupId], references:[id], onDelete: Cascade)
  zoneSlug String
  pngAssetId String? @unique
  pdfAssetId String? @unique
  state JobState @default(PENDING)
  error String?
  configHash String                      // regénère seulement si la config a changé
  createdAt DateTime @default(now())
  @@unique([mockupId, zoneSlug, configHash])
}

model QuoteRequest {
  id String @id @default(cuid())
  mockupId String?
  mockup Mockup? @relation(fields:[mockupId], references:[id], onDelete: SetNull)
  channel QuoteChannel
  name String?                           // facultatif pour un clic WhatsApp
  phone String?
  email String?
  quantity Int?
  message String?
  indicativePrice Int?
  status QuoteStatus @default(NEW)
  assigneeId String?
  assignee User? @relation(fields:[assigneeId], references:[id])
  notes Json @default("[]")              // [{ at, userId, text }]
  legacyId Int? @unique
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  resolvedAt DateTime?
  @@index([status, createdAt])
}

model WatermarkSetting {                  // une seule ligne
  id Int @id @default(1)
  logoAssetId String?
  opacity Float @default(0.4)
  mode String @default("tile")           // tile | center | corner (zod)
  scale Float @default(0.25)
  active Boolean @default(true)
}

model Setting { key String @id  value Json }   // whatsappNumber, notifyEmails, legalText…

model AuditLog {
  id String @id @default(cuid())
  userId String?
  user User? @relation(fields:[userId], references:[id])
  action String                          // "product.publish", "quote.status"…
  entity String
  entityId String
  diff Json?
  ip String?
  createdAt DateTime @default(now())
  @@index([entity, entityId])
}
```

**`MockupConfig` (zod, partagé)** — toutes les positions sont en **millimètres dans le repère de la zone** (indépendant de l'écran, corrige le défaut des pixels du stage) :

```ts
{ v: 2, colorId, options: { [code]: valueId }, quantity,
  zones: { [zoneSlug]: { layers: Layer[] } } }
Layer = { id, kind: 'image', uploadId, xMm, yMm, wMm, hMm, rotationDeg, opacity, flipX? }
      | { id, kind: 'text', text, font, sizePt, color, bold, italic, align, xMm, yMm, rotationDeg, opacity }
```

---

## 4. Routes et sécurité

| Route | Accès | Notes |
|---|---|---|
| `/`, `/catalogue/[cat]`, `/produit/[slug]` | public | SSR, ISR (revalidation à la publication), OG = miniature produit |
| `/m/[token]` | public (lecture) ; édition si cookie d'édition valide sinon « Dupliquer » | OG = vue avant filigranée |
| `POST /api/uploads` → `/complete` | public, **10 / 10 min / IP** | 15 Mo max ; magic bytes via `file-type` ; SVG assaini (DOMPurify + jsdom, aucun script ni lien externe) ; PDF → job `rasterize-pdf` ; écrit en **bucket privé** ; le client reçoit un aperçu via URL pré-signée courte |
| `POST /api/mockups`, `PATCH /api/mockups/[token]` | public + jeton d'édition | config validée par zod, prix recalculé, upload IDs vérifiés comme appartenant à la session |
| `POST /api/mockups/[token]/export` | jeton d'édition, **20 / h / IP** | reçoit 4 vues propres (WebP) → privé ; job filigrane → 4 vues filigranées + ZIP ; renvoie les URLs |
| `POST /api/quotes` | public, **5 / h / IP + 3 / h / téléphone** | zod, honeypot, prix serveur, crée QuoteRequest + email + jobs de production |
| `POST /api/quotes/whatsapp` | public, rate limit | crée QuoteRequest canal WHATSAPP (sans doublon si déjà NEW) et renvoie le lien `wa.me` prérempli |
| `/admin/**` + Server Actions | session staff | `can(user, action)` côté serveur dans **chaque** action ; tout changement journalisé |

Permissions : `WORKER` = maquettes + devis (lecture produits) ; `OWNER` = tout sauf créer/modifier/supprimer un `ROOT` ; `ROOT` = tout.
CSP : `script-src 'self' 'nonce-…' 'wasm-unsafe-eval'` (décodeur meshopt), `worker-src 'self' blob:`, `img-src 'self' blob: data: <S3>`, `connect-src 'self' <S3>`, `frame-ancestors 'none'`.

---

## 5. Composants 3D clés

- **`<StudioCanvas>`** — l'unique `<Canvas>` de la page : `frameloop="demand"`, `dpr` bornée, ACES + sRGB, `<PerformanceMonitor>` + `<AdaptiveDpr>`, `<Environment files="/hdri/studio-1k.hdr">` (~300 Ko, mis en cache), `<ContactShadows frames={1}>` (calculé une seule fois). Chargé via `dynamic(..., { ssr:false })` dans la seule page qui en a besoin. Détection WebGL → sinon `<NoWebGLFallback>` (images + formulaire de devis).
- **`<ProductModel url zones color>`** — `useGLTF` (+ meshopt), applique la couleur et les réglages de matériau, repère les meshes `print_zone_*`, `dispose()` au démontage.
- **`<ZoneSurface zone texture>`** — un rendu **par zone** (pas par calque) : tous les calques d'une zone sont composés dans une `CanvasTexture` (via `lib/compositor`), puis appliqués en `<Decal>` (zones DECAL : textile, mug, avec `polygonOffset` contre le z-fighting) ou comme carte sur le mesh `print_zone_*` (zones UV : carte, flyer, kakémono, boîte). 1 decal par zone = peu de draw calls.
- **`<DirectManipulation>`** — clic/glisser sur le modèle : raycast → coordonnée dans la zone (UV du point touché pour UV ; repère du projecteur pour DECAL) → mise à jour du calque en mm dans le store. Poignées 2D superposées pour l'échelle/rotation sur mobile (plus fiable au doigt que des gizmos 3D).
- **`<Zone2DEditor>`** — vue à plat de la zone à l'échelle (mm), repères de centrage + magnétisme, marge de sécurité et fond perdu visibles ; lit/écrit le **même store** que la 3D.
- **Store zustand** — `config` + historique (`zundo`, undo/redo, regroupement des glissements) ; sauvegarde brouillon automatique en `localStorage`.
- **`captureViews()`** — rendu hors écran à résolution fixe (1600×1600) des 4 angles via un `WebGLRenderTarget` du même renderer (pas de 2ᵉ contexte), lecture des pixels → WebP.
- **`<DpiWarning>`** — DPI effectif = pixels de l'image / (largeur en mm / 25,4) ; alerte < 150, avertissement < 250 (seuils réglables).
- **`<ZoneEditor3D>` (admin)** — liste les meshes `print_zone_*` cliquables, champs mm/DPI/fond perdu/méthode, placement du projecteur pour DECAL, aperçu avec une mire de test (règle en mm + grille) pour vérifier l'orientation.

---

## 6. Pipeline d'assets et jobs

`upload GLB (privé)` → job **optimize-model** (gltf-transform : `dedup`, `prune`, `weld`, `simplify` si > 50k triangles, `resize` textures 2048 / variante 1024 mobile, `webp`, `meshopt`) → inspection (triangles, poids avant/après, meshes `print_zone_*` présents, UV dans 0-1, échelle et axe Y, matériaux PBR) → **rapport + alertes** affichés dans l'admin → GLB optimisé en public. Le même code est appelable en CLI (`pnpm assets:optimize file.glb`).

Autres jobs pg-boss : `rasterize-pdf`, `watermark-views` (sharp), `render-production` (compositeur partagé à 300 DPI + fond perdu → PNG avec métadonnées DPI + PDF pdf-lib avec TrimBox/BleedBox, en CMJN ? **non** : RVB, voir Q6), `send-email` (nodemailer → Mailpit en local), `cleanup-orphans` (uploads jamais rattachés après 48 h).

---

## 7. Migration des données (`pnpm migrate:legacy`)

- Lecture MySQL (`LEGACY_DATABASE_URL`, lecture seule) + fichiers depuis `LEGACY_STORAGE_PATH` (copie locale du `storage/app/public` de prod).
- Ordre : utilisateurs staff → catégories → modèles (Product, statut PUBLISHED si `is_active`) → couleurs → maquettes → demandes WhatsApp → fichiers.
- **Idempotence** : chaque table cible a un `legacyId @unique` → `upsert` ; fichiers : clé S3 déterministe (`legacy/<table>/<id>/<nom>`) + `HEAD` avant envoi (comparaison taille/sha256).
- **Utilisateurs** : seuls `root/owner/worker` sont importés, avec leur hash bcrypt (`$2y$` → `$2b$`, compatible) → mêmes mots de passe. Les clients (`user`) ne sont pas recréés ; leur nom/email est copié sur la maquette (si Q2 = pas de comptes clients).
- **Produits** : GLB copié puis passé dans le pipeline d'optimisation (job) ; zone **`full_wrap`** créée (méthode UV sur tous les meshes, `uvTransform` = normalisation globale + `uv_flip_*` de l'ancien modèle, dimensions provisoires à compléter par l'admin, signalée « à définir »).
- **Maquettes** : référence `MQ-` conservée, statut mappé tel quel, logos + vue filigranée + 4 vues propres copiés en **privé**, `design_config` gardé dans `legacyConfig`, `isLegacy = true` : visibles dans l'admin avec leurs images, lecture seule côté client (bouton « Recréer cette maquette »).
- **Demandes WhatsApp** → `QuoteRequest` canal WHATSAPP : `pending → NEW`, `sent → QUOTE_SENT`, `failed → REJECTED`, `admin_note` → première note (voir Q7).
- **Rapport** final : lus / créés / mis à jour / ignorés / erreurs par table, fichiers copiés / déjà présents / manquants, export JSON dans `scripts/migrate-legacy/reports/`. Option `--dry-run`.
- **Laravel** : seule modification = `routes/mockup.php` remplacé par des redirections 301 (`/maquettes` → `/`, `/maquettes/{slug}` → `/produit/{slug}`, `/maquettes/mes-maquettes` → `/`). Commit sur une branche séparée du dépôt Laravel, sans push.

---

## 8. Découpage (1 étape = 1 commit, tests verts, vérif visuelle desktop + mobile)

| # | Étape | Livrables | Tests |
|---|---|---|---|
| 1 | **Socle** | git init, Next + TS strict, Tailwind v4, shadcn thème CHART (Montserrat, #002B6A/#F9C918/#E20023), Docker Compose (pg, minio + buckets, mailpit), Prisma + migration + seed, Auth.js v5 (credentials staff), layouts site/admin, `can()`, CSP, `.env.example` | Vitest : permissions, zod, money ; Playwright : connexion admin |
| 2 | **3D de base** | skill `r3f-product-mockup` (avec `skill-creator`), placeholders GLB procéduraux (t-shirt, mug, carte), pipeline gltf-transform + CLI + job, `<StudioCanvas>`/`<ProductModel>`, page produit SSR | pipeline (budgets respectés sur les placeholders), rendu sans erreur console |
| 3 | **Back office produits** | CRUD catégories/produits, upload GLB + rapport, **éditeur de zones 3D**, couleurs, options, règles de prix + simulateur, audit | pricing (paliers), actions refusées pour worker, E2E création produit |
| 4 | **Configurateur** | uploads sécurisés, calques image/texte, manipulation 3D + vue 2D synchronisées, repères/magnétisme, couleurs + encre auto-contrastée, options, prix live, DPI, undo/redo, `/m/<token>`, export 4 vues (filigrane serveur, ZIP iOS/desktop, PNG séparés Android), fallback sans WebGL | store/undo, compositeur (mm→px), DPI, E2E parcours complet mobile |
| 5 | **Devis & production** | formulaire devis, WhatsApp prérempli, jobs production (PNG 300 DPI + PDF), emails, suivi des devis admin (statut, assignation, notes, « Répondre sur WhatsApp »), tableau de bord | rate limit, PDF aux bonnes dimensions (TrimBox/BleedBox), E2E devis |
| 6 | **Migration + finition** | `migrate:legacy` (testé sur dump), redirections Laravel, E2E complets, passe perf mobile (profil 4G lente, Android milieu de gamme émulé), finition graphique avec `frontend-design`, README complet | migration relancée 2× = 0 doublon |

---

## 9. Questions à trancher

- **Q1. Next 15 ou 16 ?** (je recommande 16)
- **Q2. Comptes clients ?** L'ancien site avait « Mes maquettes » pour les clients connectés. Je propose **pas de compte client** : invité uniquement, avec une liste « Mes maquettes récentes » en localStorage + le lien `/m/<token>` (envoyé aussi par email si le client en donne un). Plus simple, et cohérent avec un public mobile.
- **Q3. Plugin `frontend-design`** : trouvé dans la marketplace officielle Anthropic, mais **pas activé** dans cette session et je ne peux pas lancer `/plugin` moi-même. Il faut l'activer (carte ci-dessous ou `/plugin` dans un terminal `claude`), puis rouvrir la session. `skill-creator` est disponible.
- **Q4. Hébergement de prod** : VPS avec Docker Compose (recommandé, nécessaire pour le worker) ? Quel domaine (ex. `studio.chart.bf`) ?
- **Q5. Données legacy** : peux-tu fournir un dump MySQL (`mysqldump`) et une copie de `storage/app/public/mockup-*` de la prod ? Sans ça je teste la migration sur des données fabriquées.
- **Q6. Fichiers de production** : RVB (sRGB) suffit pour ton imprimeur, ou faut-il du CMJN ? (CMJN propre = profil ICC + Ghostscript, plus lourd : je propose RVB maintenant, CMJN plus tard si besoin.)
- **Q7. Correspondance des statuts WhatsApp** (`sent → QUOTE_SENT`, `failed → REJECTED`) : OK ?
