import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const OUTBOX_DIR = path.resolve(__dirname, "..", "..", "storage", "e2e-outbox");
const CREDENTIALS_FILE = path.resolve(__dirname, ".auth", "credentials.json");

/** Identificativo di questa esecuzione: rende unici titoli e indirizzi email. */
export const RUN_ID = Date.now().toString(36);

export type Role = "admin" | "editor";

/** Sessioni salvate da auth.setup.ts (una per ruolo), da usare con test.use({ storageState }). */
export const ADMIN_STATE = path.resolve(__dirname, ".auth", "admin-state.json");
export const EDITOR_STATE = path.resolve(__dirname, ".auth", "editor-state.json");

export function credentials(role: Role): { email: string; password: string } {
  return JSON.parse(readFileSync(CREDENTIALS_FILE, "utf8"))[role];
}

export async function login(page: Page, role: Role = "admin") {
  const { email, password } = credentials(role);
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Accedi" }).click();
  await expect(page).toHaveURL(/\/admin(\?.*)?$/);
  await expect(page.getByRole("button", { name: "Esci" })).toBeVisible();
}

// --- Accessibilità -----------------------------------------------------------------

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Esegue axe e, se ci sono violazioni, le stampa (regola, impatto, selettori) e fa fallire il test. */
export async function expectNoA11yViolations(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const report = results.violations
    .map((v) => {
      const targets = v.nodes.map((n) => `      - ${n.target.join(" ")}`).join("\n");
      return `  [${v.impact ?? "n/a"}] ${v.id}: ${v.help}\n${targets}`;
    })
    .join("\n");
  if (results.violations.length) console.log(`AXE ${label}: ${results.violations.length} violazioni\n${report}`);
  expect(results.violations, `Violazioni di accessibilità su ${label}:\n${report}`).toEqual([]);
}

// --- Email (MAIL_DRIVER=log) ---------------------------------------------------------

export type MailRecord = { to: string; subject: string; text: string; html: string; createdAt: string };

export function readMails(): MailRecord[] {
  try {
    return readdirSync(OUTBOX_DIR)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(path.join(OUTBOX_DIR, f), "utf8")) as MailRecord);
  } catch {
    return [];
  }
}

/** Attende un'email per `to` con oggetto che contiene `subject` e ne restituisce l'ultima. */
export async function waitForMail(to: string, subject: string): Promise<MailRecord> {
  let found: MailRecord | undefined;
  await expect
    .poll(
      () => {
        const matches = readMails()
          .filter((m) => m.to.toLowerCase() === to.toLowerCase() && m.subject.includes(subject))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        found = matches.at(-1);
        return Boolean(found);
      },
      { message: `email "${subject}" per ${to}`, timeout: 15_000 },
    )
    .toBe(true);
  return found!;
}

/** Estrae dal testo dell'email il primo link che contiene `fragment` e lo restituisce come percorso relativo. */
export function linkFromMail(mail: MailRecord, fragment: string): string {
  const match = mail.text.match(new RegExp(`https?://[^\\s]*${fragment}[^\\s]*`));
  if (!match) throw new Error(`Nessun link "${fragment}" nell'email "${mail.subject}"`);
  const url = new URL(match[0]);
  return `${url.pathname}${url.search}`;
}

// --- Date -----------------------------------------------------------------------------

/** Data di calendario (YYYY-MM-DD) a Roma, `offsetDays` giorni da oggi. */
export function romeDateKey(offsetDays: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date())
    .split("-")
    .map(Number);
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + offsetDays));
  return d.toISOString().slice(0, 10);
}

/** "9 gennaio 2027" per una chiave YYYY-MM-DD, nello stesso formato del sito. */
export function longDate(key: string): string {
  return new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(
    new Date(`${key}T12:00:00Z`),
  );
}

// --- Eventi ----------------------------------------------------------------------------

/** Crea una bozza da /admin/eventi/nuovo e restituisce l'id (dall'URL di modifica). */
export async function createDraftEvent(
  page: Page,
  e: { title: string; slug: string; summary?: string; date: string; time: string },
): Promise<string> {
  await page.goto("/admin/eventi/nuovo");
  await page.getByLabel(/^Titolo/).fill(e.title);
  await page.getByLabel(/^Indirizzo della pagina/).fill(e.slug);
  await page.getByLabel(/^Sommario/).fill(e.summary ?? `Sommario di prova ${e.title}`);
  await page.getByLabel(/^Data di inizio/).fill(e.date);
  await page.getByLabel(/^Orario di inizio/).fill(e.time);
  await page.getByLabel(/^Luogo$/).fill("Sala di prova");
  await page.getByRole("button", { name: "Crea la bozza" }).click();
  await expect(page).toHaveURL(/\/admin\/eventi\/[^/?]+\?esito=creato/);
  const id = new URL(page.url()).pathname.split("/").pop()!;
  await expect(page.getByRole("heading", { level: 1, name: e.title })).toBeVisible();
  return id;
}

export async function publishEvent(page: Page, id: string) {
  await page.goto(`/admin/eventi/${id}`);
  await page.getByRole("button", { name: "Pubblica", exact: true }).click();
  const dialog = page.getByRole("alertdialog", { name: "Pubblica?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Pubblica", exact: true }).click();
  await expect(page.getByRole("button", { name: /Sospendi/ })).toBeVisible();
}
