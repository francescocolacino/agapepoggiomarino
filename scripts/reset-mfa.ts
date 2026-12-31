/**
 * Azzera la verifica in due passaggi di un account e chiude le sue sessioni.
 *
 *   npm run admin:reset-mfa -- --email nome@dominio.it
 *
 * Serve solo quando l'unico Amministratore ha perso telefono e codici di recupero:
 * negli altri casi si usa «Azzera verifica in due passaggi» nell'elenco utenti.
 */
import "dotenv/config";
import { parseArgs } from "node:util";
import { emailSchema } from "../src/lib/validation";
import { writeAudit } from "../src/server/audit";
import { prisma } from "../src/server/db";
import { clearTwoFactor } from "../src/server/services/users";

async function main() {
  const { values } = parseArgs({ options: { email: { type: "string" } } });
  const email = emailSchema.safeParse(values.email);
  if (!email.success) throw new Error("Uso: npm run admin:reset-mfa -- --email nome@dominio.it");
  const user = await prisma.user.findUnique({ where: { email: email.data }, select: { id: true, twoFactorEnabled: true } });
  if (!user) throw new Error("Nessun account con questo indirizzo.");
  if (!user.twoFactorEnabled) {
    console.log("La verifica in due passaggi non è attiva: nessuna modifica.");
    return;
  }
  await prisma.$transaction(async (tx) => {
    await clearTwoFactor(tx, user.id);
    await writeAudit(tx, null, "user.mfa-reset", "User", user.id);
  });
  console.log("Verifica in due passaggi azzerata: al prossimo accesso basta la password. Riattivala da «Il mio account».");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
