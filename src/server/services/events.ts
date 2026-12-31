import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { addDaysToKey, dbDateToKey, keyToDbDate, todayRomeKey, type EventSchedule } from "@/lib/dates";
import {
  canDelete,
  canTransition,
  HOME_STATUSES,
  isPubliclyReachable,
  isSlugEditable,
  type EventStatus,
} from "@/lib/event-rules";
import { markdownToPlainText, normalizeForSearch, slugify } from "@/lib/text";
import type { EventInput } from "@/lib/validation";
import { writeAudit } from "../audit";
import { assertCan, type Actor } from "../authz";
import { escapeLike, prisma, type Tx } from "../db";
import { notFound, ServiceError } from "./errors";
import { mediaRefSelect, paginate, paginated, toMediaRef, type MediaRef, type Paginated } from "./media-ref";
import { listedEventWhere, reachableEventWhere } from "./visibility";

const eventInclude = {
  category: { select: { id: true, name: true, slug: true } },
  coverMedia: { select: mediaRefSelect },
  posterMedia: { select: mediaRefSelect },
} satisfies Prisma.EventInclude;

type EventRow = Prisma.EventGetPayload<{ include: typeof eventInclude }>;

export type EventView = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  status: EventStatus;
  statusNote: string | null;
  category: { id: string; name: string; slug: string } | null;
  schedule: EventSchedule;
  location: string | null;
  locationDetails: string | null;
  address: string | null;
  cover: MediaRef | null;
  poster: MediaRef | null;
  publishedAt: Date | null;
  updatedAt: Date;
};

function toView(row: EventRow, publicView = false): EventView {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    description: row.description,
    status: row.status,
    statusNote: row.statusNote,
    category: row.category,
    schedule: {
      scheduleKind: row.scheduleKind,
      startDate: row.startDate ? dbDateToKey(row.startDate) : null,
      startTime: row.startTime,
      endDate: row.endDate ? dbDateToKey(row.endDate) : null,
      endTime: row.endTime,
    },
    location: row.location,
    locationDetails: row.locationDetails,
    address: row.address,
    cover: toMediaRef(row.coverMedia, publicView),
    poster: toMediaRef(row.posterMedia, publicView),
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
  };
}

const chronological = [
  { startDate: { sort: "asc", nulls: "last" } },
  { startTime: { sort: "asc", nulls: "first" } },
  { title: "asc" },
] satisfies Prisma.EventOrderByWithRelationInput[];

/** Eventi non ancora conclusi: l'ultimo giorno (fine o inizio) è oggi o dopo; data da definire in coda. */
function upcomingWhere(todayKey: string): Prisma.EventWhereInput {
  const today = keyToDbDate(todayKey);
  return {
    OR: [{ startDate: null }, { endDate: { gte: today } }, { endDate: null, startDate: { gte: today } }],
  };
}

function searchWhere(q?: string): Prisma.EventWhereInput {
  const term = q ? normalizeForSearch(q) : "";
  return term ? { searchText: { contains: escapeLike(term) } } : {};
}

function categoryWhere(categorySlug?: string): Prisma.EventWhereInput {
  return categorySlug ? { category: { slug: categorySlug } } : {};
}

// ---------------------------------------------------------------------------
// Lettura pubblica (nessun utente richiesto: la visibilità è nella query)
// ---------------------------------------------------------------------------

export type UpcomingOptions = {
  category?: string;
  q?: string;
  limit?: number;
  homeOnly?: boolean;
  now?: Date;
};

export async function listUpcomingEvents(options: UpcomingOptions = {}): Promise<EventView[]> {
  const rows = await prisma.event.findMany({
    where: {
      AND: [
        options.homeOnly ? { status: { in: [...HOME_STATUSES] } } : listedEventWhere,
        upcomingWhere(todayRomeKey(options.now)),
        categoryWhere(options.category),
        searchWhere(options.q),
      ],
    },
    include: eventInclude,
    orderBy: chronological,
    take: options.limit ?? 200,
  });
  return rows.map((r) => toView(r, true));
}

/** I prossimi tre appuntamenti della homepage (gli annullati sono esclusi). */
export function listHomeEvents(now?: Date) {
  return listUpcomingEvents({ homeOnly: true, limit: 3, now });
}

/** Eventi che occupano almeno un giorno nell'intervallo [firstKey, lastKey] (calendario, API from/to). */
export async function listEventsBetween(
  firstKey: string,
  lastKey: string,
  options: { category?: string; q?: string } = {},
): Promise<EventView[]> {
  const first = keyToDbDate(firstKey);
  const last = keyToDbDate(lastKey);
  const rows = await prisma.event.findMany({
    where: {
      AND: [
        listedEventWhere,
        { startDate: { lte: last } },
        { OR: [{ endDate: { gte: first } }, { endDate: null, startDate: { gte: first } }] },
        categoryWhere(options.category),
        searchWhere(options.q),
      ],
    },
    include: eventInclude,
    orderBy: chronological,
    take: 500,
  });
  return rows.map((r) => toView(r, true));
}

/** Stati degli eventi conclusi mostrati al pubblico: annullati e rinviati non sono avvenuti. */
const PAST_STATUSES = ["PUBBLICATO", "ARCHIVIATO"] as const satisfies readonly EventStatus[];

/** Eventi conclusi: l'ultimo giorno (fine o inizio) è prima di oggi. */
function pastWhere(todayKey: string): Prisma.EventWhereInput {
  const today = keyToDbDate(todayKey);
  return {
    OR: [{ endDate: { lt: today } }, { endDate: null, startDate: { lt: today } }],
  };
}

export type PastOptions = { category?: string; q?: string; page?: number; pageSize?: number; now?: Date };

/** Eventi già svolti, dal più recente: restano raggiungibili anche dopo la data. */
export async function listPastEvents(options: PastOptions = {}): Promise<Paginated<EventView>> {
  const { page, pageSize, skip, take } = paginate(options.page, options.pageSize ?? 12);
  const where: Prisma.EventWhereInput = {
    AND: [
      { status: { in: [...PAST_STATUSES] } },
      pastWhere(todayRomeKey(options.now)),
      categoryWhere(options.category),
      searchWhere(options.q),
    ],
  };
  const [rows, total] = await Promise.all([
    prisma.event.findMany({
      where,
      include: eventInclude,
      orderBy: [{ startDate: "desc" }, { startTime: { sort: "desc", nulls: "last" } }, { title: "asc" }],
      skip,
      take,
    }),
    prisma.event.count({ where }),
  ]);
  return paginated(
    rows.map((r) => toView(r, true)),
    total,
    page,
    pageSize,
  );
}

/** Giorni di eventi passati tenuti nel feed del calendario: chi si abbona vede anche gli ultimi appuntamenti. */
const FEED_PAST_DAYS = 90;

/** Eventi con data per il feed iCalendar: in elenco pubblico, dagli ultimi 90 giorni in poi. */
export async function listCalendarFeedEvents(now?: Date): Promise<EventView[]> {
  const from = keyToDbDate(addDaysToKey(todayRomeKey(now), -FEED_PAST_DAYS));
  const rows = await prisma.event.findMany({
    where: {
      AND: [
        listedEventWhere,
        { scheduleKind: { not: "DATE_TBD" }, startDate: { not: null } },
        { OR: [{ endDate: { gte: from } }, { endDate: null, startDate: { gte: from } }] },
      ],
    },
    include: eventInclude,
    orderBy: chronological,
    take: 500,
  });
  return rows.map((r) => toView(r, true));
}

/** Numero di eventi in elenco con data ancora da definire (non collocabili nel calendario). */
export function countUndatedListedEvents() {
  return prisma.event.count({ where: { AND: [listedEventWhere, { startDate: null }] } });
}

export async function getPublicEventBySlug(slug: string): Promise<EventView | null> {
  const row = await prisma.event.findFirst({ where: { slug, ...reachableEventWhere }, include: eventInclude });
  return row ? toView(row, true) : null;
}

/** Slug degli eventi pubblici, per la sitemap. */
export function listPublicEventSlugs() {
  return prisma.event.findMany({
    where: reachableEventWhere,
    select: { slug: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
  });
}

export function listCategories() {
  return prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
}

// ---------------------------------------------------------------------------
// Amministrazione (utente con permesso content:manage)
// ---------------------------------------------------------------------------

export type AdminEventFilter = { status?: EventStatus; q?: string; page?: number };

export async function adminListEvents(actor: Actor | null, filter: AdminEventFilter = {}): Promise<Paginated<EventView>> {
  assertCan(actor, "content:manage");
  const { page, pageSize, skip, take } = paginate(filter.page);
  const where: Prisma.EventWhereInput = {
    AND: [filter.status ? { status: filter.status } : {}, searchWhere(filter.q)],
  };
  const [rows, total] = await Promise.all([
    prisma.event.findMany({
      where,
      include: eventInclude,
      orderBy: [{ startDate: { sort: "desc", nulls: "first" } }, { updatedAt: "desc" }],
      skip,
      take,
    }),
    prisma.event.count({ where }),
  ]);
  return paginated(rows.map((r) => toView(r)), total, page, pageSize);
}

export async function adminGetEvent(actor: Actor | null, id: string): Promise<EventView> {
  assertCan(actor, "content:manage");
  const row = await prisma.event.findUnique({ where: { id }, include: eventInclude });
  if (!row) throw notFound("Evento");
  return toView(row);
}

export function adminCountEvents(actor: Actor | null) {
  assertCan(actor, "content:manage");
  return prisma.event.groupBy({ by: ["status"], _count: { _all: true } });
}

/** Elenco compatto per collegare un album a un evento. */
export function adminEventOptions(actor: Actor | null) {
  assertCan(actor, "content:manage");
  return prisma.event.findMany({
    select: { id: true, title: true },
    orderBy: [{ startDate: { sort: "desc", nulls: "first" } }, { updatedAt: "desc" }],
    take: 300,
  });
}

async function buildSearchText(tx: Tx, input: EventInput): Promise<string> {
  const category = input.categoryId
    ? await tx.category.findUnique({ where: { id: input.categoryId }, select: { name: true } })
    : null;
  return normalizeForSearch(
    [
      input.title,
      input.summary,
      markdownToPlainText(input.description),
      input.location ?? "",
      input.address ?? "",
      category?.name ?? "",
    ].join(" "),
  ).slice(0, 20_000);
}

async function uniqueSlug(tx: Tx, base: string, excludeId?: string): Promise<string> {
  const root = base || "evento";
  const taken = new Set(
    (
      await tx.event.findMany({
        where: { slug: { startsWith: root }, ...(excludeId ? { id: { not: excludeId } } : {}) },
        select: { slug: true },
      })
    ).map((e) => e.slug),
  );
  if (!taken.has(root)) return root;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${root}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  throw new ServiceError("CONFLICT", "Impossibile generare un indirizzo univoco per l'evento.");
}

/** Prima della pubblicazione: le immagini devono avere testo alternativo e diritti confermati. */
async function assertMediaPublishable(tx: Tx, ids: (string | null)[]) {
  const wanted = ids.filter((id): id is string => Boolean(id));
  if (wanted.length === 0) return;
  const media = await tx.media.findMany({ where: { id: { in: wanted } }, select: { id: true, alt: true, rightsConfirmed: true } });
  if (media.length !== wanted.length) throw new ServiceError("INVALID", "Un'immagine selezionata non esiste più.");
  const blocked = media.find((m) => !m.rightsConfirmed || m.alt.trim().length < 3);
  if (blocked) {
    throw new ServiceError(
      "INVALID",
      "Prima di pubblicare, ogni immagine deve avere un testo alternativo e la conferma dei diritti di pubblicazione (vedi Media).",
    );
  }
}

async function assertCategory(tx: Tx, categoryId: string | null) {
  if (!categoryId) return;
  const exists = await tx.category.count({ where: { id: categoryId } });
  if (!exists) throw new ServiceError("INVALID", "Categoria non valida.", { categoryId: "Categoria non valida." });
}

function dataFromInput(input: EventInput) {
  return {
    title: input.title,
    summary: input.summary,
    description: input.description,
    categoryId: input.categoryId,
    scheduleKind: input.scheduleKind,
    startDate: input.startDate ? keyToDbDate(input.startDate) : null,
    startTime: input.startTime,
    endDate: input.endDate ? keyToDbDate(input.endDate) : null,
    endTime: input.endTime,
    location: input.location,
    locationDetails: input.locationDetails,
    address: input.address,
    coverMediaId: input.coverMediaId,
    posterMediaId: input.posterMediaId,
    statusNote: input.statusNote,
  };
}

/** Crea un evento, sempre in bozza. */
export async function createEvent(actor: Actor | null, input: EventInput): Promise<{ id: string; slug: string }> {
  assertCan(actor, "content:manage");
  return prisma.$transaction(async (tx) => {
    await assertCategory(tx, input.categoryId);
    if (input.slug && (await tx.event.count({ where: { slug: input.slug } }))) {
      throw new ServiceError("CONFLICT", "Indirizzo già in uso.", { slug: "Questo indirizzo è già usato da un altro evento." });
    }
    const slug = input.slug ?? (await uniqueSlug(tx, slugify(input.title)));
    const event = await tx.event.create({
      data: {
        ...dataFromInput(input),
        slug,
        status: "BOZZA",
        searchText: await buildSearchText(tx, input),
        createdById: actor.id,
      },
      select: { id: true, slug: true },
    });
    await writeAudit(tx, actor, "event.create", "Event", event.id, { slug });
    return event;
  });
}

export async function updateEvent(actor: Actor | null, id: string, input: EventInput): Promise<{ id: string; slug: string }> {
  assertCan(actor, "content:manage");
  return prisma.$transaction(async (tx) => {
    const current = await tx.event.findUnique({ where: { id }, select: { slug: true, status: true, publishedAt: true } });
    if (!current) throw notFound("Evento");
    await assertCategory(tx, input.categoryId);
    let slug = current.slug;
    if (input.slug && input.slug !== current.slug) {
      if (!isSlugEditable(current.publishedAt)) {
        throw new ServiceError("INVALID", "L'indirizzo di un evento già pubblicato non si può cambiare, per non rompere i link condivisi.", {
          slug: "Indirizzo bloccato dopo la prima pubblicazione.",
        });
      }
      if (await tx.event.count({ where: { slug: input.slug, id: { not: id } } })) {
        throw new ServiceError("CONFLICT", "Indirizzo già in uso.", { slug: "Questo indirizzo è già usato da un altro evento." });
      }
      slug = input.slug;
    }
    if (isPubliclyReachable(current.status)) {
      await assertMediaPublishable(tx, [input.coverMediaId, input.posterMediaId]);
    }
    await tx.event.update({
      where: { id },
      data: { ...dataFromInput(input), slug, searchText: await buildSearchText(tx, input) },
    });
    await writeAudit(tx, actor, "event.update", "Event", id, { slug });
    return { id, slug };
  });
}

export async function changeEventStatus(actor: Actor | null, id: string, to: EventStatus): Promise<void> {
  assertCan(actor, "content:manage");
  await prisma.$transaction(async (tx) => {
    const current = await tx.event.findUnique({
      where: { id },
      select: { status: true, publishedAt: true, coverMediaId: true, posterMediaId: true, summary: true },
    });
    if (!current) throw notFound("Evento");
    if (current.status === to) return;
    if (!canTransition(current.status, to)) {
      throw new ServiceError(
        "FORBIDDEN_STATE",
        current.status === "BOZZA"
          ? "Una bozza va prima pubblicata: solo un evento annunciato può essere annullato, rinviato o archiviato."
          : "Questo cambio di stato non è consentito.",
      );
    }
    if (isPubliclyReachable(to)) await assertMediaPublishable(tx, [current.coverMediaId, current.posterMediaId]);
    // updateMany condizionato sullo stato letto: due modifiche concorrenti non si sovrascrivono.
    const result = await tx.event.updateMany({
      where: { id, status: current.status },
      data: { status: to, publishedAt: to !== "BOZZA" && !current.publishedAt ? new Date() : undefined },
    });
    if (result.count !== 1) throw new ServiceError("CONFLICT", "L'evento è stato modificato da qualcun altro. Ricarica la pagina.");
    await writeAudit(tx, actor, "event.status", "Event", id, { from: current.status, to });
  });
}

export async function deleteEvent(actor: Actor | null, id: string): Promise<void> {
  assertCan(actor, "content:manage");
  await prisma.$transaction(async (tx) => {
    const current = await tx.event.findUnique({ where: { id }, select: { status: true, slug: true } });
    if (!current) throw notFound("Evento");
    if (!canDelete(current.status)) {
      throw new ServiceError("FORBIDDEN_STATE", "Si possono eliminare solo le bozze. Un evento annunciato va archiviato.");
    }
    await tx.event.delete({ where: { id } });
    await writeAudit(tx, actor, "event.delete", "Event", id, { slug: current.slug });
  });
}
