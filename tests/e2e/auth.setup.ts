import { test as setup } from "@playwright/test";
import { ADMIN_STATE, EDITOR_STATE, login } from "./helpers";

setup("sessione amministratore", async ({ page }) => {
  await login(page, "admin");
  await page.context().storageState({ path: ADMIN_STATE });
});

setup("sessione redattore", async ({ page }) => {
  await login(page, "editor");
  await page.context().storageState({ path: EDITOR_STATE });
});
