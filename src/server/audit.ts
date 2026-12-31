import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma, type Tx } from "./db";
import type { Actor } from "./authz";

/**
 * Registro delle modifiche amministrative rilevanti.
 * metadata contiene solo dati minimi: mai password, token o elenchi di email.
 */
export async function writeAudit(
  db: Tx | typeof prisma,
  actor: Actor | null,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata?: Prisma.InputJsonValue,
) {
  await db.auditLog.create({
    data: { actorId: actor?.id ?? null, action, entityType, entityId, metadata },
  });
}
