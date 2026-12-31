import type { NextRequest } from "next/server";
import { addDaysToKey, isValidDateKey } from "@/lib/dates";
import { eventJson, PUBLIC_CACHE } from "@/server/api-views";
import { apiError, json, jsonError } from "@/server/http";
import { listEventsBetween, listUpcomingEvents } from "@/server/services/events";

/**
 * GET /api/events — eventi pubblici.
 * Parametri: q (testo), categoria (slug), from e to (YYYY-MM-DD, intervallo massimo 400 giorni).
 * Senza from/to restituisce i prossimi eventi (incluse le date da definire).
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim().slice(0, 100) || undefined;
  const categoryRaw = sp.get("categoria") ?? sp.get("category") ?? "";
  const category = /^[a-z0-9-]{1,80}$/.test(categoryRaw) ? categoryRaw : undefined;
  const from = sp.get("from");
  const to = sp.get("to");
  try {
    if (from || to) {
      if (!from || !to || !isValidDateKey(from) || !isValidDateKey(to) || from > to) {
        return jsonError(400, "Indica from e to nel formato AAAA-MM-GG, con from non successivo a to.");
      }
      if (addDaysToKey(from, 400) < to) return jsonError(400, "L'intervallo massimo è di 400 giorni.");
      const events = await listEventsBetween(from, to, { q, category });
      return json({ data: events.map(eventJson) }, { headers: PUBLIC_CACHE });
    }
    const events = await listUpcomingEvents({ q, category });
    return json({ data: events.map(eventJson) }, { headers: PUBLIC_CACHE });
  } catch (error) {
    return apiError(error);
  }
}
