import { todayRomeKey } from "@/lib/dates";
import { actorFromHeaders } from "@/server/authz";
import { apiError, jsonError } from "@/server/http";
import { isSameOrigin } from "@/server/security";
import { exportConfirmedSubscribersCsv } from "@/server/services/newsletter";

/**
 * Esportazione CSV degli iscritti confermati: solo Amministratori, solo con POST dallo
 * stesso sito; ogni esportazione è registrata nel registro attività.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "Origine della richiesta non consentita.");
  try {
    const actor = await actorFromHeaders(request.headers);
    const csv = await exportConfirmedSubscribersCsv(actor);
    return new Response(`\uFEFF${csv}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="iscritti-newsletter-${todayRomeKey()}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
