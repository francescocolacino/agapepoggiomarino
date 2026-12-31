import { expect, test } from "@playwright/test";
import { ADMIN_STATE, credentials, EDITOR_STATE, login } from "./helpers";

test.describe("area amministrativa: accesso", () => {
  test("password errata: messaggio generico e nessun accesso", async ({ page }) => {
    await page.goto("/admin/login");
    await page.getByLabel("Email").fill(credentials("admin").email);
    await page.getByLabel("Password").fill("password-sbagliata-123");
    await page.getByRole("button", { name: "Accedi" }).click();
    // Riepilogo dell'errore: riceve il focus, così viene letto dagli screen reader.
    const alert = page.locator("form .notice.error");
    await expect(alert).toContainText("Email o password non corretti");
    await expect(alert).toBeFocused();
    await expect(page).toHaveURL(/\/admin\/login/);
    // Stesso messaggio per un utente inesistente: non rivela quali account esistono.
    await page.getByLabel("Email").fill("inesistente@demo.invalid");
    await page.getByLabel("Password").fill("password-sbagliata-123");
    await page.getByRole("button", { name: "Accedi" }).click();
    await expect(alert).toContainText("Email o password non corretti");
  });

  test("login corretto porta a /admin, logout riporta al login", async ({ page }) => {
    await login(page, "admin");
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Esci" }).click();
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.getByText("Sei uscito dall'area amministrativa.")).toBeVisible();
    // Dopo il logout la sessione non è più valida.
    await page.goto("/admin/eventi");
    await expect(page).toHaveURL(/\/admin\/login/);
  });

  test("senza sessione /admin/eventi reindirizza al login", async ({ page }) => {
    await page.goto("/admin/eventi");
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.getByRole("button", { name: "Accedi" })).toBeVisible();
  });

  test("il parametro ?next= del login riporta alla pagina richiesta", async ({ page }) => {
    // Nota: il redirect automatico da una pagina protetta porta a /admin/login senza ?next=.
    await page.goto("/admin/login?next=/admin/eventi");
    const { email, password } = credentials("admin");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Accedi" }).click();
    await expect(page).toHaveURL(/\/admin\/eventi$/);
  });

  test.describe("redattore", () => {
    test.use({ storageState: EDITOR_STATE });

    test("non vede 'Utenti' e viene reindirizzato da /admin/utenti", async ({ page }) => {
    await page.goto("/admin");
    const nav = page.getByRole("navigation", { name: "Menu amministrativo" });
    await expect(nav.getByRole("link", { name: "Eventi", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Utenti", exact: true })).toHaveCount(0);
    await page.goto("/admin/utenti");
    await expect(page).toHaveURL(/\/admin\?avviso=permessi/);
    await expect(page.getByRole("heading", { name: "Utenti", exact: true })).toHaveCount(0);
    });
  });

  test.describe("amministratore", () => {
    test.use({ storageState: ADMIN_STATE });

    test("vede 'Utenti' e apre la pagina", async ({ page }) => {
    await page.goto("/admin");
    await page.getByRole("navigation", { name: "Menu amministrativo" }).getByRole("link", { name: "Utenti", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/utenti$/);
    });
  });
});
