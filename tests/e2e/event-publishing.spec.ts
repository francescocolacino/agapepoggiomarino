import { expect, test } from "@playwright/test";
import { ADMIN_STATE, createDraftEvent, longDate, publishEvent, romeDateKey, RUN_ID } from "./helpers";

test.describe("evento: dalla bozza alla pubblicazione", () => {
  test.use({ storageState: ADMIN_STATE });

  test("una bozza è invisibile al pubblico, dopo la pubblicazione compare ovunque", async ({ page }) => {
    const title = `E2E Festa pubblicazione ${RUN_ID}`;
    const slug = `e2e-pubblicazione-${RUN_ID}`;
    const date = romeDateKey(20);
    const id = await createDraftEvent(page, { title, slug, date, time: "18:00" });

    // Bozza: non nell'elenco, non nel dettaglio (404), non nel calendario.
    await page.goto("/eventi");
    await expect(page.getByRole("link", { name: title })).toHaveCount(0);
    const draftResponse = await page.goto(`/eventi/${slug}`);
    expect(draftResponse?.status()).toBe(404);
    await page.goto(`/calendario?mese=${date.slice(0, 7)}`);
    await expect(page.locator(`a[href="/eventi/${slug}"]`)).toHaveCount(0);

    // Annullare dal dialogo non pubblica nulla.
    await page.goto(`/admin/eventi/${id}`);
    await page.getByRole("button", { name: "Pubblica", exact: true }).click();
    const dialog = page.getByRole("alertdialog", { name: "Pubblica?" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Annulla" })).toBeFocused();
    await dialog.getByRole("button", { name: "Annulla" }).click();
    await expect(dialog).toBeHidden();
    expect((await page.goto(`/eventi/${slug}`))?.status()).toBe(404);

    // Pubblicazione dal dialogo di conferma.
    await publishEvent(page, id);

    await page.goto("/eventi");
    const card = page.locator("article.card", { has: page.getByRole("link", { name: title }) });
    await expect(card).toBeVisible();
    await expect(card).toContainText(longDate(date));
    await expect(card).toContainText("Ore 18:00");

    const detail = await page.goto(`/eventi/${slug}`);
    expect(detail?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();

    await page.goto(`/calendario?mese=${date.slice(0, 7)}`);
    await expect(page.locator("table.cal-table").getByRole("link", { name: new RegExp(title) })).toBeVisible();
    await expect(page.locator(`td:has(time[datetime="${date}"]) a[href="/eventi/${slug}"]`)).toBeVisible();
  });
});
