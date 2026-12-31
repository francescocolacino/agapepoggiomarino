/**
 * File iCalendar (RFC 5545) per "Aggiungi al calendario" e per il feed degli
 * eventi. Funzioni pure, senza accesso al database.
 *
 * - Orari in UTC (suffisso Z): nessun VTIMEZONE da mantenere; i calendari li
 *   mostrano nell'ora locale di chi li apre.
 * - Eventi giornalieri o con orario da definire: date intere (VALUE=DATE), con
 *   fine esclusiva (il giorno dopo l'ultimo), come prevede lo standard.
 * - Nessun valore inventato: senza orario di fine non si scrive DTEND per gli
 *   eventi con orario; gli eventi con data da definire sono esclusi.
 */
import { addDaysToKey, localToInstant, type EventSchedule } from "./dates";
import type { EventStatus } from "./event-rules";

export type IcsEvent = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  status: EventStatus;
  statusNote: string | null;
  schedule: EventSchedule;
  location: string | null;
  address: string | null;
  updatedAt: Date;
};

export type IcsOptions = {
  /** URL pubblico del sito, senza barra finale (es. https://www.esempio.it). */
  siteUrl: string;
  /** Nome di chi pubblica, per PRODID. */
  productName: string;
  /** Nome mostrato dall'app calendario per un feed in abbonamento. */
  calendarName?: string;
  /** Ogni quante ore le app dovrebbero aggiornare il feed. */
  refreshHours?: number;
};

const CRLF = "\r\n";
const MAX_LINE_OCTETS = 75;
const encoder = new TextEncoder();

/** Testo di una proprietà: barra rovesciata, punto e virgola, virgola e a capo vanno protetti. */
export function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/**
 * Righe di al massimo 75 byte (UTF-8), continuate con CRLF e uno spazio.
 * Si spezza tra un carattere e l'altro, mai a metà di una lettera accentata.
 */
export function foldLine(line: string): string {
  if (encoder.encode(line).length <= MAX_LINE_OCTETS) return line;
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const charSize = encoder.encode(char).length;
    // La riga di continuazione inizia con uno spazio, che conta come un byte.
    const limit = parts.length === 0 ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1;
    if (size + charSize > limit) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += charSize;
  }
  parts.push(current);
  return parts.join(`${CRLF} `);
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Istante in formato UTC di iCalendar: 20270115T173000Z. */
export function formatUtc(instant: Date): string {
  return (
    `${instant.getUTCFullYear()}${pad(instant.getUTCMonth() + 1)}${pad(instant.getUTCDate())}` +
    `T${pad(instant.getUTCHours())}${pad(instant.getUTCMinutes())}${pad(instant.getUTCSeconds())}Z`
  );
}

function formatDate(key: string): string {
  return key.replace(/-/g, "");
}

/** true se l'evento ha una data utilizzabile in un calendario. */
export function hasCalendarDate(schedule: EventSchedule): boolean {
  return schedule.scheduleKind !== "DATE_TBD" && schedule.startDate !== null;
}

const STATUS: Partial<Record<EventStatus, string>> = {
  ANNULLATO: "CANCELLED",
  RINVIATO: "TENTATIVE",
};

const TITLE_PREFIX: Partial<Record<EventStatus, string>> = {
  ANNULLATO: "Annullato: ",
  RINVIATO: "Rinviato: ",
};

function eventLines(event: IcsEvent, options: IcsOptions): string[] | null {
  const s = event.schedule;
  if (!hasCalendarDate(s)) return null;
  const startDate = s.startDate as string;
  const url = `${options.siteUrl}/eventi/${event.slug}`;
  const host = new URL(options.siteUrl).host;
  const stamp = formatUtc(event.updatedAt);

  const lines = [
    "BEGIN:VEVENT",
    `UID:${event.id}@${host}`,
    `DTSTAMP:${stamp}`,
    `LAST-MODIFIED:${stamp}`,
  ];

  if (s.scheduleKind === "TIMED" && s.startTime) {
    lines.push(`DTSTART:${formatUtc(localToInstant(startDate, s.startTime))}`);
    if (s.endTime) lines.push(`DTEND:${formatUtc(localToInstant(s.endDate ?? startDate, s.endTime))}`);
  } else {
    lines.push(`DTSTART;VALUE=DATE:${formatDate(startDate)}`);
    lines.push(`DTEND;VALUE=DATE:${formatDate(addDaysToKey(s.endDate ?? startDate, 1))}`);
  }

  const description = [
    event.summary,
    event.statusNote,
    s.scheduleKind === "TIME_TBD" ? "Orario da definire." : null,
    `Dettagli e aggiornamenti: ${url}`,
  ]
    .filter(Boolean)
    .join("\n");
  const place = [event.location, event.address].filter(Boolean).join(", ");

  lines.push(`SUMMARY:${escapeText(`${TITLE_PREFIX[event.status] ?? ""}${event.title}`)}`);
  lines.push(`DESCRIPTION:${escapeText(description)}`);
  if (place) lines.push(`LOCATION:${escapeText(place)}`);
  lines.push(`URL:${url}`);
  lines.push(`STATUS:${STATUS[event.status] ?? "CONFIRMED"}`);
  lines.push("END:VEVENT");
  return lines;
}

/** Calendario completo; gli eventi senza data vengono saltati. */
export function buildCalendar(events: IcsEvent[], options: IcsOptions): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${escapeText(options.productName)}//Sito//IT`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  if (options.calendarName) {
    lines.push(`X-WR-CALNAME:${escapeText(options.calendarName)}`);
    lines.push("X-WR-TIMEZONE:Europe/Rome");
  }
  if (options.refreshHours) {
    lines.push(`REFRESH-INTERVAL;VALUE=DURATION:PT${options.refreshHours}H`);
    lines.push(`X-PUBLISHED-TTL:PT${options.refreshHours}H`);
  }
  for (const event of events) {
    const vevent = eventLines(event, options);
    if (vevent) lines.push(...vevent);
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join(CRLF) + CRLF;
}
