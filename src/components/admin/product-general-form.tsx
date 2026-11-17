"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { slugify } from "@/lib/schemas/product";
import type { ActionState } from "@/server/actions/products";
import { Field } from "./field";

interface Values {
  name: string;
  slug: string;
  categoryId: string;
  description: string;
  basePrice: number;
  minQuantity: number;
}

export function ProductGeneralForm({
  action,
  categories,
  initial,
  submitLabel,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  categories: { id: string; name: string }[];
  initial?: Values;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [name, setName] = useState(initial?.name ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(initial));
  const err = state.fieldErrors ?? {};
  const router = useRouter();
  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state, router]);

  return (
    <form action={formAction} className="grid max-w-2xl gap-4 sm:grid-cols-2" noValidate>
      <Field id="name" label="Nom du produit" error={err.name} className="sm:col-span-2">
        <Input
          id="name"
          name="name"
          required
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugTouched) setSlug(slugify(e.target.value));
          }}
          aria-invalid={Boolean(err.name)}
        />
      </Field>
      <Field id="slug" label="Adresse de la page" error={err.slug} hint={`/produit/${slug || "…"}`} className="sm:col-span-2">
        <Input
          id="slug"
          name="slug"
          required
          value={slug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value);
          }}
          aria-invalid={Boolean(err.slug)}
        />
      </Field>
      <Field id="categoryId" label="Catégorie" error={err.categoryId}>
        <select
          id="categoryId"
          name="categoryId"
          defaultValue={initial?.categoryId ?? ""}
          required
          className="h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm"
        >
          <option value="" disabled>
            Choisir…
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="basePrice" label="Prix de base (FCFA)" error={err.basePrice}>
          <Input id="basePrice" name="basePrice" type="number" inputMode="numeric" min={0} step={1} defaultValue={initial?.basePrice ?? ""} required className="tabular" />
        </Field>
        <Field id="minQuantity" label="Quantité min." error={err.minQuantity}>
          <Input id="minQuantity" name="minQuantity" type="number" inputMode="numeric" min={1} step={1} defaultValue={initial?.minQuantity ?? 1} required className="tabular" />
        </Field>
      </div>
      <Field id="description" label="Description" error={err.description} className="sm:col-span-2">
        <textarea
          id="description"
          name="description"
          rows={3}
          defaultValue={initial?.description ?? ""}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 md:text-sm"
        />
      </Field>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {submitLabel}
        </Button>
        {state.ok ? (
          <span className="flex items-center gap-1 text-sm font-medium text-emerald-700" role="status">
            <Check className="size-4" aria-hidden /> Enregistré
          </span>
        ) : null}
        {state.error ? (
          <span className="text-sm font-medium text-chart-red-700" role="alert">
            {state.error}
          </span>
        ) : null}
      </div>
    </form>
  );
}
