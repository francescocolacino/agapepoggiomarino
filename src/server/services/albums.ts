import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { dbDateToKey, keyToDbDate } from "@/lib/dates";
import { isSlugEditable } from "@/lib/event-rules";
import { slugify } from "@/lib/text";
import type { AlbumInput } from "@/lib/validation";
import { writeAudit } from "../audit";
import { assertCan, type Actor } from "../authz";
import { prisma, type Tx } from "../db";
import { notFound, ServiceError } from "./errors";
import { removeMediaFiles } from "./media";
import { mediaRefSelect, toMediaRef, type MediaRef } from "./media-ref";
import { publishedAlbumWhere } from "./visibility";

export type AlbumCard = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  category: { name: string; slug: string } | null;
  eventDate: string | null;
  cover: MediaRef | null;
  photoCount: number;
  status: "BOZZA" | "PUBBLICATO";
};

export type AlbumPhotoView = { media: MediaRef & { rightsConfirmed: boolean }; position: number; caption: string | null };

export type AlbumDetail = AlbumCard & {
  event: { slug: string; title: string } | null;
  photos: AlbumPhotoView[];
  publishedAt: Date | null;
};

/** Nelle viste pubbliche copertina di ripiego e conteggio considerano solo le foto con diritti confermati. */
function cardInclude(publicView: boolean) {
  const photoWhere: Prisma.AlbumPhotoWhereInput = publicView ? { media: { rightsConfirmed: true } } : {};
  return {
    category: { select: { name: true, slug: true } },
    coverMedia: { select: mediaRefSelect },
    photos: { where: photoWhere, orderBy: { position: "asc" }, take: 1, include: { media: { select: mediaRefSelect } } },
    _count: { select: { photos: { where: photoWhere } } },
  } satisfies Prisma.AlbumInclude;
}

type CardRow = Prisma.AlbumGetPayload<{ include: ReturnType<typeof cardInclude> }>;

function toCard(row: CardRow, publicView: boolean): AlbumCard {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    category: row.category,
    eventDate: row.eventDate ? dbDateToKey(row.eventDate) : null,
    cover: toMediaRef(row.coverMedia, publicView) ?? toMediaRef(row.photos[0]?.media, publicView),
    photoCount: row._count.photos,
    status: row.status,
  };
}

const albumOrder = [
  { eventDate: { sort: "desc", nulls: "last" } },
  { publishedAt: "desc" },
] satisfies Prisma.AlbumOrderByWithRelationInput[];

// ---------------------------------------------------------------------------
// Lettura pubblica
// ---------------------------------------------------------------------------

export async function listPublishedAlbums(
  filter: { category?: string; year?: number; eventId?: string; limit?: number } = {},
) {
  const where: Prisma.AlbumWhereInput = {
    AND: [
      publishedAlbumWhere,
      filter.eventId ? { eventId: filter.eventId } : {},
      filter.category ? { category: { slug: filter.category } } : {},
      filter.year
        ? { eventDate: { gte: keyToDbDate(`${filter.year}-01-01`), lte: keyToDbDate(`${filter.year}-12-31`) } }
        : {},
    ],
  };
  const rows = await prisma.album.findMany({ where, include: cardInclude(true), orderBy: albumOrder, take: filter.limit ?? 200 });
  return rows.map((row) => toCard(row, true));
}

/** Anni per cui esiste almeno un album pubblicato con data. */
export async function listAlbumYears(): Promise<number[]> {
  const rows = await prisma.album.findMany({
    where: { ...publishedAlbumWhere, eventDate: { not: null } },
    select: { eventDate: true },
  });
  return [...new Set(rows.map((r) => (r.eventDate as Date).getUTCFullYear()))].sort((a, b) => b - a);
}

const detailInclude = {
  category: { select: { name: true, slug: true } },
  coverMedia: { select: mediaRefSelect },
  event: { select: { slug: true, title: true, status: true } },
  photos: {
    orderBy: { position: "asc" },
    include: { media: { select: { ...mediaRefSelect, rightsConfirmed: true } } },
  },
  _count: { select: { photos: true } },
} satisfies Prisma.AlbumInclude;

type DetailRow = Prisma.AlbumGetPayload<{ include: typeof detailInclude }>;

function toDetail(row: DetailRow, publicView: boolean): AlbumDetail {
  const photos = row.photos
    .filter((p) => !publicView || p.media.rightsConfirmed)
    .map((p) => ({ media: p.media, position: p.position, caption: p.caption }));
  const eventVisible = row.event && (!publicView || row.event.status !== "BOZZA");
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    category: row.category,
    eventDate: row.eventDate ? dbDateToKey(row.eventDate) : null,
    cover: toMediaRef(row.coverMedia, publicView) ?? photos[0]?.media ?? null,
    photoCount: photos.length,
    status: row.status,
    event: eventVisible && row.event ? { slug: row.event.slug, title: row.event.title } : null,
    photos,
    publishedAt: row.publishedAt,
  };
}

export async function getPublishedAlbumBySlug(slug: string): Promise<AlbumDetail | null> {
  const row = await prisma.album.findFirst({ where: { slug, ...publishedAlbumWhere }, include: detailInclude });
  return row ? toDetail(row, true) : null;
}

export function listPublicAlbumSlugs() {
  return prisma.album.findMany({ where: publishedAlbumWhere, select: { slug: true, updatedAt: true } });
}

// ---------------------------------------------------------------------------
// Amministrazione
// ---------------------------------------------------------------------------

export async function adminListAlbums(actor: Actor | null) {
  assertCan(actor, "content:manage");
  const rows = await prisma.album.findMany({ include: cardInclude(false), orderBy: [{ updatedAt: "desc" }] });
  return rows.map((row) => toCard(row, false));
}

export async function adminGetAlbum(actor: Actor | null, id: string): Promise<AlbumDetail & { eventId: string | null; categoryId: string | null }> {
  assertCan(actor, "content:manage");
  const row = await prisma.album.findUnique({ where: { id }, include: detailInclude });
  if (!row) throw notFound("Album");
  return { ...toDetail(row, false), eventId: row.eventId, categoryId: row.categoryId };
}

async function uniqueAlbumSlug(tx: Tx, base: string, excludeId?: string) {
  const root = base || "album";
  const taken = new Set(
    (
      await tx.album.findMany({
        where: { slug: { startsWith: root }, ...(excludeId ? { id: { not: excludeId } } : {}) },
        select: { slug: true },
      })
    ).map((a) => a.slug),
  );
  if (!taken.has(root)) return root;
  for (let i = 2; i < 1000; i++) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`;
  throw new ServiceError("CONFLICT", "Impossibile generare un indirizzo univoco per l'album.");
}

function albumData(input: AlbumInput) {
  return {
    title: input.title,
    description: input.description,
    categoryId: input.categoryId,
    eventId: input.eventId,
    eventDate: input.eventDate ? keyToDbDate(input.eventDate) : null,
  };
}

export async function createAlbum(actor: Actor | null, input: AlbumInput) {
  assertCan(actor, "content:manage");
  return prisma.$transaction(async (tx) => {
    if (input.slug && (await tx.album.count({ where: { slug: input.slug } }))) {
      throw new ServiceError("CONFLICT", "Indirizzo già in uso.", { slug: "Questo indirizzo è già usato da un altro album." });
    }
    const slug = input.slug ?? (await uniqueAlbumSlug(tx, slugify(input.title)));
    const album = await tx.album.create({ data: { ...albumData(input), slug }, select: { id: true, slug: true } });
    await writeAudit(tx, actor, "album.create", "Album", album.id, { slug });
    return album;
  });
}

export async function updateAlbum(actor: Actor | null, id: string, input: AlbumInput) {
  assertCan(actor, "content:manage");
  return prisma.$transaction(async (tx) => {
    const current = await tx.album.findUnique({ where: { id }, select: { slug: true, publishedAt: true } });
    if (!current) throw notFound("Album");
    let slug = current.slug;
    if (input.slug && input.slug !== current.slug) {
      if (!isSlugEditable(current.publishedAt)) {
        throw new ServiceError("INVALID", "L'indirizzo di un album già pubblicato non si può cambiare.", {
          slug: "Indirizzo bloccato dopo la prima pubblicazione.",
        });
      }
      if (await tx.album.count({ where: { slug: input.slug, id: { not: id } } })) {
        throw new ServiceError("CONFLICT", "Indirizzo già in uso.", { slug: "Questo indirizzo è già usato da un altro album." });
      }
      slug = input.slug;
    }
    await tx.album.update({ where: { id }, data: { ...albumData(input), slug } });
    await writeAudit(tx, actor, "album.update", "Album", id);
    return { id, slug };
  });
}

/** Aggiunge foto già caricate in coda all'album. */
export async function albumExists(albumId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(albumId)) return false;
  return (await prisma.album.count({ where: { id: albumId } })) > 0;
}

export async function addPhotosToAlbum(actor: Actor | null, albumId: string, mediaIds: string[]) {
  assertCan(actor, "content:manage");
  if (mediaIds.length === 0) return;
  await prisma.$transaction(async (tx) => {
    const album = await tx.album.findUnique({ where: { id: albumId }, select: { id: true } });
    if (!album) throw notFound("Album");
    const last = await tx.albumPhoto.aggregate({ where: { albumId }, _max: { position: true } });
    let position = (last._max.position ?? -1) + 1;
    await tx.albumPhoto.createMany({
      data: mediaIds.map((mediaId) => ({ albumId, mediaId, position: position++ })),
      skipDuplicates: true,
    });
    await writeAudit(tx, actor, "album.photos.add", "Album", albumId, { count: mediaIds.length });
  });
}

export async function updateAlbumPhotoCaption(actor: Actor | null, albumId: string, mediaId: string, caption: string | null) {
  assertCan(actor, "content:manage");
  await prisma.albumPhoto.update({
    where: { albumId_mediaId: { albumId, mediaId } },
    data: { caption: caption?.trim() ? caption.trim().slice(0, 500) : null },
  });
}

/** Sposta una foto di una posizione (su/giù), con riordino compatto. */
export async function moveAlbumPhoto(actor: Actor | null, albumId: string, mediaId: string, direction: "up" | "down") {
  assertCan(actor, "content:manage");
  await prisma.$transaction(async (tx) => {
    const photos = await tx.albumPhoto.findMany({ where: { albumId }, orderBy: { position: "asc" }, select: { mediaId: true } });
    const index = photos.findIndex((p) => p.mediaId === mediaId);
    if (index === -1) throw notFound("Foto");
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= photos.length) return;
    [photos[index], photos[target]] = [photos[target], photos[index]];
    for (const [position, photo] of photos.entries()) {
      await tx.albumPhoto.update({ where: { albumId_mediaId: { albumId, mediaId: photo.mediaId } }, data: { position } });
    }
  });
}

export async function setAlbumCover(actor: Actor | null, albumId: string, mediaId: string) {
  assertCan(actor, "content:manage");
  await prisma.$transaction(async (tx) => {
    const inAlbum = await tx.albumPhoto.count({ where: { albumId, mediaId } });
    if (!inAlbum) throw new ServiceError("INVALID", "La copertina deve essere una foto dell'album.");
    await tx.album.update({ where: { id: albumId }, data: { coverMediaId: mediaId } });
    await writeAudit(tx, actor, "album.cover", "Album", albumId, { mediaId });
  });
}

/** Toglie una foto dall'album; se non è usata altrove elimina anche il file. */
export async function removeAlbumPhoto(actor: Actor | null, albumId: string, mediaId: string) {
  assertCan(actor, "content:manage");
  const files = await prisma.$transaction(async (tx) => {
    await tx.albumPhoto.delete({ where: { albumId_mediaId: { albumId, mediaId } } });
    await tx.album.updateMany({ where: { id: albumId, coverMediaId: mediaId }, data: { coverMediaId: null } });
    await writeAudit(tx, actor, "album.photos.remove", "Album", albumId, { mediaId });
    return deleteUnusedMedia(tx, [mediaId]);
  });
  for (const file of files) await removeMediaFiles(file.objectKey, file.originalKey, file.variants);
}

/**
 * Elimina, dentro la transazione, le immagini dell'elenco che non sono più
 * collegate a nulla. Restituisce i file da cancellare dallo storage dopo il commit.
 */
async function deleteUnusedMedia(tx: Tx, mediaIds: string[]) {
  if (mediaIds.length === 0) return [];
  const candidates = await tx.media.findMany({
    where: { id: { in: mediaIds } },
    include: {
      _count: {
        select: {
          albumPhotos: true,
          albumCovers: true,
          eventCovers: true,
          eventPosters: true,
          storySections: true,
          newsCovers: true,
          settingsLogo: true,
          settingsHero: true,
        },
      },
    },
  });
  const unused = candidates.filter((m) => Object.values(m._count).every((n) => n === 0));
  if (unused.length > 0) await tx.media.deleteMany({ where: { id: { in: unused.map((m) => m.id) } } });
  return unused.map(({ objectKey, originalKey, variants }) => ({ objectKey, originalKey, variants }));
}

export async function setAlbumStatus(actor: Actor | null, albumId: string, status: "BOZZA" | "PUBBLICATO") {
  assertCan(actor, "content:manage");
  await prisma.$transaction(async (tx) => {
    const album = await tx.album.findUnique({
      where: { id: albumId },
      include: { photos: { include: { media: { select: { alt: true, rightsConfirmed: true } } } } },
    });
    if (!album) throw notFound("Album");
    if (status === "PUBBLICATO") {
      if (album.photos.length === 0) throw new ServiceError("INVALID", "Aggiungi almeno una foto prima di pubblicare l'album.");
      const missing = album.photos.filter((p) => !p.media.rightsConfirmed || p.media.alt.trim().length < 3).length;
      if (missing > 0) {
        throw new ServiceError(
          "INVALID",
          `${missing} foto senza testo alternativo o senza conferma dei diritti: completale prima di pubblicare.`,
        );
      }
    }
    await tx.album.update({
      where: { id: albumId },
      data: { status, publishedAt: status === "PUBBLICATO" && !album.publishedAt ? new Date() : undefined },
    });
    await writeAudit(tx, actor, status === "PUBBLICATO" ? "album.publish" : "album.unpublish", "Album", albumId);
  });
}

/** Elimina l'album e le foto che non sono usate in altri contenuti. */
/** Elimina l'album e, nella stessa transazione, le sue foto non usate altrove. */
export async function deleteAlbum(actor: Actor | null, albumId: string) {
  assertCan(actor, "content:manage");
  const files = await prisma.$transaction(async (tx) => {
    const album = await tx.album.findUnique({ where: { id: albumId }, select: { photos: { select: { mediaId: true } } } });
    if (!album) throw notFound("Album");
    // Le righe album_photos si cancellano a cascata con l'album.
    await tx.album.delete({ where: { id: albumId } });
    await writeAudit(tx, actor, "album.delete", "Album", albumId, { photos: album.photos.length });
    return deleteUnusedMedia(tx, album.photos.map((p) => p.mediaId));
  });
  for (const file of files) await removeMediaFiles(file.objectKey, file.originalKey, file.variants);
}
