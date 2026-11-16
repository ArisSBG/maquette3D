-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ROOT', 'OWNER', 'WORKER');

-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AssetKind" AS ENUM ('MODEL_SOURCE', 'MODEL_OPTIMIZED', 'THUMBNAIL', 'PRODUCT_IMAGE', 'CUSTOMER_UPLOAD', 'CUSTOMER_UPLOAD_PREVIEW', 'VIEW_CLEAN', 'VIEW_WATERMARKED', 'VIEW_ZIP', 'PRODUCTION_PNG', 'PRODUCTION_PDF', 'WATERMARK_LOGO', 'OG_IMAGE');

-- CreateEnum
CREATE TYPE "Bucket" AS ENUM ('PUBLIC', 'PRIVATE');

-- CreateEnum
CREATE TYPE "PrintMethod" AS ENUM ('DECAL', 'UV');

-- CreateEnum
CREATE TYPE "MockupStatus" AS ENUM ('DRAFT', 'EXPORTED', 'DELIVERED');

-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'QUOTE_SENT', 'ACCEPTED', 'REJECTED', 'DELIVERED');

-- CreateEnum
CREATE TYPE "QuoteChannel" AS ENUM ('WEB', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "JobState" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "ViewAngle" AS ENUM ('FRONT', 'RIGHT', 'BACK', 'LEFT');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "legacyId" INTEGER,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "legacyId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "status" "ProductStatus" NOT NULL DEFAULT 'DRAFT',
    "basePrice" INTEGER NOT NULL,
    "minQuantity" INTEGER NOT NULL DEFAULT 1,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "modelAssetId" TEXT,
    "sourceAssetId" TEXT,
    "thumbnailAssetId" TEXT,
    "cameraPreset" JSONB,
    "legacyId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "kind" "AssetKind" NOT NULL,
    "bucket" "Bucket" NOT NULL,
    "key" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "dpi" INTEGER,
    "triangles" INTEGER,
    "sha256" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrintZone" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "meshName" TEXT NOT NULL,
    "method" "PrintMethod" NOT NULL,
    "widthMm" DOUBLE PRECISION NOT NULL,
    "heightMm" DOUBLE PRECISION NOT NULL,
    "targetDpi" INTEGER NOT NULL DEFAULT 300,
    "bleedMm" DOUBLE PRECISION NOT NULL DEFAULT 3,
    "safeMarginMm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "projector" JSONB,
    "uvTransform" JSONB,
    "defaultTransform" JSONB,
    "surcharge" INTEGER NOT NULL DEFAULT 0,
    "needsReview" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PrintZone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductColor" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hex" TEXT NOT NULL,
    "material" JSONB,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "legacyId" INTEGER,

    CONSTRAINT "ProductColor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductOption" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OptionValue" (
    "id" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "priceModifier" INTEGER NOT NULL DEFAULT 0,
    "priceMultiplier" DOUBLE PRECISION,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "OptionValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PricingRule" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "tiers" JSONB NOT NULL,
    "extras" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PricingRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mockup" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "publicToken" TEXT NOT NULL,
    "editTokenHash" TEXT,
    "productId" TEXT NOT NULL,
    "colorId" TEXT,
    "title" TEXT,
    "config" JSONB NOT NULL,
    "legacyConfig" JSONB,
    "isLegacy" BOOLEAN NOT NULL DEFAULT false,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "indicativePrice" INTEGER,
    "status" "MockupStatus" NOT NULL DEFAULT 'DRAFT',
    "customerName" TEXT,
    "customerEmail" TEXT,
    "legacyId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Mockup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MockupView" (
    "id" TEXT NOT NULL,
    "mockupId" TEXT NOT NULL,
    "angle" "ViewAngle" NOT NULL,
    "watermarked" BOOLEAN NOT NULL,
    "assetId" TEXT NOT NULL,

    CONSTRAINT "MockupView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MockupUpload" (
    "id" TEXT NOT NULL,
    "mockupId" TEXT,
    "originalAssetId" TEXT NOT NULL,
    "previewAssetId" TEXT,
    "originalName" TEXT NOT NULL,
    "ownerKeyHash" TEXT,
    "status" "JobState" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MockupUpload_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionFile" (
    "id" TEXT NOT NULL,
    "mockupId" TEXT NOT NULL,
    "zoneSlug" TEXT NOT NULL,
    "pngAssetId" TEXT,
    "pdfAssetId" TEXT,
    "state" "JobState" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "configHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuoteRequest" (
    "id" TEXT NOT NULL,
    "mockupId" TEXT,
    "channel" "QuoteChannel" NOT NULL,
    "name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "quantity" INTEGER,
    "message" TEXT,
    "indicativePrice" INTEGER,
    "status" "QuoteStatus" NOT NULL DEFAULT 'NEW',
    "assigneeId" TEXT,
    "notes" JSONB NOT NULL DEFAULT '[]',
    "legacyId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "QuoteRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WatermarkSetting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "logoAssetId" TEXT,
    "opacity" DOUBLE PRECISION NOT NULL DEFAULT 0.4,
    "mode" TEXT NOT NULL DEFAULT 'tile',
    "scale" DOUBLE PRECISION NOT NULL DEFAULT 0.25,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatermarkSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "diff" JSONB,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimit" (
    "key" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "expire" TIMESTAMP(3),

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_legacyId_key" ON "User"("legacyId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductCategory_slug_key" ON "ProductCategory"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "ProductCategory_legacyId_key" ON "ProductCategory"("legacyId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_slug_key" ON "Product"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Product_modelAssetId_key" ON "Product"("modelAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_sourceAssetId_key" ON "Product"("sourceAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_thumbnailAssetId_key" ON "Product"("thumbnailAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_legacyId_key" ON "Product"("legacyId");

-- CreateIndex
CREATE INDEX "Product_status_categoryId_idx" ON "Product"("status", "categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "Asset_key_key" ON "Asset"("key");

-- CreateIndex
CREATE INDEX "Asset_kind_idx" ON "Asset"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "PrintZone_productId_slug_key" ON "PrintZone"("productId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "ProductColor_legacyId_key" ON "ProductColor"("legacyId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductOption_productId_code_key" ON "ProductOption"("productId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "PricingRule_productId_key" ON "PricingRule"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "Mockup_reference_key" ON "Mockup"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "Mockup_publicToken_key" ON "Mockup"("publicToken");

-- CreateIndex
CREATE UNIQUE INDEX "Mockup_legacyId_key" ON "Mockup"("legacyId");

-- CreateIndex
CREATE INDEX "Mockup_status_createdAt_idx" ON "Mockup"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Mockup_productId_idx" ON "Mockup"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "MockupView_assetId_key" ON "MockupView"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "MockupView_mockupId_angle_watermarked_key" ON "MockupView"("mockupId", "angle", "watermarked");

-- CreateIndex
CREATE UNIQUE INDEX "MockupUpload_originalAssetId_key" ON "MockupUpload"("originalAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "MockupUpload_previewAssetId_key" ON "MockupUpload"("previewAssetId");

-- CreateIndex
CREATE INDEX "MockupUpload_status_createdAt_idx" ON "MockupUpload"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionFile_pngAssetId_key" ON "ProductionFile"("pngAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionFile_pdfAssetId_key" ON "ProductionFile"("pdfAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionFile_mockupId_zoneSlug_configHash_key" ON "ProductionFile"("mockupId", "zoneSlug", "configHash");

-- CreateIndex
CREATE UNIQUE INDEX "QuoteRequest_legacyId_key" ON "QuoteRequest"("legacyId");

-- CreateIndex
CREATE INDEX "QuoteRequest_status_createdAt_idx" ON "QuoteRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "QuoteRequest_mockupId_idx" ON "QuoteRequest"("mockupId");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ProductCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_modelAssetId_fkey" FOREIGN KEY ("modelAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_sourceAssetId_fkey" FOREIGN KEY ("sourceAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_thumbnailAssetId_fkey" FOREIGN KEY ("thumbnailAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrintZone" ADD CONSTRAINT "PrintZone_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductColor" ADD CONSTRAINT "ProductColor_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductOption" ADD CONSTRAINT "ProductOption_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptionValue" ADD CONSTRAINT "OptionValue_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "ProductOption"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PricingRule" ADD CONSTRAINT "PricingRule_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mockup" ADD CONSTRAINT "Mockup_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mockup" ADD CONSTRAINT "Mockup_colorId_fkey" FOREIGN KEY ("colorId") REFERENCES "ProductColor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockupView" ADD CONSTRAINT "MockupView_mockupId_fkey" FOREIGN KEY ("mockupId") REFERENCES "Mockup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockupView" ADD CONSTRAINT "MockupView_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockupUpload" ADD CONSTRAINT "MockupUpload_mockupId_fkey" FOREIGN KEY ("mockupId") REFERENCES "Mockup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockupUpload" ADD CONSTRAINT "MockupUpload_originalAssetId_fkey" FOREIGN KEY ("originalAssetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockupUpload" ADD CONSTRAINT "MockupUpload_previewAssetId_fkey" FOREIGN KEY ("previewAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionFile" ADD CONSTRAINT "ProductionFile_mockupId_fkey" FOREIGN KEY ("mockupId") REFERENCES "Mockup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionFile" ADD CONSTRAINT "ProductionFile_pngAssetId_fkey" FOREIGN KEY ("pngAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionFile" ADD CONSTRAINT "ProductionFile_pdfAssetId_fkey" FOREIGN KEY ("pdfAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteRequest" ADD CONSTRAINT "QuoteRequest_mockupId_fkey" FOREIGN KEY ("mockupId") REFERENCES "Mockup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuoteRequest" ADD CONSTRAINT "QuoteRequest_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
