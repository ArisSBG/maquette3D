/** Détection WebGL et profil de qualité (à n'appeler que dans le navigateur). */

export function isWebGLAvailable(): boolean {
  if (typeof window === "undefined" || !window.WebGLRenderingContext) return false;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (!gl) return false;
    // Libère tout de suite ce contexte de test : la page ne doit en garder qu'un seul.
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export type QualityTier = "low" | "high";

export interface QualityProfile {
  tier: QualityTier;
  /** Bornes du device pixel ratio */
  dpr: [number, number];
  /** Côté long maximal des textures de zone générées */
  zoneTextureSize: number;
  /** Résolution des captures hors écran */
  captureSize: number;
  shadows: boolean;
}

/**
 * Profil de départ. On se fie à la capacité de l'appareil (pointeur tactile, mémoire, cœurs),
 * pas au user agent ; PerformanceMonitor ajuste ensuite en fonction des fps réels.
 */
export function detectQuality(): QualityProfile {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const lowMemory = (nav.deviceMemory ?? 8) <= 4;
  const fewCores = (nav.hardwareConcurrency ?? 8) <= 4;

  if (coarse && (lowMemory || fewCores)) {
    return { tier: "low", dpr: [1, 1.5], zoneTextureSize: 1024, captureSize: 1024, shadows: true };
  }
  if (coarse) return { tier: "high", dpr: [1, 1.75], zoneTextureSize: 1024, captureSize: 1600, shadows: true };
  return { tier: "high", dpr: [1, 2], zoneTextureSize: 2048, captureSize: 1600, shadows: true };
}
