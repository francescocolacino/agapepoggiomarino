import { apiError, json, jsonError, readJson } from "@/server/http";
import { isSameOrigin } from "@/server/security";
import { confirmSubscription } from "@/server/services/newsletter";

/** Conferma del doppio opt-in via API. Solo POST: un semplice GET (anteprima del link) non conferma. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "Origine della richiesta non consentita.");
  try {
    const body = (await readJson(request)) as { token?: unknown };
    const token = typeof body.token === "string" ? body.token : "";
    const result = await confirmSubscription(token);
    if (result === "invalid") return jsonError(400, "Link di conferma non valido o scaduto.");
    return json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
