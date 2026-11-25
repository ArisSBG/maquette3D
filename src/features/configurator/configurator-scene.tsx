"use client";

/**
 * Scène 3D du configurateur (chargée en `dynamic(..., { ssr: false })`).
 * Modèle + textures de zones + manipulation directe, dans l'unique canvas de la page.
 */
import { useCallback, useEffect, useState } from "react";
import { useGLTF } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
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

/**
 * Précompile les shaders du modèle (matériaux de zone compris) en parallèle, via
 * KHR_parallel_shader_compile, avant son premier affichage : sans cela, le premier rendu attend
 * la compilation de chaque programme et fige la page (jusqu'à 750 ms par programme mesurés).
 */
function ShaderWarmup({ target, onDone }: { target: THREE.Object3D; onDone: () => void }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let cancelled = false;
    // compile() ne parcourt que les objets visibles : visible le temps de la collecte (synchrone).
    const was = target.visible;
    target.visible = true;
    const pending = gl.compileAsync(target, camera, scene);
    target.visible = was;
    void pending.finally(() => {
      if (!cancelled) onDone();
    });
    return () => {
      cancelled = true;
    };
  }, [gl, scene, camera, target, onDone]);
  return null;
}

function ManipulableModel({ modelUrl, color, material, hidden, onLoaded }: Pick<ConfiguratorSceneProps, "modelUrl" | "color" | "material"> & { hidden: boolean; onLoaded: (scene: THREE.Object3D, size: THREE.Vector3) => void }) {
  const handlers = useDirectManipulation();
  const onReady = useCallback(
    (info: { scene: THREE.Object3D; size: THREE.Vector3 }) => onLoaded(info.scene, info.size),
    [onLoaded],
  );
  return <ProductModel url={modelUrl} color={color} material={material} showPrintZones hidden={hidden} onReady={onReady} {...handlers} />;
}

export default function ConfiguratorScene({ quality, modelUrl, fitKey, color, material, onReady, onContextLost }: ConfiguratorSceneProps) {
  // Téléchargement du modèle lancé tout de suite, en parallèle de l'éclairage : sans cela, il
  // n'attaque qu'une fois l'éclairage prêt (même zone d'attente Suspense). Même cache que useGLTF.
  useGLTF.preload(modelUrl, false, true);
  const [scene, setScene] = useState<THREE.Object3D | null>(null);
  const [size, setSize] = useState<{ x: number; y: number; z: number } | null>(null);
  const [warm, setWarm] = useState(false);

  const handleLoaded = useCallback((s: THREE.Object3D, sz: THREE.Vector3) => {
    setScene(s);
    setSize({ x: sz.x, y: sz.y, z: sz.z });
  }, []);
  const handleWarm = useCallback(() => {
    setWarm(true);
    onReady?.();
  }, [onReady]);

  return (
    <StudioCanvas quality={quality} fitKey={fitKey} modelSize={size} onContextLost={onContextLost} className="touch-none">
      <ManipulableModel modelUrl={modelUrl} color={color} material={material} hidden={!warm} onLoaded={handleLoaded} />
      {scene ? <ZoneTextures scene={scene} maxTextureSize={quality.zoneTextureSize} /> : null}
      {/* Après ZoneTextures : ses matériaux sont déjà posés quand la précompilation démarre. */}
      {scene && !warm ? <ShaderWarmup target={scene} onDone={handleWarm} /> : null}
      {scene ? <CaptureBridge target={scene} /> : null}
    </StudioCanvas>
  );
}
