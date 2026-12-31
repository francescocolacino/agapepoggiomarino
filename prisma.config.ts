import "dotenv/config";
import { defineConfig } from "prisma/config";

// Configurazione della CLI Prisma (migrazioni, generate, seed).
// L'URL del database arriva sempre dalle variabili d'ambiente, mai dal repository.
// `prisma generate` (eseguito anche a ogni npm install) non si connette al
// database, quindi l'URL può mancare; migrate e seed falliscono se è vuoto.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    // scripts/tsconfig.json sostituisce "server-only" con un modulo vuoto (fuori da Next.js).
    seed: "tsx --tsconfig scripts/tsconfig.json prisma/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});
