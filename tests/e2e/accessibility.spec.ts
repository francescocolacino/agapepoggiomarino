import { test } from "@playwright/test";
import { ADMIN_STATE, expectNoA11yViolations } from "./helpers";

const PUBLIC_PAGES = ["/", "/notizie", "/partecipa", "/eventi", "/calendario", "/storia", "/archivio", "/newsletter", "/newsletter/disiscrizione", "/privacy", "/cookie", "/pagina-inesistente"];

const ADMIN_PAGES = [
  "/admin",
  "/admin/eventi",
  "/admin/eventi/nuovo",
  "/admin/archivio",
  "/admin/notizie",
  "/admin/notizie/nuova",
  "/admin/sondaggi",
  "/admin/sondaggi/nuovo",
  "/admin/proposte",
  "/admin/media",
  "/admin/storia",
  "/admin/categorie",
  "/admin/newsletter",
  "/admin/iscritti",
  "/admin/impostazioni",
  "/admin/utenti",
  "/admin/registro",
  "/admin/account",
];

test.describe("accessibilità pubblica (axe, WCAG 2.2 AA)", () => {
  for (const path of PUBLIC_PAGES) {
    test(`axe: ${path}`, async ({ page }) => {
      await page.goto(path);
      await expectNoA11yViolations(page, path);
    });
  }

  test("axe: pagina evento", async ({ page }) => {
    await page.goto("/eventi");
    await page.locator("article.card h2 a").first().click();
    // Aspetta la pagina dell'evento: altrimenti axe analizzerebbe ancora l'elenco.
    await page.waitForURL(/\/eventi\/[^/?#]+$/);
    await expectNoA11yViolations(page, page.url());
  });

  test("axe: album con galleria e lightbox aperto", async ({ page }) => {
    await page.goto("/archivio");
    await page.locator("a[href^='/archivio/']").first().click();
    await page.waitForURL(/\/archivio\/[^/?#]+$/);
    await expectNoA11yViolations(page, `${page.url()} (galleria)`);
    await page.locator("ul.gallery a").first().click();
    await expectNoA11yViolations(page, `${page.url()} (lightbox aperto)`);
  });

  test("axe: calendario con mese successivo", async ({ page }) => {
    await page.goto("/calendario");
    await page.getByRole("link", { name: /Mese successivo/ }).click();
    await expectNoA11yViolations(page, "/calendario (mese successivo)");
  });

  test("axe: calendario a 390px (agenda)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/calendario");
    await expectNoA11yViolations(page, "/calendario (390px)");
  });

  test("axe: home a 390px con menu aperto", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Menu" }).click();
    await expectNoA11yViolations(page, "/ (390px, menu aperto)");
  });
});

test.describe("accessibilità area amministrativa (axe, WCAG 2.2 AA)", () => {
  test.describe("con sessione", () => {
    test.use({ storageState: ADMIN_STATE });
    for (const path of ADMIN_PAGES) {
      test(`axe: ${path}`, async ({ page }) => {
        await page.goto(path);
        await expectNoA11yViolations(page, path);
      });
    }
  });

  test("axe: /admin/login", async ({ page }) => {
    await page.goto("/admin/login");
    await expectNoA11yViolations(page, "/admin/login");
  });

});
