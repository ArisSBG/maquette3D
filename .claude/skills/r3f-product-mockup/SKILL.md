---
name: r3f-product-mockup
description: Conventions 3D de CHART Studio 3D (three.js + React Three Fiber + drei) pour les maquettes produit — format des GLB et des meshes print_zone_*, budgets de performance mobile, pipeline gltf-transform, éclairage studio, placement des visuels (Decal ou texture UV), qualité adaptative, captures multi-angles, libération mémoire et pièges connus. À relire AVANT toute tâche qui touche à la 3D dans ce projet : composant sous src/components/three ou src/features/configurator ou zone-editor, Canvas R3F, chargement ou optimisation d'un GLB, zone d'impression, texture ou decal, export des vues, ou bug de rendu / de performance / de mémoire WebGL — même si la demande ne mentionne pas explicitement « 3D ».
---

# Maquettes produit en React Three Fiber — CHART Studio 3D

Le public est majoritairement sur Android milieu de gamme, en 3G/4G. Chaque règle ci-dessous existe pour une
de ces trois raisons : **le poids téléchargé**, **la mémoire GPU limitée du mobile**, ou **la fidélité entre
ce que le client voit et ce qui sera imprimé**. Quand une règle gêne, revenir à ces raisons avant de la contourner.

L'ancien éditeur (three r128, Laravel) avait exactement les défauts qu'on évite ici : GLB bruts de 50 Mo,
deux contextes WebGL, rendu en continu, aucun `dispose`, une texture unique plaquée sur des UV « normalisées ».

## 1. Conventions des fichiers GLB

| Règle | Pourquoi |
|---|---|
| 1 unité = 1 mètre | Les zones d'impression sont en mm : `mm = unités × 1000`. Un decal de 0,28 unité fait 280 mm. Sans échelle réelle, impossible de calculer le DPI ou de produire un fichier d'impression à la bonne taille. |
| Y vers le haut, face avant vers +Z | Les 4 vues (avant/droite/arrière/gauche) sont des rotations de 90° autour de Y. |
| Origine au centre de la base (le produit est posé sur y = 0) | `ContactShadows` est placé à y = 0 ; le cadrage et la rotation se font autour de l'axe du produit. |
| Matériaux PBR metal/rough (`MeshStandardMaterial` / `MeshPhysicalMaterial`) | Réagissent à l'HDRI ; la couleur du support se change via `material.color`. |
| Le matériau recoloriable s'appelle `base` (ou commence par `base`) | `ProductModel` ne teinte que celui-là ; anses, étiquettes, coutures gardent leur couleur. |
| Mesh imprimable en méthode UV : nommé `print_zone_<slug>` | L'éditeur de zones admin et `ProductModel` les repèrent par ce préfixe. `<slug>` = slug de la `PrintZone` en base (`recto`, `verso`…). |
| UV dans le carré 0-1, sans chevauchement, **convention glTF : v = 0 en haut de l'image** | La texture de zone a `flipY = false` ; le gabarit place y = v × hauteur. Des UV décalées d'une tuile entière (u entre 2 et 3…) sont recentrées automatiquement. Plus de normalisation globale ni d'options « inverser U/V ». |
| Rapport largeur/hauteur du mesh `print_zone_*` = rapport `widthMm/heightMm` de la zone | Sinon le visuel est étiré. Le rapport de pipeline le signale. |
| Méthode DECAL : pas de mesh dédié, la zone vise un mesh existant (`body`…) + un projecteur | Les surfaces courbes (textile, mug) n'ont pas d'UV exploitables pour l'impression. |

Exception : la zone legacy `full_wrap` des modèles importés de Laravel reproduit l'ancien comportement
(tous les meshes, UV renormalisées + `uvTransform`). C'est un pis-aller en attendant que l'admin définisse de vraies zones.

## 2. Budgets (bloquants pour la publication d'un produit)

| Élément | Budget |
|---|---|
| Triangles (modèle optimisé) | ≤ 50 000 |
| Poids du GLB optimisé | ≤ 3 Mo |
| Textures embarquées | 2048 px max (variante mobile 1024 px) |
| Texture de zone générée (CanvasTexture) | 2048 px côté long sur desktop, 1024 px sur mobile |
| Fluidité | 60 fps desktop, ≥ 30 fps Android milieu de gamme |
| Contextes WebGL | **un seul par page** |
| Boucle de rendu | `frameloop="demand"` |

- **Un seul contexte** : chaque contexte a sa propre mémoire GPU, et les navigateurs mobiles en tuent un quand il y
  en a trop (« context lost »). Vue 2D de la zone = canvas 2D ou DOM, jamais un second `<Canvas>`. Miniatures = images.
- **`frameloop="demand"`** : une maquette est immobile 95 % du temps ; rendre en continu vide la batterie et chauffe
  le téléphone. Conséquence : tout changement qui ne passe pas par React/R3F doit appeler `invalidate()` —
  texture redessinée (`texture.needsUpdate = true` puis `invalidate()`), couleur mutée, fin de chargement d'image.
  `OrbitControls` de drei invalide tout seul. Un écran figé après une modification = un `invalidate()` oublié.

## 3. Pipeline d'optimisation (gltf-transform)

Le code vit dans `src/lib/assets/` et sert à la fois au job `optimize-model` (upload admin) et à la CLI.
Ne pas dupliquer cette logique ailleurs.

```bash
pnpm assets:optimize chemin/modele.glb            # écrit modele.optimized.glb + rapport
pnpm assets:optimize chemin/modele.glb --mobile   # textures 1024
pnpm assets:inspect chemin/modele.glb             # rapport seul (triangles, poids, zones, alertes)
```

Équivalent avec la CLI officielle, dans cet ordre (l'ordre compte : on nettoie, on simplifie, puis on compresse) :

```bash
npx @gltf-transform/cli inspect in.glb
npx @gltf-transform/cli dedup in.glb t1.glb
npx @gltf-transform/cli prune t1.glb t2.glb
npx @gltf-transform/cli weld t2.glb t3.glb
npx @gltf-transform/cli simplify t3.glb t4.glb --ratio 0.5 --error 0.001   # seulement si > 50k triangles
npx @gltf-transform/cli resize t4.glb t5.glb --width 2048 --height 2048
npx @gltf-transform/cli webp t5.glb t6.glb --quality 85
npx @gltf-transform/cli meshopt t6.glb out.glb --level medium
```

Choix à respecter :
- **Meshopt, pas Draco** : décodeur ~15 Ko contre ~300 Ko, décodage plus rapide sur mobile. drei : `useGLTF(url, false, true)`.
- **WebP, pas KTX2 par défaut** : KTX2 demande le binaire `toktx` (hors npm) et un transcodeur WASM de ~250 Ko côté client.
  KTX2 reste possible via `ASSET_TEXTURE_FORMAT=ktx2` si `toktx` est installé.
- **`simplify` ne touche pas aux `print_zone_*`** (verrouiller les bords / exclure ces meshes) : déformer leurs UV décale l'impression.
- Le rapport (`OptimizeReport`) liste triangles et poids avant/après, zones trouvées, et des alertes :
  budget dépassé, `print_zone_*` sans UV ou UV hors 0-1, échelle suspecte (boîte englobante < 2 cm ou > 5 m),
  origine pas à la base, matériau `base` absent. Une alerte de niveau `error` empêche de publier le produit.

## 4. Scène : `<StudioCanvas>`

Toute scène passe par `src/components/three/studio-canvas.tsx` — ne pas instancier `<Canvas>` ailleurs.

- Import **uniquement** via `dynamic(() => import(...), { ssr: false })`, depuis la page qui en a besoin :
  three.js pèse ~240 Ko gzip, il ne doit pas alourdir le catalogue ni les pages admin sans 3D. Aucun module du
  bundle principal ne doit importer three.js ou R3F, même indirectement (ex. : le registre de capture vit dans
  `capture-registry.ts`, sans three, car `persist.ts` l'importe). Vérifier après build que le chunk three
  n'apparaît pas dans les `<script>` initiaux de la page produit.
- Mobile en vue patron : la scène 3D démarre au repos du navigateur (`requestIdleCallback`) ou dès que le client
  ouvre l'aperçu 3D (`useDeferredStart` dans configurator.tsx). Le modèle est préchargé (`useGLTF.preload`) en
  parallèle de l'éclairage, décodé dans un Web Worker (`env-decoder.worker.ts`).
- `gl={{ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: false }}` —
  `preserveDrawingBuffer` coûte cher sur mobile ; les captures passent par un render target (§7).
- Tone mapping `ACESFilmicToneMapping`, sortie sRGB (défauts R3F : ne pas les changer).
- Lumière : panneaux lumineux procéduraux (`studio-lights.ts`) **pré-calculés** en carte d'environnement préfiltrée
  (`public/env/studio.png`, 150 Ko, `pnpm env:bake`), chargée par `baked-environment.ts` en `CompressedCubeTexture`
  marquée `isPMREMTexture`. NE PAS revenir à `<Environment>` + `<Lightformer>` : la génération PMREM dans le navigateur
  compile deux shaders (PMREMGGXConvolution / Integration) qui figent la page ~1,6 s (mesuré). Modifier l'éclairage
  = éditer `studio-lights.ts` puis relancer `pnpm env:bake`. Pas de preset drei (CDN externe).
- Shaders : `gl.debug.checkShaderErrors` coupé en production, et le modèle (matériaux de zone compris) est précompilé
  via `gl.compileAsync` (KHR_parallel_shader_compile) avant d'être affiché (`ShaderWarmup` du configurateur).
  Ne pas forcer `material.needsUpdate` pour une couleur ou une rugosité : ce sont des uniforms.
- Sol : `<ContactShadows frames={1}>` — calculée une fois. La recalculer à chaque image annule le gain de `frameloop="demand"`.
- Cadrage : `<Bounds fit clip observe margin={1.2}>` autour du modèle ; `OrbitControls makeDefault enablePan={false}`
  avec `minPolarAngle`/`maxPolarAngle` bornés (pas de vue par-dessous) et zoom borné.
- Pas de WebGL (`WebGLRenderingContext` absent ou création du contexte en échec) → `<NoWebGLFallback>` :
  images du produit + formulaire de devis. Écouter aussi `webglcontextlost` et proposer de recharger.

## 5. Placer un visuel : UNE texture par zone

Méthode par défaut : **UV**. Le gabarit 2D du configurateur (`zone-editor-2d.tsx`) et la texture 3D (`zone-textures.tsx`) passent par le même compositeur.
La taille réelle d'une zone est mesurée sur le modèle (jacobienne position/UV, `estimatePrintSize`) : fiable aussi sur un cylindre.

Les calques (logos, textes) ne sont **pas** des objets 3D. Pour chaque zone, `lib/compositor` dessine tous ses calques
dans un canvas 2D aux proportions de la zone (repère en mm, origine en haut à gauche), et ce canvas devient une
`CanvasTexture` unique. Le même compositeur tourne dans le worker à 300 DPI : l'aperçu et le fichier d'impression
sortent du même code, donc ne peuvent pas diverger. Un decal par calque multiplierait les draw calls et le z-fighting.

| Surface | Méthode | Mise en œuvre |
|---|---|---|
| Courbe sans UV exploitables (casquette, objet complexe) | `DECAL` | drei `<Decal>` enfant du mesh visé ; position/rotation/échelle tirées de `PrintZone.projector` ; `scale = [widthMm/1000, heightMm/1000, profondeur]` |
| Toute surface avec un `print_zone_*` aux UV propres : carte, flyer, kakémono, boîte, mais aussi devant/dos de t-shirt et tour de mug (le patch épouse la forme) | `UV` | matériau du mesh `print_zone_<slug>` : `map = texture de zone`, transparent, posé sur la couleur du support |

Patron UV (pièces, contours, pièce principale, orientation, miroir) : **calculé par le serveur**
(`src/lib/uv-layout/compute.ts`, union des triangles par pièce avec polygon-clipping), mis en cache dans
`Asset.meta.uvLayouts` (`src/server/uv-layout.ts`, recalculé à l'envoi du modèle et à la sauvegarde d'une zone) et
transmis au configurateur avec le produit. Ne jamais le recalculer dans le navigateur : ~2 s sur un téléphone moyen.

Redessins : la texture de zone est renvoyée au GPU au plus toutes les 90 ms (dernier état toujours dessiné), et le
gabarit 2D au plus une fois par image (`requestAnimationFrame`). Sans cela, un glisser sature le GPU et fige la page
(~1 s mesuré). Ne pas réaffecter `canvas.width/height` si la taille n'a pas changé (réallocation).

Réglages obligatoires de la texture de zone :
- `texture.colorSpace = THREE.SRGBColorSpace` — sinon les couleurs du logo sortent délavées (voir pièges).
- `texture.anisotropy = min(8, gl.capabilities.getMaxAnisotropy())` — net en vue rasante.
- `texture.flipY = false` : convention glTF (haut de l'image = v 0), sinon les pièces sont à l'envers par rapport au gabarit.
- Fond du canvas transparent ; matériau du decal `transparent`, `polygonOffset`, `polygonOffsetFactor={-4}`, `depthWrite={false}`.

Manipulation directe sur le modèle : raycast → coordonnée de zone → store zustand (toujours en mm).
- Zone UV : `intersection.uv` → `xMm = u × widthMm`, `yMm = (1 − v) × heightMm`.
- Zone DECAL : point d'impact ramené dans le repère du projecteur (inverse de sa matrice), puis ×1000.
- Le store est la seule source de vérité ; la vue 2D et la 3D le lisent toutes les deux. Ne jamais stocker de pixels d'écran.

## 6. Qualité adaptative

- `dpr={[1, 2]}` sur desktop, `[1, 1.5]` sur mobile : un écran DPR 3 triple le nombre de pixels pour un gain invisible sur une maquette.
- `<PerformanceMonitor onDecline={…} onIncline={…}>` + `<AdaptiveDpr pixelated />` : baisser le DPR d'abord,
  puis couper le post-traitement, puis réduire la texture de zone à 1024.
- Tout effet de post-traitement doit être désactivable par un seul booléen de qualité, et désactivé par défaut sur mobile.
- Détection mobile : `matchMedia("(pointer: coarse)")` + `navigator.deviceMemory` (≤ 4 Go → profil bas), pas le user agent.

## 7. Captures multi-angles (export des 4 vues)

`captureViews()` (`src/components/three/capture.ts`) :
1. Crée un `WebGLRenderTarget` de taille fixe (1600×1600, 1024 sur profil bas) **sur le renderer existant** — pas de second canvas ni de second contexte.
2. Clone la caméra, la place aux 4 angles du `cameraPreset` du produit (avant, droite, arrière, gauche = pas de 90° autour de Y).
3. Pour chaque angle : `gl.setRenderTarget(rt)` → `gl.render(scene, cam)` → `gl.readRenderTargetPixels` →
   canvas 2D (retourner verticalement : le buffer WebGL est à l'envers) → `canvas.toBlob("image/webp", 0.92)`.
4. `gl.setRenderTarget(null)`, `rt.dispose()`, `invalidate()`.

Le résultat est identique quel que soit l'écran du client, ce que ne garantissait pas l'ancien `toDataURL` du canvas visible.
Le render target doit être en sRGB (`rt.texture.colorSpace = SRGBColorSpace`) et le tone mapping appliqué, sinon les captures sont plus sombres que l'écran.
Les vues propres partent au serveur, qui applique le filigrane ; le navigateur ne reçoit en retour que les versions filigranées.

## 8. Libérer la mémoire

three.js ne libère rien tout seul : chaque texture ou géométrie oubliée reste dans la mémoire GPU jusqu'au rechargement de la page.
Sur un téléphone à 3-4 Go, quelques changements de produit sans nettoyage suffisent à faire planter l'onglet.

- Texture de zone : **une** `CanvasTexture` par zone, réutilisée (`needsUpdate = true`), `dispose()` au démontage ou quand ses dimensions changent.
- Images importées : `ImageBitmap.close()` et `URL.revokeObjectURL()` dès que l'image est dessinée ou remplacée.
- Changement de produit : `useGLTF.clear(url)` + parcours de la scène (`geometry.dispose()`, `material.dispose()`, et chaque texture du matériau).
- Render targets : `dispose()` juste après la capture.
- Vérifier avec `renderer.info.memory` (geometries, textures) : les compteurs doivent revenir à leur niveau de départ après un aller-retour entre deux produits.

## 9. Pièges connus

- **Espace colorimétrique** : toute image de couleur (logo, canvas) → `SRGBColorSpace`. Les cartes de données
  (normal, roughness, AO) → pas de conversion. Symptôme d'oubli : logo pâle ou trop saturé par rapport au fichier.
- **Z-fighting des decals** : scintillement quand le decal est coplanaire au tissu → `polygonOffset` négatif +
  `depthWrite={false}` ; pour deux zones qui se chevauchent, fixer `renderOrder`.
- **Decal sur géométrie compressée** : `<Decal>` lit les positions du mesh ; vérifier qu'il fonctionne après meshopt (attributs quantifiés) — sinon désactiver la quantification pour le mesh visé.
- **iOS, téléchargements** : `window.open()` ou un clic programmatique après un `await` est bloqué (perte du geste utilisateur).
  Ouvrir la fenêtre / préparer le lien **avant** l'`await`, ou utiliser `navigator.share({ files })` quand `navigator.canShare` l'accepte.
  iOS et desktop : un ZIP. Android : PNG séparés (les ZIP s'ouvrent mal dans les galeries Android).
- **Taille max des textures** : `gl.capabilities.maxTextureSize` vaut 4096 sur beaucoup de mobiles, et un canvas 2D
  iOS plafonne vers 16 M de pixels. Borner toute texture générée (2048 desktop, 1024 mobile) ; redimensionner les images
  importées avant de les envoyer au GPU (un logo de 6000 px = 144 Mo de mémoire GPU non compressée).
- **SVG** : toujours rasteriser à la taille utile avant de dessiner dans le canvas (un SVG sans `width/height` se dessine en 0×0 sur Firefox).
- **Polices du texte** : attendre `document.fonts.load()` avant de dessiner, puis `invalidate()` ; sinon le premier rendu utilise la police de secours.
- **CSP** : les décodeurs WASM exigent `'wasm-unsafe-eval'`, les workers `worker-src blob:` (déjà dans `src/lib/csp.ts`). Aucun asset 3D depuis un CDN externe.
- **React 19 Strict Mode** : les effets sont montés deux fois en dev — tout `dispose` dans un cleanup doit être sans danger si la ressource est recréée juste après.
- **Hydratation** : aucun accès à `window`/WebGL en dehors du composant chargé en `ssr: false`.

## Mesurer (sur un build de production : `pnpm build` puis `pnpm next start -p 3100`)

- `pnpm perf:probe <url> [--mobile]` : patron affiché, LCP, temps bloqué (TBT), plus longue tâche, coût d'une interaction.
- `node scripts/perf-trace.mjs <url> [--mobile]` : événements natifs (compilation de shaders, envoi de textures…).
- `node scripts/perf-shaders.mjs <url>` : temps bloquant par shader.
- `pnpm perf:profile <url> [--mobile]` : fonctions JS les plus coûteuses (sur le serveur de dev pour des noms lisibles).
- Repères au 25/11/2026 (t-shirt, desktop / mobile simulé 4× + 4G) : patron ≈ 1,1 s / 3,0-3,4 s ; plus longue
  tâche ≈ 0,3 s / 0,4-0,7 s ; 20 déplacements au clavier ≈ 0,15 s / 0,8 s.

## Avant de dire qu'une tâche 3D est terminée

1. Lancer l'app et regarder le rendu en desktop **et** en viewport mobile.
2. Console sans erreur ni avertissement WebGL ; un seul canvas WebGL dans le DOM.
3. Scène au repos : aucun rendu en continu (le compteur `renderer.info.render.frame` ne bouge plus).
4. Aller-retour entre deux produits : `renderer.info.memory` revient à son niveau de départ.
5. Budgets du §2 respectés (rapport de pipeline sans alerte `error`).
