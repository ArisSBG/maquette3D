"use client";

import { useMemo } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { contrastInk, isLight } from "@/lib/color";
import { formatFcfa } from "@/lib/money";
import { computePrice } from "@/lib/pricing/compute";
import { cn } from "@/lib/utils";
import { useConfigurator, useConfiguratorStore } from "./context";
import type { ConfiguratorProduct } from "./types";

export function ColorPicker({ product }: { product: ConfiguratorProduct }) {
  const store = useConfiguratorStore();
  const colorId = useConfigurator((s) => s.config.colorId);
  if (product.colors.length < 2) return null;
  const current = product.colors.find((c) => c.id === colorId) ?? product.colors[0];

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-bold">
        Couleur du support <span className="font-medium text-muted-foreground">· {current?.name}</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {product.colors.map((c) => {
          const selected = c.id === current?.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => store.getState().setColor(c.id, c.hex, contrastInk(c.hex))}
              aria-pressed={selected}
              aria-label={c.name}
              title={c.name}
              className={cn(
                "grid size-11 place-items-center rounded-full border-2 transition focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none",
                selected ? "border-chart-blue" : "border-transparent hover:border-chart-blue/30",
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
  );
}

export function OptionsPicker({ product }: { product: ConfiguratorProduct }) {
  const store = useConfiguratorStore();
  const selected = useConfigurator((s) => s.config.options);
  if (product.options.length === 0) return null;
  return (
    <div className="space-y-4">
      {product.options.map((o) => (
        <fieldset key={o.id}>
          <legend className="mb-2 text-sm font-bold">{o.label}</legend>
          <div className="flex flex-wrap gap-2">
            {o.values.map((v) => {
              const active = selected[o.code] === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => store.getState().setOption(o.code, v.id)}
                  className={cn(
                    "min-h-10 rounded-md border px-3 text-sm font-semibold transition-colors",
                    active ? "border-chart-blue bg-chart-blue text-white" : "border-input bg-background hover:border-chart-blue/40",
                  )}
                >
                  {v.label}
                  {v.priceModifier > 0 ? <span className={cn("ml-1 text-xs font-medium", active ? "text-white/75" : "text-muted-foreground")}>+{formatFcfa(v.priceModifier)}</span> : null}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

export function QuantityAndPrice({ product }: { product: ConfiguratorProduct }) {
  const store = useConfiguratorStore();
  const config = useConfigurator((s) => s.config);

  const price = useMemo(() => {
    const options = product.options.flatMap((o) => {
      const v = o.values.find((x) => x.id === config.options[o.code]);
      return v ? [{ priceModifier: v.priceModifier, priceMultiplier: v.priceMultiplier }] : [];
    });
    // Seules les zones qui portent au moins un élément sont facturées.
    const zoneSurcharges = product.zones.filter((z) => (config.zones[z.slug]?.layers.length ?? 0) > 0).map((z) => z.surcharge);
    return computePrice({
      basePrice: product.basePrice,
      minQuantity: product.minQuantity,
      quantity: config.quantity,
      tiers: product.tiers,
      setupFee: product.setupFee,
      options,
      zoneSurcharges,
    });
  }, [product, config]);

  const setQ = (q: number) => store.getState().setQuantity(q);

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="qty" className="mb-2 block text-sm font-bold">
          Quantité
        </label>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="icon" aria-label="Diminuer la quantité" onClick={() => setQ(config.quantity - 1)}>
            <Minus aria-hidden />
          </Button>
          <input
            id="qty"
            type="number"
            inputMode="numeric"
            min={1}
            value={config.quantity}
            onChange={(e) => setQ(Number(e.target.value))}
            className="tabular h-10 w-24 rounded-md border border-input bg-background text-center text-base font-bold"
          />
          <Button type="button" variant="outline" size="icon" aria-label="Augmenter la quantité" onClick={() => setQ(config.quantity + 1)}>
            <Plus aria-hidden />
          </Button>
        </div>
        {price.belowMinimum ? (
          <p className="mt-2 text-xs text-amber-800">
            Minimum de commande : {product.minQuantity} pièces. Le prix est calculé sur {product.minQuantity}.
          </p>
        ) : null}
      </div>

      <div className="rounded-xl bg-chart-blue p-4 text-white" aria-live="polite">
        <p className="text-sm text-white/75">Prix indicatif</p>
        <p className="tabular text-3xl font-extrabold">{formatFcfa(price.total)}</p>
        <p className="tabular mt-1 text-sm text-white/80">
          {formatFcfa(price.unitPrice)} / pièce × {price.billedQuantity}
          {price.discountPct > 0 ? <span className="ml-1 rounded bg-chart-yellow px-1.5 py-0.5 text-xs font-bold text-chart-blue-900">−{price.discountPct} %</span> : null}
        </p>
        {price.setupFee > 0 ? <p className="tabular text-xs text-white/70">dont {formatFcfa(price.setupFee)} de frais de préparation</p> : null}
        <p className="mt-2 text-xs text-white/65">Le prix final est confirmé par l&apos;équipe CHART dans le devis.</p>
      </div>
    </div>
  );
}
