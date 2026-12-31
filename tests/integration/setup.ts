/**
 * Setup condiviso dei test di integrazione (eseguito prima di ogni file).
 * L'ordine conta: le variabili d'ambiente vanno impostate PRIMA di importare
 * qualunque modulo di src/server (l'ambiente viene letto in modo pigro e messo in cache).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { parse } from "dotenv";

const root = path.resolve(__dirname, "../..");

function resolveTestDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const envFile = path.join(root, ".env");
  if (existsSync(envFile)) {
    const parsed = parse(readFileSync(envFile));
    if (parsed.TEST_DATABASE_URL) return parsed.TEST_DATABASE_URL;
  }
  throw new Error("TEST_DATABASE_URL non impostata (.env).");
}

const testDbUrl = resolveTestDatabaseUrl();
// Rete di sicurezza: i test svuotano le tabelle, quindi accettiamo solo un database "test".
const dbName = new URL(testDbUrl).pathname.replace(/^\//, "");
if (!/test/i.test(dbName)) {
  throw new Error(`Rifiuto di usare il database "${dbName}" per i test: il nome deve contenere "test".`);
}

const tmp = mkdtempSync(path.join(os.tmpdir(), "agape-it-"));
export const MAIL_DIR = path.join(tmp, "outbox");
export const STORAGE_DIR = path.join(tmp, "uploads");
mkdirSync(MAIL_DIR, { recursive: true });
mkdirSync(STORAGE_DIR, { recursive: true });

Object.assign(process.env, {
  DATABASE_URL: testDbUrl,
  APP_ENV: "test",
  PUBLIC_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "test-better-auth-secret-0123456789abcdef-xyz",
  NEWSLETTER_TOKEN_SECRET: "test-newsletter-token-secret-0123456789abcdef",
  MAIL_DRIVER: "log",
  MAIL_LOG_DIR: MAIL_DIR,
  STORAGE_DRIVER: "local",
  STORAGE_LOCAL_DIR: STORAGE_DIR,
  UPLOAD_MAX_MB: "15",
  AUTH_RATE_LIMIT_ENABLED: "false",
  NEWSLETTER_SENDING_ENABLED: "false",
});
delete process.env.MAIL_REDIRECT_ALL_TO;
delete process.env.CRON_SECRET;

// Applica le migrazioni al database di test (idempotente).
execFileSync(process.execPath, [path.join(root, "node_modules/prisma/build/index.js"), "migrate", "deploy"], {
  cwd: root,
  env: { ...process.env, DATABASE_URL: testDbUrl },
  stdio: "pipe",
});

const { prisma, disconnectDb } = await import("@/server/db");
const { resetEnvCache } = await import("@/server/env");

/** Svuota tutte le tabelle applicative (tranne la cronologia delle migrazioni). */
export async function truncateAll() {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

function clearDir(dir: string) {
  for (const f of readdirSync(dir)) rmSync(path.join(dir, f), { recursive: true, force: true });
}

beforeEach(async () => {
  process.env.NEWSLETTER_SENDING_ENABLED = "false";
  resetEnvCache();
  await truncateAll();
  clearDir(MAIL_DIR);
});

afterAll(async () => {
  await disconnectDb();
});

beforeAll(() => {
  resetEnvCache();
});
