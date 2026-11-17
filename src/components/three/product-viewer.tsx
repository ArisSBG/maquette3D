"use client";

/**
 * Visionneuse 3D réutilisable (page produit, lien partagé, back office).
 * Ce composant est léger : three.js n'est téléchargé que lorsque WebGL est disponible.
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Loader2, Move3d, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { MaterialSettings } from "./product-model";
import { detectQuality, isWebGLAvailable, type QualityProfile } from "./webgl";

const ProductScene = dynamic(() => import("./product-scene"), { ssr: false });

export interface ViewerColor {
  id: string;
  name: string;
  hex: string;
  material?: MaterialSettings | null;
}

export interface ProductViewerProps {
  modelUrl: string;
  /** Recadre la caméra quand le produit change */
  fitKey: string;
  color: ViewerColor;
  /** Contenu affiché si WebGL est indisponible (images du produit, formulaire de devis…) */
  fallback: ReactNode;
  className?: string;
}

type Support = { status: "checking" } | { status: "ok"; quality: QualityProfile } | { status: "unsupported" } | { status: "lost" };

export function ProductViewer({ modelUrl, fitKey, color, fallback, className }: ProductViewerProps) {
  const [support, setSupport] = useState<Support>({ status: "checking" });
  const [ready, setReady] = useState(false);
  const [sceneKey, setSceneKey] = useState(0);

  useEffect(() => {
    // Détection côté navigateur uniquement (aucun accès à window pendant le rendu serveur).
    // Détection WebGL : possible seulement dans le navigateur, après l'hydratation (une seule fois).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupport(isWebGLAvailable() ? { status: "ok", quality: detectQuality() } : { status: "unsupported" });
  }, []);

  const handleReady = useCallback(() => setReady(true), []);
  const handleLost = useCallback(() => setSupport({ status: "lost" }), []);

  const reload = () => {
    setReady(false);
    setSceneKey((k) => k + 1);
    setSupport(isWebGLAvailable() ? { status: "ok", quality: detectQuality() } : { status: "unsupported" });
  };

  if (support.status === "unsupported") return <>{fallback}</>;

  return (
    <div
      className={cn(
        "relative isolate overflow-hidden rounded-2xl bg-[radial-gradient(ellipse_at_50%_35%,#ffffff_0%,#eef2f8_55%,#dfe6f1_100%)]",
        className,
      )}
      data-viewer-state={support.status === "ok" ? (ready ? "ready" : "loading") : support.status}
    >
      {support.status === "ok" ? (
        <ProductScene
          key={sceneKey}
          quality={support.quality}
          fitKey={fitKey}
          url={modelUrl}
          color={color.hex}
          material={color.material}
          onReady={handleReady}
          onContextLost={handleLost}
        />
      ) : null}

      {support.status === "lost" ? (
        <div className="absolute inset-0 grid place-items-center bg-white/80 p-6 text-center">
          <div className="space-y-3">
            <p className="font-bold text-chart-blue">L&apos;affichage 3D s&apos;est interrompu.</p>
            <p className="text-sm text-muted-foreground">Votre téléphone a libéré de la mémoire. Votre maquette n&apos;est pas perdue.</p>
            <Button onClick={reload}>
              <RotateCcw aria-hidden /> Relancer la 3D
            </Button>
          </div>
        </div>
      ) : null}

      {support.status !== "lost" && !ready ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center" role="status">
          <span className="flex items-center gap-2 rounded-full bg-white/90 px-4 py-2 text-sm font-semibold text-chart-blue shadow-sm">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Chargement du modèle 3D…
          </span>
        </div>
      ) : null}

      {ready && support.status === "ok" ? (
        <p className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur">
          <Move3d className="size-3.5" aria-hidden /> Faites glisser pour tourner
        </p>
      ) : null}
    </div>
  );
}
