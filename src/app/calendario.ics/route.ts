import { buildCalendar } from "@/lib/ical";
import { getEnv } from "@/server/env";
import { calendarResponse, plainError } from "@/server/http";
import { listCalendarFeedEvents } from "@/server/services/events";
import { getSiteSettings } from "@/server/services/settings";

/**
 * GET /calendario.ics — feed degli eventi pubblici in elenco, per abbonarsi
 * dall'app calendario: annullati e rinviati restano, con lo stato aggiornato.
 */
export async function GET() {
  try {
    const [events, settings] = await Promise.all([listCalendarFeedEvents(), getSiteSettings()]);
    const body = buildCalendar(events, {
      siteUrl: getEnv().PUBLIC_URL,
      productName: settings.displayName,
      calendarName: `Eventi · ${settings.displayName}`,
      refreshHours: 6,
    });
    return calendarResponse(body, { filename: "eventi.ics", download: false });
  } catch (error) {
    console.error("[calendario] errore nel feed degli eventi", error);
    return plainError(500, "Errore nella preparazione del calendario.");
  }
}
