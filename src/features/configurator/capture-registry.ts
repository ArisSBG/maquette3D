/**
 * Registre de la fonction de capture des 4 vues, SANS dépendance à three.js : importé par
 * persist.ts (bundle principal). La capture elle-même (capture.tsx, three.js) n'est chargée
 * qu'avec la scène 3D, en `dynamic(..., { ssr: false })`. Importer three.js ici le ferait
 * télécharger (~240 Ko gzip) avant même l'affichage du patron.
 */
export type CaptureAngle = "FRONT" | "RIGHT" | "BACK" | "LEFT";
export type CaptureFn = (size: number) => Promise<Record<CaptureAngle, Blob>>;

let captureImpl: CaptureFn | null = null;

/** Capture disponible quand l'aperçu 3D est chargé. */
export function getCapture(): CaptureFn | null {
  return captureImpl;
}

/** Enregistre la capture ; renvoie la fonction de désinscription. */
export function registerCapture(fn: CaptureFn): () => void {
  captureImpl = fn;
  return () => {
    if (captureImpl === fn) captureImpl = null;
  };
}
