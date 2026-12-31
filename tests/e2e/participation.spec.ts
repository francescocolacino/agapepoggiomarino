import { expect, test } from "@playwright/test";
import { ADMIN_STATE, expectNoA11yViolations, RUN_ID } from "./helpers";

// Le proposte hanno un limite per indirizzo IP: una sola per esecuzione.
test.describe.configure({ mode: "serial" });

test.describe("partecipazione", () => {
  test("un sondaggio aperto dall'admin si vota una volta sola e mostra i risultati", async ({ browser }) => {
    const question = `E2E dove andiamo in gita ${RUN_ID}?`;
    const admin = await browser.newContext({ storageState: ADMIN_STATE });
    const visitor = await browser.newContext();
    try {
      const adminPage = await admin.newPage();
      await adminPage.goto("/admin/sondaggi/nuovo");
      await adminPage.getByLabel(/^Domanda/).fill(question);
      await adminPage.getByLabel(/^Risposte possibili/).fill("Gita al mare\nCinema all'aperto");
      await adminPage.getByRole("button", { name: "Crea la bozza" }).click();
      await expect(adminPage).toHaveURL(/\/admin\/sondaggi\/[0-9a-f-]{36}\?esito=creato$/);

      // In bozza il sondaggio non compare sul sito.
      const page = await visitor.newPage();
      await page.goto("/partecipa");
      await expect(page.getByRole("heading", { name: question })).toHaveCount(0);

      await adminPage.getByRole("button", { name: "Apri il sondaggio" }).click();
      await adminPage.getByRole("alertdialog", { name: "Aprire il sondaggio?" }).getByRole("button", { name: "Apri" }).click();
      await expect(adminPage.getByRole("button", { name: "Chiudi il sondaggio" })).toBeVisible();
      // Dopo l'apertura domanda e risposte sono in sola lettura.
      await expect(adminPage.getByLabel(/^Domanda/)).toHaveAttribute("readonly", "");

      await page.goto("/partecipa");
      const card = page.locator("article.poll-card", { has: page.getByRole("heading", { name: question }) });
      await expect(card).toBeVisible();
      // Prima del voto niente risultati.
      await expect(card.locator(".poll-results")).toHaveCount(0);
      await card.getByRole("button", { name: "Vota" }).click();
      await expect(card.getByText("Scegli una delle risposte.").first()).toBeVisible();

      await card.getByLabel("Cinema all'aperto").check();
      await card.getByRole("button", { name: "Vota" }).click();
      await expect(card.getByText("Grazie, il tuo voto è stato registrato.")).toBeVisible();
      await expect(card.getByText("la tua scelta")).toBeVisible();
      await expect(card).toContainText("1 voto in totale.");

      // Ricaricando, lo stesso browser vede i risultati e non può rivotare.
      await page.reload();
      await expect(card.getByRole("button", { name: "Vota" })).toHaveCount(0);
      await expect(card).toContainText("100%");
      await expectNoA11yViolations(page, "/partecipa (dopo il voto)");

      // Il cookie del voto è tecnico: solo per /partecipa e non leggibile da JavaScript.
      const cookie = (await visitor.cookies()).find((c) => c.name === "agape_votante");
      expect(cookie).toMatchObject({ path: "/partecipa", httpOnly: true, sameSite: "Lax" });

      await adminPage.reload();
      await expect(adminPage.getByRole("region", { name: "Risultati" })).toContainText("1 voto in totale.");
    } finally {
      await admin.close();
      await visitor.close();
    }
  });

  test("una proposta inviata dal sito arriva solo nell'area riservata", async ({ browser }) => {
    const title = `E2E proposta ${RUN_ID}`;
    const visitor = await browser.newContext();
    const admin = await browser.newContext({ storageState: ADMIN_STATE });
    try {
      const page = await visitor.newPage();
      await page.goto("/partecipa");
      await page.getByLabel(/^La tua idea in poche parole/).fill(title);
      await page.getByLabel(/^Descrivi la proposta/).fill("Un pomeriggio di giochi in piazza per bambini e famiglie.");
      await page.getByRole("button", { name: "Invia la proposta" }).click();
      const summary = page.locator(".notice.error").filter({ hasText: "Controlla i campi indicati" });
      await expect(summary).toBeFocused();

      await page.getByText("Leggi come trattiamo i tuoi dati (privacy e cookie)").click();
      await expect(page.getByRole("region", { name: "Informativa privacy e cookie" })).toBeVisible();
      await page.getByLabel(/^Ho letto/).check();
      await page.getByRole("button", { name: "Invia la proposta" }).click();
      await expect(page.getByText(/La tua proposta è arrivata all'associazione/)).toBeVisible();
      await expect(page.getByRole("button", { name: "Invia la proposta" })).toHaveCount(0);

      // La proposta non è pubblica.
      await page.goto("/partecipa");
      await expect(page.getByText(title)).toHaveCount(0);

      const adminPage = await admin.newPage();
      await adminPage.goto("/admin/proposte?stato=NUOVA");
      await adminPage.getByRole("link", { name: title }).click();
      await expect(adminPage.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(adminPage.getByText("Un pomeriggio di giochi in piazza")).toBeVisible();
      await adminPage.getByLabel(/^Stato/).selectOption("ACCOLTA");
      await adminPage.getByRole("button", { name: "Salva", exact: true }).click();
      await expect(adminPage.getByText("Proposta aggiornata.")).toBeVisible();
      await adminPage.goto("/admin/proposte?stato=ACCOLTA");
      await expect(adminPage.getByRole("link", { name: title })).toBeVisible();
    } finally {
      await admin.close();
      await visitor.close();
    }
  });
});
