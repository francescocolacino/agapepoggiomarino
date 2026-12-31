/**
 * Crea un account Amministratore (es. il primo, dopo il deploy).
 *
 *   npm run admin:create -- --name "Nome Cognome" --email nome@dominio.it
 *
 * Nessuna password nel codice né negli argomenti (finirebbero nella cronologia
 * del terminale): l'account nasce con una password casuale sconosciuta e la
 * persona riceve via email il link per sceglierne una propria (valido 12 ore).
 * In alternativa, solo per ambienti senza email, la password può arrivare dalla
 * variabile ADMIN_PASSWORD (almeno 12 caratteri), che non viene salvata.
 */
import "dotenv/config";
import { parseArgs } from "node:util";
import { emailSchema, passwordSchema } from "../src/lib/validation";
import { prisma } from "../src/server/db";
import { getEnv } from "../src/server/env";
import { createUserRecord, sendPasswordSetupLink } from "../src/server/services/users";

async function main() {
  const { values } = parseArgs({ options: { name: { type: "string" }, email: { type: "string" } } });
  const name = values.name?.trim();
  const email = emailSchema.safeParse(values.email);
  if (!name || name.length < 2 || !email.success) {
    console.error('Uso: npm run admin:create -- --name "Nome Cognome" --email nome@dominio.it');
    process.exit(1);
  }

  const envPassword = process.env.ADMIN_PASSWORD;
  if (envPassword !== undefined) {
    const valid = passwordSchema.safeParse(envPassword);
    if (!valid.success) {
      console.error(`ADMIN_PASSWORD non valida: ${valid.error.issues[0].message}`);
      process.exit(1);
    }
  }

  const user = await createUserRecord({ name, email: email.data, role: "ADMIN", password: envPassword });
  console.log(`Amministratore creato: ${user.email}`);

  if (envPassword) {
    console.log("Password impostata da ADMIN_PASSWORD. Rimuovi la variabile dall'ambiente.");
    return;
  }
  await sendPasswordSetupLink(user.email);
  const driver = getEnv().MAIL_DRIVER;
  console.log(
    driver === "log"
      ? `Link per la password salvato come email di prova in ${getEnv().MAIL_LOG_DIR} (MAIL_DRIVER=log).`
      : "Email con il link per impostare la password inviata.",
  );
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
