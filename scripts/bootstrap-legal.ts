/**
 * Pubblica le informative iniziali (content/legal/) al primo avvio in produzione.
 * Lo esegue `npm run start` dopo le migrazioni. Agisce una volta sola: se i testi
 * sono già presenti, o sono stati modificati dall'area amministrativa (anche per
 * svuotarli), non cambia nulla. Le revisioni successive si fanno da
 * Impostazioni → Testi legali. Un problema qui non impedisce l'avvio del sito.
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { legalInputSchema } from "../src/lib/validation";
import { disconnectDb } from "../src/server/db";
import { publishInitialLegalTexts } from "../src/server/services/settings";

const TAG = "[legal:bootstrap]";
const CONSENT_VERSION = "v1.0";

async function main() {
  if (process.env.APP_ENV !== "production") return;
  const read = (name: string) => readFile(path.join(process.cwd(), "content", "legal", name), "utf8");
  const [privacyPolicy, cookiePolicy] = await Promise.all([read("privacy.md"), read("cookie.md")]);
  const input = legalInputSchema.parse({ privacyPolicy, cookiePolicy, consentVersion: CONSENT_VERSION });
  const published = await publishInitialLegalTexts(input);
  console.log(`${TAG} ${published ? `Informative ${CONSENT_VERSION} pubblicate.` : "Testi già gestiti: nessuna modifica."}`);
}

main()
  .catch((error) => {
    console.error(`${TAG} pubblicazione non riuscita:`, error instanceof Error ? error.message : error);
  })
  .finally(disconnectDb);
