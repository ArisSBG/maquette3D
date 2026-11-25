"use client";

/**
 * État du configurateur (zustand) avec annuler / rétablir (zundo).
 * La configuration est la seule source de vérité : le gabarit 2D et l'aperçu 3D la lisent tous les deux.
 * Les images décodées ne sont pas dans l'historique (trop lourdes) : elles vivent dans `imageRegistry`.
 */
import { create } from "zustand";
import { temporal } from "zundo";
import type { ImageLayer, Layer, MockupConfig, PrintZoneSpec, TextLayer, ZoneDesign } from "@/lib/schemas/mockup-config";
import type { UvLayoutData } from "@/lib/uv-layout/compute";

export interface ConfiguratorInit {
  zones: PrintZoneSpec[];
  colorId: string | null;
  options: Record<string, string>;
  quantity: number;
  /** Couleur d'encre par défaut (contrastée avec le support) */
  defaultInk: string;
  /** Couleur du support (affichée sous le gabarit 2D) */
  supportHex: string;
  /** Maquette déjà enregistrée (lien partagé) */
  mockup?: SavedMockup | null;
  /** Calques et options d'une maquette enregistrée */
  config?: MockupConfig | null;
  /** Patrons UV calculés par le serveur (unités UV), par slug de zone */
  uvLayouts?: Record<string, UvLayoutData>;
}

/** Patron serveur (unités UV) → patron en mm de la zone. */
function toMmLayout(zone: PrintZoneSpec, data: UvLayoutData): UvLayout {
  const w = zone.widthMm;
  const h = zone.heightMm;
  return {
    outline: data.outline.map((poly) => poly.map((ring) => ring.map((v, i) => (i % 2 === 0 ? v * w : v * h)))),
    islands: data.islands.map((i) => ({ x: i.x * w, y: i.y * h, w: i.w * w, h: i.h * h })),
    upRotation: data.upRotation,
    mirror: data.mirror,
  };
}

/** Patron UV d'une zone (en mm, repère de la zone), calculé par le serveur à partir du modèle 3D. */
export interface UvLayout {
  /** Contours des pièces : polygones (anneau extérieur puis trous), anneaux à plat x0,y0,x1,y1… en mm */
  outline: number[][][];
  /** Pièces (îlots), la principale (devant du produit) en premier */
  islands: { x: number; y: number; w: number; h: number }[];
  /**
   * Rotation d'affichage du gabarit (degrés) pour que le haut du produit soit en haut de l'écran :
   * certains modèles ont un patron déplié tête en bas ou couché.
   */
  upRotation: 0 | 90 | 180 | 270;
  /** Patron déplié en miroir : le gabarit est affiché retourné et les éléments dessinés retournés, pour se lire à l'endroit */
  mirror: boolean;
}

/** Image importée pendant la session, réutilisable (bibliothèque du panneau de gauche). */
export interface LibraryItem {
  key: string;
  name: string;
  url: string;
  pxW: number;
  pxH: number;
}

export type EditorTool = "select" | "hand";

export interface SavedMockup {
  token: string;
  reference: string;
  /** Ce navigateur a créé la maquette : il peut l'enregistrer à nouveau et l'exporter */
  canEdit: boolean;
}

interface ConfiguratorState {
  zones: PrintZoneSpec[];
  config: MockupConfig;
  activeZone: string;
  selectedId: string | null;
  snap: boolean;
  defaultInk: string;
  supportHex: string;
  mockup: SavedMockup | null;
  /** Configuration au dernier enregistrement (pour savoir s'il reste des modifications) */
  savedConfig: MockupConfig | null;
  /** Incrémenté quand une image finit de se décoder : force le redessin des textures */
  imagesVersion: number;
  uvLayouts: Record<string, UvLayout>;
  library: LibraryItem[];
  tool: EditorTool;
  /** Zoom du gabarit (1 = zone entière visible) et décalage en px */
  view: { zoom: number; panX: number; panY: number };
  /** Aperçu : masque repères et sélection */
  preview: boolean;

  setActiveZone: (slug: string) => void;
  select: (id: string | null) => void;
  setColor: (colorId: string, hex: string, ink: string) => void;
  setOption: (code: string, valueId: string) => void;
  setQuantity: (q: number) => void;
  toggleSnap: () => void;

  addImageLayer: (layer: Omit<ImageLayer, "xMm" | "yMm" | "wMm" | "hMm" | "rotationDeg" | "opacity" | "flipX" | "kind">) => void;
  addTextLayer: (text?: string) => void;
  updateLayer: (id: string, patch: Partial<ImageLayer> | Partial<TextLayer>) => void;
  removeLayer: (id: string) => void;
  duplicateLayer: (id: string) => void;
  moveLayer: (id: string, direction: "up" | "down") => void;
  centerLayer: (id: string, axis: "x" | "y" | "both") => void;
  bumpImages: () => void;
  markSaved: (mockup: SavedMockup, config: MockupConfig) => void;
  addToLibrary: (item: LibraryItem, image: RegisteredImage) => void;
  /** Pose une image de la bibliothèque sur la zone active */
  placeFromLibrary: (key: string) => void;
  setTool: (tool: EditorTool) => void;
  setView: (view: Partial<{ zoom: number; panX: number; panY: number }>) => void;
  togglePreview: () => void;
}

/** Images décodées par id de calque (hors historique). */
export interface RegisteredImage {
  image: ImageBitmap | HTMLImageElement;
  /** URL affichable (blob: local ou URL signée du serveur) */
  url: string;
  /** Fichier à envoyer au serveur tant qu'il n'a pas d'uploadId */
  upload?: Blob;
  /** Identifiant serveur une fois envoyé (partagé par tous les calques qui utilisent cette image) */
  uploadId?: string;
}
/** Images de la bibliothèque par clé (un même objet peut servir à plusieurs calques). */
export const libraryImages = new Map<string, RegisteredImage>();
export const imageRegistry = new Map<string, RegisteredImage>();

let counter = 0;
const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

/**
 * Où poser un nouvel élément : sur la plus grande pièce du patron (devant d'un t-shirt…),
 * sinon au centre de la zone utile (hors marge de sécurité).
 */
function placementBox(state: ConfiguratorState, zone: PrintZoneSpec) {
  const island = state.uvLayouts[zone.slug]?.islands[0];
  // Une seule pièce qui couvre presque toute la zone (carte, bande de mug) : on garde la zone utile.
  if (island && island.w * island.h < zone.widthMm * zone.heightMm * 0.8) {
    const rot = state.uvLayouts[zone.slug]?.upRotation ?? 0;
    const sideways = rot === 90 || rot === 270;
    // Le haut du produit peut être en bas ou sur le côté du patron : on vise le « haut de poitrine » dans le bon sens.
    const towardTop = rot === 0 ? { dx: 0, dy: -0.1 } : rot === 180 ? { dx: 0, dy: 0.1 } : rot === 90 ? { dx: -0.1, dy: 0 } : { dx: 0.1, dy: 0 };
    return {
      cx: island.x + island.w * (0.5 + towardTop.dx),
      cy: island.y + island.h * (0.5 + towardTop.dy),
      w: (sideways ? island.h : island.w) * 0.75,
      h: (sideways ? island.w : island.h) * 0.75,
      // Élément droit à l'écran : rotation inverse de celle du gabarit (même sens si le patron est en miroir).
      rot: state.uvLayouts[zone.slug]?.mirror ? rot : (360 - rot) % 360,
    };
  }
  return { cx: zone.widthMm / 2, cy: zone.heightMm / 2, w: zone.widthMm - 2 * zone.safeMarginMm, h: zone.heightMm - 2 * zone.safeMarginMm, rot: 0 };
}

function zoneOf(state: ConfiguratorState, slug = state.activeZone): PrintZoneSpec | undefined {
  return state.zones.find((z) => z.slug === slug);
}

function withZone(config: MockupConfig, slug: string, fn: (design: ZoneDesign) => ZoneDesign): MockupConfig {
  const current = config.zones[slug] ?? { layers: [] };
  return { ...config, zones: { ...config.zones, [slug]: fn(current) } };
}

/** Retrouve la zone qui contient un calque. */
function findLayer(config: MockupConfig, id: string): { slug: string; layer: Layer; index: number } | null {
  for (const [slug, design] of Object.entries(config.zones)) {
    const index = design.layers.findIndex((l) => l.id === id);
    if (index >= 0) return { slug, layer: design.layers[index]!, index };
  }
  return null;
}

export function createConfiguratorStore(init: ConfiguratorInit) {
  return create<ConfiguratorState>()(
    temporal(
      (set, get) => ({
        zones: init.zones,
        config: init.config ?? { v: 2, colorId: init.colorId, options: init.options, quantity: init.quantity, zones: {} },
        activeZone: init.zones[0]?.slug ?? "",
        selectedId: null,
        snap: true,
        defaultInk: init.defaultInk,
        supportHex: init.supportHex,
        mockup: init.mockup ?? null,
        savedConfig: init.mockup && init.config ? init.config : null,
        imagesVersion: 0,
        uvLayouts: Object.fromEntries(init.zones.flatMap((z) => (init.uvLayouts?.[z.slug] ? [[z.slug, toMmLayout(z, init.uvLayouts[z.slug]!)]] : []))),
        library: [],
        tool: "select",
        view: { zoom: 1, panX: 0, panY: 0 },
        preview: false,

        setActiveZone: (slug) => set({ activeZone: slug, selectedId: null }),
        select: (id) => set({ selectedId: id }),
        setColor: (colorId, hex, ink) => set((s) => ({ config: { ...s.config, colorId }, defaultInk: ink, supportHex: hex })),
        setOption: (code, valueId) => set((s) => ({ config: { ...s.config, options: { ...s.config.options, [code]: valueId } } })),
        setQuantity: (quantity) => set((s) => ({ config: { ...s.config, quantity: Math.max(1, Math.round(quantity) || 1) } })),
        toggleSnap: () => set((s) => ({ snap: !s.snap })),
        bumpImages: () => set((s) => ({ imagesVersion: s.imagesVersion + 1 })),
        markSaved: (mockup, config) => set({ mockup, savedConfig: config }),
        addToLibrary: (item, image) => {
          libraryImages.set(item.key, image);
          set((s) => ({ library: [item, ...s.library.filter((x) => x.key !== item.key)] }));
        },
        placeFromLibrary: (key) => {
          const item = get().library.find((x) => x.key === key);
          const image = libraryImages.get(key);
          if (!item || !image) return;
          const id = newId("i");
          imageRegistry.set(id, image);
          get().addImageLayer({ id, name: item.name, pxW: item.pxW, pxH: item.pxH, ...(image.uploadId ? { uploadId: image.uploadId } : {}) });
          get().bumpImages();
        },
        setTool: (tool) => set({ tool }),
        setView: (view) => set((s) => ({ view: { ...s.view, ...view } })),
        togglePreview: () => set((s) => ({ preview: !s.preview, selectedId: s.preview ? s.selectedId : null })),


        addImageLayer: (input) => {
          const zone = zoneOf(get());
          if (!zone) return;
          // Taille initiale : 60 % de la zone utile, ou 45 % de la plus grande pièce du patron, proportions conservées.
          const target = placementBox(get(), zone);
          const usableW = target.w;
          const usableH = target.h;
          const ratio = input.pxW / input.pxH;
          let wMm = usableW * 0.6;
          let hMm = wMm / ratio;
          if (hMm > usableH * 0.6) {
            hMm = usableH * 0.6;
            wMm = hMm * ratio;
          }
          const layer: ImageLayer = {
            ...input,
            kind: "image",
            xMm: round(target.cx),
            yMm: round(target.cy),
            wMm: round(wMm),
            hMm: round(hMm),
            rotationDeg: target.rot > 180 ? target.rot - 360 : target.rot,
            opacity: 1,
            flipX: false,
          };
          set((s) => ({ config: withZone(s.config, zone.slug, (d) => ({ ...d, layers: [...d.layers, layer] })), selectedId: layer.id }));
        },

        addTextLayer: (text = "Votre texte") => {
          const zone = zoneOf(get());
          if (!zone) return;
          const target = placementBox(get(), zone);
          const layer: TextLayer = {
            id: newId("t"),
            kind: "text",
            text,
            font: "Poppins",
            sizeMm: round(Math.max(4, Math.min(target.h * 0.1, 60))),
            color: get().defaultInk,
            bold: true,
            italic: false,
            align: "center",
            xMm: round(target.cx),
            yMm: round(target.cy),
            rotationDeg: target.rot > 180 ? target.rot - 360 : target.rot,
            opacity: 1,
          };
          set((s) => ({ config: withZone(s.config, zone.slug, (d) => ({ ...d, layers: [...d.layers, layer] })), selectedId: layer.id }));
        },

        updateLayer: (id, patch) =>
          set((s) => {
            const found = findLayer(s.config, id);
            if (!found) return {};
            return {
              config: withZone(s.config, found.slug, (d) => ({
                ...d,
                layers: d.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l)),
              })),
            };
          }),

        removeLayer: (id) =>
          set((s) => {
            const found = findLayer(s.config, id);
            if (!found) return {};
            return {
              config: withZone(s.config, found.slug, (d) => ({ ...d, layers: d.layers.filter((l) => l.id !== id) })),
              selectedId: s.selectedId === id ? null : s.selectedId,
            };
          }),

        duplicateLayer: (id) =>
          set((s) => {
            const found = findLayer(s.config, id);
            if (!found) return {};
            const copy = { ...found.layer, id: newId(found.layer.kind === "image" ? "i" : "t"), xMm: found.layer.xMm + 5, yMm: found.layer.yMm + 5 };
            const source = imageRegistry.get(id);
            if (source) imageRegistry.set(copy.id, source);
            return {
              config: withZone(s.config, found.slug, (d) => ({ ...d, layers: [...d.layers, copy] })),
              selectedId: copy.id,
            };
          }),

        moveLayer: (id, direction) =>
          set((s) => {
            const found = findLayer(s.config, id);
            if (!found) return {};
            return {
              config: withZone(s.config, found.slug, (d) => {
                const layers = [...d.layers];
                const target = direction === "up" ? found.index + 1 : found.index - 1;
                if (target < 0 || target >= layers.length) return d;
                [layers[found.index], layers[target]] = [layers[target]!, layers[found.index]!];
                return { ...d, layers };
              }),
            };
          }),

        centerLayer: (id, axis) => {
          const s = get();
          const found = findLayer(s.config, id);
          const zone = found ? zoneOf(s, found.slug) : undefined;
          if (!found || !zone) return;
          get().updateLayer(id, {
            ...(axis !== "y" ? { xMm: zone.widthMm / 2 } : {}),
            ...(axis !== "x" ? { yMm: zone.heightMm / 2 } : {}),
          });
        },
      }),
      {
        // Seule la configuration entre dans l'historique (pas la sélection ni la zone affichée).
        partialize: (s) => ({ config: s.config }),
        equality: (a, b) => a.config === b.config,
        limit: 80,
      },
    ),
  );
}

export type ConfiguratorStore = ReturnType<typeof createConfiguratorStore>;

export const newLayerId = newId;

function round(n: number) {
  return Math.round(n * 10) / 10;
}
