import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
// Di norma il Chromium scaricato da Playwright. Se non è disponibile, E2E_BROWSER_CHANNEL=chrome
// (o msedge) usa il browser installato nel sistema.
const channel = process.env.E2E_BROWSER_CHANNEL || undefined;

// Il database (agape_e2e), la build e l'avvio del sito sono gestiti da tests/e2e/server.mjs.
// Con E2E_SKIP_BUILD=1 si riusa la build esistente (utile mentre si scrivono i test).
export default defineConfig({
  testDir: "./tests/e2e",
  // Un solo worker: i test condividono un unico database e un'unica cartella email.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "it-IT",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    // Accede una sola volta per ruolo (il login ha un limite per IP indipendente da AUTH_RATE_LIMIT_ENABLED).
    { name: "setup", testMatch: /.*\.setup\.ts/, use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) } },
    {
      name: "chromium",
      testMatch: /.*\.spec\.ts/,
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"], ...(channel ? { channel } : {}) },
    },
  ],
  webServer: {
    command: "node tests/e2e/server.mjs",
    url: `http://localhost:${PORT}/`,
    timeout: 600_000,
    reuseExistingServer: false,
    stdout: "pipe",
    stderr: "pipe",
  },
});
