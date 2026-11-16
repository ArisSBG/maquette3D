/**
 * Content-Security-Policy compatible WebGL / three.js :
 * - 'wasm-unsafe-eval' : décodeurs meshopt / Draco / Basis (WebAssembly) ;
 * - worker-src blob: : décodeurs lancés dans des Web Workers créés depuis un Blob ;
 * - img-src / connect-src blob: data: : textures générées (CanvasTexture), GLB chargés via fetch ;
 * - le bucket public S3 est autorisé pour les modèles et miniatures, et l'origine S3
 *   pour les URLs pré-signées (lecture des logos, envoi direct des fichiers).
 * Les scripts sont autorisés par nonce (+ 'strict-dynamic' pour les chunks chargés par Next).
 */
export interface CspOptions {
  nonce: string;
  isDev: boolean;
  /** Origines S3 autorisées (ex. http://localhost:9000, https://<compte>.r2.cloudflarestorage.com) */
  storageOrigins: string[];
}

export function buildCsp({ nonce, isDev, storageOrigins }: CspOptions): string {
  const storage = storageOrigins.filter(Boolean).join(" ");
  const directives: Record<string, string> = {
    "default-src": "'self'",
    "script-src": `'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
    // Radix / shadcn et R3F posent des styles inline (positionnement des popovers, canvas).
    "style-src": "'self' 'unsafe-inline'",
    "img-src": `'self' blob: data: ${storage}`.trim(),
    "font-src": "'self' data:",
    "connect-src": `'self' blob: data: ${storage}${isDev ? " ws: wss:" : ""}`.trim(),
    "media-src": "'self' blob:",
    "worker-src": "'self' blob:",
    "object-src": "'none'",
    "base-uri": "'self'",
    "form-action": "'self'",
    "frame-ancestors": "'none'",
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v}`);
  if (!isDev) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

/** Extrait l'origine d'une URL de configuration (ignore les valeurs invalides). */
export function originOf(url: string | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}
