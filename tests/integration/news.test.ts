import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { newsInputSchema } from "@/lib/validation";
import { getMediaVariant, updateMediaMeta, uploadImage } from "@/server/services/media";
import {
  adminListNews,
  createNews,
  deleteNews,
  getPublishedNewsBySlug,
  listLatestNews,
  listPublicNewsSlugs,
  listPublishedNews,
  setNewsStatus,
  updateNews,
} from "@/server/services/news";
import { makeActor, pngBuffer } from "./helpers";

const input = (overrides: Record<string, unknown> = {}) =>
  newsInputSchema.parse({
    kind: "NOTIZIA",
    title: "Raccolta alimentare di gennaio",
    summary: "Un breve riassunto della notizia per le card.",
    body: "Testo completo della notizia.",
    ...overrides,
  });

describe("notizie e comunicati", () => {
  it("crea in bozza con slug dal titolo e lo rende univoco", async () => {
    const editor = await makeActor("EDITOR");
    const a = await createNews(editor, input());
    const b = await createNews(editor, input());
    expect(a.slug).toBe("raccolta-alimentare-di-gennaio");
    expect(b.slug).toBe("raccolta-alimentare-di-gennaio-2");
    const row = await prisma.newsPost.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.status).toBe("BOZZA");
    expect(row.publishedAt).toBeNull();
    await expect(createNews(editor, input({ slug: a.slug }))).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("le bozze non sono pubbliche; la pubblicazione fissa la data della prima uscita", async () => {
    const editor = await makeActor("EDITOR");
    const { id, slug } = await createNews(editor, input());
    expect(await getPublishedNewsBySlug(slug)).toBeNull();
    expect((await listPublishedNews()).total).toBe(0);
    expect(await listPublicNewsSlugs()).toHaveLength(0);

    await setNewsStatus(editor, id, "PUBBLICATO");
    const first = (await prisma.newsPost.findUniqueOrThrow({ where: { id } })).publishedAt;
    expect(first).not.toBeNull();
    expect((await getPublishedNewsBySlug(slug))?.title).toBe("Raccolta alimentare di gennaio");
    expect(await listLatestNews()).toHaveLength(1);

    await setNewsStatus(editor, id, "BOZZA");
    expect(await getPublishedNewsBySlug(slug)).toBeNull();
    await setNewsStatus(editor, id, "PUBBLICATO");
    expect((await prisma.newsPost.findUniqueOrThrow({ where: { id } })).publishedAt?.getTime()).toBe(first?.getTime());

    const log = await prisma.auditLog.findMany({ where: { entityId: id }, select: { action: true } });
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(["news.create", "news.publish", "news.unpublish"]));
  });

  it("blocca lo slug dopo la prima pubblicazione, non prima", async () => {
    const editor = await makeActor("EDITOR");
    const { id } = await createNews(editor, input());
    await expect(updateNews(editor, id, input({ slug: "nuovo-indirizzo" }))).resolves.toMatchObject({ slug: "nuovo-indirizzo" });
    await setNewsStatus(editor, id, "PUBBLICATO");
    await setNewsStatus(editor, id, "BOZZA");
    await expect(updateNews(editor, id, input({ slug: "altro-indirizzo" }))).rejects.toMatchObject({
      code: "INVALID",
      fields: { slug: expect.any(String) },
    });
    // Lo stesso slug resta accettato.
    await expect(updateNews(editor, id, input({ slug: "nuovo-indirizzo", title: "Titolo aggiornato" }))).resolves.toMatchObject({
      slug: "nuovo-indirizzo",
    });
  });

  it("filtra per tipo e mette prima le più recenti", async () => {
    const editor = await makeActor("EDITOR");
    const n = await createNews(editor, input({ title: "Prima notizia" }));
    const c = await createNews(editor, input({ title: "Comunicato importante", kind: "COMUNICATO" }));
    await setNewsStatus(editor, n.id, "PUBBLICATO");
    await prisma.newsPost.update({ where: { id: n.id }, data: { publishedAt: new Date("2026-12-01T10:00:00Z") } });
    await setNewsStatus(editor, c.id, "PUBBLICATO");

    expect((await listPublishedNews()).items.map((i) => i.title)).toEqual(["Comunicato importante", "Prima notizia"]);
    expect((await listPublishedNews({ kind: "COMUNICATO" })).items.map((i) => i.title)).toEqual(["Comunicato importante"]);
    expect((await listPublishedNews({ kind: "NOTIZIA" })).total).toBe(1);
  });

  it("non pubblica con un'immagine senza diritti confermati; l'immagine diventa pubblica con la notizia", async () => {
    const editor = await makeActor("EDITOR");
    const media = await uploadImage(editor, await pngBuffer(), { alt: "Volontari al lavoro", rightsConfirmed: false });
    const { id } = await createNews(editor, input({ coverMediaId: media.id }));
    await expect(setNewsStatus(editor, id, "PUBBLICATO")).rejects.toMatchObject({ code: "INVALID" });
    expect(await getMediaVariant(media.id, "480", null)).toBeNull();

    await updateMediaMeta(editor, media.id, { alt: "Volontari al lavoro", rightsConfirmed: true });
    await setNewsStatus(editor, id, "PUBBLICATO");
    expect(await getMediaVariant(media.id, "480", null)).not.toBeNull();

    await setNewsStatus(editor, id, "BOZZA");
    expect(await getMediaVariant(media.id, "480", null)).toBeNull();
  });

  it("l'elenco admin mostra anche le bozze; l'eliminazione resta nel registro", async () => {
    const editor = await makeActor("EDITOR");
    const { id, slug } = await createNews(editor, input());
    expect(await adminListNews(editor)).toHaveLength(1);
    await deleteNews(editor, id);
    expect(await adminListNews(editor)).toHaveLength(0);
    await expect(deleteNews(editor, id)).rejects.toMatchObject({ code: "NOT_FOUND", message: "Notizia non trovata." });
    const entry = await prisma.auditLog.findFirstOrThrow({ where: { action: "news.delete", entityId: id } });
    expect(entry.metadata).toMatchObject({ slug });
  });

  it("valida tipo, titolo, sommario e testo", () => {
    expect(newsInputSchema.safeParse({ kind: "NOTIZIA", title: "Ok", summary: "corto", body: "" }).success).toBe(false);
    expect(
      newsInputSchema.safeParse({ kind: "ALTRO", title: "Titolo valido", summary: "Sommario abbastanza lungo", body: "Testo" }).success,
    ).toBe(false);
  });
});
