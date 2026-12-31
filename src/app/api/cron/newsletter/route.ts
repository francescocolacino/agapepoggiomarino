import { getEnv } from "@/server/env";
import { apiError, json, jsonError } from "@/server/http";
import { purgeExpiredSecurityRecords } from "@/server/maintenance";
import { safeEqual } from "@/server/security";
import { isSendingEnabled, processSendingBatch, purgeStalePending } from "@/server/services/newsletter";
import { purgeExpiredProposals } from "@/server/services/proposals";

/**
 * Attività periodiche (facoltative: l'invio prosegue anche dalla pagina admin della campagna).
 * - invio di un lotto della newsletter, solo con NEWSLETTER_SENDING_ENABLED=true;
 * - pulizia delle vecchie richieste di iscrizione mai confermate (precedenti all'iscrizione diretta);
 * - cancellazione delle proposte dei cittadini più vecchie del periodo di conservazione;
 * - pulizia di sessioni, token e contatori anti-abuso scaduti.
 * Autorizzazione: intestazione "Authorization: Bearer <CRON_SECRET>". Senza CRON_SECRET l'endpoint è spento.
 * Accetta GET e POST per compatibilità con i diversi servizi di cron.
 */
async function run(request: Request) {
  const secret = getEnv().CRON_SECRET;
  if (!secret) return jsonError(404, "Non disponibile.");
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return jsonError(401, "Non autorizzato.");
  }
  try {
    const sendingEnabled = isSendingEnabled();
    const batch = sendingEnabled ? await processSendingBatch(25) : { processed: 0, remaining: null };
    const purgedPending = await purgeStalePending();
    const purgedProposals = await purgeExpiredProposals();
    const purgedSecurity = await purgeExpiredSecurityRecords();
    return json({ sendingEnabled, ...batch, purgedPending, purgedProposals, purgedSecurity });
  } catch (error) {
    return apiError(error);
  }
}

export const GET = run;
export const POST = run;
