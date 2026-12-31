import { expect, test } from "@playwright/test";
import { linkFromMail, RUN_ID, waitForMail } from "./helpers";

// Una sola iscrizione per esecuzione: il modulo ha un limite per indirizzo IP (src/server/rate-limit.ts).
test.describe.configure({ mode: "serial" });

const email = `e2e-${RUN_ID}@example.invalid`;

test.describe("newsletter: iscrizione con consenso esplicito", () => {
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

  test("informativa completa apribile, iscrizione immediata e disiscrizione", async ({ page }) => {
    await page.goto("/newsletter");
    // L'informativa privacy e cookie si apre con un clic, prima della casella del consenso.
    const policy = page.getByRole("region", { name: "Informativa privacy e cookie" });
    await expect(policy).toBeHidden();
    await page.getByText("Leggi come trattiamo i tuoi dati (privacy e cookie)").click();
    await expect(policy).toBeVisible();
    await expect(policy.getByRole("heading", { name: "Informativa privacy" })).toBeVisible();

    await page.getByLabel(/^Indirizzo email/).fill(email);
    await expect(page.getByLabel(/^Ho letto e accetto/)).not.toBeChecked();
    await page.getByLabel(/^Ho letto e accetto/).check();
    await page.getByRole("button", { name: "Iscriviti" }).click();
    // Nessuna email di conferma: l'iscrizione è attiva subito e il messaggio sostituisce il modulo.
    const outcome = page.getByText(/Grazie, sei iscritto alla newsletter di Agape!/);
    await expect(outcome).toBeVisible();
    await expect(outcome.locator("xpath=..")).toBeFocused();
    await expect(page.getByRole("button", { name: "Iscriviti" })).toHaveCount(0);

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
});
