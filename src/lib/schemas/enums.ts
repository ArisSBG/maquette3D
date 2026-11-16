/**
 * Statuts et rôles partagés partout (serveur, navigateur, admin, worker).
 * Source de vérité : les enums Prisma. On les réexpose en zod + libellés français
 * pour ne plus jamais avoir de statut « oublié » comme `rejected` sur Laravel.
 */
import { z } from "zod";
import {
  JobState,
  MockupStatus,
  PrintMethod,
  ProductStatus,
  QuoteChannel,
  QuoteStatus,
  Role,
  ViewAngle,
} from "@/generated/prisma/enums";

export { JobState, MockupStatus, PrintMethod, ProductStatus, QuoteChannel, QuoteStatus, Role, ViewAngle };

export const roleSchema = z.enum(Role);
export const productStatusSchema = z.enum(ProductStatus);
export const printMethodSchema = z.enum(PrintMethod);
export const mockupStatusSchema = z.enum(MockupStatus);
export const quoteStatusSchema = z.enum(QuoteStatus);
export const quoteChannelSchema = z.enum(QuoteChannel);
export const viewAngleSchema = z.enum(ViewAngle);
export const jobStateSchema = z.enum(JobState);

export const ROLE_LABELS: Record<Role, string> = {
  ROOT: "Root",
  OWNER: "Gérant",
  WORKER: "Opérateur",
};

export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  DRAFT: "Brouillon",
  PUBLISHED: "Publié",
  ARCHIVED: "Archivé",
};

export const MOCKUP_STATUS_LABELS: Record<MockupStatus, string> = {
  DRAFT: "Brouillon",
  EXPORTED: "Exportée",
  DELIVERED: "Livrée",
};

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  NEW: "Nouveau",
  IN_PROGRESS: "En cours",
  QUOTE_SENT: "Devis envoyé",
  ACCEPTED: "Accepté",
  REJECTED: "Refusé",
  DELIVERED: "Livré",
};

/** Ordre d'affichage des colonnes / filtres de devis. */
export const QUOTE_STATUS_ORDER: readonly QuoteStatus[] = [
  "NEW",
  "IN_PROGRESS",
  "QUOTE_SENT",
  "ACCEPTED",
  "REJECTED",
  "DELIVERED",
];

export const QUOTE_CHANNEL_LABELS: Record<QuoteChannel, string> = {
  WEB: "Site web",
  WHATSAPP: "WhatsApp",
};

export const VIEW_ANGLE_LABELS: Record<ViewAngle, string> = {
  FRONT: "Avant",
  RIGHT: "Droite",
  BACK: "Arrière",
  LEFT: "Gauche",
};
