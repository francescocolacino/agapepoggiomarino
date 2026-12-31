import { describe, expect, it } from "vitest";
import { albumInputSchema } from "@/lib/validation";
import { prisma } from "@/server/db";
import {
  addPhotosToAlbum, adminGetAlbum, createAlbum, deleteAlbum, getPublishedAlbumBySlug, listAlbumYears,
  listPublicAlbumSlugs, listPublishedAlbums, moveAlbumPhoto, removeAlbumPhoto, setAlbumCover, setAlbumStatus, updateAlbum,
} from "@/server/services/albums";
import { getMediaVariant, uploadImage } from "@/server/services/media";
import { makeActor, pngBuffer } from "./helpers";

const albumInput = (o: Record<string, unknown> = {}) => albumInputSchema.parse({ title: "Festa d'estate", ...o });

async function photo(actor: Awaited<ReturnType<typeof makeActor>>, o: { alt?: string; rights?: boolean } = {}) {
  const rights = o.rights ?? true;
  const media = await uploadImage(actor, await pngBuffer(600, 400, { r: Math.floor(Math.random() * 255), g: 5, b: 5 }), {
    alt: o.alt ?? "Descrizione della foto",
    rightsConfirmed: rights,
  });
  return media;
}

describe("album: pubblicazione", () => {
  it("non si pubblica un album senza foto", async () => {
    const editor = await makeActor("EDITOR");
    const album = await createAlbum(editor, albumInput());
    await expect(setAlbumStatus(editor, album.id, "PUBBLICATO")).rejects.toMatchObject({ code: "INVALID" });
    expect(await getPublishedAlbumBySlug(album.slug)).toBeNull();
  });

  it("non si pubblica se una foto non ha i diritti confermati o il testo alternativo", async () => {
    const editor = await makeActor("EDITOR");
    const album = await createAlbum(editor, albumInput());
    const ok = await photo(editor);
    const noRights = await photo(editor, { rights: false });
    await addPhotosToAlbum(editor, album.id, [ok.id, noRights.id]);
    await expect(setAlbumStatus(editor, album.id, "PUBBLICATO")).rejects.toMatchObject({ code: "INVALID" });

    await prisma.media.update({ where: { id: noRights.id }, data: { rightsConfirmed: true, alt: "" } });
    await expect(setAlbumStatus(editor, album.id, "PUBBLICATO")).rejects.toMatchObject({ code: "INVALID" });

    await prisma.media.update({ where: { id: noRights.id }, data: { alt: "ok ora" } });
    await setAlbumStatus(editor, album.id, "PUBBLICATO");
    expect((await getPublishedAlbumBySlug(album.slug))?.photoCount).toBe(2);
  });

  it("pubblica con foto valide: publishedAt valorizzato, visibile in elenco, sitemap e anni; le foto diventano pubbliche", async () => {
    const editor = await makeActor("EDITOR");
    const album = await createAlbum(editor, albumInput({ eventDate: "2026-08-15" }));
    const p1 = await photo(editor);
    await addPhotosToAlbum(editor, album.id, [p1.id]);
    expect(await getMediaVariant(p1.id, "480", null)).toBeNull();
    await setAlbumStatus(editor, album.id, "PUBBLICATO");

    const row = await prisma.album.findUniqueOrThrow({ where: { id: album.id } });
    expect(row.status).toBe("PUBBLICATO");
    expect(row.publishedAt).toBeInstanceOf(Date);
    expect((await listPublishedAlbums()).map((a) => a.slug)).toEqual([album.slug]);
    expect((await listPublicAlbumSlugs()).map((a) => a.slug)).toEqual([album.slug]);
    expect(await listAlbumYears()).toEqual([2026]);
    expect(await getMediaVariant(p1.id, "480", null)).not.toBeNull();

    await setAlbumStatus(editor, album.id, "BOZZA");
    expect(await getPublishedAlbumBySlug(album.slug)).toBeNull();
    expect(await listPublishedAlbums()).toEqual([]);
    expect(await getMediaVariant(p1.id, "480", null)).toBeNull();
  });

  it("le foto senza diritti non compaiono nella vista pubblica (difesa in profondità)", async () => {
    const editor = await makeActor("EDITOR");
    const album = await createAlbum(editor, albumInput());
    const a = await photo(editor);
    const b = await photo(editor);
    await addPhotosToAlbum(editor, album.id, [a.id, b.id]);
    await setAlbumStatus(editor, album.id, "PUBBLICATO");
    await prisma.media.update({ where: { id: b.id }, data: { rightsConfirmed: false } });
    const pub = await getPublishedAlbumBySlug(album.slug);
    expect(pub?.photos.map((p) => p.media.id)).toEqual([a.id]);
    expect(pub?.photoCount).toBe(1);
    expect((await adminGetAlbum(editor, album.id)).photos).toHaveLength(2);
  });

  it("setAlbumStatus su album inesistente -> NOT_FOUND", async () => {
    const editor = await makeActor("EDITOR");
    await expect(setAlbumStatus(editor, "00000000-0000-4000-8000-000000000000", "PUBBLICATO")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("album: foto e ordine", () => {
  it("addPhotosToAlbum accoda in ordine e ignora i duplicati; getPublishedAlbumBySlug le restituisce ordinate", async () => {
    const editor = await makeActor("EDITOR");
    const album = await createAlbum(editor, albumInput());
    const [a, b, c] = [await photo(editor), await photo(editor), await photo(editor)];
    await addPhotosToAlbum(editor, album.id, [a.id, b.id]);
    await addPhotosToAlbum(editor, album.id, [b.id, c.id]);
    await setAlbumStatus(editor, album.id, "PUBBLICATO");
    const pub = await getPublishedAlbumBySlug(album.slug);
    expect(pub?.photos.map((p) => p.media.id)).toEqual([a.id, b.id, c.id]);
    const positions = pub!.photos.map((p) => p.position);
    expect(positions).toEqual([...positions].sort((x, y) => x - y));
    expect(new Set(positions).size).toBe(3);
    await expect(addPhotosToAlbum(editor, album.id, [])).resolves.toBeUndefined();
  });

  it("moveAlbumPhoto riordina su e giù e ignora i movimenti oltre i bordi", async () => {
    const editor = await makeActor("EDITOR");
    const album = await createAlbum(editor, albumInput());
    const [a, b, c] = [await photo(editor), await photo(editor), await photo(editor)];
    await addPhotosToAlbum(editor, album.id, [a.id, b.id, c.id]);
    const order = async () => (await adminGetAlbum(editor, album.id)).photos.map((p) => p.media.id);

    await moveAlbumPhoto(editor, album.id, c.id, "up");
    expect(await order()).toEqual([a.id, c.id, b.id]);
    await moveAlbumPhoto(editor, album.id, a.id, "down");
    expect(await order()).toEqual([c.id, a.id, b.id]);
    await moveAlbumPhoto(editor, album.id, c.id, "up");
    await moveAlbumPhoto(editor, album.id, b.id, "down");
    expect(await order()).toEqual([c.id, a.id, b.id]);
    expect((await adminGetAlbum(editor, album.id)).photos.map((p) => p.position)).toEqual([0, 1, 2]);
    await expect(moveAlbumPhoto(editor, album.id, "00000000-0000-4000-8000-000000000000", "up")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("setAlbumCover accetta solo foto dell'album; rimuovere la copertina la azzera", async () => {
    const editor = await makeActor("EDITOR");
    const album = await createAlbum(editor, albumInput());
    const a = await photo(editor);
    const outsider = await photo(editor);
    await addPhotosToAlbum(editor, album.id, [a.id]);
    await expect(setAlbumCover(editor, album.id, outsider.id)).rejects.toMatchObject({ code: "INVALID" });
    await setAlbumCover(editor, album.id, a.id);
    expect((await prisma.album.findUniqueOrThrow({ where: { id: album.id } })).coverMediaId).toBe(a.id);
    await removeAlbumPhoto(editor, album.id, a.id);
    expect((await prisma.album.findUniqueOrThrow({ where: { id: album.id } })).coverMediaId).toBeNull();
    // la foto non usata altrove è stata eliminata
    expect(await prisma.media.count({ where: { id: a.id } })).toBe(0);
    expect(await prisma.media.count({ where: { id: outsider.id } })).toBe(1);
  });

  it("deleteAlbum elimina l'album e le foto non usate altrove", async () => {
    const editor = await makeActor("EDITOR");
    const album = await createAlbum(editor, albumInput());
    const a = await photo(editor);
    await addPhotosToAlbum(editor, album.id, [a.id]);
    await deleteAlbum(editor, album.id);
    expect(await prisma.album.count()).toBe(0);
    expect(await prisma.media.count()).toBe(0);
  });
});

describe("album: slug e filtri", () => {
  it("slug univoci per titoli uguali; bloccato dopo la prima pubblicazione", async () => {
    const editor = await makeActor("EDITOR");
    const a = await createAlbum(editor, albumInput({ title: "Gita" }));
    const b = await createAlbum(editor, albumInput({ title: "Gita" }));
    expect([a.slug, b.slug]).toEqual(["gita", "gita-2"]);
    await expect(updateAlbum(editor, a.id, albumInput({ title: "Gita", slug: "gita-2" }))).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(updateAlbum(editor, a.id, albumInput({ title: "Gita", slug: "nuova-gita" }))).resolves.toMatchObject({ slug: "nuova-gita" });

    const p = await photo(editor);
    await addPhotosToAlbum(editor, a.id, [p.id]);
    await setAlbumStatus(editor, a.id, "PUBBLICATO");
    await setAlbumStatus(editor, a.id, "BOZZA");
    await expect(updateAlbum(editor, a.id, albumInput({ title: "Gita", slug: "altro" }))).rejects.toMatchObject({ code: "INVALID" });
  });

  it("filtra per anno e ordina per data evento decrescente", async () => {
    const editor = await makeActor("EDITOR");
    const mk = async (title: string, eventDate?: string) => {
      const album = await createAlbum(editor, albumInput({ title, eventDate }));
      await addPhotosToAlbum(editor, album.id, [(await photo(editor)).id]);
      await setAlbumStatus(editor, album.id, "PUBBLICATO");
      return album;
    };
    const a2025 = await mk("Vecchio", "2025-12-31");
    const a2026 = await mk("Nuovo", "2026-01-01");
    const undated = await mk("Senza data");
    expect((await listPublishedAlbums()).map((a) => a.slug)).toEqual([a2026.slug, a2025.slug, undated.slug]);
    expect((await listPublishedAlbums({ year: 2025 })).map((a) => a.slug)).toEqual([a2025.slug]);
    expect((await listPublishedAlbums({ year: 2026 })).map((a) => a.slug)).toEqual([a2026.slug]);
    expect(await listAlbumYears()).toEqual([2026, 2025]);
  });
});
