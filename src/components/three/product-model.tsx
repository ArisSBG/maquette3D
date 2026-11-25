"use client";

import { useEffect, useLayoutEffect, useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { BASE_MATERIAL_PREFIX, PRINT_ZONE_PREFIX } from "@/lib/assets/budgets";

export interface MaterialSettings {
  roughness?: number;
  metalness?: number;
  sheen?: number;
  clearcoat?: number;
}

export interface ProductModelProps {
  url: string;
  /** Couleur du support (hex) appliquée aux matériaux « base » */
  color: string;
  material?: MaterialSettings | null;
  /** Les zones d'impression restent masquées tant qu'aucun visuel n'y est appliqué. */
  showPrintZones?: boolean;
  /** Masque le modèle (ex. pendant la précompilation de ses shaders) sans le démonter */
  hidden?: boolean;
  onReady?: (info: { size: THREE.Vector3; printZones: string[]; scene: THREE.Object3D }) => void;
  /** Manipulation directe (configurateur) */
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerMove?: (e: ThreeEvent<PointerEvent>) => void;
}

type PbrMaterial = THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;

function isPbr(m: THREE.Material): m is PbrMaterial {
  return (m as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;
}

function materialsOf(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

/** Libère la mémoire GPU d'un modèle (three.js ne le fait jamais tout seul). */
function disposeScene(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    for (const m of materialsOf(mesh)) {
      for (const value of Object.values(m)) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      m.dispose();
    }
  });
}

/**
 * Libérations en attente, par URL. La libération est différée : en Strict Mode (dev), React démonte
 * puis remonte aussitôt le composant ; le remontage annule alors la libération au lieu de
 * détruire un modèle encore affiché.
 */
const pendingDisposals = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Modèle produit : charge le GLB optimisé (meshopt) et teinte le matériau « base ».
 */
export function ProductModel({ url, color, material, showPrintZones = false, hidden = false, onReady, onPointerDown, onPointerMove }: ProductModelProps) {
  // useDraco = false : aucun décodeur chargé depuis un CDN externe ; meshopt est embarqué.
  const { scene } = useGLTF(url, false, true);
  const invalidate = useThree((s) => s.invalidate);

  const info = useMemo(() => {
    const box = new THREE.Box3().setFromObject(scene);
    const size = box.getSize(new THREE.Vector3());
    const baseMaterials: PbrMaterial[] = [];
    const allMaterials: PbrMaterial[] = [];
    const printZones: THREE.Mesh[] = [];

    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.name.startsWith(PRINT_ZONE_PREFIX)) {
        printZones.push(mesh);
        return;
      }
      for (const m of materialsOf(mesh)) {
        if (!isPbr(m)) continue;
        allMaterials.push(m);
        if (m.name.toLowerCase().startsWith(BASE_MATERIAL_PREFIX)) baseMaterials.push(m);
      }
    });
    // Sans matériau « base », toute la pièce prend la couleur du support.
    return { size, tinted: baseMaterials.length > 0 ? baseMaterials : allMaterials, printZones };
  }, [scene]);

  useLayoutEffect(() => {
    for (const m of info.tinted) {
      m.color.set(color);
      if (material?.roughness != null) m.roughness = material.roughness;
      if (material?.metalness != null) m.metalness = material.metalness;
      const physical = m as THREE.MeshPhysicalMaterial;
      if (physical.isMeshPhysicalMaterial) {
        if (material?.sheen != null) physical.sheen = material.sheen;
        if (material?.clearcoat != null) physical.clearcoat = material.clearcoat;
      }
      // Pas de needsUpdate : couleur et rugosité sont des uniforms, et three.js recompile de lui-même
      // quand sheen / clearcoat passent de 0 à une valeur positive. Forcer needsUpdate relançait la
      // résolution du programme à chaque changement de couleur.
    }
    // frameloop="demand" : une mutation hors React ne redessine rien sans invalidate().
    invalidate();
  }, [info, color, material, invalidate]);

  useLayoutEffect(() => {
    scene.visible = !hidden;
    invalidate();
  }, [scene, hidden, invalidate]);

  useLayoutEffect(() => {
    for (const mesh of info.printZones) mesh.visible = showPrintZones;
    invalidate();
  }, [info, showPrintZones, invalidate]);

  useEffect(() => {
    onReady?.({ size: info.size, printZones: info.printZones.map((m) => m.name), scene });
  }, [info, onReady, scene]);

  useEffect(() => {
    const pending = pendingDisposals.get(url);
    if (pending) {
      clearTimeout(pending);
      pendingDisposals.delete(url);
    }
    return () => {
      // Changement de produit ou sortie de page : on vide le cache et la mémoire GPU.
      pendingDisposals.set(
        url,
        setTimeout(() => {
          pendingDisposals.delete(url);
          disposeScene(scene);
          useGLTF.clear(url);
        }, 200),
      );
    };
  }, [scene, url]);

  return <primitive object={scene} onPointerDown={onPointerDown} onPointerMove={onPointerMove} />;
}
