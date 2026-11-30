import "server-only";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Bucket } from "@/generated/prisma/enums";

/**
 * Stockage S3-compatible (MinIO en local, Cloudflare R2 en prod).
 * - bucket PUBLIC  : modèles 3D optimisés, miniatures — lisibles par tous, mis en cache longtemps ;
 * - bucket PRIVATE : logos clients, vues sans filigrane, fichiers de production, GLB sources —
 *   accessibles uniquement par URL pré-signée de courte durée.
 */
function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} manquant (voir .env.example)`);
  return value;
}

let client: S3Client | undefined;
let publicClient: S3Client | undefined;

function makeClient(endpoint: string) {
  return new S3Client({
    endpoint,
    region: process.env.S3_REGION ?? "auto",
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
    credentials: { accessKeyId: env("S3_ACCESS_KEY_ID"), secretAccessKey: env("S3_SECRET_ACCESS_KEY") },
  });
}

/** Client des échanges serveur ↔ stockage (en production : adresse interne, ex. http://minio:9000). */
export function s3(): S3Client {
  client ??= makeClient(env("S3_ENDPOINT"));
  return client;
}

/**
 * Client qui signe les URLs données au navigateur : elles doivent porter l'adresse PUBLIQUE du
 * stockage (S3_PUBLIC_ENDPOINT, ex. https://fichiers.maquette.exemple.bf), la signature couvrant l'hôte.
 * Sans S3_PUBLIC_ENDPOINT (développement), même adresse que le serveur.
 */
function presigner(): S3Client {
  const endpoint = process.env.S3_PUBLIC_ENDPOINT;
  if (!endpoint) return s3();
  publicClient ??= makeClient(endpoint);
  return publicClient;
}

export function bucketName(bucket: Bucket): string {
  return bucket === "PUBLIC" ? env("S3_BUCKET_PUBLIC") : env("S3_BUCKET_PRIVATE");
}

export interface PutOptions {
  bucket: Bucket;
  key: string;
  body: Uint8Array;
  contentType: string;
  /** Les clés contiennent un identifiant unique : le contenu d'une clé ne change jamais. */
  immutable?: boolean;
}

export async function putObject({ bucket, key, body, contentType, immutable = true }: PutOptions): Promise<void> {
  await s3().send(
    new PutObjectCommand({
      Bucket: bucketName(bucket),
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: bucket === "PUBLIC" && immutable ? "public, max-age=31536000, immutable" : "private, no-store",
    }),
  );
}

export async function getObject(bucket: Bucket, key: string): Promise<Uint8Array> {
  const res = await s3().send(new GetObjectCommand({ Bucket: bucketName(bucket), Key: key }));
  if (!res.Body) throw new Error(`Objet vide : ${key}`);
  return res.Body.transformToByteArray();
}

export async function objectExists(bucket: Bucket, key: string): Promise<boolean> {
  try {
    await s3().send(new HeadObjectCommand({ Bucket: bucketName(bucket), Key: key }));
    return true;
  } catch {
    return false;
  }
}

export async function deleteObject(bucket: Bucket, key: string): Promise<void> {
  await s3().send(new DeleteObjectCommand({ Bucket: bucketName(bucket), Key: key }));
}

/** URL directe d'un objet du bucket public. */
export function publicUrl(key: string): string {
  return `${env("S3_PUBLIC_BASE_URL").replace(/\/$/, "")}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

/** URL de lecture temporaire d'un objet privé (5 minutes par défaut). */
export function signedDownloadUrl(key: string, opts: { expiresIn?: number; filename?: string } = {}): Promise<string> {
  return getSignedUrl(
    presigner(),
    new GetObjectCommand({
      Bucket: bucketName("PRIVATE"),
      Key: key,
      ResponseContentDisposition: opts.filename ? `attachment; filename="${opts.filename.replace(/[^\w.\-]/g, "_")}"` : undefined,
    }),
    { expiresIn: opts.expiresIn ?? 300 },
  );
}

/** URL d'envoi direct navigateur → bucket privé (le type et la taille sont revérifiés après l'envoi). */
export function signedUploadUrl(key: string, contentType: string, expiresIn = 300): Promise<string> {
  return getSignedUrl(presigner(), new PutObjectCommand({ Bucket: bucketName("PRIVATE"), Key: key, ContentType: contentType }), { expiresIn });
}
