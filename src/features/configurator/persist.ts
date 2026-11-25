"use client";

/**
 * Enregistrement, rechargement et export d'une maquette, côté navigateur.
 */
import type { MockupConfig } from "@/lib/schemas/mockup-config";
import { createZip } from "@/lib/zip";
import { getCapture, type CaptureAngle } from "./capture-registry";
import { imageRegistry, type ConfiguratorStore, type RegisteredImage } from "./store";

export class PersistError extends Error {}

async function readError(res: Response, fallback: string) {
  try {
    const data = (await res.json()) as { error?: string };
    return data.error ?? fallback;
  } catch {
    return fallback;
  }
}

/** Envoie les logos qui n'ont pas encore d'identifiant serveur, et le reporte sur les calques (hors historique). */
async function uploadPendingImages(store: ConfiguratorStore, onProgress?: (label: string) => void) {
  const pending = Object.values(store.getState().config.zones)
    .flatMap((d) => d.layers)
    .filter((l): l is Extract<typeof l, { kind: "image" }> => l.kind === "image" && !l.uploadId);

  for (const [i, layer] of pending.entries()) {
    const entry = imageRegistry.get(layer.id);
    // Même image posée plusieurs fois : elle n'est envoyée qu'une fois.
    if (entry?.uploadId) {
      setUploadId(store, layer.id, entry.uploadId);
      continue;
    }
    if (!entry?.upload) throw new PersistError("Un logo n'est plus disponible : supprimez-le et ajoutez-le à nouveau.");
    onProgress?.(`Envoi des logos (${i + 1}/${pending.length})…`);
    const body = new FormData();
    body.append("file", entry.upload, "logo");
    body.append("name", layer.name);
    const res = await fetch("/api/uploads", { method: "POST", body });
    if (!res.ok) throw new PersistError(await readError(res, "L'envoi d'un logo a échoué."));
    const { uploadId } = (await res.json()) as { uploadId: string };
    entry.upload = undefined;
    entry.uploadId = uploadId;
    setUploadId(store, layer.id, uploadId);
  }
}

/** L'identifiant d'upload n'est pas une modification de l'utilisateur : hors historique. */
function setUploadId(store: ConfiguratorStore, layerId: string, uploadId: string) {
  const temporal = store.temporal.getState();
  temporal.pause();
  store.getState().updateLayer(layerId, { uploadId });
  temporal.resume();
}

export interface SaveOutcome {
  token: string;
  reference: string;
}

export async function saveMockup(store: ConfiguratorStore, productId: string, onProgress?: (label: string) => void): Promise<SaveOutcome> {
  await uploadPendingImages(store, onProgress);
  onProgress?.("Enregistrement…");
  const { config, mockup } = store.getState();
  const editing = mockup?.canEdit ? mockup.token : null;
  const res = await fetch(editing ? `/api/mockups/${editing}` : "/api/mockups", {
    method: editing ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(editing ? { config } : { productId, config, sourceToken: mockup?.token }),
  });
  if (!res.ok) throw new PersistError(await readError(res, "L'enregistrement a échoué. Vérifiez votre connexion et réessayez."));
  const data = (await res.json()) as SaveOutcome;
  store.getState().markSaved({ token: data.token, reference: data.reference, canEdit: true }, config);
  rememberMockup(data);
  return data;
}

/** « Mes maquettes récentes » sur cet appareil (pas de compte client). */
function rememberMockup(m: SaveOutcome) {
  try {
    const key = "chart:recent-mockups";
    const list = JSON.parse(localStorage.getItem(key) ?? "[]") as SaveOutcome[];
    const next = [m, ...list.filter((x) => x.token !== m.token)].slice(0, 20);
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    /* stockage indisponible (navigation privée) : sans conséquence */
  }
}

/** Charge les logos d'une maquette enregistrée (URLs signées) dans le registre d'images. */
export async function loadSavedImages(store: ConfiguratorStore, config: MockupConfig, uploads: Record<string, string>) {
  const layers = Object.values(config.zones).flatMap((d) => d.layers);
  const loaded = new Map<string, RegisteredImage>();
  await Promise.all(
    Object.entries(uploads).map(async ([uploadId, url]) => {
      try {
        const blob = await (await fetch(url)).blob();
        const image = await createImageBitmap(blob);
        const entry: RegisteredImage = { image, url: URL.createObjectURL(blob), uploadId };
        loaded.set(uploadId, entry);
        const layer = layers.find((l) => l.kind === "image" && l.uploadId === uploadId);
        store.getState().addToLibrary(
          { key: uploadId, name: layer?.kind === "image" ? layer.name : "logo", url: entry.url, pxW: image.width, pxH: image.height },
          entry,
        );
      } catch {
        /* logo illisible : l'élément reste vide, la maquette s'affiche quand même */
      }
    }),
  );
  for (const layer of layers) {
    if (layer.kind === "image" && layer.uploadId && loaded.has(layer.uploadId)) imageRegistry.set(layer.id, loaded.get(layer.uploadId)!);
  }
  store.getState().bumpImages();
}

export type ViewSet = Record<CaptureAngle, string>;

/** Capture les 4 vues, les envoie (filigrane serveur) et renvoie les URLs des vues filigranées. */
export async function exportViews(token: string, size: number): Promise<ViewSet> {
  const capture = getCapture();
  if (!capture) throw new PersistError("L'aperçu 3D n'est pas encore prêt. Patientez quelques secondes.");
  const views = await capture(size);
  const body = new FormData();
  for (const [angle, blob] of Object.entries(views)) body.append(angle.toLowerCase(), blob, `${angle.toLowerCase()}.png`);
  const res = await fetch(`/api/mockups/${token}/export`, { method: "POST", body });
  if (!res.ok) throw new PersistError(await readError(res, "L'export des vues a échoué."));
  return ((await res.json()) as { views: ViewSet }).views;
}

export const VIEW_FILE_NAMES: Record<CaptureAngle, string> = { FRONT: "avant", RIGHT: "droite", BACK: "arriere", LEFT: "gauche" };

/** Télécharge les vues filigranées en fichiers prêts à enregistrer. */
export async function fetchViewFiles(reference: string, views: ViewSet): Promise<File[]> {
  return Promise.all(
    (Object.keys(VIEW_FILE_NAMES) as CaptureAngle[]).map(async (angle) => {
      const blob = await (await fetch(views[angle])).blob();
      return new File([blob], `${reference}-${VIEW_FILE_NAMES[angle]}.png`, { type: "image/png" });
    }),
  );
}

export async function zipFiles(files: File[]): Promise<Blob> {
  const entries = await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
  return new Blob([createZip(entries)], { type: "application/zip" });
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export type DevicePlatform = "android" | "ios" | "desktop";

export function detectPlatform(): DevicePlatform {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  // iPadOS se présente comme un Mac : on le reconnaît à l'écran tactile.
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return "desktop";
}
