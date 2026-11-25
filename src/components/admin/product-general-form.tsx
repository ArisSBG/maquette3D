"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus, X } from "lucide-react";
import { quickCreateCategory } from "@/server/actions/categories";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FEATURES } from "@/lib/features";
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
      <CategoryField categories={categories} initial={initial?.categoryId ?? ""} error={err.categoryId} />
      <div className="grid grid-cols-2 gap-3">
        {FEATURES.pricing ? (
          <Field id="basePrice" label="Prix de base (FCFA)" error={err.basePrice}>
            <Input id="basePrice" name="basePrice" type="number" inputMode="numeric" min={0} step={1} defaultValue={initial?.basePrice ?? ""} required className="tabular" />
          </Field>
        ) : (
          <input type="hidden" name="basePrice" value={initial?.basePrice ?? 0} />
        )}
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
          <span className="text-sm font-medium text-danger-700" role="alert">
            {state.error}
          </span>
        ) : null}
      </div>
    </form>
  );
}

/** Choix de la catégorie, avec création express sans quitter la fiche produit. */
function CategoryField({ categories, initial, error }: { categories: { id: string; name: string }[]; initial: string; error?: string }) {
  const [list, setList] = useState(categories);
  const [value, setValue] = useState(initial);
  const [adding, setAdding] = useState(categories.length === 0);
  const [draft, setDraft] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const create = () =>
    start(async () => {
      const r = await quickCreateCategory(draft);
      if (r.error || !r.id) return setMsg(r.error ?? "Création impossible.");
      setList((l) => (l.some((c) => c.id === r.id) ? l : [...l, { id: r.id!, name: r.name! }]));
      setValue(r.id);
      setDraft("");
      setMsg(null);
      setAdding(false);
    });

  return (
    <Field id="categoryId" label="Catégorie" error={error ?? msg ?? undefined}>
      {adding ? (
        <div className="flex gap-2">
          <Input
            id="categoryId-new"
            aria-label="Nom de la nouvelle catégorie"
            placeholder="Nouvelle catégorie"
            value={draft}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (draft.trim().length >= 2) create();
              }
            }}
          />
          <Button type="button" onClick={create} disabled={busy || draft.trim().length < 2}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />} Créer
          </Button>
          {list.length > 0 ? (
            <Button type="button" variant="ghost" size="icon" aria-label="Annuler" onClick={() => setAdding(false)}>
              <X aria-hidden />
            </Button>
          ) : null}
          <input type="hidden" name="categoryId" value={value} />
        </div>
      ) : (
        <div className="flex gap-2">
          <select
            id="categoryId"
            name="categoryId"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            required
            className="h-11 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm"
          >
            <option value="" disabled>
              Choisir…
            </option>
            {list.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label="Nouvelle catégorie" title="Nouvelle catégorie" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
          </Button>
        </div>
      )}
    </Field>
  );
}
