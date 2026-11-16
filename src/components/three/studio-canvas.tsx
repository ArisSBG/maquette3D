"use client";

/**
 * Scène studio unique de la page (voir .claude/skills/r3f-product-mockup).
 * NE PAS importer ce fichier directement : passer par `dynamic(..., { ssr: false })`
 * pour que three.js ne soit téléchargé que sur les pages qui affichent de la 3D.
 */
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { AdaptiveDpr, Bounds, ContactShadows, Environment, Lightformer, OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { QualityProfile } from "./webgl";

export interface StudioCanvasProps {
  quality: QualityProfile;
  children: ReactNode;
  /** Clé de recadrage : la caméra se recale quand elle change (ex. slug du produit) */
  fitKey?: string;
  onContextLost?: () => void;
  className?: string;
  /** Dimensions du modèle (m) : dimensionne l'ombre de contact. Absent = pas d'ombre. */
  modelSize?: { x: number; y: number; z: number } | null;
}

/**
 * Éclairage studio procédural : aucun fichier HDR à télécharger (0 octet en 3G, rien à autoriser dans la CSP).
 * Rendu une seule fois dans une cubemap (frames = 1).
 */
function StudioLighting() {
  return (
    <>
      <Environment resolution={256} frames={1}>
        <color attach="background" args={["#20242c"]} />
        {/* Grande boîte à lumière au-dessus */}
        <Lightformer form="rect" intensity={3.2} position={[0, 4, 0]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
        {/* Lumière principale, face avant gauche */}
        <Lightformer form="rect" intensity={2.4} position={[-4, 2, 4]} rotation-y={-Math.PI / 4} scale={[5, 4, 1]} />
        {/* Débouchage à droite */}
        <Lightformer form="rect" intensity={1.2} position={[5, 1, 2]} rotation-y={Math.PI / 2.5} scale={[4, 4, 1]} />
        {/* Contre-jour pour détacher la silhouette */}
        <Lightformer form="rect" intensity={1.6} position={[0, 2, -5]} rotation-y={Math.PI} scale={[6, 3, 1]} />
        {/* Sol clair : remonte de la lumière sous le produit */}
        <Lightformer form="rect" intensity={0.5} position={[0, -3, 0]} rotation-x={-Math.PI / 2} scale={[10, 10, 1]} />
      </Environment>
      <directionalLight position={[2, 4, 3]} intensity={0.6} />
    </>
  );
}

/** Expose le compteur d'images rendues sur le canvas (tests : la scène doit être immobile au repos). */
function FrameCounter() {
  const gl = useThree((s) => s.gl);
  useFrame(() => {
    gl.domElement.dataset.frames = String(gl.info.render.frame);
  });
  return null;
}

function ContextLossWatcher({ onLost }: { onLost?: () => void }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const canvas = gl.domElement;
    const handle = (event: Event) => {
      event.preventDefault();
      onLost?.();
    };
    canvas.addEventListener("webglcontextlost", handle);
    return () => canvas.removeEventListener("webglcontextlost", handle);
  }, [gl, onLost]);
  return null;
}

export default function StudioCanvas({ quality, children, fitKey, onContextLost, className, modelSize }: StudioCanvasProps) {
  const [dpr, setDpr] = useState(quality.dpr[1]);

  return (
    <Canvas
      className={className}
      frameloop="demand"
      dpr={dpr}
      gl={{ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: false, alpha: true }}
      camera={{ fov: 28, near: 0.01, far: 50, position: [0.55, 0.35, 1.6] }}
      // ACES + sortie sRGB : valeurs par défaut de R3F, conservées volontairement.
    >
      <PerformanceMonitor
        bounds={() => [28, 55]}
        onDecline={() => setDpr(quality.dpr[0])}
        onIncline={() => setDpr(quality.dpr[1])}
      />
      <AdaptiveDpr pixelated />
      <FrameCounter />
      <ContextLossWatcher onLost={onContextLost} />
      <StudioLighting />

      <Suspense fallback={null}>
        <Bounds key={fitKey} fit clip observe margin={1.25} maxDuration={0.6}>
          {children}
        </Bounds>
      </Suspense>

      {/* Hors de <Bounds> : l'ombre, plus large que le produit, ne doit pas fausser le cadrage.
          frames = 1 : calculée une seule fois (la recalculer à chaque image annulerait frameloop="demand"). */}
      {modelSize && quality.shadows ? (
        <ContactShadows
          key={`${fitKey}-${modelSize.x}-${modelSize.z}`}
          frames={1}
          position={[0, 0, 0]}
          scale={Math.max(modelSize.x, modelSize.z) * 2.6}
          far={Math.max(modelSize.y, 0.05)}
          blur={2.4}
          opacity={0.3}
          resolution={256}
        />
      ) : null}

      <OrbitControls
        makeDefault
        enablePan={false}
        enableDamping
        dampingFactor={0.12}
        minPolarAngle={Math.PI * 0.12}
        maxPolarAngle={Math.PI * 0.56}
      />
    </Canvas>
  );
}
