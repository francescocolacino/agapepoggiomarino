import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "./db";
import { sha256 } from "./security";

export type RateLimitRule = { max: number; windowSeconds: number };

export const RULES = {
  newsletterIp: { max: 10, windowSeconds: 60 * 60 },
  newsletterEmail: { max: 3, windowSeconds: 60 * 60 },
  loginIp: { max: 20, windowSeconds: 15 * 60 },
  // Per coppia email+IP: chi sbaglia password resta bloccato solo dalla propria connessione…
  loginEmailIp: { max: 8, windowSeconds: 15 * 60 },
  // …mentre un tetto più largo per singolo account frena gli attacchi distribuiti
  // senza permettere a un estraneo di bloccare l'accesso con pochi tentativi.
  loginEmail: { max: 50, windowSeconds: 60 * 60 },
  // Secondo passaggio dell'accesso (si somma ai limiti del plugin twoFactor).
  twoFactorIp: { max: 30, windowSeconds: 15 * 60 },
  // Conferma della password nelle impostazioni della verifica in due passaggi.
  twoFactorSettings: { max: 10, windowSeconds: 15 * 60 },
  passwordResetIp: { max: 10, windowSeconds: 60 * 60 },
  passwordResetEmail: { max: 3, windowSeconds: 60 * 60 },
  upload: { max: 300, windowSeconds: 60 * 60 },
  // Proposte dei cittadini: poche all'ora da una stessa connessione.
  proposalIp: { max: 5, windowSeconds: 60 * 60 },
  // Voti a uno stesso sondaggio dalla stessa connessione in un giorno: abbastanza per una
  // famiglia o un ufficio che condividono la rete, non per chi svuota i cookie e rivota.
  pollVoteIp: { max: 30, windowSeconds: 24 * 60 * 60 },
} as const satisfies Record<string, RateLimitRule>;

/**
 * Contatore a finestra fissa, atomico (un'unica istruzione SQL), condiviso
 * tra più istanze dell'applicazione. Le chiavi sono hash: niente email o IP
 * in chiaro nella tabella.
 */
export async function consumeRateLimit(
  scope: string,
  identifier: string,
  rule: RateLimitRule,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const key = `app:${scope}:${sha256(identifier)}`;
  const now = Date.now();
  const windowMs = rule.windowSeconds * 1000;
  const rows = await prisma.$queryRaw<{ count: number; lastRequest: bigint }[]>`
    INSERT INTO "auth_rate_limits" ("id", "key", "count", "lastRequest")
    VALUES (${randomUUID()}, ${key}, 1, ${BigInt(now)})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN ${BigInt(now)} - "auth_rate_limits"."lastRequest" >= ${BigInt(windowMs)}
                     THEN 1 ELSE "auth_rate_limits"."count" + 1 END,
      "lastRequest" = CASE WHEN ${BigInt(now)} - "auth_rate_limits"."lastRequest" >= ${BigInt(windowMs)}
                     THEN ${BigInt(now)} ELSE "auth_rate_limits"."lastRequest" END
    RETURNING "count", "lastRequest"`;
  const row = rows[0];
  const allowed = row.count <= rule.max;
  const retryAfterSeconds = allowed
    ? 0
    : Math.max(1, Math.ceil((Number(row.lastRequest) + windowMs - now) / 1000));
  return { allowed, retryAfterSeconds };
}

export class RateLimitError extends Error {
  constructor(public retryAfterSeconds: number) {
    super("Troppi tentativi. Riprova più tardi.");
  }
}

export async function enforceRateLimit(scope: string, identifier: string, rule: RateLimitRule) {
  const result = await consumeRateLimit(scope, identifier, rule);
  if (!result.allowed) throw new RateLimitError(result.retryAfterSeconds);
}
