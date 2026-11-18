"use client";

/**
 * Scène 3D du configurateur (chargée en `dynamic(..., { ssr: false })`).
 * Modèle + textures de zones + manipulation directe, dans l'unique canvas de la page.
 */
import { useCallback, useState } from "react";
import type * as THREE from "three";
import { ProductModel, type MaterialSettings } from "@/components/three/product-model";
import StudioCanvas from "@/components/three/studio-canvas";
import type { QualityProfile } from "@/components/three/webgl";
import { CaptureBridge } from "./capture";
import { useDirectManipulation, ZoneTextures } from "./zone-textures";

export interface ConfiguratorSceneProps {
  quality: QualityProfile;
  modelUrl: string;
  fitKey: string;
  color: string;
  material?: MaterialSettings | null;
  onReady?: () => void;
  onContextLost?: () => void;
}

function ManipulableModel({ modelUrl, color, material, onLoaded }: Pick<ConfiguratorSceneProps, "modelUrl" | "color" | "material"> & { onLoaded: (scene: THREE.Object3D, size: THREE.Vector3) => void }) {
  const handlers = useDirectManipulation();
  const onReady = useCallback(
    (info: { scene: THREE.Object3D; size: THREE.Vector3 }) => onLoaded(info.scene, info.size),
    [onLoaded],
  );
  return <ProductModel url={modelUrl} color={color} material={material} showPrintZones onReady={onReady} {...handlers} />;
}

export default function ConfiguratorScene({ quality, modelUrl, fitKey, color, material, onReady, onContextLost }: ConfiguratorSceneProps) {
  const [scene, setScene] = useState<THREE.Object3D | null>(null);
  const [size, setSize] = useState<{ x: number; y: number; z: number } | null>(null);

  const handleLoaded = useCallback(
    (s: THREE.Object3D, sz: THREE.Vector3) => {
      setScene(s);
      setSize({ x: sz.x, y: sz.y, z: sz.z });
      onReady?.();
    },
    [onReady],
  );

  return (
    <StudioCanvas quality={quality} fitKey={fitKey} modelSize={size} onContextLost={onContextLost} className="touch-none">
      <ManipulableModel modelUrl={modelUrl} color={color} material={material} onLoaded={handleLoaded} />
      {scene ? <ZoneTextures scene={scene} maxTextureSize={quality.zoneTextureSize} /> : null}
      {scene ? <CaptureBridge target={scene} /> : null}
    </StudioCanvas>
  );
}
