/**
 * Crea il primo Amministratore all'avvio, per gli hosting senza un terminale
 * dove eseguire `admin:create`. Lo esegue `npm run start` (script "prestart")
 * subito dopo le migrazioni. Variabili:
 *
 *   ADMIN_EMAIL     indirizzo dell'amministratore
 *   ADMIN_PASSWORD  almeno 12 caratteri: da rimuovere dopo il primo avvio
 *   ADMIN_NAME      facoltativo (predefinito «Amministratore»)
 *
 * Senza ADMIN_EMAIL non fa nulla. Se l'account esiste già non lo modifica:
 * la password non viene mai sovrascritta ai riavvii successivi. Un problema qui
 * viene scritto nel log ma non impedisce l'avvio del sito.
 */
import "dotenv/config";
import { emailSchema, passwordSchema } from "../src/lib/validation";
import { disconnectDb, prisma } from "../src/server/db";
import { createUserRecord } from "../src/server/services/users";

const TAG = "[admin:bootstrap]";

async function main() {
  const rawEmail = process.env.ADMIN_EMAIL?.trim();
  if (!rawEmail) return;

  const email = emailSchema.safeParse(rawEmail);
  if (!email.success) {
    console.error(`${TAG} ADMIN_EMAIL non è un indirizzo valido: nessun account creato.`);
    return;
  }
  if (await prisma.user.count({ where: { email: email.data } })) {
    console.log(`${TAG} L'account ${email.data} esiste già: nessuna modifica. ADMIN_PASSWORD si può rimuovere.`);
    return;
  }

  const password = passwordSchema.safeParse(process.env.ADMIN_PASSWORD ?? "");
  if (!password.success) {
    console.error(`${TAG} ADMIN_PASSWORD mancante o non valida (${password.error.issues[0].message}): nessun account creato.`);
    return;
  }

  const name = process.env.ADMIN_NAME?.trim().slice(0, 80) || "Amministratore";
  const user = await createUserRecord({ name, email: email.data, role: "ADMIN", password: password.data });
  console.log(`${TAG} Amministratore creato: ${user.email}. Ora rimuovere ADMIN_PASSWORD dalle variabili.`);
}

main()
  .catch((error) => {
    console.error(`${TAG} creazione non riuscita:`, error instanceof Error ? error.message : error);
  })
  .finally(disconnectDb);
