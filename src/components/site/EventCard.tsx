import Link from "next/link";
import { BrandPlaceholder, Picture } from "@/components/ui/Picture";
import { CalendarIcon, ClockIcon, PinIcon } from "@/components/ui/Icons";
import { describeSchedule, formatDayNumber, formatShortMonth } from "@/lib/dates";
import { STATUS_LABELS, type EventStatus } from "@/lib/event-rules";
import type { EventView } from "@/server/services/events";

/** Stati che il pubblico deve notare: annullato, rinviato, archiviato. "Pubblicato" non ha badge. */
export function StatusBadge({ status, publicView = true }: { status: EventStatus; publicView?: boolean }) {
  if (publicView && (status === "PUBBLICATO" || status === "BOZZA")) return null;
  return <span className={`status-badge ${status.toLowerCase()}`}>{STATUS_LABELS[status]}</span>;
}

export function statusSuffix(status: EventStatus): string {
  return status === "ANNULLATO" || status === "RINVIATO" ? ` – ${STATUS_LABELS[status]}` : "";
}

/**
 * Card evento: un solo link (sul titolo) che si estende a tutta la card. Data e stato
 * sono anche nel testo del link o nei metadati, quindi il riquadro data è decorativo.
 */
export function EventCard({ event, headingLevel = 3 }: { event: EventView; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const { date, time } = describeSchedule(event.schedule);
  const start = event.schedule.startDate;
  const cancelled = event.status === "ANNULLATO";
  return (
    <article className={`card${cancelled ? " is-cancelled" : ""}`}>
      <div className="card-media">
        {event.cover ? (
          <Picture media={event.cover} decorative sizes="(max-width: 740px) 100vw, (max-width: 1180px) 33vw, 380px" />
        ) : (
          <BrandPlaceholder />
        )}
        {start ? (
          <div className="date-badge" aria-hidden="true">
            <strong>{formatDayNumber(start)}</strong>
            <span>{formatShortMonth(start)}</span>
          </div>
        ) : null}
      </div>
      <div className="card-body">
        {event.category || event.status !== "PUBBLICATO" ? (
          <div className="badges">
            {event.category ? <span className="label">{event.category.name}</span> : null}
            <span aria-hidden="true">
              <StatusBadge status={event.status} />
            </span>
          </div>
        ) : null}
        <Heading>
          <Link href={`/eventi/${event.slug}`}>
            {event.title}
            {statusSuffix(event.status) ? <span className="visually-hidden">{statusSuffix(event.status)}</span> : null}
          </Link>
        </Heading>
        <p className="meta">
          <span>
            <CalendarIcon /> {date}
          </span>
          {time ? (
            <span>
              <ClockIcon /> {time}
            </span>
          ) : null}
          {event.location ? (
            <span>
              <PinIcon /> {event.location}
            </span>
          ) : null}
        </p>
        {event.statusNote && event.status !== "PUBBLICATO" ? <p>{event.statusNote}</p> : null}
        {event.summary ? <p>{event.summary}</p> : null}
      </div>
    </article>
  );
}
