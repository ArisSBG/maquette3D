/**
 * Données de démonstration : comptes de test, catégories, 3 produits (t-shirt, mug, carte de visite)
 * avec zones d'impression, couleurs, options et paliers de prix, réglages, et quelques devis
 * pour que le tableau de bord ne soit pas vide.
 *
 * Idempotent : relançable sans créer de doublons (upsert sur les clés uniques).
 *
 * COMPTES DE TEST (développement uniquement — ne jamais utiliser en production) :
 *   root@chart.test    / Chart-Root-2026!
 *   owner@chart.test   / Chart-Owner-2026!
 *   worker@chart.test  / Chart-Worker-2026!
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PrismaClient, type Prisma } from "../src/generated/prisma/client";
import { processModelSource, storeModelSource } from "../src/server/models";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const TEST_USERS = [
  { email: "root@chart.test", name: "Aïcha Root", role: "ROOT", password: "Chart-Root-2026!" },
  { email: "owner@chart.test", name: "Moussa Gérant", role: "OWNER", password: "Chart-Owner-2026!" },
  { email: "worker@chart.test", name: "Fatim Opératrice", role: "WORKER", password: "Chart-Worker-2026!" },
] as const;

interface DemoProduct {
  slug: string;
  /** GLB procédural de assets/placeholders (pnpm assets:placeholders) */
  placeholder: string;
  name: string;
  category: string;
  description: string;
  basePrice: number;
  minQuantity: number;
  zones: Omit<Prisma.PrintZoneCreateWithoutProductInput, "product">[];
  colors: { name: string; hex: string; isDefault?: boolean; material?: Prisma.InputJsonValue }[];
  options: { code: string; label: string; values: { label: string; priceModifier?: number; isDefault?: boolean }[] }[];
  tiers: { minQty: number; discountPct: number }[];
}

const CATEGORIES = [
  { slug: "textile", name: "Textile", sortOrder: 1 },
  { slug: "objets", name: "Objets publicitaires", sortOrder: 2 },
  { slug: "papeterie", name: "Papeterie", sortOrder: 3 },
];

const PRODUCTS: DemoProduct[] = [
  {
    slug: "t-shirt-col-rond",
    placeholder: "t-shirt.glb",
    name: "T-shirt col rond",
    category: "textile",
    description: "T-shirt coton 160 g/m², impression devant et dos.",
    basePrice: 3500,
    minQuantity: 10,
    zones: [
      // Patron complet du t-shirt (devant, dos, manches dépliés à plat), à l'échelle : 1 unité UV = 1 600 mm.
      { slug: "patron", name: "Patron", meshName: "body", method: "UV", widthMm: 1600, heightMm: 1600, bleedMm: 0, safeMarginMm: 0, surcharge: 0, sortOrder: 1 },
    ],
    colors: [
      { name: "Blanc", hex: "#FFFFFF", isDefault: true, material: { roughness: 0.92, sheen: 0.4 } },
      { name: "Noir", hex: "#1B1B1F", material: { roughness: 0.92, sheen: 0.4 } },
      { name: "Bleu CHART", hex: "#002B6A", material: { roughness: 0.92, sheen: 0.4 } },
      { name: "Jaune", hex: "#F9C918", material: { roughness: 0.92, sheen: 0.4 } },
    ],
    options: [
      {
        code: "size",
        label: "Taille",
        values: [
          { label: "S" },
          { label: "M", isDefault: true },
          { label: "L" },
          { label: "XL" },
          { label: "XXL", priceModifier: 500 },
        ],
      },
    ],
    tiers: [
      { minQty: 10, discountPct: 0 },
      { minQty: 50, discountPct: 8 },
      { minQty: 100, discountPct: 15 },
    ],
  },
  {
    slug: "mug-ceramique",
    placeholder: "mug.glb",
    name: "Mug céramique",
    category: "objets",
    description: "Mug blanc 33 cl, impression sublimation tout autour.",
    basePrice: 4000,
    minQuantity: 6,
    zones: [
      { slug: "wrap", name: "Tour du mug", meshName: "print_zone_wrap", method: "UV", widthMm: 200, heightMm: 80, bleedMm: 2, safeMarginMm: 5, surcharge: 0, sortOrder: 1 },
    ],
    colors: [
      { name: "Blanc", hex: "#FFFFFF", isDefault: true, material: { roughness: 0.15, clearcoat: 0.6 } },
      { name: "Noir intérieur rouge", hex: "#141414", material: { roughness: 0.15, clearcoat: 0.6 } },
    ],
    options: [],
    tiers: [
      { minQty: 6, discountPct: 0 },
      { minQty: 24, discountPct: 10 },
      { minQty: 100, discountPct: 20 },
    ],
  },
  {
    slug: "carte-de-visite",
    placeholder: "carte-de-visite.glb",
    name: "Carte de visite",
    category: "papeterie",
    description: "Format 85 × 55 mm, recto verso.",
    basePrice: 75,
    minQuantity: 100,
    zones: [
      { slug: "recto", name: "Recto", meshName: "print_zone_recto", method: "UV", widthMm: 85, heightMm: 55, bleedMm: 2, safeMarginMm: 3, surcharge: 0, sortOrder: 1 },
      { slug: "verso", name: "Verso", meshName: "print_zone_verso", method: "UV", widthMm: 85, heightMm: 55, bleedMm: 2, safeMarginMm: 3, surcharge: 15, sortOrder: 2 },
    ],
    colors: [{ name: "Blanc", hex: "#FFFFFF", isDefault: true, material: { roughness: 0.7 } }],
    options: [
      {
        code: "paper",
        label: "Grammage",
        values: [
          { label: "300 g/m²", isDefault: true },
          { label: "350 g/m²", priceModifier: 10 },
        ],
      },
      {
        code: "finish",
        label: "Finition",
        values: [
          { label: "Mat", isDefault: true },
          { label: "Brillant" },
          { label: "Pelliculage soft touch", priceModifier: 25 },
        ],
      },
    ],
    tiers: [
      { minQty: 100, discountPct: 0 },
      { minQty: 500, discountPct: 20 },
      { minQty: 1000, discountPct: 35 },
    ],
  },
];

async function seedUsers(withTestUsers: boolean) {
  for (const u of withTestUsers ? TEST_USERS : []) {
    const passwordHash = await bcrypt.hash(u.password, 12);
    await db.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role, active: true },
      create: { email: u.email, name: u.name, role: u.role, passwordHash },
    });
  }

  // Compte administrateur par défaut (ROOT), défini hors du dépôt dans .env.
  // Le mot de passe est (ré)appliqué à chaque seed : c'est la source de vérité.
  const email = process.env.DEFAULT_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.DEFAULT_ADMIN_PASSWORD;
  if (email && password) {
    const passwordHash = await bcrypt.hash(password, 12);
    const name = process.env.DEFAULT_ADMIN_NAME?.trim() || "Administrateur";
    await db.user.upsert({
      where: { email },
      update: { role: "ROOT", active: true, passwordHash },
      create: { email, name, role: "ROOT", passwordHash },
    });
    console.log(`Compte administrateur par défaut : ${email} (ROOT)`);
  }
}

async function seedCatalogue() {
  for (const c of CATEGORIES) {
    await db.productCategory.upsert({ where: { slug: c.slug }, update: { name: c.name, sortOrder: c.sortOrder }, create: c });
  }

  for (const [index, p] of PRODUCTS.entries()) {
    const category = await db.productCategory.findUniqueOrThrow({ where: { slug: p.category } });
    const product = await db.product.upsert({
      where: { slug: p.slug },
      update: { name: p.name, description: p.description, basePrice: p.basePrice, minQuantity: p.minQuantity, categoryId: category.id },
      create: {
        slug: p.slug,
        name: p.name,
        description: p.description,
        basePrice: p.basePrice,
        minQuantity: p.minQuantity,
        status: "PUBLISHED",
        sortOrder: index,
        categoryId: category.id,
      },
    });

    // Les zones qui ne font plus partie de la démo sont retirées.
    await db.printZone.deleteMany({ where: { productId: product.id, slug: { notIn: p.zones.map((z) => z.slug) } } });
    for (const z of p.zones) {
      await db.printZone.upsert({
        where: { productId_slug: { productId: product.id, slug: z.slug } },
        update: z,
        create: { ...z, productId: product.id },
      });
    }

    // Couleurs et options : recréées à l'identique (pas de clé naturelle unique).
    await db.productColor.deleteMany({ where: { productId: product.id, mockups: { none: {} } } });
    const existingColors = await db.productColor.findMany({ where: { productId: product.id }, select: { hex: true } });
    for (const [i, c] of p.colors.entries()) {
      if (existingColors.some((e) => e.hex === c.hex)) continue;
      await db.productColor.create({ data: { ...c, isDefault: c.isDefault ?? false, sortOrder: i, productId: product.id } });
    }

    for (const [i, o] of p.options.entries()) {
      const option = await db.productOption.upsert({
        where: { productId_code: { productId: product.id, code: o.code } },
        update: { label: o.label, sortOrder: i },
        create: { productId: product.id, code: o.code, label: o.label, sortOrder: i },
      });
      await db.optionValue.deleteMany({ where: { optionId: option.id } });
      await db.optionValue.createMany({
        data: o.values.map((v, j) => ({
          optionId: option.id,
          label: v.label,
          priceModifier: v.priceModifier ?? 0,
          isDefault: v.isDefault ?? false,
          sortOrder: j,
        })),
      });
    }

    await db.pricingRule.upsert({
      where: { productId: product.id },
      update: { tiers: p.tiers },
      create: { productId: product.id, tiers: p.tiers },
    });
  }
}

/** Optimise et publie les modèles de démonstration (nécessite MinIO démarré). */
async function seedModels() {
  for (const p of PRODUCTS) {
    const product = await db.product.findUniqueOrThrow({ where: { slug: p.slug } });
    const bytes = new Uint8Array(await readFile(path.resolve("assets/placeholders", p.placeholder)));
    const source = await storeModelSource(product.id, bytes, p.placeholder);
    const report = await processModelSource(product.id, source.id);
    console.log("  %s : %d triangles, %d Ko", p.slug, report.after.triangles, Math.round(report.after.bytes / 1024));
  }
}

async function seedSettings() {
  const settings: Record<string, Prisma.InputJsonValue> = {
    whatsappNumber: "22670000000",
    notifyEmails: ["devis@chart.test"],
    whatsappMessageIntro: "Bonjour CHART,",
  };
  for (const [key, value] of Object.entries(settings)) {
    await db.setting.upsert({ where: { key }, update: {}, create: { key, value } });
  }
  await db.watermarkSetting.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
}

async function seedDemoQuotes() {
  if ((await db.quoteRequest.count()) > 0) return;
  const tshirt = await db.product.findUniqueOrThrow({ where: { slug: "t-shirt-col-rond" } });
  const worker = await db.user.findUniqueOrThrow({ where: { email: "worker@chart.test" } });

  const demo = [
    { ref: "MQ-DEMO0001", token: "demo-share-token-0001", name: "Ibrahim Ouédraogo", phone: "+22670111111", qty: 50, price: 161000, status: "NEW", channel: "WEB" },
    { ref: "MQ-DEMO0002", token: "demo-share-token-0002", name: "Awa Sawadogo", phone: "+22676222222", qty: 100, price: 297500, status: "IN_PROGRESS", channel: "WHATSAPP" },
  ] as const;

  for (const d of demo) {
    const mockup = await db.mockup.create({
      data: {
        reference: d.ref,
        publicToken: d.token,
        productId: tshirt.id,
        config: { v: 2, colorId: null, options: {}, quantity: d.qty, zones: {} },
        quantity: d.qty,
        indicativePrice: d.price,
        status: "EXPORTED",
      },
    });
    await db.quoteRequest.create({
      data: {
        mockupId: mockup.id,
        channel: d.channel,
        name: d.name,
        phone: d.phone,
        quantity: d.qty,
        indicativePrice: d.price,
        status: d.status,
        assigneeId: d.status === "IN_PROGRESS" ? worker.id : null,
      },
    });
  }
}

/**
 * Interrupteurs (par défaut : tout, pour le développement) :
 * - SEED_TEST_USERS=false : pas de comptes de test (mots de passe connus) — OBLIGATOIRE en production ;
 * - SEED_DEMO=false : pas de catalogue de démonstration (produits, modèles, demandes fictives).
 * Le compte administrateur (DEFAULT_ADMIN_*) et les réglages sont toujours créés.
 */
const flag = (name: string) => process.env[name] !== "false";

async function main() {
  const testUsers = flag("SEED_TEST_USERS");
  const demo = flag("SEED_DEMO");
  await seedUsers(testUsers);
  if (demo) {
    await seedCatalogue();
    await seedModels();
  }
  await seedSettings();
  if (demo && testUsers) await seedDemoQuotes(); // les demandes fictives sont rattachées au compte opérateur de test
  console.log("Seed terminé : %s, %s.", testUsers ? "3 comptes de test" : "sans compte de test", demo ? `${PRODUCTS.length} produits de démonstration` : "sans catalogue de démonstration");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
