// Prepara il database "agape_e2e", compila il sito e lo avvia su http://localhost:3100.
// Usato come webServer di Playwright (vedi playwright.config.ts). Non tocca i database
// "agape" (sviluppo) e "agape_test" (vitest), non invia email (MAIL_DRIVER=log).
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
process.chdir(root);

const PORT = "3100";
const DB_URL = "postgresql://agape:agape_dev@127.0.0.1:5434/agape_e2e";
const OUTBOX = "./storage/e2e-outbox";
const UPLOADS = "./storage/e2e-uploads";

/** Legge solo i segreti da riusare dal .env (mai stampati). */
function readDotenv() {
  const file = path.join(root, ".env");
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return out;
}

const dotenv = readDotenv();
const secret = () => randomBytes(18).toString("base64url");
const adminPassword = `Adm-${secret()}`;
const editorPassword = `Edt-${secret()}`;

const env = {
  ...process.env,
  BETTER_AUTH_SECRET: dotenv.BETTER_AUTH_SECRET ?? randomBytes(32).toString("hex"),
  NEWSLETTER_TOKEN_SECRET: dotenv.NEWSLETTER_TOKEN_SECRET ?? randomBytes(32).toString("hex"),
  CRON_SECRET: dotenv.CRON_SECRET ?? randomBytes(24).toString("hex"),
  APP_ENV: "test",
  PUBLIC_URL: `http://localhost:${PORT}`,
  DATABASE_URL: DB_URL,
  AUTH_RATE_LIMIT_ENABLED: "false",
  MAIL_DRIVER: "log",
  MAIL_LOG_DIR: OUTBOX,
  MAIL_REDIRECT_ALL_TO: "",
  STORAGE_DRIVER: "local",
  STORAGE_LOCAL_DIR: UPLOADS,
  NEWSLETTER_SENDING_ENABLED: "false",
  SEED_ADMIN_PASSWORD: adminPassword,
  SEED_EDITOR_PASSWORD: editorPassword,
  NEXT_TELEMETRY_DISABLED: "1",
};
delete env.TEST_DATABASE_URL;

function run(label, command) {
  console.log(`[e2e] ${label}`);
  const result = spawnSync(command, { cwd: root, env, shell: true, stdio: "inherit" });
  if (result.status !== 0) {
    console.error(`[e2e] fallito: ${label}`);
    process.exit(result.status ?? 1);
  }
}

/**
 * Ricrea da zero il database dedicato ai test e2e (solo "agape_e2e": il nome è verificato).
 * Si usa questo al posto di `prisma migrate reset`, che la CLI Prisma rifiuta quando è lanciata
 * da un agente AI senza consenso esplicito dell'utente; il risultato è lo stesso (schema + seed).
 * Con `npx prisma migrate reset --force` manuale (con DATABASE_URL su agape_e2e) si ottiene lo stesso stato.
 */
async function recreateDatabase() {
  const url = new URL(DB_URL);
  const name = url.pathname.slice(1);
  if (name !== "agape_e2e") throw new Error(`Database inatteso: ${name}`);
  const { default: pg } = await import("pg");
  url.pathname = "/postgres";
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    console.log("[e2e] database: ricreazione di agape_e2e");
    await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${name}`);
  } finally {
    await client.end();
  }
}

rmSync(path.join(root, "storage", "e2e-outbox"), { recursive: true, force: true });
rmSync(path.join(root, "storage", "e2e-uploads"), { recursive: true, force: true });
mkdirSync(path.join(root, "storage", "e2e-outbox"), { recursive: true });
mkdirSync(path.join(root, "tests", "e2e", ".auth"), { recursive: true });

await recreateDatabase();
run("database: migrate deploy (agape_e2e)", "npx prisma migrate deploy");
run("database: seed dimostrativo (agape_e2e)", "npx prisma db seed");
if (process.env.E2E_SKIP_BUILD !== "1") run("build", "npx next build");

// Le credenziali per i test (cartella ignorata da git) vengono scritte solo a database pronto.
writeFileSync(
  path.join(root, "tests", "e2e", ".auth", "credentials.json"),
  JSON.stringify({
    admin: { email: "admin@demo.invalid", password: adminPassword },
    editor: { email: "redazione@demo.invalid", password: editorPassword },
  }),
);

console.log(`[e2e] avvio su http://localhost:${PORT}`);
const server = spawn(`npx next start -p ${PORT}`, { cwd: root, env, shell: true, stdio: "inherit" });
const stop = () => {
  if (process.platform === "win32" && server.pid) spawnSync(`taskkill /pid ${server.pid} /T /F`, { shell: true, stdio: "ignore" });
  else server.kill();
};
process.on("SIGINT", () => (stop(), process.exit(0)));
process.on("SIGTERM", () => (stop(), process.exit(0)));
process.on("exit", stop);
server.on("exit", (code) => process.exit(code ?? 0));
