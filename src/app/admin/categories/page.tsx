import type { Metadata } from "next";
import { CategoriesEditor } from "@/components/admin/categories-editor";
import { requirePage } from "@/server/auth-guard";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Catégories" };

export default async function CategoriesPage() {
  await requirePage("category.write");
  const rows = await db.productCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      active: true,
      _count: { select: { products: true } },
      products: { where: { status: "PUBLISHED" }, select: { id: true } },
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-brand">Catégories</h1>
        <p className="text-sm text-muted-foreground">
          Les rayons du catalogue client. L&apos;ordre ici est celui du site ; une catégorie masquée cache ses produits.
        </p>
      </div>
      <CategoriesEditor
        categories={rows.map((c) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          description: c.description,
          active: c.active,
          products: c._count.products,
          published: c.products.length,
        }))}
      />
    </div>
  );
}
