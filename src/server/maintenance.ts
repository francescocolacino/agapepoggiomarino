import "server-only";
import { prisma } from "./db";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Pulizia periodica dei dati tecnici di sicurezza (chiamata dal cron):
 * - contatori anti-abuso fermi da oltre un giorno (la finestra più lunga, quella dei voti ai sondaggi, è di un giorno);
 * - sessioni scadute;
 * - token di verifica e di reimpostazione password scaduti.
 */
export async function purgeExpiredSecurityRecords(now = new Date()) {
  const [rateLimits, sessions, verifications] = await prisma.$transaction([
    prisma.rateLimit.deleteMany({ where: { lastRequest: { lt: BigInt(now.getTime() - DAY_MS) } } }),
    prisma.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.verification.deleteMany({ where: { expiresAt: { lt: now } } }),
  ]);
  return { rateLimits: rateLimits.count, sessions: sessions.count, verifications: verifications.count };
}
