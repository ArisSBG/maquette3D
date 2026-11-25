"use client";

/**
 * Applique le design de chaque zone UV sur ses meshes : une CanvasTexture par zone, redessinée
 * par le compositeur partagé quand la configuration change.
 * - « overlay » : patch `print_zone_*` posé au-dessus du support, texture transparente ;
 * - « paint »   : la surface du produit elle-même (patron complet d'un vêtement) ; la texture
 *                 remplace son matériau et la couleur du support est peinte en fond.
 * Le patron UV (pièces, contours, orientation) est calculé par le serveur (src/server/uv-layout.ts).
 * Gère aussi la manipulation directe sur le modèle : clic = choisir la zone, glisser = déplacer l'élément.
 */
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { PRINT_ZONE_PREFIX } from "@/lib/assets/budgets";
import { renderZone, zoneTextureSize } from "@/lib/compositor/render-zone";
import type { PrintZoneSpec } from "@/lib/schemas/mockup-config";
import { useConfigurator, useConfiguratorStore, useGesture } from "./context";
import { imageRegistry } from "./store";

/** Intervalle minimal entre deux envois de texture de zone à la carte graphique */
const TEXTURE_MIN_INTERVAL_MS = 90;

interface ZoneSurface {
  zone: PrintZoneSpec;
  meshes: THREE.Mesh[];
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  material: THREE.MeshStandardMaterial;
  originals: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  pxPerMm: number;
  mode: "overlay" | "paint";
}

/** Noms de meshes d'une zone : un nom, ou plusieurs séparés par des virgules. */
export function zoneMeshNames(zone: Pick<PrintZoneSpec, "meshName">): string[] {
  return zone.meshName
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);
}

export function ZoneTextures({ scene, maxTextureSize }: { scene: THREE.Object3D; maxTextureSize: number }) {
  const zones = useConfigurator((s) => s.zones);
  const config = useConfigurator((s) => s.config);
  const imagesVersion = useConfigurator((s) => s.imagesVersion);
  const supportHex = useConfigurator((s) => s.supportHex);
  const uvLayouts = useConfigurator((s) => s.uvLayouts);
  const { gl, invalidate } = useThree();

  const surfaces = useMemo(() => {
    const list: ZoneSurface[] = [];
    for (const zone of zones) {
      if (zone.method !== "UV") continue; // DECAL : géré par un composant dédié (à venir)
      const names = new Set(zoneMeshNames(zone));
      const meshes: THREE.Mesh[] = [];
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && names.has(m.name)) meshes.push(m);
      });
      if (meshes.length === 0) continue;
      const mode: ZoneSurface["mode"] = meshes.every((m) => m.name.startsWith(PRINT_ZONE_PREFIX)) ? "overlay" : "paint";

      const { width, height, pxPerMm } = zoneTextureSize(zone.widthMm, zone.heightMm, maxTextureSize);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace; // sinon les logos sortent délavés
      texture.flipY = false; // convention glTF : haut de l'image = v 0 (sinon les pièces apparaissent à l'envers)
      texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());

      let material: THREE.MeshStandardMaterial;
      if (mode === "overlay") {
        material = new THREE.MeshStandardMaterial({
          map: texture,
          transparent: true,
          roughness: 0.85,
          metalness: 0,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          depthWrite: false,
          side: THREE.FrontSide,
        });
      } else {
        // Même rendu que le matériau d'origine (rugosité, brillance…), avec la texture du patron.
        const first = meshes[0]!.material;
        const source = (Array.isArray(first) ? first[0] : first) as THREE.MeshStandardMaterial | undefined;
        material = source?.isMeshStandardMaterial ? (source.clone() as THREE.MeshStandardMaterial) : new THREE.MeshStandardMaterial({ roughness: 0.9 });
        material.map = texture;
        material.color.set("#ffffff");
        material.transparent = false;
      }
      list.push({ zone, meshes, canvas, texture, material, originals: new Map(), pxPerMm, mode });
    }
    // Inspection en développement (console : window.__zoneSurfaces)
    if (process.env.NODE_ENV !== "production") (window as unknown as { __zoneSurfaces?: unknown }).__zoneSurfaces = { list, scene };
    return list;
  }, [zones, scene, maxTextureSize, gl]);

  // Pose des matériaux de zone (dans l'effet : le nettoyage peut être rejoué par React en mode strict).
  // Au démontage : retour aux matériaux d'origine.
  useEffect(() => {
    for (const s of surfaces) {
      for (const mesh of s.meshes) {
        if (mesh.material !== s.material) s.originals.set(mesh, mesh.material);
        mesh.material = s.material;
        mesh.visible = true;
        if (s.mode === "overlay") mesh.renderOrder = 1;
      }
    }
    invalidate();
    return () => {
      for (const s of surfaces) for (const [mesh, original] of s.originals) mesh.material = original;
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

  // Redessin à chaque changement de configuration, d'image chargée ou de couleur du support.
  // Limité à un envoi toutes les TEXTURE_MIN_INTERVAL_MS : chaque redessin renvoie toute la texture (2048 px)
  // à la carte graphique ; empilés pendant un glisser, ces envois la saturent et figent la page.
  // Le dernier état est toujours dessiné (envoi différé en fin de rafale).
  const lastUpload = useRef(0);
  useEffect(() => {
    const wait = Math.max(0, lastUpload.current + TEXTURE_MIN_INTERVAL_MS - performance.now());
    const timer = setTimeout(() => requestAnimationFrame(() => {
    lastUpload.current = performance.now();
    for (const s of surfaces) {
      const ctx = s.canvas.getContext("2d");
      if (!ctx) continue;
      const images = new Map<string, CanvasImageSource>();
      for (const layer of config.zones[s.zone.slug]?.layers ?? []) {
        const entry = imageRegistry.get(layer.id);
        if (entry) images.set(layer.id, entry.image);
      }
      if (s.mode === "paint") {
        ctx.fillStyle = supportHex;
        ctx.fillRect(0, 0, s.canvas.width, s.canvas.height);
      }
      renderZone({
        ctx,
        design: config.zones[s.zone.slug],
        widthMm: s.zone.widthMm,
        heightMm: s.zone.heightMm,
        pxPerMm: s.pxPerMm,
        images,
        clear: s.mode === "overlay",
        // Patron déplié en miroir (calculé par le serveur) : le design est dessiné retourné.
        mirror: uvLayouts[s.zone.slug]?.mirror ?? false,
      });
      s.texture.needsUpdate = true;
    }
    invalidate(); // frameloop="demand"
    }), wait);
    return () => clearTimeout(timer);
  }, [surfaces, config.zones, imagesVersion, supportHex, uvLayouts, invalidate]);

  return null;
}

/**
 * Glisser un élément directement sur le modèle (zones UV) : renvoie les gestionnaires
 * à poser sur le <primitive> du modèle.
 */
export function useDirectManipulation() {
  const store = useConfiguratorStore();
  const gesture = useGesture();
  const controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null;
  const dragging = useRef<{ id: string; zone: PrintZoneSpec; dx: number; dy: number } | null>(null);

  const zoneForMesh = (name: string) => store.getState().zones.find((z) => z.method === "UV" && zoneMeshNames(z).includes(name));
  const toMm = (zone: PrintZoneSpec, uv: THREE.Vector2) => ({ x: uv.x * zone.widthMm, y: uv.y * zone.heightMm });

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
    const state = store.getState();
    const p = toMm(zone, e.uv);
    // Élément touché : le plus haut dont la boîte contient le point (approximation pour le texte).
    const layers = state.config.zones[zone.slug]?.layers ?? [];
    const hit = [...layers].reverse().find((l) => {
      const w = l.kind === "image" ? l.wMm : l.sizeMm * Math.max(2, l.text.length * 0.6);
      const h = l.kind === "image" ? l.hMm : l.sizeMm * 1.4;
      return Math.abs(p.x - l.xMm) <= w / 2 && Math.abs(p.y - l.yMm) <= h / 2;
    });
    // Pas d'élément sous le doigt : on laisse tourner le produit.
    if (!hit) return;
    e.stopPropagation();
    if (state.activeZone !== zone.slug) state.setActiveZone(zone.slug);
    state.select(hit.id);
    dragging.current = { id: hit.id, zone, dx: hit.xMm - p.x, dy: hit.yMm - p.y };
    if (controls) controls.enabled = false;
    gesture.begin(hit.id);
  };

  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    const d = dragging.current;
    if (!d || !e.uv || !zoneMeshNames(d.zone).includes(e.object.name)) return;
    e.stopPropagation();
    const p = toMm(d.zone, e.uv);
    store.getState().updateLayer(d.id, { xMm: round(p.x + d.dx), yMm: round(p.y + d.dy) });
  };

  return { onPointerDown, onPointerMove };
}

function round(n: number) {
  return Math.round(n * 10) / 10;
}
