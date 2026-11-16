"use client";

/**
 * Point d'entrée 3D chargé à la demande (`dynamic(..., { ssr: false })`) : tout ce qui
 * dépend de three.js passe par ce module, pour rester hors du bundle des autres pages.
 */
import { useCallback, useState } from "react";
import { ProductModel, type ProductModelProps } from "./product-model";
import StudioCanvas from "./studio-canvas";
import type { QualityProfile } from "./webgl";

export interface ProductSceneProps extends ProductModelProps {
  quality: QualityProfile;
  fitKey?: string;
  onContextLost?: () => void;
}

export default function ProductScene({ quality, fitKey, onContextLost, onReady, ...model }: ProductSceneProps) {
  const [size, setSize] = useState<{ x: number; y: number; z: number } | null>(null);

  const handleReady = useCallback<NonNullable<ProductModelProps["onReady"]>>(
    (info) => {
      setSize({ x: info.size.x, y: info.size.y, z: info.size.z });
      onReady?.(info);
    },
    [onReady],
  );

  return (
    <StudioCanvas quality={quality} fitKey={fitKey} onContextLost={onContextLost} modelSize={size} className="touch-none">
      <ProductModel {...model} onReady={handleReady} />
    </StudioCanvas>
  );
}
