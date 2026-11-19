"use client";

/**
 * Panneau de gauche : import d'images (JPG, PNG, SVG) et bibliothèque de la session.
 * Cliquer sur une vignette pose l'image sur la pièce principale du patron ; la même image
 * peut être posée plusieurs fois (elle n'est envoyée au serveur qu'une seule fois).
 */
import { forwardRef, useImperativeHandle, useRef, useState, type ChangeEvent } from "react";
import { Loader2, Type, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfigurator, useConfiguratorStore } from "./context";
import { ImportError, importImage } from "./import-image";
import { imageRegistry, newLayerId } from "./store";

export interface LibraryPanelHandle {
  /** Ouvre le sélecteur de fichier pour remplacer l'image d'un élément */
  replace: (layerId: string) => void;
}

export const LibraryPanel = forwardRef<LibraryPanelHandle>(function LibraryPanel(_props, ref) {
  const store = useConfiguratorStore();
  const library = useConfigurator((s) => s.library);
  const hasZone = useConfigurator((s) => s.zones.length > 0);
  const inputRef = useRef<HTMLInputElement>(null);
  const replacing = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useImperativeHandle(ref, () => ({
    replace(layerId) {
      replacing.current = layerId;
      inputRef.current?.click();
    },
  }));

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const img = await importImage(file);
      const key = newLayerId("lib");
      const entry = { image: img.image, url: img.url, upload: img.uploadBlob };
      const name = file.name.slice(0, 200);
      store.getState().addToLibrary({ key, name, url: img.url, pxW: img.pxW, pxH: img.pxH }, entry);
      const target = replacing.current;
      replacing.current = null;
      if (target) {
        // Remplacement : même position et même largeur, proportions de la nouvelle image.
        const layer = Object.values(store.getState().config.zones)
          .flatMap((d) => d.layers)
          .find((l) => l.id === target);
        if (layer?.kind === "image") {
          imageRegistry.set(target, entry);
          store.getState().updateLayer(target, { name, pxW: img.pxW, pxH: img.pxH, hMm: Math.round((layer.wMm * img.pxH * 10) / img.pxW) / 10, uploadId: undefined });
          store.getState().bumpImages();
          return;
        }
      }
      store.getState().placeFromLibrary(key);
    } catch (err) {
      setError(err instanceof ImportError ? err.message : "Impossible d'ajouter cette image.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-4">
      <Button type="button" size="lg" className="h-12 w-full bg-brand-900 hover:bg-brand-900/90" onClick={() => inputRef.current?.click()} disabled={busy || !hasZone}>
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Upload aria-hidden />}
        JPG, PNG, SVG
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="sr-only"
        tabIndex={-1}
        onChange={onFile}
        data-testid="image-input"
      />
      {error ? (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm font-medium text-danger-700">
          {error}
        </p>
      ) : null}

      {library.length > 0 ? (
        <ul className="grid grid-cols-2 gap-2" aria-label="Images importées">
          {library.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                onClick={() => store.getState().placeFromLibrary(item.key)}
                title={`Poser « ${item.name} »`}
                className="grid aspect-square w-full place-items-center overflow-hidden rounded-xl border bg-muted p-2 transition hover:border-brand/50 focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- URL locale (blob:) ou signée */}
                <img src={item.url} alt={item.name} className="max-h-full max-w-full object-contain" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Importez votre logo ou votre visuel : il apparaîtra ici et sur le patron. Un PNG à fond transparent donne le meilleur rendu.</p>
      )}

      <Button type="button" variant="outline" className="w-full" onClick={() => store.getState().addTextLayer()} disabled={!hasZone}>
        <Type aria-hidden /> Ajouter un texte
      </Button>

      <p className="mt-auto text-xs text-muted-foreground">
        {library.length} image{library.length > 1 ? "s" : ""} importée{library.length > 1 ? "s" : ""} · 15 Mo maximum par fichier
      </p>
    </div>
  );
});
