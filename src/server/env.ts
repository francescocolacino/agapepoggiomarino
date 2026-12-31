import "server-only";
import { z } from "zod";

/**
 * Configurazione da variabili d'ambiente, validata alla prima lettura.
 * La validazione è "pigra" così `next build` non richiede i segreti di runtime.
 */

const bool = (fallback: boolean) =>
  z
    .enum(["true", "false", "1", "0", ""])
    .optional()
    .transform((v) => (v === undefined || v === "" ? fallback : v === "true" || v === "1"));

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optionalString = z.preprocess(emptyToUndefined, z.string().optional());

const schema = z.object({
  APP_ENV: z.enum(["development", "staging", "production", "test"]).default("development"),
  PUBLIC_URL: z
    .url()
    .transform((u) => u.replace(/\/+$/, "")),
  DATABASE_URL: z.string().min(1, "DATABASE_URL mancante"),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET deve avere almeno 32 caratteri"),
  NEWSLETTER_TOKEN_SECRET: z.string().min(32, "NEWSLETTER_TOKEN_SECRET deve avere almeno 32 caratteri"),
  CRON_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),

  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default("./storage/uploads"),
  S3_ENDPOINT: optionalString,
  S3_REGION: optionalString,
  S3_BUCKET: optionalString,
  S3_ACCESS_KEY_ID: optionalString,
  S3_SECRET_ACCESS_KEY: optionalString,
  S3_FORCE_PATH_STYLE: bool(true),
  UPLOAD_MAX_MB: z.coerce.number().int().min(1).max(50).default(15),

  MAIL_DRIVER: z.enum(["log", "smtp"]).default("log"),
  MAIL_LOG_DIR: z.string().default("./storage/outbox"),
  MAIL_FROM: z.string().min(3).default("Associazione Agape Poggiomarino <noreply@example.invalid>"),
  MAIL_REPLY_TO: optionalString,
  SMTP_HOST: optionalString,
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: bool(false),
  SMTP_USER: optionalString,
  SMTP_PASSWORD: optionalString,
  MAIL_REDIRECT_ALL_TO: z.preprocess(emptyToUndefined, z.email().optional()),

  NEWSLETTER_SENDING_ENABLED: bool(false),
  AUTH_RATE_LIMIT_ENABLED: bool(true),

  // IP del visitatore (solo per i limiti anti-abuso). Vedi clientIp() in security.ts.
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(1).max(5).default(1),
  CLIENT_IP_HEADER: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .regex(/^[A-Za-z0-9-]+$/, "CLIENT_IP_HEADER deve essere un nome di intestazione HTTP")
      .transform((v) => v.toLowerCase())
      .optional(),
  ),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `- ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Configurazione non valida:\n${issues}\nVedi .env.example.`);
  }
  const env = parsed.data;
  const [problem] = crossFieldIssues(env);
  if (problem) throw new Error(`Configurazione non valida: ${problem.message}`);
  cached = env;
  return env;
}

/** Controlli che coinvolgono più variabili insieme. */
function crossFieldIssues(env: Env): { variable: string; message: string }[] {
  const issues: { variable: string; message: string }[] = [];
  if (env.STORAGE_DRIVER === "s3" && (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY)) {
    issues.push({ variable: "S3_BUCKET", message: "STORAGE_DRIVER=s3 richiede S3_BUCKET e le credenziali S3." });
  }
  if (env.MAIL_DRIVER === "smtp" && !env.SMTP_HOST) {
    issues.push({ variable: "SMTP_HOST", message: "MAIL_DRIVER=smtp richiede SMTP_HOST." });
  }
  return issues;
}

/**
 * Nomi delle variabili mancanti o non valide, mai i loro valori: serve alla
 * diagnosi (/api/health) quando il sito non riesce a leggere la configurazione.
 */
export function invalidEnvVariables(): string[] {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) return [...new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? "?")))];
  return crossFieldIssues(parsed.data).map((issue) => issue.variable);
}

export const isProduction = () => getEnv().APP_ENV === "production";

/** Solo per i test: forza una nuova lettura delle variabili. */
export function resetEnvCache() {
  cached = null;
}
