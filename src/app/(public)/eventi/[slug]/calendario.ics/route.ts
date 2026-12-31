import { buildCalendar, hasCalendarDate } from "@/lib/ical";
import { getEnv } from "@/server/env";
import { calendarResponse, plainError } from "@/server/http";
import { getPublicEventBySlug } from "@/server/services/events";
import { getSiteSettings } from "@/server/services/settings";

/** GET /eventi/<slug>/calendario.ics — "Aggiungi al calendario" per un evento pubblico con data. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const event = await getPublicEventBySlug(slug);
    if (!event || !hasCalendarDate(event.schedule)) return plainError(404, "Evento non trovato o senza data.");
    const settings = await getSiteSettings();
    const body = buildCalendar([event], { siteUrl: getEnv().PUBLIC_URL, productName: settings.displayName });
    return calendarResponse(body, { filename: `${event.slug}.ics`, download: true });
  } catch (error) {
    console.error(`[calendario] errore nel file dell'evento ${slug}`, error);
    return plainError(500, "Errore nella preparazione del calendario.");
  }
}
