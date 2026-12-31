import "server-only";
import { slugify } from "@/lib/text";
import { writeAudit } from "../audit";
import { assertCan, type Actor } from "../authz";
import { prisma } from "../db";
import { notFound, ServiceError } from "./errors";
import { paginate, paginated } from "./media-ref";

/** Conteggi reali per la panoramica dell'area riservata. */
export async function dashboardCounts(actor: Actor | null) {
  assertCan(actor, "content:manage");
  const [publishedEvents, draftEvents, publishedAlbums, confirmedSubscribers] = await Promise.all([
    prisma.event.count({ where: { status: "PUBBLICATO" } }),
    prisma.event.count({ where: { status: "BOZZA" } }),
    prisma.album.count({ where: { status: "PUBBLICATO" } }),
    prisma.newsletterSubscriber.count({ where: { status: "CONFIRMED" } }),
  ]);
  return { publishedEvents, draftEvents, publishedAlbums, confirmedSubscribers };
}

export async function listAuditLog(actor: Actor | null, page?: number) {
  assertCan(actor, "audit:read");
  const p = paginate(page, 50);
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      orderBy: { occurredAt: "desc" },
      skip: p.skip,
      take: p.take,
      include: { actor: { select: { name: true, email: true } } },
    }),
    prisma.auditLog.count(),
  ]);
  return paginated(items, total, p.page, p.pageSize);
}

// Categorie (amministrabili dalla redazione).

export async function createCategory(actor: Actor | null, name: string) {
  assertCan(actor, "content:manage");
  const slug = slugify(name, 60);
  if (!slug || slug.length < 2) throw new ServiceError("INVALID", "Nome della categoria non valido.");
  if (await prisma.category.count({ where: { OR: [{ name }, { slug }] } })) {
    throw new ServiceError("CONFLICT", "Esiste già una categoria con questo nome.");
  }
  const last = await prisma.category.aggregate({ _max: { sortOrder: true } });
  const created = await prisma.category.create({ data: { name, slug, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
  await writeAudit(prisma, actor, "category.create", "Category", created.id, { slug });
  return created;
}

export async function renameCategory(actor: Actor | null, id: string, name: string) {
  assertCan(actor, "content:manage");
  if (await prisma.category.count({ where: { name, id: { not: id } } })) {
    throw new ServiceError("CONFLICT", "Esiste già una categoria con questo nome.");
  }
  // Lo slug resta invariato: i filtri già condivisi (?categoria=...) continuano a funzionare.
  await prisma.category.update({ where: { id }, data: { name } });
  await writeAudit(prisma, actor, "category.rename", "Category", id);
}

export async function deleteCategory(actor: Actor | null, id: string) {
  assertCan(actor, "content:manage");
  const category = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { events: true, albums: true } } },
  });
  if (!category) throw notFound("Categoria");
  if (category._count.events + category._count.albums > 0) {
    throw new ServiceError("FORBIDDEN_STATE", "La categoria è usata da eventi o album: spostali prima in un'altra categoria.");
  }
  await prisma.category.delete({ where: { id } });
  await writeAudit(prisma, actor, "category.delete", "Category", id);
}
