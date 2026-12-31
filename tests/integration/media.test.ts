import { existsSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { changeEventStatus, getPublicEventBySlug } from "@/server/services/events";
import { deleteMedia, getMediaVariant, updateMediaMeta, uploadImage } from "@/server/services/media";
import { createEventWith, jpegWithExif, makeActor, pngBuffer } from "./helpers";
import { randomBytes } from "node:crypto";

const meta = { alt: "Foto della cavalcata", rightsConfirmed: true };

describe("media: caricamento", () => {
  it("salva l'immagine con varianti WebP prive di EXIF/GPS e conserva l'originale in area privata", async () => {
    const editor = await makeActor("EDITOR");
    const source = await jpegWithExif(2000, 1000);
    // il sorgente contiene davvero EXIF
    expect((await sharp(source).metadata()).exif).toBeDefined();

    const media = await uploadImage(editor, source, { ...meta, caption: "Didascalia", rightsNote: "Foto di Mario" });
    expect(media.variants).toEqual([480, 960, 1600]);
    expect(media.contentType).toBe("image/webp");
    expect(media.width).toBe(1600);
    expect(media.height).toBe(800);
    expect(media.uploadedById).toBe(editor.id);
    expect(media.alt).toBe(meta.alt);
    expect(media.rightsConfirmed).toBe(true);
    expect(media.originalKey).toMatch(/^originals\/.+\.jpg$/);

    const row = await prisma.media.findUniqueOrThrow({ where: { id: media.id } });
    expect(row.variants).toEqual([480, 960, 1600]);

    for (const width of media.variants) {
      const variant = await getMediaVariant(media.id, String(width), editor);
      expect(variant).not.toBeNull();
      const info = await sharp(variant!.body).metadata();
      expect(info.format).toBe("webp");
      expect(info.width).toBe(width);
      expect(info.exif).toBeUndefined();
      expect(info.icc).toBeUndefined();
      expect(variant!.body.includes(Buffer.from("segreto-copyright"))).toBe(false);
      expect(variant!.body.includes(Buffer.from("segreto-descrizione"))).toBe(false);
    }
    // l'originale esiste su disco ma non è una variante servibile
    expect(existsSync(path.join(process.env.STORAGE_LOCAL_DIR as string, media.originalKey!))).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: "media.upload", entityId: media.id } })).toBe(1);
  });

  it("un'immagine piccola ha una sola variante, senza ingrandimenti", async () => {
    const editor = await makeActor("EDITOR");
    const media = await uploadImage(editor, await pngBuffer(300, 200), meta);
    expect(media.variants).toEqual([300]);
    expect(media.width).toBe(300);
  });

  it("applica l'orientamento EXIF (foto ruotata: larghezza e altezza scambiate)", async () => {
    const editor = await makeActor("EDITOR");
    const buf = await sharp({ create: { width: 800, height: 400, channels: 3, background: "#336699" } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const media = await uploadImage(editor, buf, meta);
    expect(media.width).toBeLessThan(media.height);
  });

  it("rifiuta SVG, file non immagine, file vuoto e GIF animate con ServiceError INVALID", async () => {
    const editor = await makeActor("EDITOR");
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><script>alert(1)</script><rect width="100" height="100"/></svg>');
    await expect(uploadImage(editor, svg, meta)).rejects.toMatchObject({ code: "INVALID" });
    await expect(uploadImage(editor, randomBytes(4096), meta)).rejects.toMatchObject({ code: "INVALID" });
    await expect(uploadImage(editor, Buffer.from("<?php echo 1; ?>"), meta)).rejects.toMatchObject({ code: "INVALID" });
    await expect(uploadImage(editor, Buffer.alloc(0), meta)).rejects.toMatchObject({ code: "INVALID" });
    const gif = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#fff" } }).gif().toBuffer();
    await expect(uploadImage(editor, gif, meta)).rejects.toMatchObject({ code: "INVALID" });
    expect(await prisma.media.count()).toBe(0);
  });

  it("rifiuta immagini troppo piccole e file oltre il limite", async () => {
    const editor = await makeActor("EDITOR");
    await expect(uploadImage(editor, await pngBuffer(8, 8), meta)).rejects.toMatchObject({ code: "INVALID" });
    await expect(uploadImage(editor, Buffer.alloc(16 * 1024 * 1024), meta)).rejects.toMatchObject({ code: "INVALID" });
  });

  it("richiede il testo alternativo (minimo 3 caratteri)", async () => {
    const editor = await makeActor("EDITOR");
    await expect(uploadImage(editor, await pngBuffer(), { alt: "ab", rightsConfirmed: true })).rejects.toMatchObject({ code: "INVALID" });
    await expect(uploadImage(editor, await pngBuffer(), { alt: "   ", rightsConfirmed: true })).rejects.toMatchObject({ code: "INVALID" });
    expect(await prisma.media.count()).toBe(0);
  });
});

describe("media: distribuzione pubblica", () => {
  it("getMediaVariant è privato finché l'immagine non è copertina di un evento pubblicato", async () => {
    const editor = await makeActor("EDITOR");
    const media = await uploadImage(editor, await pngBuffer(1200, 800), meta);
    expect(await getMediaVariant(media.id, "960", null)).toBeNull();

    const event = await createEventWith(editor, { coverMediaId: media.id });
    // bozza: ancora privata
    expect(await getMediaVariant(media.id, "960", null)).toBeNull();

    await changeEventStatus(editor, event.id, "PUBBLICATO");
    const pub = await getMediaVariant(media.id, "960", null);
    expect(pub).not.toBeNull();
    expect(pub!.contentType).toBe("image/webp");
    expect((await sharp(pub!.body).metadata()).width).toBe(960);
    expect((await getPublicEventBySlug(event.slug))?.cover?.id).toBe(media.id);

    // senza conferma dei diritti torna privata
    await updateMediaMeta(editor, media.id, { alt: "Foto della cavalcata", rightsConfirmed: false });
    expect(await getMediaVariant(media.id, "960", null)).toBeNull();
    expect(await getMediaVariant(media.id, "960", editor)).not.toBeNull();

    // tornando in bozza l'evento, l'immagine non è più pubblica
    await updateMediaMeta(editor, media.id, { alt: "Foto della cavalcata", rightsConfirmed: true });
    expect(await getMediaVariant(media.id, "960", null)).not.toBeNull();
    await changeEventStatus(editor, event.id, "BOZZA");
    expect(await getMediaVariant(media.id, "960", null)).toBeNull();
  });

  it("anche la locandina di un evento pubblicato rende l'immagine pubblica", async () => {
    const editor = await makeActor("EDITOR");
    const media = await uploadImage(editor, await pngBuffer(), meta);
    const event = await createEventWith(editor, { posterMediaId: media.id });
    await changeEventStatus(editor, event.id, "PUBBLICATO");
    expect(await getMediaVariant(media.id, "full", null)).not.toBeNull();
  });

  it("sceglie la variante più vicina e rifiuta id e varianti non validi", async () => {
    const editor = await makeActor("EDITOR");
    const media = await uploadImage(editor, await pngBuffer(1200, 800), meta);
    const width = async (v: string) => (await sharp((await getMediaVariant(media.id, v, editor))!.body).metadata()).width;
    expect(await width("100")).toBe(480);
    expect(await width("481")).toBe(960);
    expect(await width("full")).toBe(1200);
    expect(await width("99999")).toBe(1200);
    expect(await getMediaVariant(media.id, "abc", editor)).toBeNull();
    expect(await getMediaVariant(media.id, "-5", editor)).toBeNull();
    expect(await getMediaVariant(media.id, "../../etc/passwd", editor)).toBeNull();
    expect(await getMediaVariant("../../etc/passwd", "960", editor)).toBeNull();
    expect(await getMediaVariant("00000000-0000-4000-8000-000000000000", "960", editor)).toBeNull();
  });
});

describe("media: anteprima per i social (og)", () => {
  it("JPEG 1200×630 senza EXIF, privato finché l'immagine non è pubblica, salvato e poi cancellato con l'immagine", async () => {
    const editor = await makeActor("EDITOR");
    const media = await uploadImage(editor, await jpegWithExif(2000, 1000), meta);
    expect(await getMediaVariant(media.id, "og", null)).toBeNull();

    const event = await createEventWith(editor, { coverMediaId: media.id });
    await changeEventStatus(editor, event.id, "PUBBLICATO");
    const og = await getMediaVariant(media.id, "og", null);
    expect(og?.contentType).toBe("image/jpeg");
    const info = await sharp(og!.body).metadata();
    expect([info.format, info.width, info.height]).toEqual(["jpeg", 1200, 630]);
    expect(info.exif).toBeUndefined();

    const dir = process.env.STORAGE_LOCAL_DIR as string;
    const file = path.join(dir, `${media.objectKey}/og.jpg`);
    expect(existsSync(file)).toBe(true);
    // Seconda richiesta: stesso file salvato, ETag stabile.
    const again = await getMediaVariant(media.id, "og", null);
    expect(again?.etag).toBe(og?.etag);
    expect(Buffer.compare(again!.body, og!.body)).toBe(0);

    await changeEventStatus(editor, event.id, "BOZZA");
    await prisma.event.delete({ where: { id: event.id } });
    await deleteMedia(editor, media.id);
    expect(existsSync(file)).toBe(false);
  });

  it("le immagini verticali (locandine) restano intere su fondo bianco", async () => {
    const editor = await makeActor("EDITOR");
    const media = await uploadImage(editor, await pngBuffer(600, 900, { r: 200, g: 30, b: 30 }), meta);
    const og = await getMediaVariant(media.id, "og", editor);
    const { data, info } = await sharp(og!.body).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([1200, 630]);
    // Angolo in alto a sinistra: fondo bianco; centro: il colore della locandina.
    const pixel = (x: number, y: number) => Array.from(data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3));
    expect(pixel(5, 5).every((v) => v > 245)).toBe(true);
    const [r, g, b] = pixel(600, 315);
    expect(r).toBeGreaterThan(150);
    expect(g).toBeLessThan(80);
    expect(b).toBeLessThan(80);
  });
});

describe("media: eliminazione", () => {
  it("deleteMedia elimina riga e file; rifiuta se l'immagine è in un album", async () => {
    const editor = await makeActor("EDITOR");
    const media = await uploadImage(editor, await pngBuffer(), meta);
    const dir = process.env.STORAGE_LOCAL_DIR as string;
    expect(existsSync(path.join(dir, `${media.objectKey}/${media.variants[0]}.webp`))).toBe(true);
    await deleteMedia(editor, media.id);
    expect(await prisma.media.count()).toBe(0);
    expect(existsSync(path.join(dir, `${media.objectKey}/${media.variants[0]}.webp`))).toBe(false);
    expect(existsSync(path.join(dir, media.originalKey!))).toBe(false);
    await expect(deleteMedia(editor, media.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("updateMediaMeta su id inesistente -> NOT_FOUND", async () => {
    const editor = await makeActor("EDITOR");
    await expect(updateMediaMeta(editor, "00000000-0000-4000-8000-000000000000", meta)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
