import { expect, test } from "@playwright/test";
import { ADMIN_STATE, createDraftEvent, longDate, publishEvent, romeDateKey, RUN_ID } from "./helpers";

// Il browser è a New York (sei ore indietro): un evento alle 23:30 di Roma deve restare
// nel giorno di Roma, perché date e orari sono prodotti dal server in Europe/Rome.
test.use({ timezoneId: "America/New_York", storageState: ADMIN_STATE });

test("evento alle 23:30 (Roma) resta sulla data di Roma con il browser a New York", async ({ page }) => {
  expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe("America/New_York");

  const title = `E2E Notte fuso ${RUN_ID}`;
  const slug = `e2e-fuso-${RUN_ID}`;
  const date = romeDateKey(25);
  const id = await createDraftEvent(page, { title, slug, date, time: "23:30" });
  await publishEvent(page, id);

  await page.goto("/eventi");
  const card = page.locator("article.card", { has: page.getByRole("link", { name: title }) });
  await expect(card).toContainText(longDate(date));
  await expect(card).toContainText("Ore 23:30");

  await page.goto(`/eventi/${slug}`);
  await expect(page.getByText(longDate(date), { exact: false }).first()).toBeVisible();
  await expect(page.getByText("23:30").first()).toBeVisible();

  await page.goto(`/calendario?mese=${date.slice(0, 7)}`);
  const cell = page.locator(`td:has(time[datetime="${date}"])`);
  await expect(cell.locator(`a[href="/eventi/${slug}"]`)).toContainText("23:30");
  // Nessuna cella del giorno prima o dopo contiene l'evento.
  await expect(page.locator(`a[href="/eventi/${slug}"]`).locator("xpath=ancestor::table")).toHaveCount(1);
  await expect(page.locator(`table.cal-table a[href="/eventi/${slug}"]`)).toHaveCount(1);
});
