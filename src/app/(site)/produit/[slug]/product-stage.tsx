"use client";

import { useState } from "react";
import { Box, Check } from "lucide-react";
import { ProductViewer } from "@/components/three/product-viewer";
import { cn } from "@/lib/utils";
import type { PublishedProduct } from "@/server/queries/products";

/** Luminance relative (WCAG) : sert à choisir une coche lisible sur la pastille de couleur. */
function isLight(hex: string): boolean {
  const n = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}

export interface ProductStageProps {
  slug: string;
  name: string;
  modelUrl: string | null;
  thumbnailUrl: string | null;
  colors: PublishedProduct["colors"];
}

export function ProductStage({ slug, name, modelUrl, thumbnailUrl, colors }: ProductStageProps) {
  const initial = colors.find((c) => c.isDefault) ?? colors[0] ?? { id: "default", name: "Blanc", hex: "#FFFFFF", material: null, isDefault: true };
  const [colorId, setColorId] = useState(initial.id);
  const color = colors.find((c) => c.id === colorId) ?? initial;

  // Sans WebGL (ou sans modèle) : image du produit. Le formulaire de devis de la page reste utilisable.
  const fallback = (
    <div className="grid aspect-square place-items-center rounded-2xl bg-gradient-to-br from-chart-blue-50 to-white sm:aspect-[4/3]" data-viewer-state="fallback">
      <div className="space-y-3 p-6 text-center">
        {thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- image du bucket S3, déjà dimensionnée
          <img src={thumbnailUrl} alt={name} className="mx-auto max-h-64 object-contain" />
        ) : (
          <Box className="mx-auto size-16 text-chart-blue/30" aria-hidden />
        )}
        <p className="text-sm text-muted-foreground">
          L&apos;aperçu 3D n&apos;est pas disponible sur cet appareil. Vous pouvez quand même demander un devis.
        </p>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {modelUrl ? (
        <ProductViewer modelUrl={modelUrl} fitKey={slug} color={color} fallback={fallback} className="aspect-square sm:aspect-[4/3]" />
      ) : (
        fallback
      )}

      {colors.length > 1 ? (
        <fieldset>
          <legend className="mb-2 text-sm font-bold">
            Couleur : <span className="font-medium text-muted-foreground">{color.name}</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {colors.map((c) => {
              const selected = c.id === color.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColorId(c.id)}
                  aria-pressed={selected}
                  aria-label={c.name}
                  title={c.name}
                  className={cn(
                    "grid size-11 place-items-center rounded-full border-2 transition focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none",
                    selected ? "border-chart-blue ring-2 ring-chart-blue/20" : "border-border hover:border-chart-blue/40",
                  )}
                >
                  <span className="grid size-8 place-items-center rounded-full border border-black/10" style={{ backgroundColor: c.hex }}>
                    {selected ? <Check className={cn("size-4", isLight(c.hex) ? "text-chart-blue-900" : "text-white")} aria-hidden /> : null}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}
