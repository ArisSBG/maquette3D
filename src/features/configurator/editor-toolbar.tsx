"use client";

import { Eye, EyeOff, Hand, Maximize, Minus, MousePointer2, Plus, Redo2, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useConfigurator, useConfiguratorStore, useHistory } from "./context";
import { MAX_ZOOM, MIN_ZOOM } from "./zone-editor-2d";

/** Barre d'outils flottante en bas du plan de travail : outil, historique, zoom, aperçu. */
export function EditorToolbar({ className }: { className?: string }) {
  const store = useConfiguratorStore();
  const tool = useConfigurator((s) => s.tool);
  const zoom = useConfigurator((s) => s.view.zoom);
  const preview = useConfigurator((s) => s.preview);
  const h = useHistory();
  const s = store.getState();
  const setZoom = (z: number) => s.setView({ zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)) });

  return (
    <div
      role="toolbar"
      aria-label="Outils du plan de travail"
      className={cn("flex items-center gap-0.5 rounded-2xl border bg-white p-1.5 shadow-lg", className)}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <Tool label="Sélection" active={tool === "select"} onClick={() => s.setTool("select")}>
        <MousePointer2 />
      </Tool>
      <Tool label="Déplacer le plan (ou maintenir Espace)" active={tool === "hand"} onClick={() => s.setTool("hand")}>
        <Hand />
      </Tool>
      <Sep />
      <Tool label="Annuler (Ctrl+Z)" onClick={h.undo} disabled={!h.canUndo}>
        <Undo2 />
      </Tool>
      <Tool label="Rétablir (Ctrl+Y)" onClick={h.redo} disabled={!h.canRedo}>
        <Redo2 />
      </Tool>
      <Sep />
      <Tool label="Dézoomer" onClick={() => setZoom(zoom / 1.25)}>
        <Minus />
      </Tool>
      <button
        type="button"
        onClick={() => s.setView({ zoom: 1, panX: 0, panY: 0 })}
        title="Ajuster à l'écran"
        className="tabular min-w-14 rounded-lg px-1 py-2 text-center text-sm font-medium text-brand-900 hover:bg-muted"
      >
        {Math.round(zoom * 100)} %
      </button>
      <Tool label="Zoomer" onClick={() => setZoom(zoom * 1.25)}>
        <Plus />
      </Tool>
      <Tool label="Ajuster à l'écran" onClick={() => s.setView({ zoom: 1, panX: 0, panY: 0 })} className="max-sm:hidden">
        <Maximize />
      </Tool>
      <Sep />
      <Tool label={preview ? "Afficher les repères" : "Aperçu sans repères"} active={preview} onClick={() => s.togglePreview()}>
        {preview ? <EyeOff /> : <Eye />}
      </Tool>
    </div>
  );
}

function Sep() {
  return <span className="mx-1 h-6 w-px bg-border" aria-hidden />;
}

function Tool({
  label,
  onClick,
  children,
  active,
  disabled,
  className,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "grid size-10 place-items-center rounded-xl text-brand-900 transition-colors disabled:opacity-35 [&_svg]:size-5",
        active ? "bg-brand-50 text-brand" : "hover:bg-muted",
        className,
      )}
    >
      {children}
    </button>
  );
}
