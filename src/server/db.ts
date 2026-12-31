import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "./env";

/**
 * Client Prisma condiviso. Viene creato al primo utilizzo (non all'import),
 * così `next build` non richiede un database raggiungibile.
 */

const globalForPrisma = globalThis as unknown as { __agapePrisma?: PrismaClient };

function getClient(): PrismaClient {
  if (!globalForPrisma.__agapePrisma) {
    const adapter = new PrismaPg({ connectionString: getEnv().DATABASE_URL });
    globalForPrisma.__agapePrisma = new PrismaClient({ adapter });
  }
  return globalForPrisma.__agapePrisma;
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const client = getClient();
    const value = Reflect.get(client, property, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export async function disconnectDb() {
  if (globalForPrisma.__agapePrisma) {
    await globalForPrisma.__agapePrisma.$disconnect();
    globalForPrisma.__agapePrisma = undefined;
  }
}

/**
 * Prisma `contains` non neutralizza i caratteri jolly di LIKE: senza escape una
 * ricerca per "%" o "_" corrisponderebbe a tutto. Il backslash è l'escape predefinito di PostgreSQL.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}
