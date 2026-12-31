import { expect, test } from "@playwright/test";
import { linkFromMail, RUN_ID, waitForMail } from "./helpers";

// Una sola iscrizione per esecuzione: il modulo ha un limite per indirizzo IP (src/server/rate-limit.ts).
test.describe.configure({ mode: "serial" });

const email = `e2e-${RUN_ID}@example.invalid`;

test.describe("newsletter: doppio opt-in", () => {
  test("senza consenso compare il riepilogo errori", async ({ page }) => {
    await page.goto("/newsletter");
    await page.getByLabel(/^Indirizzo email/).fill(`senza-consenso-${RUN_ID}@example.invalid`);
    await page.getByRole("button", { name: "Iscriviti" }).click();
    // Il riepilogo riceve il focus (ed è letto per questo): niente role="alert", che lo farebbe annunciare due volte.
    const alert = page.locator(".notice.error").filter({ hasText: "Controlla i campi indicati" });
    await expect(alert).toBeVisible();
    await expect(alert).toBeFocused();
    await expect(alert.getByRole("link")).toHaveCount(1);
    await alert.getByRole("link").click();
    await expect(page.getByLabel(/^Ho letto/)).toBeFocused();
  });

  test("iscrizione, conferma via email e disiscrizione", async ({ page }) => {
    await page.goto("/newsletter");
    await page.getByLabel(/^Indirizzo email/).fill(email);
    await page.getByLabel(/^Ho letto/).check();
    await page.getByRole("button", { name: "Iscriviti" }).click();
    await expect(page.getByText(/riceverai a breve un'email con il link per confermare/)).toBeVisible();

    // Finché non conferma, la pagina di conferma richiede un clic (POST) e non attiva nulla da sola.
    const confirmMail = await waitForMail(email, "Conferma l'iscrizione");
    const confirmPath = linkFromMail(confirmMail, "/newsletter/conferma");
    await page.goto(confirmPath);
    await expect(page.getByRole("heading", { level: 1, name: "Conferma l'iscrizione" })).toBeVisible();
    await page.getByRole("button", { name: "Conferma l'iscrizione" }).click();
    await expect(page.getByText("Iscrizione confermata.")).toBeVisible();

    // Il token è monouso: riaprendo il link la conferma non riesce più.
    await page.goto(confirmPath);
    await page.getByRole("button", { name: "Conferma l'iscrizione" }).click();
    await expect(page.getByText(/non è valido o è scaduto/)).toBeVisible();

    // Link di disiscrizione ricevuto via email dopo la richiesta.
    await page.goto("/newsletter/disiscrizione");
    await page.getByLabel(/^Indirizzo email iscritto/).fill(email);
    await page.getByRole("button", { name: "Invia il link" }).click();
    await expect(page.getByText(/riceverai a breve un'email con il link per annullare/)).toBeVisible();
    const unsubMail = await waitForMail(email, "Disiscrizione dalla newsletter");
    await page.goto(linkFromMail(unsubMail, "/newsletter/disiscrizione"));
    await page.getByRole("button", { name: "Annulla l'iscrizione" }).click();
    await expect(page.getByText(/non riceverai più la newsletter/)).toBeVisible();
  });

  test("token di disiscrizione non valido è rifiutato", async ({ page }) => {
    await page.goto("/newsletter/disiscrizione?token=non-valido");
    await page.getByRole("button", { name: "Annulla l'iscrizione" }).click();
    await expect(page.getByText(/Il link non è valido/)).toBeVisible();
  });

  test("link di conferma senza token mostra 'Link incompleto'", async ({ page }) => {
    await page.goto("/newsletter/conferma");
    await expect(page.getByText("Link incompleto.")).toBeVisible();
  });
});
