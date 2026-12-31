import { expect, test } from "@playwright/test";
import { deflateSync } from "node:zlib";
import { ADMIN_STATE, RUN_ID } from "./helpers";

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** PNG RGB a tinta unita, generato al volo (nessun file binario nel repository). */
function makePng(width: number, height: number, [r, g, b]: [number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // profondità
  header[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test.use({ storageState: ADMIN_STATE });

test("caricamento di un PNG con testo alternativo e conferma dei diritti", async ({ page }) => {
  const alt = `Quadrato azzurro di prova ${RUN_ID}`;
  await page.goto("/admin/media");

  await page.getByLabel("Foto da caricare").setInputFiles({
    name: `e2e-${RUN_ID}.png`,
    mimeType: "image/png",
    buffer: makePng(320, 240, [70, 140, 210]),
  });
  await expect(page.getByRole("list", { name: "Foto selezionate" }).getByText(`e2e-${RUN_ID}.png`)).toBeVisible();

  // Senza testo alternativo il caricamento è bloccato.
  await page.getByRole("button", { name: "Carica le foto" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "testo alternativo" })).toBeVisible();

  await page.getByRole("list", { name: "Foto selezionate" }).getByLabel("Testo alternativo (obbligatorio)").fill(alt);
  await page.getByLabel(/^Confermo che l'associazione può pubblicare/).check();
  await page.getByLabel(/^Autore o credito fotografico/).fill("Test automatico");
  await page.getByRole("button", { name: "Carica le foto" }).click();

  await expect(page.getByRole("status").filter({ hasText: "1 foto caricata." })).toBeVisible();
  const tile = page.locator("li.media-tile", { hasText: alt });
  await expect(tile).toBeVisible();
  await expect(tile).toContainText("320×240 px");
  await expect(tile).not.toContainText("Diritti da confermare");
  await expect(tile).toContainText("Non ancora usata");

  // L'immagine è davvero servita dal sito.
  const img = tile.locator("img").first();
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
});
