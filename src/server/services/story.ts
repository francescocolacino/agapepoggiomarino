import "server-only";
import type { StoryInput } from "@/lib/validation";
import { writeAudit } from "../audit";
import { assertCan, type Actor } from "../authz";
import { prisma } from "../db";
import { notFound, ServiceError } from "./errors";
import { mediaRefSelect, toMediaRef, type MediaRef } from "./media-ref";
import { publishedStoryWhere } from "./visibility";

export type StoryItem = {
  id: string;
  kind: "SEZIONE" | "TAPPA";
  title: string;
  body: string;
  yearLabel: string | null;
  sortOrder: number;
  status: "BOZZA" | "PUBBLICATO";
  media: MediaRef | null;
  updatedAt: Date;
};

const include = { media: { select: mediaRefSelect } } as const;

function toItem(
  row: Awaited<ReturnType<typeof prisma.storySection.findFirstOrThrow<{ include: typeof include }>>>,
  publicView = false,
): StoryItem {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    yearLabel: row.yearLabel,
    sortOrder: row.sortOrder,
    status: row.status,
    media: toMediaRef(row.media, publicView),
    updatedAt: row.updatedAt,
  };
}

/** Sezioni di testo e tappe della cronologia pubblicate, nell'ordine scelto dalla redazione. */
export async function getPublishedStory(): Promise<{ sections: StoryItem[]; milestones: StoryItem[] }> {
  const rows = await prisma.storySection.findMany({
    where: publishedStoryWhere,
    include,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  const items = rows.map((row) => toItem(row, true));
  return { sections: items.filter((i) => i.kind === "SEZIONE"), milestones: items.filter((i) => i.kind === "TAPPA") };
}

export async function adminListStory(actor: Actor | null): Promise<StoryItem[]> {
  assertCan(actor, "content:manage");
  const rows = await prisma.storySection.findMany({ include, orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }] });
  return rows.map((row) => toItem(row));
}

export async function adminGetStory(actor: Actor | null, id: string): Promise<StoryItem> {
  assertCan(actor, "content:manage");
  const row = await prisma.storySection.findUnique({ where: { id }, include });
  if (!row) throw notFound("Sezione");
  return toItem(row);
}

async function assertMediaReady(mediaId: string | null) {
  if (!mediaId) return;
  const media = await prisma.media.findUnique({ where: { id: mediaId }, select: { alt: true, rightsConfirmed: true } });
  if (!media) throw new ServiceError("INVALID", "L'immagine selezionata non esiste più.");
  if (!media.rightsConfirmed || media.alt.trim().length < 3) {
    throw new ServiceError("INVALID", "L'immagine deve avere testo alternativo e diritti confermati prima della pubblicazione.");
  }
}

export async function createStory(actor: Actor | null, input: StoryInput) {
  assertCan(actor, "content:manage");
  return prisma.$transaction(async (tx) => {
    const last = await tx.storySection.aggregate({ where: { kind: input.kind }, _max: { sortOrder: true } });
    const created = await tx.storySection.create({
      data: { ...input, status: "BOZZA", sortOrder: (last._max.sortOrder ?? -1) + 1 },
      select: { id: true },
    });
    await writeAudit(tx, actor, "story.create", "StorySection", created.id);
    return created;
  });
}

export async function updateStory(actor: Actor | null, id: string, input: StoryInput) {
  assertCan(actor, "content:manage");
  const current = await prisma.storySection.findUnique({ where: { id }, select: { status: true } });
  if (!current) throw notFound("Sezione");
  if (current.status === "PUBBLICATO") await assertMediaReady(input.mediaId);
  await prisma.$transaction(async (tx) => {
    await tx.storySection.update({ where: { id }, data: input });
    await writeAudit(tx, actor, "story.update", "StorySection", id);
  });
}

export async function setStoryStatus(actor: Actor | null, id: string, status: "BOZZA" | "PUBBLICATO") {
  assertCan(actor, "content:manage");
  const current = await prisma.storySection.findUnique({ where: { id }, select: { mediaId: true } });
  if (!current) throw notFound("Sezione");
  if (status === "PUBBLICATO") await assertMediaReady(current.mediaId);
  await prisma.$transaction(async (tx) => {
    await tx.storySection.update({ where: { id }, data: { status } });
    await writeAudit(tx, actor, status === "PUBBLICATO" ? "story.publish" : "story.unpublish", "StorySection", id);
  });
}

export async function moveStory(actor: Actor | null, id: string, direction: "up" | "down") {
  assertCan(actor, "content:manage");
  await prisma.$transaction(async (tx) => {
    const item = await tx.storySection.findUnique({ where: { id }, select: { kind: true } });
    if (!item) throw notFound("Sezione");
    const siblings = await tx.storySection.findMany({
      where: { kind: item.kind },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    const index = siblings.findIndex((s) => s.id === id);
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= siblings.length) return;
    [siblings[index], siblings[target]] = [siblings[target], siblings[index]];
    for (const [sortOrder, s] of siblings.entries()) {
      await tx.storySection.update({ where: { id: s.id }, data: { sortOrder } });
    }
  });
}

export async function deleteStory(actor: Actor | null, id: string) {
  assertCan(actor, "content:manage");
  await prisma.$transaction(async (tx) => {
    const exists = await tx.storySection.count({ where: { id } });
    if (!exists) throw notFound("Sezione");
    await tx.storySection.delete({ where: { id } });
    await writeAudit(tx, actor, "story.delete", "StorySection", id);
  });
}
