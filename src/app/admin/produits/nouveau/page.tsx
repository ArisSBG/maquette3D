import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ProductGeneralForm } from "@/components/admin/product-general-form";
import { createProduct } from "@/server/actions/products";
import { requirePage } from "@/server/auth-guard";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Nouveau produit" };

export default async function NewProductPage() {
  await requirePage("product.write");
  const categories = await db.productCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } });

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/produits" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-chart-blue">
          <ChevronLeft className="size-4" aria-hidden /> Produits 3D
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-chart-blue">Nouveau produit</h1>
        <p className="text-sm text-muted-foreground">Le produit est créé en brouillon. Vous enverrez ensuite son modèle 3D.</p>
      </div>
      <ProductGeneralForm action={createProduct} categories={categories} submitLabel="Créer et continuer" />
    </div>
  );
}
