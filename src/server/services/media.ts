import "server-only";
import { randomUUID } from "node:crypto";
import sharp, { type Metadata } from "sharp";
import { mediaMetaSchema } from "@/lib/validation";
import { writeAudit } from "../audit";
import { assertCan, type Actor } from "../authz";
import { prisma } from "../db";
import { getEnv } from "../env";
import { getStorage } from "../storage";
import { notFound, ServiceError } from "./errors";
import { paginate, paginated } from "./media-ref";
import { publicMediaWhere } from "./visibility";

/** Formati accettati, verificati decodificando il file (non dall'estensione). SVG escluso. */
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "avif"]);

/** sharp riporta gli AVIF come "heif" con compressione AV1; gli HEIC (HEVC) restano esclusi. */
function detectedFormat(info: Metadata): string | undefined {
  if (info.format === "heif") return info.compression === "av1" ? "avif" : "heic";
  return info.format;
}
const ORIGINAL_EXT: Record<string, string> = { jpeg: "jpg", png: "png", webp: "webp", avif: "avif" };
const VARIANT_WIDTHS = [480, 960, 1600];
/** Protezione da immagini enormi ("decompression bomb"). */
const MAX_INPUT_PIXELS = 60_000_000;

export type UploadMeta = { alt: string; caption?: string; rightsNote?: string; rightsConfirmed: boolean };

export function maxUploadBytes() {
  return getEnv().UPLOAD_MAX_MB * 1024 * 1024;
}

/**
 * Elabora e salva un'immagine:
 * - verifica dimensione e formato reale;
 * - corregge l'orientamento e genera varianti WebP (480/960/1600 px) SENZA metadata (EXIF, GPS);
 * - conserva l'originale in un'area privata, mai distribuita al pubblico;
 * - nomi dei file non prevedibili (UUID).
 */
export async function uploadImage(actor: Actor | null, buffer: Buffer, meta: UploadMeta) {
  assertCan(actor, "content:manage");
  if (buffer.byteLength === 0) throw new ServiceError("INVALID", "Il file è vuoto.");
  if (buffer.byteLength > maxUploadBytes()) {
    throw new ServiceError("INVALID", `Il file supera il limite di ${getEnv().UPLOAD_MAX_MB} MB.`);
  }
  const parsedMeta = mediaMetaSchema.safeParse(meta);
  if (!parsedMeta.success) throw new ServiceError("INVALID", parsedMeta.error.issues[0].message);

  let info: Metadata;
  try {
    info = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  } catch {
    throw new ServiceError("INVALID", "Il file non è un'immagine valida. Formati accettati: JPEG, PNG, WebP, AVIF.");
  }
  const format = detectedFormat(info);
  if (!format || !ACCEPTED_FORMATS.has(format)) {
    throw new ServiceError("INVALID", "Formato non accettato. Usa JPEG, PNG, WebP o AVIF (le foto HEIC vanno esportate in JPEG).");
  }
  if ((info.pages ?? 1) > 1) throw new ServiceError("INVALID", "Le immagini animate non sono accettate.");

  const id = randomUUID();
  const objectKey = `media/${id}`;
  const originalKey = `originals/${id}.${ORIGINAL_EXT[format]}`;
  const storage = getStorage();

  const oriented = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).rotate();
  // Orientamenti EXIF 5–8 = foto ruotata di 90°: larghezza e altezza si scambiano.
  const swapped = (info.orientation ?? 1) >= 5;
  const fullWidth = (swapped ? info.height : info.width) ?? 0;
  if (fullWidth < 16) throw new ServiceError("INVALID", "L'immagine è troppo piccola.");
  const widths = VARIANT_WIDTHS.filter((w) => w < fullWidth);
  widths.push(Math.min(fullWidth, VARIANT_WIDTHS[VARIANT_WIDTHS.length - 1]));
  const uniqueWidths = [...new Set(widths)].sort((a, b) => a - b);

  let largest = { width: 0, height: 0 };
  const written: string[] = [];
  try {
    await storage.put(originalKey, buffer, `image/${format}`);
    written.push(originalKey);
    for (const width of uniqueWidths) {
      const { data, info: out } = await oriented
        .clone()
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true });
      const key = `${objectKey}/${width}.webp`;
      await storage.put(key, data, "image/webp");
      written.push(key);
      largest = { width: out.width, height: out.height };
    }
    const media = await prisma.$transaction(async (tx) => {
      const created = await tx.media.create({
        data: {
          id,
          objectKey,
          originalKey,
          contentType: "image/webp",
          sizeBytes: buffer.byteLength,
          width: largest.width,
          height: largest.height,
          variants: uniqueWidths,
          alt: parsedMeta.data.alt,
          caption: parsedMeta.data.caption ?? null,
          rightsNote: parsedMeta.data.rightsNote ?? null,
          rightsConfirmed: parsedMeta.data.rightsConfirmed,
          uploadedById: actor.id,
        },
      });
      await writeAudit(tx, actor, "media.upload", "Media", id, { bytes: buffer.byteLength, format });
      return created;
    });
    return media;
  } catch (error) {
    await deleteStorageKeys(written);
    throw error;
  }
}

export async function updateMediaMeta(actor: Actor | null, id: string, meta: UploadMeta) {
  assertCan(actor, "content:manage");
  const parsed = mediaMetaSchema.safeParse(meta);
  if (!parsed.success) throw new ServiceError("INVALID", parsed.error.issues[0].message);
  await prisma.$transaction(async (tx) => {
    const exists = await tx.media.count({ where: { id } });
    if (!exists) throw notFound("Immagine");
    await tx.media.update({
      where: { id },
      data: {
        alt: parsed.data.alt,
        caption: parsed.data.caption ?? null,
        rightsNote: parsed.data.rightsNote ?? null,
        rightsConfirmed: parsed.data.rightsConfirmed,
      },
    });
    await writeAudit(tx, actor, "media.update", "Media", id);
  });
}

export async function adminListMedia(actor: Actor | null, page?: number) {
  assertCan(actor, "content:manage");
  const p = paginate(page, 24);
  const [items, total] = await Promise.all([
    prisma.media.findMany({
      orderBy: { createdAt: "desc" },
      skip: p.skip,
      take: p.take,
      include: { _count: { select: USAGE_COUNT } },
    }),
    prisma.media.count(),
  ]);
  return paginated(items, total, p.page, p.pageSize);
}

/** Elenco compatto per i selettori di immagine dei form. */
export async function adminMediaOptions(actor: Actor | null) {
  assertCan(actor, "content:manage");
  return prisma.media.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, alt: true, width: true, height: true, variants: true, caption: true, rightsNote: true, rightsConfirmed: true },
  });
}

const USAGE_COUNT = {
  albumPhotos: true,
  eventCovers: true,
  eventPosters: true,
  albumCovers: true,
  storySections: true,
  newsCovers: true,
  settingsHero: true,
  settingsLogo: true,
} as const;

const USAGE_LABELS: Record<keyof typeof USAGE_COUNT, string> = {
  albumPhotos: "foto di un album",
  eventCovers: "copertina di un evento",
  eventPosters: "locandina di un evento",
  albumCovers: "copertina di un album",
  storySections: "immagine della storia",
  newsCovers: "copertina di una notizia",
  settingsHero: "immagine principale della homepage",
  settingsLogo: "logo del sito",
};

/**
 * Elimina un'immagine non più usata. Se è ancora collegata a qualcosa (anche
 * copertine, storia o impostazioni) l'eliminazione è rifiutata: altrimenti i
 * contenuti perderebbero l'immagine senza avviso. Il controllo è ripetuto
 * nella transazione per evitare collegamenti aggiunti nel frattempo.
 */
export async function deleteMedia(actor: Actor | null, id: string) {
  assertCan(actor, "content:manage");
  const media = await prisma.$transaction(async (tx) => {
    // Blocca la riga: un collegamento creato in parallelo attende la fine della transazione.
    await tx.$queryRaw`SELECT "id" FROM "media" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const found = await tx.media.findUnique({ where: { id }, include: { _count: { select: USAGE_COUNT } } });
    if (!found) throw notFound("Immagine");
    const uses = (Object.keys(USAGE_COUNT) as (keyof typeof USAGE_COUNT)[]).filter((k) => found._count[k] > 0);
    if (uses.length > 0) {
      throw new ServiceError(
        "FORBIDDEN_STATE",
        `L'immagine è ancora usata come ${uses.map((k) => USAGE_LABELS[k]).join(", ")}: scollegala prima di eliminarla.`,
      );
    }
    await tx.media.delete({ where: { id } });
    await writeAudit(tx, actor, "media.delete", "Media", id);
    return found;
  });
  await removeMediaFiles(media.objectKey, media.originalKey, media.variants);
}

export async function removeMediaFiles(objectKey: string, originalKey: string | null, variants: number[]) {
  await deleteStorageKeys([
    ...variants.map((w) => `${objectKey}/${w}.webp`),
    socialPreviewKey(objectKey),
    ...(originalKey ? [originalKey] : []),
  ]);
}

/** Anteprima per i social (WhatsApp, Facebook, Telegram…): formato consigliato 1200×630. */
export const SOCIAL_PREVIEW = { width: 1200, height: 630 } as const;

function socialPreviewKey(objectKey: string) {
  return `${objectKey}/og.jpg`;
}

/**
 * JPEG 1200×630 ricavato dalla variante WebP più grande (già ruotata e senza
 * metadata: l'originale con EXIF non viene mai letto). Le foto orizzontali
 * riempiono il riquadro centrando il soggetto; quelle verticali, come le
 * locandine, restano intere su fondo bianco, così il testo non viene tagliato.
 */
async function renderSocialPreview(source: Buffer): Promise<Buffer> {
  const image = sharp(source, { limitInputPixels: MAX_INPUT_PIXELS });
  const { width = 0, height = 0 } = await image.metadata();
  const portrait = height > width;
  return image
    .resize({
      ...SOCIAL_PREVIEW,
      fit: portrait ? "contain" : "cover",
      position: portrait ? "centre" : sharp.strategy.attention,
      background: "#ffffff",
    })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
}

/** Cancella file dallo storage; gli errori non bloccano l'operazione ma restano nei log (file orfani da pulire). */
async function deleteStorageKeys(keys: string[]) {
  const storage = getStorage();
  const results = await Promise.allSettled(keys.map((key) => storage.delete(key)));
  results.forEach((result, i) => {
    if (result.status === "rejected") console.error(`[media] file non eliminato dallo storage: ${keys[i]}`, result.reason);
  });
}

/** Larghezza di variante richiesta → variante esistente più adatta. */
function pickVariant(variants: number[], requested: string): number | null {
  if (variants.length === 0) return null;
  if (requested === "full") return variants[variants.length - 1];
  const w = Number(requested);
  if (!Number.isInteger(w) || w <= 0) return null;
  return variants.find((v) => v >= w) ?? variants[variants.length - 1];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Variante richiesta, senza leggere il file. Pubblica solo se l'immagine è
 * autorizzata e collegata a contenuti pubblici; lo staff autenticato vede
 * tutto (anteprime, bozze).
 */
export async function findMediaVariant(id: string, variant: string, staff: Actor | null) {
  if (!UUID_RE.test(id)) return null;
  const media = await prisma.media.findFirst({
    where: staff ? { id } : { id, ...publicMediaWhere },
    select: { objectKey: true, variants: true, updatedAt: true },
  });
  if (!media) return null;
  if (variant === "og") {
    const largest = media.variants[media.variants.length - 1];
    if (!largest) return null;
    return {
      key: socialPreviewKey(media.objectKey),
      contentType: "image/jpeg",
      updatedAt: media.updatedAt,
      etag: `"${id}-og-${media.updatedAt.getTime()}"`,
      derivedFrom: `${media.objectKey}/${largest}.webp`,
    };
  }
  const width = pickVariant(media.variants, variant);
  if (!width) return null;
  return {
    key: `${media.objectKey}/${width}.webp`,
    contentType: "image/webp",
    updatedAt: media.updatedAt,
    etag: `"${id}-${width}-${media.updatedAt.getTime()}"`,
  };
}

export function readMediaFile(key: string) {
  return getStorage().get(key);
}

/**
 * Contenuto di una variante. L'anteprima social viene creata alla prima
 * richiesta e salvata: vale anche per le immagini caricate prima di questa funzione.
 */
export async function readMediaVariantFile(file: { key: string; derivedFrom?: string }): Promise<Buffer | null> {
  const storage = getStorage();
  const stored = await storage.get(file.key);
  if (stored || !file.derivedFrom) return stored;
  const source = await storage.get(file.derivedFrom);
  if (!source) return null;
  const preview = await renderSocialPreview(source);
  await storage.put(file.key, preview, "image/jpeg");
  return preview;
}

/** Variante con il contenuto del file (usata dai test e dagli strumenti). */
export async function getMediaVariant(id: string, variant: string, staff: Actor | null) {
  const found = await findMediaVariant(id, variant, staff);
  if (!found) return null;
  const body = await readMediaVariantFile(found);
  if (!body) return null;
  return { body, contentType: found.contentType, updatedAt: found.updatedAt, etag: found.etag };
}
