"use client";

import { useRef, useState, type ChangeEvent } from "react";
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  ArrowDown,
  ArrowUp,
  Bold,
  Copy,
  FlipHorizontal2,
  ImagePlus,
  Italic,
  Trash2,
  Type,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dpiLevel, effectiveDpi, FONT_FAMILIES, type ImageLayer, type Layer, type TextLayer } from "@/lib/schemas/mockup-config";
import { cn } from "@/lib/utils";
import { useConfigurator, useConfiguratorStore } from "./context";
import { ImportError, importImage } from "./import-image";
import { imageRegistry, newLayerId } from "./store";

export function AddPanel() {
  const store = useConfiguratorStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const zone = useConfigurator((s) => s.zones.find((z) => z.slug === s.activeZone));

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const img = await importImage(file);
      const id = newLayerId("i");
      imageRegistry.set(id, { image: img.image, url: img.url, upload: img.uploadBlob });
      store.getState().addImageLayer({ id, name: file.name.slice(0, 200), pxW: img.pxW, pxH: img.pxH });
      store.getState().bumpImages();
    } catch (err) {
      setError(err instanceof ImportError ? err.message : "Impossible d'ajouter cette image.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="default" className="h-auto flex-col gap-1.5 py-3" onClick={() => inputRef.current?.click()} disabled={busy || !zone}>
          <ImagePlus className="size-5" aria-hidden />
          {busy ? "Lecture…" : "Ajouter un logo"}
        </Button>
        <Button type="button" variant="outline" className="h-auto flex-col gap-1.5 py-3" onClick={() => store.getState().addTextLayer()} disabled={!zone}>
          <Type className="size-5" aria-hidden />
          Ajouter un texte
        </Button>
      </div>
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,application/pdf" className="sr-only" onChange={onFile} tabIndex={-1} />
      <p className="text-xs text-muted-foreground">PNG, JPG ou SVG, 15 Mo maximum. Un PNG à fond transparent donne le meilleur rendu.</p>
      {error ? (
        <p role="alert" className="rounded-md bg-chart-red/10 px-3 py-2 text-sm font-medium text-chart-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const NO_LAYERS: Layer[] = [];

export function LayersList() {
  const zone = useConfigurator((s) => s.zones.find((z) => z.slug === s.activeZone));
  const layers = useConfigurator((s) => s.config.zones[s.activeZone]?.layers) ?? NO_LAYERS;
  const selectedId = useConfigurator((s) => s.selectedId);
  // Les vignettes dépendent des images chargées (hors état React) : on se réabonne à leur version.
  useConfigurator((s) => s.imagesVersion);
  const store = useConfiguratorStore();

  if (layers.length === 0) {
    return (
      <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
        Rien sur {zone ? `« ${zone.name} »` : "cette zone"} pour l&apos;instant. Ajoutez un logo ou un texte.
      </p>
    );
  }
  return (
    <ul className="space-y-1" aria-label="Éléments de la zone">
      {[...layers].reverse().map((l) => (
        <li key={l.id}>
          <button
            type="button"
            onClick={() => store.getState().select(l.id)}
            aria-pressed={l.id === selectedId}
            className={cn(
              "flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-sm transition-colors",
              l.id === selectedId ? "border-chart-yellow bg-chart-yellow-100/60" : "border-transparent hover:bg-muted",
            )}
          >
            <LayerThumb layer={l} />
            <span className="min-w-0 flex-1 truncate">{l.kind === "text" ? l.text : l.name}</span>
            {l.kind === "image" && dpiLevel(effectiveDpi(l)) !== "ok" ? <TriangleAlert className="size-4 text-amber-600" aria-label="Résolution faible" /> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

function LayerThumb({ layer }: { layer: Layer }) {
  if (layer.kind === "text") {
    return (
      <span className="grid size-8 shrink-0 place-items-center rounded bg-muted font-bold" style={{ color: layer.color === "#FFFFFF" ? "#002B6A" : layer.color }}>
        T
      </span>
    );
  }
  const entry = imageRegistry.get(layer.id);
  return (
    <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded bg-[repeating-conic-gradient(#eef2f8_0_25%,#fff_0_50%)] bg-[length:8px_8px]">
      {/* eslint-disable-next-line @next/next/no-img-element -- URL locale (blob:) du fichier choisi */}
      {entry ? <img src={entry.url} alt="" className="max-h-full max-w-full object-contain" /> : null}
    </span>
  );
}

export function LayerProperties() {
  const store = useConfiguratorStore();
  const layer = useConfigurator((s) => {
    for (const d of Object.values(s.config.zones)) {
      const l = d.layers.find((x) => x.id === s.selectedId);
      if (l) return l;
    }
    return undefined;
  });
  if (!layer) return null;
  const s = store.getState();

  return (
    <div className="space-y-4" aria-label="Réglages de l'élément sélectionné">
      {layer.kind === "text" ? <TextProps layer={layer} /> : <ImageProps layer={layer} />}

      <div className="grid grid-cols-2 gap-3">
        <NumberField label="Rotation (°)" value={layer.rotationDeg} step={1} onChange={(v) => s.updateLayer(layer.id, { rotationDeg: clamp(v, -180, 180) })} />
        <div className="space-y-1.5">
          <Label htmlFor="opacity">Opacité</Label>
          <input
            id="opacity"
            type="range"
            min={10}
            max={100}
            value={Math.round(layer.opacity * 100)}
            onChange={(e) => s.updateLayer(layer.id, { opacity: Number(e.target.value) / 100 })}
            className="h-10 w-full accent-chart-blue"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <IconButton label="Centrer horizontalement" onClick={() => s.centerLayer(layer.id, "x")}>
          <AlignHorizontalJustifyCenter />
        </IconButton>
        <IconButton label="Centrer verticalement" onClick={() => s.centerLayer(layer.id, "y")}>
          <AlignVerticalJustifyCenter />
        </IconButton>
        <IconButton label="Monter d'un plan" onClick={() => s.moveLayer(layer.id, "up")}>
          <ArrowUp />
        </IconButton>
        <IconButton label="Descendre d'un plan" onClick={() => s.moveLayer(layer.id, "down")}>
          <ArrowDown />
        </IconButton>
        <IconButton label="Dupliquer" onClick={() => s.duplicateLayer(layer.id)}>
          <Copy />
        </IconButton>
        <IconButton label="Supprimer" onClick={() => s.removeLayer(layer.id)} className="ml-auto text-chart-red hover:bg-chart-red/10 hover:text-chart-red">
          <Trash2 />
        </IconButton>
      </div>
    </div>
  );
}

function ImageProps({ layer }: { layer: ImageLayer }) {
  const store = useConfiguratorStore();
  const dpi = effectiveDpi(layer);
  const level = dpiLevel(dpi);
  const ratio = layer.wMm / layer.hMm;
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <NumberField label="Largeur (mm)" value={layer.wMm} step={1} onChange={(v) => store.getState().updateLayer(layer.id, { wMm: Math.max(1, v), hMm: round(Math.max(1, v) / ratio) })} />
        <NumberField label="Hauteur (mm)" value={layer.hMm} step={1} onChange={(v) => store.getState().updateLayer(layer.id, { hMm: Math.max(1, v), wMm: round(Math.max(1, v) * ratio) })} />
      </div>
      <div
        className={cn(
          "flex items-start gap-2 rounded-md px-3 py-2 text-sm",
          level === "ok" && "bg-emerald-50 text-emerald-800",
          level === "warning" && "bg-chart-yellow-100 text-amber-900",
          level === "error" && "bg-chart-red/10 text-chart-red-700",
        )}
      >
        {level !== "ok" ? <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> : null}
        <p>
          <span className="tabular font-bold">{dpi} DPI</span> à cette taille.{" "}
          {level === "ok" ? "Netteté d'impression correcte." : level === "warning" ? "Léger flou possible : réduisez la taille ou envoyez une image plus grande." : "Image trop petite pour cette taille : l'impression sera floue."}
        </p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => store.getState().updateLayer(layer.id, { flipX: !layer.flipX })}>
        <FlipHorizontal2 aria-hidden /> Retourner
      </Button>
    </>
  );
}

const INKS = ["#002B6A", "#FFFFFF", "#111111", "#E20023", "#F9C918", "#1E7F4F", "#7A7A7A"];

function TextProps({ layer }: { layer: TextLayer }) {
  const store = useConfiguratorStore();
  const update = (patch: Partial<TextLayer>) => store.getState().updateLayer(layer.id, patch);
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="text-content">Texte</Label>
        <textarea
          id="text-content"
          value={layer.text}
          maxLength={300}
          rows={2}
          onChange={(e) => e.target.value.trim() && update({ text: e.target.value })}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 md:text-sm"
        />
      </div>
      <div className="grid grid-cols-[1fr_96px] gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="text-font">Police</Label>
          <select
            id="text-font"
            value={layer.font}
            onChange={(e) => update({ font: e.target.value as TextLayer["font"] })}
            className="h-11 w-full rounded-md border border-input bg-background px-2 text-base md:text-sm"
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <NumberField label="Taille (mm)" value={layer.sizeMm} step={1} onChange={(v) => update({ sizeMm: clamp(v, 1, 500) })} />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <IconButton label="Gras" pressed={layer.bold} onClick={() => update({ bold: !layer.bold })}>
          <Bold />
        </IconButton>
        <IconButton label="Italique" pressed={layer.italic} onClick={() => update({ italic: !layer.italic })}>
          <Italic />
        </IconButton>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        <IconButton label="Aligner à gauche" pressed={layer.align === "left"} onClick={() => update({ align: "left" })}>
          <AlignLeft />
        </IconButton>
        <IconButton label="Centrer le texte" pressed={layer.align === "center"} onClick={() => update({ align: "center" })}>
          <AlignCenter />
        </IconButton>
        <IconButton label="Aligner à droite" pressed={layer.align === "right"} onClick={() => update({ align: "right" })}>
          <AlignRight />
        </IconButton>
      </div>
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-semibold">Couleur du texte</legend>
        <div className="flex flex-wrap items-center gap-2">
          {INKS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={layer.color.toUpperCase() === c}
              onClick={() => update({ color: c })}
              className={cn("size-8 rounded-full border border-black/15", layer.color.toUpperCase() === c && "ring-2 ring-chart-blue ring-offset-2")}
              style={{ backgroundColor: c }}
            />
          ))}
          <label className="relative size-8 cursor-pointer overflow-hidden rounded-full border border-dashed border-chart-blue/40" title="Autre couleur">
            <span className="sr-only">Autre couleur</span>
            <input type="color" value={layer.color} onChange={(e) => update({ color: e.target.value.toUpperCase() })} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            <span aria-hidden className="grid size-full place-items-center text-xs font-bold text-chart-blue">+</span>
          </label>
        </div>
      </fieldset>
    </>
  );
}

function NumberField({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (v: number) => void }) {
  const id = `nf-${label.replace(/\W+/g, "-")}`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        value={Number.isFinite(value) ? round(value) : ""}
        onChange={(e) => {
          const v = Number(e.target.value.replace(",", "."));
          if (Number.isFinite(v)) onChange(v);
        }}
        className="tabular"
      />
    </div>
  );
}

function IconButton({
  label,
  pressed,
  onClick,
  children,
  className,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn("size-9 border border-transparent", pressed && "border-chart-blue/30 bg-chart-blue-50 text-chart-blue", className)}
    >
      {children}
    </Button>
  );
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}
function round(n: number) {
  return Math.round(n * 10) / 10;
}
