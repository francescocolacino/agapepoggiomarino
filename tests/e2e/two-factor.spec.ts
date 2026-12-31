import { expect, test, type Page } from "@playwright/test";
import { totp } from "../support/totp";
import { ADMIN_STATE, expectNoA11yViolations, linkFromMail, RUN_ID, waitForMail } from "./helpers";

// Un account dedicato: attivare la verifica su quelli condivisi chiuderebbe le sessioni salvate degli altri test.
const email = `mfa-${RUN_ID}@example.test`;
const name = `Persona MFA ${RUN_ID}`;
const firstPassword = `Prima-${RUN_ID}-password-lunga`;
const password = `Mfa-${RUN_ID}-password-lunga`;

/** Solo il percorso: anche la pagina di accesso contiene "/admin/eventi", nel parametro next. */
const EVENTS_URL = /^[^?]*\/admin\/eventi$/;

async function submitPassword(page: Page, value = password) {
  await page.goto("/admin/login?next=/admin/eventi");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(value);
  await page.getByRole("button", { name: "Accedi" }).click();
}

async function logout(page: Page) {
  await page.getByRole("button", { name: "Esci" }).click();
  await expect(page).toHaveURL(/\/admin\/login\?uscita=1/);
}

test("verifica in due passaggi: attivazione, accesso, recupero e azzeramento", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const adminContext = await browser.newContext({ storageState: ADMIN_STATE });
  const admin = await adminContext.newPage();

  // Invito e scelta della password.
  await admin.goto("/admin/utenti");
  await admin.getByLabel(/^Nome/).fill(name);
  await admin.getByLabel(/^Email/).fill(email);
  await admin.getByRole("button", { name: /invit/i }).click();
  await expect(admin.getByText(`Invito inviato a ${email}`)).toBeVisible();
  const mail = await waitForMail(email, "password");
  await page.goto(linkFromMail(mail, "reset-password"));
  await page.getByLabel(/^Nuova password/).fill(firstPassword);
  await page.getByLabel(/^Ripeti la nuova password/).fill(firstPassword);
  await page.getByRole("button", { name: "Imposta la password" }).click();
  await expect(page).toHaveURL(/\/admin\/login\?password=aggiornata/);

  // Cambio password: la sessione viene sostituita, ma si resta sulla pagina e si vede l'esito.
  await submitPassword(page, firstPassword);
  await expect(page).toHaveURL(EVENTS_URL);
  await page.goto("/admin/account");
  await page.getByLabel(/^Password attuale/).fill(firstPassword);
  await page.getByLabel(/^Nuova password/).fill(password);
  await page.getByLabel(/^Ripeti la nuova password/).fill(password);
  await page.getByRole("button", { name: "Cambia password" }).click();
  await expect(page.getByText("Password aggiornata. Le altre sessioni")).toBeVisible();

  // Attivazione.
  const panel = page.getByRole("region", { name: "Verifica in due passaggi" });
  await expect(panel).toContainText("non attiva");
  await panel.getByLabel(/Conferma con la tua password/).fill("password-sbagliata-123");
  await panel.getByRole("button", { name: "Configura la verifica" }).click();
  await expect(panel.locator(".notice.error")).toContainText("La password non è corretta.");
  await panel.getByLabel(/Conferma con la tua password/).fill(password);
  await panel.getByRole("button", { name: "Configura la verifica" }).click();
  await expect(panel.getByRole("img", { name: /QR code/ })).toBeVisible();
  await expectNoA11yViolations(page, "/admin/account (QR code)");
  const key = (await panel.locator(".mfa-key").textContent())!;
  // Un codice errato non fa perdere il QR code.
  await panel.getByLabel(/^Codice di verifica/).fill(totp(key, Date.now() - 3_600_000));
  await panel.getByRole("button", { name: "Attiva" }).click();
  await expect(panel.locator(".notice.error")).toContainText("Codice non corretto");
  await expect(panel.locator(".mfa-key")).toHaveText(key);
  await panel.getByLabel(/^Codice di verifica/).fill(totp(key));
  await panel.getByRole("button", { name: "Attiva" }).click();
  await expect(panel).toContainText("codici di recupero rimasti: 10");
  const codes = await panel.getByRole("list", { name: "Codici di recupero" }).getByRole("listitem").allTextContents();
  expect(codes).toHaveLength(10);
  await expectNoA11yViolations(page, "/admin/account (codici di recupero)");

  // Accesso con il codice: la sola password non basta.
  await logout(page);
  await submitPassword(page);
  await expect(page).toHaveURL(/\/admin\/login\/verifica\?next=/);
  await expectNoA11yViolations(page, "/admin/login/verifica");
  const other = await page.context().newPage();
  await other.goto("/admin/eventi");
  await expect(other).toHaveURL(/\/admin\/login/);
  await other.close();
  await page.getByLabel(/^Codice di verifica/).fill(totp(key));
  await page.getByRole("button", { name: "Verifica e accedi" }).click();
  await expect(page).toHaveURL(EVENTS_URL);

  // Accesso con un codice di recupero.
  await logout(page);
  await submitPassword(page);
  await page.getByRole("link", { name: /Usa un codice di recupero/ }).click();
  await page.getByLabel(/^Codice di recupero/).fill(codes[0]);
  await page.getByRole("button", { name: "Verifica e accedi" }).click();
  await expect(page).toHaveURL(EVENTS_URL);
  await page.goto("/admin/account");
  await expect(panel).toContainText("codici di recupero rimasti: 9");

  // Azzeramento da parte di un Amministratore: sessione chiusa, poi basta la password.
  await admin.goto("/admin/utenti");
  const row = admin.getByRole("row", { name: new RegExp(email) });
  await expect(row).toContainText("Attiva");
  await row.getByRole("button", { name: "Azzera verifica in due passaggi" }).click();
  await admin.getByRole("alertdialog", { name: /Azzerare la verifica/ }).getByRole("button", { name: "Azzera" }).click();
  await expect(row).toContainText("Non attiva");
  await page.goto("/admin/account");
  await expect(page).toHaveURL(/\/admin\/login/);
  await submitPassword(page);
  await expect(page).toHaveURL(EVENTS_URL);

  // Senza la password il codice non serve a nulla: si torna all'accesso.
  await logout(page);
  await page.goto("/admin/login/verifica");
  await page.getByLabel(/^Codice di verifica/).fill(totp(key));
  await page.getByRole("button", { name: "Verifica e accedi" }).click();
  await expect(page).toHaveURL(/\/admin\/login\?verifica=scaduta/);
  await adminContext.close();
});
