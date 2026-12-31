import { expect, test } from "@playwright/test";

const STATIC_PAGES = ["/", "/notizie", "/partecipa", "/eventi", "/calendario", "/storia", "/archivio", "/newsletter", "/newsletter/disiscrizione", "/privacy", "/cookie"];

test.describe("navigazione pubblica", () => {
  for (const path of STATIC_PAGES) {
    test(`${path} si carica con un solo h1`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("main#main")).toBeVisible();
    });
  }

  test("pagina evento e album: un solo h1", async ({ page }) => {
    await page.goto("/eventi");
    await page.locator("article.card h2 a").first().click();
    await expect(page).toHaveURL(/\/eventi\/[^/]+$/);
    await expect(page.locator("h1")).toHaveCount(1);

    await page.goto("/archivio");
    await page.locator("a[href^='/archivio/']").first().click();
    await expect(page).toHaveURL(/\/archivio\/[^/]+$/);
    await expect(page.locator("h1")).toHaveCount(1);
  });

  test("URL inesistente mostra la pagina 404", async ({ page }) => {
    const response = await page.goto("/pagina-che-non-esiste");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1, name: "Pagina non trovata" })).toBeVisible();
  });

  test("i link del menu principale portano alle pagine giuste", async ({ page }) => {
    const nav = page.getByRole("navigation", { name: "Navigazione principale" });
    const links: [string, RegExp][] = [
      ["Notizie", /\/notizie$/],
      ["Eventi", /\/eventi$/],
      ["Calendario", /\/calendario$/],
      ["La nostra storia", /\/storia$/],
      ["Archivio", /\/archivio$/],
      ["Partecipa", /\/partecipa$/],
      ["Newsletter", /\/newsletter$/],
      ["Home", /\/$/],
    ];
    await page.goto("/");
    for (const [name, url] of links) {
      await nav.getByRole("link", { name, exact: true }).click();
      await expect(page).toHaveURL(url);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(nav.getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
    }
  });

  test("il link 'Vai al contenuto principale' porta a #main", async ({ page }) => {
    await page.goto("/eventi");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Vai al contenuto principale" });
    await expect(skip).toBeFocused();
    await expect(skip).toHaveAttribute("href", "#main");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
    await expect(page.locator("#main")).toBeFocused();
  });

  test("calendario: a 390px la tabella è nascosta e compare l'agenda", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/calendario");
    await expect(page.locator("table.cal-table")).toBeHidden();
    await expect(page.locator("ol.agenda, .agenda.empty-state")).toBeVisible();
  });

  test("galleria: lightbox con frecce, Esc e Chiudi", async ({ page }) => {
    await page.goto("/archivio");
    await page.locator("a[href^='/archivio/']").first().click();
    const dialog = page.getByRole("dialog");
    await page.locator("ul.gallery a").first().click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/^Foto 1 di \d+$/)).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(dialog.getByText(/^Foto 2 di \d+$/)).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(dialog.getByText(/^Foto 1 di \d+$/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.locator("ul.gallery a").first().click();
    await dialog.getByRole("button", { name: "Chiudi" }).click();
    await expect(dialog).toBeHidden();
  });
});

test.describe("menu mobile (390px)", () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test("il pulsante Menu apre e chiude il menu, Esc lo chiude", async ({ page }) => {
    await page.goto("/");
    const toggle = page.getByRole("button", { name: "Menu" });
    const nav = page.getByRole("navigation", { name: "Navigazione principale" });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(nav).toBeHidden();

    // L'etichetta resta «Menu»: lo stato aperto/chiuso lo comunica aria-expanded.
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(nav).toBeVisible();

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(nav).toBeHidden();

    await page.getByRole("button", { name: "Menu" }).click();
    await expect(nav).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
    await expect(nav).toBeHidden();
  });

  test("scegliere una voce naviga e richiude il menu", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("navigation", { name: "Navigazione principale" }).getByRole("link", { name: "Eventi", exact: true }).click();
    await expect(page).toHaveURL(/\/eventi$/);
    await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
  });
});
