import { fieldErrors, newsletterSubscribeSchema } from "@/lib/validation";
import { apiError, json, jsonError, readJson } from "@/server/http";
import { clientIp, isSameOrigin } from "@/server/security";
import { requestSubscription } from "@/server/services/newsletter";

const accepted = () =>
  json({ ok: true, message: "Se l'indirizzo è corretto riceverai un'email per confermare l'iscrizione." }, { status: 202 });

/**
 * Iscrizione via API (stesso flusso del modulo del sito: doppio opt-in, risposta neutra).
 * Accettata solo da pagine dello stesso sito (controllo Origin contro CSRF).
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "Origine della richiesta non consentita.");
  try {
    const body = (await readJson(request)) as Record<string, unknown>;
    const parsed = newsletterSubscribeSchema.safeParse({ ...body, source: "api" });
    if (!parsed.success) {
      const fields = fieldErrors(parsed.error);
      // Campo esca compilato: risposta identica al successo (come il modulo del sito), nessuna registrazione.
      if (fields.website) return accepted();
      return jsonError(400, "Dati non validi.", { fields });
    }
    await requestSubscription({ email: parsed.data.email, source: "api", ip: clientIp(request.headers) });
    return accepted();
  } catch (error) {
    return apiError(error);
  }
}
