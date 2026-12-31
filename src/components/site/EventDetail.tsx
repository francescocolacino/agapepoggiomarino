import Link from "next/link";
import { Markdown } from "@/components/ui/Markdown";
import { mediaUrl, Picture } from "@/components/ui/Picture";
import { describeSchedule, todayRomeKey, toRomeIsoString } from "@/lib/dates";
import { hasCalendarDate } from "@/lib/ical";
import { plural } from "@/lib/text";
import type { EventView } from "@/server/services/events";
import { JsonLd } from "./JsonLd";
import { PageIntro } from "./PageIntro";
import { ShareButton } from "./ShareButton";
import { StatusBadge } from "./EventCard";

const SCHEMA_STATUS: Record<string, string> = {
  PUBBLICATO: "https://schema.org/EventScheduled",
  ANNULLATO: "https://schema.org/EventCancelled",
  RINVIATO: "https://schema.org/EventPostponed",
  ARCHIVIATO: "https://schema.org/EventScheduled",
};

/**
 * Dati strutturati solo con informazioni confermate: senza data o senza luogo
 * l'evento non viene descritto a schema.org (nessun valore inventato).
 */
function eventJsonLd(event: EventView, url: string, siteName: string, siteUrl: string) {
  const s = event.schedule;
  if (!s.startDate || s.scheduleKind === "DATE_TBD" || !event.location) return null;
  const timed = s.scheduleKind === "TIMED" && s.startTime;
  const image = event.cover ?? event.poster;
  const endKey = s.endDate ?? s.startDate;
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.summary,
    url,
    startDate: timed ? toRomeIsoString(s.startDate, s.startTime) : s.startDate,
    ...(timed && s.endTime
      ? { endDate: toRomeIsoString(endKey, s.endTime) }
      : s.endDate
        ? { endDate: s.endDate }
        : {}),
    eventStatus: SCHEMA_STATUS[event.status],
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: event.location,
      ...(event.address ? { address: event.address } : {}),
    },
    organizer: { "@type": "Organization", name: siteName, url: siteUrl },
    ...(image ? { image: [new URL(mediaUrl(image.id, 1600), siteUrl).toString()] } : {}),
  };
}

/** true se l'ultimo giorno dell'evento è già passato. */
function isPast(event: EventView): boolean {
  const lastDay = event.schedule.endDate ?? event.schedule.startDate;
  return lastDay !== null && lastDay < todayRomeKey();
}

/** Link universale di Google Maps: apre l'app sul telefono, il sito sul computer. Nessuna mappa incorporata. */
function directionsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

function StatusNotice({ event }: { event: EventView }) {
  const past = isPast(event);
  const note = event.statusNote ? <p>{event.statusNote}</p> : null;
  switch (event.status) {
    case "ANNULLATO":
      return (
        <div className="notice error">
          <strong>Questo evento è stato annullato.</strong>
          {note}
        </div>
      );
    case "RINVIATO":
      return (
        <div className="notice warning">
          <strong>Questo evento è stato rinviato.</strong>
          {note ?? <p>La nuova data verrà comunicata appena possibile.</p>}
        </div>
      );
    case "ARCHIVIATO":
      return (
        <div className="notice">
          <strong>Evento concluso.</strong>
          <p>Questa pagina è conservata in archivio.</p>
        </div>
      );
    default:
      return past ? (
        <div className="notice">
          <strong>Evento concluso.</strong>
        </div>
      ) : null;
  }
}

export function EventDetail({
  event,
  url,
  siteName,
  siteUrl,
  structuredData = true,
  albums = [],
}: {
  event: EventView;
  url: string;
  siteName: string;
  siteUrl: string;
  structuredData?: boolean;
  /** Album pubblicati collegati all'evento. */
  albums?: { slug: string; title: string; photoCount: number }[];
}) {
  const { date, time } = describeSchedule(event.schedule);
  const jsonLd = structuredData ? eventJsonLd(event, url, siteName, siteUrl) : null;
  // Solo appuntamenti confermati e futuri: annullati, rinviati e conclusi non vanno in agenda.
  const addToCalendar = event.status === "PUBBLICATO" && hasCalendarDate(event.schedule) && !isPast(event);
  return (
    <>
      {jsonLd ? <JsonLd data={jsonLd} /> : null}
      <PageIntro title={event.title} lead={event.summary} crumbs={[{ href: "/eventi", label: "Eventi" }]}>
        <div className="badges" style={{ marginTop: 14 }}>
          {event.category ? <span className="label">{event.category.name}</span> : null}
          <StatusBadge status={event.status} />
        </div>
      </PageIntro>
      <section className="section">
        <div className="container detail-layout">
          <div className="stack">
            <StatusNotice event={event} />
            {event.cover ? (
              <figure className="detail-media">
                <Picture media={event.cover} priority sizes="(max-width: 740px) 100vw, 700px" />
                {event.cover.caption || event.cover.rightsNote ? (
                  <figcaption className="photo-credit">
                    {[event.cover.caption, event.cover.rightsNote].filter(Boolean).join(" · ")}
                  </figcaption>
                ) : null}
              </figure>
            ) : null}
            {event.description ? (
              <div>
                <h2>L&apos;iniziativa</h2>
                <Markdown>{event.description}</Markdown>
              </div>
            ) : null}
            {event.poster ? (
              <figure className="detail-poster">
                <h2>Locandina</h2>
                <a href={mediaUrl(event.poster.id, "full")}>
                  <Picture media={event.poster} sizes="(max-width: 740px) 100vw, 700px" />
                  <span className="visually-hidden"> (apri la locandina a grandezza piena)</span>
                </a>
                {event.poster.caption ? <figcaption className="photo-credit">{event.poster.caption}</figcaption> : null}
              </figure>
            ) : null}
            {albums.length ? (
              <div>
                <h2>Le fotografie</h2>
                <ul>
                  {albums.map((album) => (
                    <li key={album.slug}>
                      <Link href={`/archivio/${album.slug}`}>{album.title}</Link> ({plural(album.photoCount, "foto", "foto")})
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          <aside className="info-card" aria-labelledby="info-evento">
            <h2 id="info-evento">Informazioni</h2>
            <dl>
              <div>
                <dt>Data</dt>
                <dd>{date}</dd>
              </div>
              {time ? (
                <div>
                  <dt>Orario</dt>
                  <dd>{time}</dd>
                </div>
              ) : null}
              <div>
                <dt>Luogo</dt>
                <dd>
                  {event.location ?? "Da definire"}
                  {event.address ? (
                    <>
                      <br />
                      {event.address}
                    </>
                  ) : null}
                  {event.locationDetails ? (
                    <>
                      <br />
                      {event.locationDetails}
                    </>
                  ) : null}
                  {event.address ? (
                    <>
                      <br />
                      <a href={directionsUrl(event.address)}>
                        Come arrivare<span className="visually-hidden"> (apre Google Maps)</span>
                      </a>
                    </>
                  ) : null}
                </dd>
              </div>
              {event.category ? (
                <div>
                  <dt>Categoria</dt>
                  <dd>{event.category.name}</dd>
                </div>
              ) : null}
            </dl>
            <div className="actions">
              {addToCalendar ? (
                <a className="btn secondary" href={`/eventi/${event.slug}/calendario.ics`} download>
                  Aggiungi al calendario
                </a>
              ) : null}
              <ShareButton title={event.title} url={url} />
              <Link className="btn subtle" href="/eventi">
                Torna agli eventi
              </Link>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
