"use client";

/**
 * Captures des 4 vues (avant / droite / arrière / gauche) à résolution fixe, depuis l'unique
 * renderer de la page : pas de second contexte WebGL. Le canvas est temporairement redimensionné
 * (sans toucher à sa taille CSS), on rend chaque angle et on lit l'image dans la même tâche
 * (le buffer de dessin est encore valide, inutile de garder preserveDrawingBuffer).
 * Le tone mapping et l'espace couleur sont donc exactement ceux de l'écran.
 */
import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

export type CaptureAngle = "FRONT" | "RIGHT" | "BACK" | "LEFT";
export type CaptureFn = (size: number) => Promise<Record<CaptureAngle, Blob>>;

let captureImpl: CaptureFn | null = null;

/** Capture disponible quand l'aperçu 3D est chargé. */
export function getCapture(): CaptureFn | null {
  return captureImpl;
}

const DIRECTIONS: Record<CaptureAngle, THREE.Vector3> = {
  FRONT: new THREE.Vector3(0, 0.18, 1),
  RIGHT: new THREE.Vector3(1, 0.18, 0),
  BACK: new THREE.Vector3(0, 0.18, -1),
  LEFT: new THREE.Vector3(-1, 0.18, 0),
};

async function dataUrlToBlob(url: string): Promise<Blob> {
  return (await fetch(url)).blob();
}

export function CaptureBridge({ target }: { target: THREE.Object3D }) {
  const { gl, scene, invalidate } = useThree();

  useEffect(() => {
    const capture: CaptureFn = async (size) => {
      const box = new THREE.Box3().setFromObject(target);
      const center = box.getCenter(new THREE.Vector3());
      const radius = box.getSize(new THREE.Vector3()).length() / 2;
      const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
      const distance = (radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.08;

      const prevSize = gl.getSize(new THREE.Vector2());
      const prevRatio = gl.getPixelRatio();
      const prevBackground = scene.background;
      const urls = {} as Record<CaptureAngle, string>;
      try {
        gl.setPixelRatio(1);
        gl.setSize(size, size, false);
        scene.background = new THREE.Color("#F3F5F9");
        for (const angle of Object.keys(DIRECTIONS) as CaptureAngle[]) {
          camera.position.copy(center).addScaledVector(DIRECTIONS[angle].clone().normalize(), distance);
          camera.lookAt(center);
          camera.updateMatrixWorld();
          gl.render(scene, camera);
          urls[angle] = gl.domElement.toDataURL("image/png");
        }
      } finally {
        scene.background = prevBackground;
        gl.setPixelRatio(prevRatio);
        gl.setSize(prevSize.x, prevSize.y, false);
        invalidate();
      }
      const entries = await Promise.all((Object.keys(urls) as CaptureAngle[]).map(async (a) => [a, await dataUrlToBlob(urls[a])] as const));
      return Object.fromEntries(entries) as Record<CaptureAngle, Blob>;
    };
    captureImpl = capture;
    return () => {
      if (captureImpl === capture) captureImpl = null;
    };
  }, [gl, scene, target, invalidate]);

  return null;
}
