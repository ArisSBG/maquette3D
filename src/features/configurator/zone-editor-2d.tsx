"use client";

/**
 * Gabarit 2D de la zone d'impression (« tapis de coupe ») : on y place logos et textes à l'échelle réelle.
 * Le dessin passe par le même compositeur que la texture 3D : ce qui est vu ici est ce qui est plaqué sur le modèle.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { RotateCw } from "lucide-react";
import { measureTextLayer, renderZone } from "@/lib/compositor/render-zone";
import type { Layer, PrintZoneSpec } from "@/lib/schemas/mockup-config";
import { cn } from "@/lib/utils";
import { useConfigurator, useConfiguratorStore, useGesture, useHistory } from "./context";
import { imageRegistry } from "./store";

const PAD = 28; // marge écran autour de la zone (px), pour les traits de coupe et les cotes
const SNAP_PX = 6;

type Box = { wMm: number; hMm: number };

let measureCtx: CanvasRenderingContext2D | null = null;
function layerBox(layer: Layer): Box {
  if (layer.kind === "image") return { wMm: layer.wMm, hMm: layer.hMm };
  measureCtx ??= document.createElement("canvas").getContext("2d");
  return measureCtx ? measureTextLayer(measureCtx, layer) : { wMm: layer.sizeMm * 4, hMm: layer.sizeMm * 1.2 };
}

/** Point (mm) dans le repère local du calque (rotation annulée). */
function toLocal(layer: Layer, x: number, y: number) {
  const a = (-layer.rotationDeg * Math.PI) / 180;
  const dx = x - layer.xMm;
  const dy = y - layer.yMm;
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
}

function hitTest(layers: Layer[], x: number, y: number, tolMm: number): Layer | undefined {
  return [...layers].reverse().find((l) => {
    const b = layerBox(l);
    const p = toLocal(l, x, y);
    return Math.abs(p.x) <= b.wMm / 2 + tolMm && Math.abs(p.y) <= b.hMm / 2 + tolMm;
  });
}

type Drag =
  | { mode: "move"; id: string; dx: number; dy: number }
  | { mode: "resize"; id: string; startDist: number; startW: number; startH: number; startSize: number }
  | { mode: "rotate"; id: string };

export function ZoneEditor2D({ className }: { className?: string }) {
  const store = useConfiguratorStore();
  const zones = useConfigurator((s) => s.zones);
  const activeZone = useConfigurator((s) => s.activeZone);
  const design = useConfigurator((s) => s.config.zones[s.activeZone]);
  const selectedId = useConfigurator((s) => s.selectedId);
  const snap = useConfigurator((s) => s.snap);
  const imagesVersion = useConfigurator((s) => s.imagesVersion);
  const supportHex = useConfigurator((s) => s.supportHex);
  const gesture = useGesture();
  const history = useHistory();

  const zone = zones.find((z) => z.slug === activeZone);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [avail, setAvail] = useState({ w: 0, h: 0 });
  const [guides, setGuides] = useState<{ v: boolean; h: boolean }>({ v: false, h: false });
  const drag = useRef<Drag | null>(null);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setAvail({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Échelle d'affichage : la zone entière tient dans l'espace disponible.
  const scale = useMemo(() => {
    if (!zone || avail.w === 0) return 0;
    return Math.max(0.2, Math.min((avail.w - PAD * 2) / zone.widthMm, (avail.h - PAD * 2) / zone.heightMm));
  }, [zone, avail]);

  // Dessin du design (compositeur partagé), en haute définition sur les écrans denses.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !zone || scale === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxPerMm = scale * dpr;
    canvas.width = Math.round(zone.widthMm * pxPerMm);
    canvas.height = Math.round(zone.heightMm * pxPerMm);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const images = new Map<string, CanvasImageSource>();
    for (const l of design?.layers ?? []) {
      const e = imageRegistry.get(l.id);
      if (e) images.set(l.id, e.image);
    }
    renderZone({ ctx, design, widthMm: zone.widthMm, heightMm: zone.heightMm, pxPerMm, images });
  }, [zone, design, scale, imagesVersion]);

  const toMm = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const rect = canvasRef.current!.getBoundingClientRect();
      return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
    },
    [scale],
  );

  const onPointerDown = (e: ReactPointerEvent) => {
    if (!zone || !canvasRef.current) return;
    const p = toMm(e);
    const hit = hitTest(design?.layers ?? [], p.x, p.y, 2 / scale);
    store.getState().select(hit?.id ?? null);
    if (!hit) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { mode: "move", id: hit.id, dx: hit.xMm - p.x, dy: hit.yMm - p.y };
    gesture.begin(hit.id);
  };

  /** Poignées de la sélection : le type de geste est lu sur l'attribut data-handle. */
  const onHandleDown = (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
    const mode = e.currentTarget.dataset.handle === "rotate" ? "rotate" : "resize";
    const layer = design?.layers.find((l) => l.id === selectedId);
    if (!layer) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toMm(e);
    if (mode === "rotate") drag.current = { mode: "rotate", id: layer.id };
    else
      drag.current = {
        mode: "resize",
        id: layer.id,
        startDist: Math.hypot(p.x - layer.xMm, p.y - layer.yMm) || 1,
        startW: layer.kind === "image" ? layer.wMm : 0,
        startH: layer.kind === "image" ? layer.hMm : 0,
        startSize: layer.kind === "text" ? layer.sizeMm : 0,
      };
    gesture.begin(layer.id);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || !zone) return;
    const p = toMm(e);
    const layer = store.getState().config.zones[zone.slug]?.layers.find((l) => l.id === d.id);
    if (!layer) return;
    const update = store.getState().updateLayer;

    if (d.mode === "move") {
      let x = p.x + d.dx;
      let y = p.y + d.dy;
      const tol = SNAP_PX / scale;
      const v = snap && Math.abs(x - zone.widthMm / 2) < tol;
      const h = snap && Math.abs(y - zone.heightMm / 2) < tol;
      if (v) x = zone.widthMm / 2;
      if (h) y = zone.heightMm / 2;
      setGuides({ v, h });
      update(d.id, { xMm: round(x), yMm: round(y) });
    } else if (d.mode === "resize") {
      const k = Math.max(0.05, Math.hypot(p.x - layer.xMm, p.y - layer.yMm) / d.startDist);
      if (layer.kind === "image") update(d.id, { wMm: round(d.startW * k), hMm: round(d.startH * k) });
      else update(d.id, { sizeMm: round(Math.max(1, d.startSize * k)) });
    } else {
      let deg = (Math.atan2(p.y - layer.yMm, p.x - layer.xMm) * 180) / Math.PI + 90;
      if (deg > 180) deg -= 360;
      // Magnétisme tous les 15° (maintenir Maj pour une rotation libre)
      if (!e.shiftKey) {
        const snapped = Math.round(deg / 15) * 15;
        if (Math.abs(snapped - deg) < 4) deg = snapped;
      }
      update(d.id, { rotationDeg: Math.round(deg) });
    }
  };

  const onPointerUp = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setGuides({ v: false, h: false });
    gesture.end(d.id);
  };

  // Clavier : flèches (1 mm, Maj = 10 mm), Suppr, Ctrl+Z / Ctrl+Y
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      const s = store.getState();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) history.redo();
        else history.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        history.redo();
        return;
      }
      if (!s.selectedId) return;
      const layer = Object.values(s.config.zones).flatMap((d) => d.layers).find((l) => l.id === s.selectedId);
      if (!layer) return;
      const step = e.shiftKey ? 10 : 1;
      const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const mv = moves[e.key];
      if (mv) {
        e.preventDefault();
        s.updateLayer(layer.id, { xMm: round(layer.xMm + mv[0]), yMm: round(layer.yMm + mv[1]) });
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        s.removeLayer(layer.id);
      } else if (e.key === "Escape") {
        s.select(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [store, history]);

  if (!zone) {
    return <div className={cn("grid place-items-center text-sm text-muted-foreground", className)}>Ce produit n&apos;a pas encore de zone d&apos;impression.</div>;
  }

  const selected = design?.layers.find((l) => l.id === selectedId);
  const W = zone.widthMm * scale;
  const H = zone.heightMm * scale;
  const gridStep = pickGridStep(scale); // mm

  return (
    <div ref={wrapRef} className={cn("relative grid place-items-center overflow-hidden select-none", className)} data-testid="zone-editor">
      {scale > 0 ? (
        <div className="relative" style={{ width: W, height: H }}>
          {/* Fond perdu : bande hachurée hors du format fini */}
          {zone.bleedMm > 0 ? (
            <div
              aria-hidden
              className="absolute border border-dashed border-chart-red/50"
              style={{ inset: -zone.bleedMm * scale, backgroundImage: "repeating-linear-gradient(45deg, rgba(226,0,35,.06) 0 4px, transparent 4px 8px)" }}
            />
          ) : null}
          {/* Support (couleur choisie) + grille millimétrée */}
          <div
            aria-hidden
            className="absolute inset-0 shadow-[0_1px_2px_rgba(0,43,106,.08),0_8px_24px_-12px_rgba(0,43,106,.35)]"
            style={{
              backgroundColor: supportHex,
              backgroundImage: `linear-gradient(to right, rgba(0,43,106,.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,43,106,.06) 1px, transparent 1px)`,
              backgroundSize: `${gridStep * scale}px ${gridStep * scale}px`,
            }}
          />
          {/* Marge de sécurité */}
          {zone.safeMarginMm > 0 ? (
            <div aria-hidden className="absolute border border-dashed border-chart-blue/30" style={{ inset: zone.safeMarginMm * scale }} />
          ) : null}
          <CropMarks />

          <canvas
            ref={canvasRef}
            className="absolute inset-0 touch-none"
            style={{ width: W, height: H, cursor: selected ? "move" : "default" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            aria-label={`Gabarit de la zone ${zone.name}, ${zone.widthMm} × ${zone.heightMm} mm`}
            role="img"
          />

          {/* Repères de centrage */}
          {guides.v ? <div aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-chart-yellow" style={{ left: W / 2 }} /> : null}
          {guides.h ? <div aria-hidden className="pointer-events-none absolute inset-x-0 h-px bg-chart-yellow" style={{ top: H / 2 }} /> : null}

          {selected ? (
            <SelectionBox
              layer={selected}
              scale={scale}
              onHandleDown={onHandleDown}
              onMove={onPointerMove}
              onUp={onPointerUp}
            />
          ) : null}

          {/* Cotes */}
          <p className="tabular pointer-events-none absolute left-1/2 -translate-x-1/2 text-[11px] font-semibold text-chart-blue/70" style={{ top: H + 8 }}>
            {fmt(zone.widthMm)} mm
          </p>
          <p
            className="tabular pointer-events-none absolute top-1/2 origin-center text-[11px] font-semibold text-chart-blue/70"
            style={{ left: -PAD + 2, transform: "translateY(-50%) rotate(-90deg)" }}
          >
            {fmt(zone.heightMm)} mm
          </p>
        </div>
      ) : null}
    </div>
  );
}

function SelectionBox({
  layer,
  scale,
  onHandleDown,
  onMove,
  onUp,
}: {
  layer: Layer;
  scale: number;
  onHandleDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onMove: (e: ReactPointerEvent) => void;
  onUp: () => void;
}) {
  const b = layerBox(layer);
  const w = b.wMm * scale;
  const h = b.hMm * scale;
  const handle = "absolute grid size-6 place-items-center rounded-full border-2 border-chart-blue bg-white shadow-sm touch-none";
  return (
    <div
      className="pointer-events-none absolute"
      style={{ left: layer.xMm * scale - w / 2, top: layer.yMm * scale - h / 2, width: w, height: h, transform: `rotate(${layer.rotationDeg}deg)` }}
    >
      <div className="absolute inset-0 outline-2 outline-offset-2 outline-chart-yellow [outline-style:solid]" />
      <button
        type="button"
        aria-label="Faire pivoter"
        data-handle="rotate"
        className={cn(handle, "pointer-events-auto -top-10 left-1/2 -translate-x-1/2 cursor-grab")}
        onPointerDown={onHandleDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
      >
        <RotateCw className="size-3 text-chart-blue" aria-hidden />
      </button>
      <button
        type="button"
        aria-label="Redimensionner"
        data-handle="resize"
        className={cn(handle, "pointer-events-auto -right-3 -bottom-3 cursor-nwse-resize")}
        onPointerDown={onHandleDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
      />
    </div>
  );
}

/** Traits de coupe aux quatre coins (repères d'imprimerie). */
function CropMarks() {
  const corner = "absolute size-3 border-chart-blue/60";
  return (
    <div aria-hidden className="pointer-events-none absolute -inset-4">
      <span className={cn(corner, "top-0 left-0 border-r border-b")} />
      <span className={cn(corner, "top-0 right-0 border-b border-l")} />
      <span className={cn(corner, "bottom-0 left-0 border-t border-r")} />
      <span className={cn(corner, "right-0 bottom-0 border-t border-l")} />
    </div>
  );
}

function pickGridStep(scale: number) {
  // Pas de grille d'au moins ~12 px à l'écran : 1, 5, 10 ou 50 mm.
  for (const step of [1, 5, 10, 50]) if (step * scale >= 12) return step;
  return 100;
}

function fmt(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ",");
}

function round(n: number) {
  return Math.round(n * 10) / 10;
}

export type { PrintZoneSpec };
