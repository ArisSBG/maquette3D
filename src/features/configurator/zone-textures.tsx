"use client";

/**
 * Applique le design de chaque zone UV sur son mesh `print_zone_*` : une CanvasTexture par zone,
 * redessinée par le compositeur partagé quand la configuration change.
 * Gère aussi la manipulation directe sur le modèle : clic = choisir la zone, glisser = déplacer le calque.
 */
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { renderZone, zoneTextureSize } from "@/lib/compositor/render-zone";
import type { PrintZoneSpec } from "@/lib/schemas/mockup-config";
import { useConfigurator, useConfiguratorStore, useGesture } from "./context";
import { imageRegistry } from "./store";

interface ZoneSurface {
  zone: PrintZoneSpec;
  meshes: THREE.Mesh[];
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  material: THREE.MeshStandardMaterial;
  originals: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  pxPerMm: number;
}

export function ZoneTextures({ scene, maxTextureSize }: { scene: THREE.Object3D; maxTextureSize: number }) {
  const zones = useConfigurator((s) => s.zones);
  const config = useConfigurator((s) => s.config);
  const imagesVersion = useConfigurator((s) => s.imagesVersion);
  const { gl, invalidate } = useThree();

  const surfaces = useMemo(() => {
    const list: ZoneSurface[] = [];
    for (const zone of zones) {
      if (zone.method !== "UV") continue; // DECAL : géré par un composant dédié (à venir)
      const meshes: THREE.Mesh[] = [];
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.name === zone.meshName) meshes.push(m);
      });
      if (meshes.length === 0) continue;

      const { width, height, pxPerMm } = zoneTextureSize(zone.widthMm, zone.heightMm, maxTextureSize);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace; // sinon les logos sortent délavés
      texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
      const material = new THREE.MeshStandardMaterial({
        map: texture,
        transparent: true,
        roughness: 0.85,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
      list.push({ zone, meshes, canvas, texture, material, originals, pxPerMm });
    }
    // Inspection en développement (console : window.__zoneSurfaces)
    if (process.env.NODE_ENV !== "production") (window as unknown as { __zoneSurfaces?: unknown }).__zoneSurfaces = { list, scene };
    return list;
  }, [zones, scene, maxTextureSize, gl]);

  // Pose des matériaux de zone (dans l'effet : le nettoyage peut être rejoué par React en mode strict).
  // Au démontage : retour aux matériaux d'origine et libération de la mémoire GPU.
  useEffect(() => {
    for (const s of surfaces) {
      for (const mesh of s.meshes) {
        if (mesh.material !== s.material) s.originals.set(mesh, mesh.material);
        mesh.material = s.material;
        mesh.visible = true;
        mesh.renderOrder = 1;
      }
    }
    invalidate();
    return () => {
      for (const s of surfaces) {
        for (const [mesh, original] of s.originals) mesh.material = original;
      }
    };
  }, [surfaces, invalidate]);

  useEffect(() => {
    return () => {
      for (const s of surfaces) {
        s.texture.dispose();
        s.material.dispose();
      }
    };
  }, [surfaces]);

  // Redessin à chaque changement de configuration ou d'image chargée.
  useEffect(() => {
    for (const s of surfaces) {
      const ctx = s.canvas.getContext("2d");
      if (!ctx) continue;
      const images = new Map<string, CanvasImageSource>();
      for (const layer of config.zones[s.zone.slug]?.layers ?? []) {
        const entry = imageRegistry.get(layer.id);
        if (entry) images.set(layer.id, entry.image);
      }
      renderZone({ ctx, design: config.zones[s.zone.slug], widthMm: s.zone.widthMm, heightMm: s.zone.heightMm, pxPerMm: s.pxPerMm, images });
      s.texture.needsUpdate = true;
    }
    invalidate(); // frameloop="demand"
  }, [surfaces, config.zones, imagesVersion, invalidate]);

  return null;
}

/**
 * Glisser un calque directement sur le modèle (zones UV) : renvoie les gestionnaires
 * à poser sur le <primitive> du modèle.
 */
export function useDirectManipulation() {
  const store = useConfiguratorStore();
  const gesture = useGesture();
  const controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null;
  const dragging = useRef<{ id: string; zone: PrintZoneSpec; dx: number; dy: number } | null>(null);

  const zoneForMesh = (name: string) => store.getState().zones.find((z) => z.meshName === name && z.method === "UV");
  const toMm = (zone: PrintZoneSpec, uv: THREE.Vector2) => ({ x: uv.x * zone.widthMm, y: (1 - uv.y) * zone.heightMm });

  const end = useCallback(() => {
    const d = dragging.current;
    if (!d) return;
    dragging.current = null;
    if (controls) controls.enabled = true;
    gesture.end(d.id);
  }, [controls, gesture]);

  useEffect(() => {
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [end]);

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    const zone = zoneForMesh(e.object.name);
    if (!zone || !e.uv) return;
    e.stopPropagation();
    const state = store.getState();
    if (state.activeZone !== zone.slug) state.setActiveZone(zone.slug);
    const p = toMm(zone, e.uv);
    // Calque touché : le plus haut dont la boîte contient le point (approximation pour le texte).
    const layers = state.config.zones[zone.slug]?.layers ?? [];
    const hit = [...layers].reverse().find((l) => {
      const w = l.kind === "image" ? l.wMm : l.sizeMm * Math.max(2, l.text.length * 0.6);
      const h = l.kind === "image" ? l.hMm : l.sizeMm * 1.4;
      return Math.abs(p.x - l.xMm) <= w / 2 && Math.abs(p.y - l.yMm) <= h / 2;
    });
    if (!hit) {
      state.select(null);
      return;
    }
    state.select(hit.id);
    dragging.current = { id: hit.id, zone, dx: hit.xMm - p.x, dy: hit.yMm - p.y };
    if (controls) controls.enabled = false;
    gesture.begin(hit.id);
  };

  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    const d = dragging.current;
    if (!d || !e.uv || e.object.name !== d.zone.meshName) return;
    e.stopPropagation();
    const p = toMm(d.zone, e.uv);
    store.getState().updateLayer(d.id, { xMm: round(p.x + d.dx), yMm: round(p.y + d.dy) });
  };

  return { onPointerDown, onPointerMove };
}

function round(n: number) {
  return Math.round(n * 10) / 10;
}
