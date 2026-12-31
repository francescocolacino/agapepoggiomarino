import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { isSlugEditable } from "@/lib/event-rules";
import { slugify } from "@/lib/text";
import type { NewsInput, NewsKind } from "@/lib/validation";
import { writeAudit } from "../audit";
import { assertCan, type Actor } from "../authz";
import { prisma, type Tx } from "../db";
import { ServiceError } from "./errors";
import { mediaRefSelect, paginate, paginated, toMediaRef, type MediaRef, type Paginated } from "./media-ref";
import { publishedNewsWhere } from "./visibility";

/**
 * Notizie e comunicati dell'associazione. Come gli altri contenuti: bozza → pubblicata,
 * indirizzo (slug) bloccato dopo la prima pubblicazione, immagine pubblicabile solo
 * con testo alternativo e diritti confermati.
 */

export type NewsView = {
  id: string;
  slug: string;
  kind: NewsKind;
  title: string;
  summary: string;
  body: string;
  cover: MediaRef | null;
  status: "BOZZA" | "PUBBLICATO";
  publishedAt: Date | null;
  updatedAt: Date;
};

const include = { coverMedia: { select: mediaRefSelect } } satisfies Prisma.NewsPostInclude;
type Row = Prisma.NewsPostGetPayload<{ include: typeof include }>;

function toView(row: Row, publicView: boolean): NewsView {
  return {
    id: row.id,
    slug: row.slug,
    kind: row.kind,
    title: row.title,
    summary: row.summary,
    body: row.body,
    cover: toMediaRef(row.coverMedia, publicView),
    status: row.status,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
  };
}

const newestFirst = [{ publishedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }] satisfies Prisma.NewsPostOrderByWithRelationInput[];

// ---------------------------------------------------------------------------
// Lettura pubblica
// ---------------------------------------------------------------------------

export async function listPublishedNews(
  filter: { kind?: NewsKind; page?: number; pageSize?: number } = {},
): Promise<Paginated<NewsView>> {
  const { page, pageSize, skip, take } = paginate(filter.page, filter.pageSize ?? 12);
  const where: Prisma.NewsPostWhereInput = { ...publishedNewsWhere, ...(filter.kind ? { kind: filter.kind } : {}) };
  const [rows, total] = await Promise.all([
    prisma.newsPost.findMany({ where, include, orderBy: newestFirst, skip, take }),
    prisma.newsPost.count({ where }),
  ]);
  return paginated(
    rows.map((row) => toView(row, true)),
    total,
    page,
    pageSize,
  );
}

export async function listLatestNews(limit = 3): Promise<NewsView[]> {
  const rows = await prisma.newsPost.findMany({ where: publishedNewsWhere, include, orderBy: newestFirst, take: limit });
  return rows.map((row) => toView(row, true));
}

export async function getPublishedNewsBySlug(slug: string): Promise<NewsView | null> {
  const row = await prisma.newsPost.findFirst({ where: { slug, ...publishedNewsWhere }, include });
  return row ? toView(row, true) : null;
}

export function listPublicNewsSlugs() {
  return prisma.newsPost.findMany({ where: publishedNewsWhere, select: { slug: true, updatedAt: true } });
}

// ---------------------------------------------------------------------------
// Amministrazione
// ---------------------------------------------------------------------------

export async function adminListNews(actor: Actor | null): Promise<NewsView[]> {
  assertCan(actor, "content:manage");
  const rows = await prisma.newsPost.findMany({ include, orderBy: [{ updatedAt: "desc" }], take: 500 });
  return rows.map((row) => toView(row, false));
}

export async function adminGetNews(actor: Actor | null, id: string): Promise<NewsView> {
  assertCan(actor, "content:manage");
  const row = await prisma.newsPost.findUnique({ where: { id }, include });
  if (!row) throw new ServiceError("NOT_FOUND", "Notizia non trovata.");
  return toView(row, false);
}

async function uniqueNewsSlug(tx: Tx, base: string, excludeId?: string) {
  const root = base || "notizia";
  const taken = new Set(
    (
      await tx.newsPost.findMany({
        where: { slug: { startsWith: root }, ...(excludeId ? { id: { not: excludeId } } : {}) },
        select: { slug: true },
      })
    ).map((n) => n.slug),
  );
  if (!taken.has(root)) return root;
  for (let i = 2; i < 1000; i++) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`;
  throw new ServiceError("CONFLICT", "Impossibile generare un indirizzo univoco per la notizia.");
}

async function assertCoverReady(tx: Tx, mediaId: string | null) {
  if (!mediaId) return;
  const media = await tx.media.findUnique({ where: { id: mediaId }, select: { alt: true, rightsConfirmed: true } });
  if (!media) throw new ServiceError("INVALID", "L'immagine selezionata non esiste più.", { coverMediaId: "Immagine non trovata." });
  if (!media.rightsConfirmed || media.alt.trim().length < 3) {
    throw new ServiceError("INVALID", "L'immagine deve avere testo alternativo e diritti confermati prima della pubblicazione.", {
      coverMediaId: "Completa testo alternativo e conferma dei diritti nella libreria immagini.",
    });
  }
}

const slugTaken = () =>
  new ServiceError("CONFLICT", "Indirizzo già in uso.", { slug: "Questo indirizzo è già usato da un'altra notizia." });

export async function createNews(actor: Actor | null, input: NewsInput) {
  assertCan(actor, "content:manage");
  return prisma.$transaction(async (tx) => {
    if (input.slug && (await tx.newsPost.count({ where: { slug: input.slug } }))) throw slugTaken();
    const slug = input.slug ?? (await uniqueNewsSlug(tx, slugify(input.title)));
    const created = await tx.newsPost.create({
      data: {
        slug,
        kind: input.kind,
        title: input.title,
        summary: input.summary,
        body: input.body,
        coverMediaId: input.coverMediaId,
        status: "BOZZA",
        createdById: actor.id,
      },
      select: { id: true, slug: true },
    });
    await writeAudit(tx, actor, "news.create", "NewsPost", created.id, { slug });
    return created;
  });
}

export async function updateNews(actor: Actor | null, id: string, input: NewsInput) {
  assertCan(actor, "content:manage");
  return prisma.$transaction(async (tx) => {
    const current = await tx.newsPost.findUnique({ where: { id }, select: { slug: true, status: true, publishedAt: true } });
    if (!current) throw new ServiceError("NOT_FOUND", "Notizia non trovata.");
    let slug = current.slug;
    if (input.slug && input.slug !== current.slug) {
      if (!isSlugEditable(current.publishedAt)) {
        throw new ServiceError("INVALID", "L'indirizzo di una notizia già pubblicata non si può cambiare.", {
          slug: "Indirizzo bloccato dopo la prima pubblicazione.",
        });
      }
      if (await tx.newsPost.count({ where: { slug: input.slug, id: { not: id } } })) throw slugTaken();
      slug = input.slug;
    }
    if (current.status === "PUBBLICATO") await assertCoverReady(tx, input.coverMediaId);
    await tx.newsPost.update({
      where: { id },
      data: { slug, kind: input.kind, title: input.title, summary: input.summary, body: input.body, coverMediaId: input.coverMediaId },
    });
    await writeAudit(tx, actor, "news.update", "NewsPost", id);
    return { id, slug };
  });
}

export async function setNewsStatus(actor: Actor | null, id: string, status: "BOZZA" | "PUBBLICATO") {
  assertCan(actor, "content:manage");
  await prisma.$transaction(async (tx) => {
    const current = await tx.newsPost.findUnique({ where: { id }, select: { coverMediaId: true, publishedAt: true } });
    if (!current) throw new ServiceError("NOT_FOUND", "Notizia non trovata.");
    if (status === "PUBBLICATO") await assertCoverReady(tx, current.coverMediaId);
    await tx.newsPost.update({
      where: { id },
      // La data di pubblicazione è quella della prima uscita: ritirare e ripubblicare non la cambia.
      data: { status, ...(status === "PUBBLICATO" && !current.publishedAt ? { publishedAt: new Date() } : {}) },
    });
    await writeAudit(tx, actor, status === "PUBBLICATO" ? "news.publish" : "news.unpublish", "NewsPost", id);
  });
}

export async function deleteNews(actor: Actor | null, id: string) {
  assertCan(actor, "content:manage");
  await prisma.$transaction(async (tx) => {
    const found = await tx.newsPost.findUnique({ where: { id }, select: { slug: true } });
    if (!found) throw new ServiceError("NOT_FOUND", "Notizia non trovata.");
    await tx.newsPost.delete({ where: { id } });
    await writeAudit(tx, actor, "news.delete", "NewsPost", id, { slug: found.slug });
  });
}
