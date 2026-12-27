/**
 * Utilità per date e orari nel fuso Europe/Rome.
 *
 * Gli istanti sono salvati in UTC (timestamptz). Le date inserite dagli editor
 * e quelle mostrate al pubblico sono sempre interpretate in Europe/Rome,
 * indipendentemente dal fuso del server o del browser.
 */

export const SITE_TIME_ZONE = "Europe/Rome";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: SITE_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export type ZonedParts = {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
};

/** Scompone un istante nelle sue componenti di calendario in Europe/Rome. */
export function zonedParts(instant: Date): ZonedParts {
  const map: Record<string, string> = {};
  for (const part of partsFormatter.formatToParts(instant)) {
    map[part.type] = part.value;
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

/** Scostamento (in millisecondi) di Europe/Rome rispetto a UTC in un istante. */
export function zoneOffsetMs(instant: Date): number {
  const wholeSeconds = Math.floor(instant.getTime() / 1000) * 1000;
  const p = zonedParts(new Date(wholeSeconds));
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - wholeSeconds;
}

/**
 * Converte data e ora locali di Roma nell'istante UTC corrispondente.
 *
 * - Ora inesistente (salto in avanti di fine marzo, es. 02:30): viene spostata
 *   in avanti di un'ora, come fanno i calendari più diffusi.
 * - Ora ambigua (ritorno all'ora solare di fine ottobre, es. 02:30): viene scelta
 *   la prima occorrenza, ancora in ora legale.
 */
export function romeLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
): Date {
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  const offsetBefore = zoneOffsetMs(new Date(naive - 12 * HOUR));
  const offsetAfter = zoneOffsetMs(new Date(naive + 12 * HOUR));
  const candidates = [naive - offsetBefore, naive - offsetAfter].filter(
    (t) => naive - zoneOffsetMs(new Date(t)) === t,
  );
  if (candidates.length > 0) {
    return new Date(Math.min(...candidates));
  }
  // Ora inesistente: applichiamo lo scostamento precedente al salto.
  return new Date(naive - offsetBefore);
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidDateString(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1) return false;
  return d <= daysInMonth(y, mo);
}

export function isValidTimeString(value: string): boolean {
  return TIME_RE.test(value);
}

/** Converte "YYYY-MM-DD" e "HH:MM" opzionale (ora di Roma) in istante UTC. */
export function parseRomeDateTime(date: string, time?: string | null): Date {
  if (!isValidDateString(date)) {
    throw new RangeError(`Data non valida: ${date}`);
  }
  const [y, mo, d] = date.split("-").map(Number);
  if (time) {
    if (!isValidTimeString(time)) throw new RangeError(`Orario non valido: ${time}`);
    const [h, mi] = time.split(":").map(Number);
    return romeLocalToUtc(y, mo, d, h, mi);
  }
  return romeLocalToUtc(y, mo, d, 0, 0);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Chiave "YYYY-MM-DD" del giorno di calendario di Roma a cui appartiene l'istante. */
export function romeDateKey(instant: Date): string {
  const p = zonedParts(instant);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** "HH:MM" nel fuso di Roma. */
export function romeTimeString(instant: Date): string {
  const p = zonedParts(instant);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** Mezzanotte (ora di Roma) del giorno che contiene l'istante, espressa in UTC. */
export function startOfRomeDay(instant: Date): Date {
  const p = zonedParts(instant);
  return romeLocalToUtc(p.year, p.month, p.day);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export type YearMonth = { year: number; month: number };

/** Interpreta "YYYY-MM"; restituisce null se non valido o fuori intervallo. */
export function parseYearMonth(value: string | undefined | null): YearMonth | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  return { year, month };
}

export function formatYearMonth({ year, month }: YearMonth): string {
  return `${year}-${pad(month)}`;
}

export function shiftMonth({ year, month }: YearMonth, delta: number): YearMonth {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function currentRomeYearMonth(now: Date = new Date()): YearMonth {
  const p = zonedParts(now);
  return { year: p.year, month: p.month };
}

/** Intervallo [inizio, fine) del mese in istanti UTC. */
export function monthRangeUtc({ year, month }: YearMonth): { start: Date; end: Date } {
  const next = shiftMonth({ year, month }, 1);
  return {
    start: romeLocalToUtc(year, month, 1),
    end: romeLocalToUtc(next.year, next.month, 1),
  };
}

export type CalendarDay = {
  key: string; // YYYY-MM-DD
  day: number;
  inMonth: boolean;
  weekday: number; // 0 = lunedì … 6 = domenica
};

/** Settimane (lunedì → domenica) che coprono il mese indicato. */
export function buildMonthGrid({ year, month }: YearMonth): CalendarDay[][] {
  const firstWeekday = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const total = daysInMonth(year, month);
  const cells = Math.ceil((firstWeekday + total) / 7) * 7;
  const firstKey = `${year}-${pad(month)}-01`;
  const weeks: CalendarDay[][] = [];
  for (let i = 0; i < cells; i++) {
    const key = addDaysToKey(firstKey, i - firstWeekday);
    const [, m, d] = key.split("-").map(Number);
    const cell: CalendarDay = { key, day: d, inMonth: m === month, weekday: i % 7 };
    if (i % 7 === 0) weeks.push([]);
    weeks[weeks.length - 1].push(cell);
  }
  return weeks;
}

/** Giorni (chiavi di Roma) occupati da un evento, limitati a un intervallo di chiavi. */
export function eventDayKeys(
  startAt: Date,
  endAt: Date | null,
  rangeStartKey: string,
  rangeEndKey: string,
): string[] {
  const firstKey = romeDateKey(startAt);
  const lastKey = endAt ? romeDateKey(endAt) : firstKey;
  const keys: string[] = [];
  let key = firstKey < rangeStartKey ? rangeStartKey : firstKey;
  const stop = lastKey > rangeEndKey ? rangeEndKey : lastKey;
  let guard = 0;
  while (key <= stop && guard < 400) {
    keys.push(key);
    key = addDaysToKey(key, 1);
    guard++;
  }
  return keys;
}

const longDate = new Intl.DateTimeFormat("it-IT", {
  timeZone: SITE_TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const longDateNoWeekday = new Intl.DateTimeFormat("it-IT", {
  timeZone: SITE_TIME_ZONE,
  day: "numeric",
  month: "long",
  year: "numeric",
});
const shortMonth = new Intl.DateTimeFormat("it-IT", {
  timeZone: SITE_TIME_ZONE,
  month: "short",
});
const monthYear = new Intl.DateTimeFormat("it-IT", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});
const timeFmt = new Intl.DateTimeFormat("it-IT", {
  timeZone: SITE_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});

export function formatLongDate(instant: Date, withWeekday = true): string {
  return (withWeekday ? longDate : longDateNoWeekday).format(instant);
}

export function formatTime(instant: Date): string {
  return timeFmt.format(instant);
}

export function formatShortMonth(instant: Date): string {
  return shortMonth.format(instant).replace(".", "");
}

export function formatMonthYear({ year, month }: YearMonth): string {
  const label = monthYear.format(new Date(Date.UTC(year, month - 1, 15)));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function formatDateKey(key: string, withWeekday = true): string {
  const [y, m, d] = key.split("-").map(Number);
  return formatLongDate(romeLocalToUtc(y, m, d, 12), withWeekday);
}

export type EventSchedule = {
  startAt: Date | null;
  endAt: Date | null;
  allDay: boolean;
};

/** Descrizione leggibile di data e orario di un evento, in italiano. */
export function describeSchedule({ startAt, endAt, allDay }: EventSchedule): {
  date: string;
  time: string | null;
} {
  if (!startAt) return { date: "Data da definire", time: null };
  const startKey = romeDateKey(startAt);
  const endKey = endAt ? romeDateKey(endAt) : startKey;
  const date =
    startKey === endKey
      ? formatLongDate(startAt)
      : `dal ${formatLongDate(startAt, false)} al ${formatLongDate(endAt as Date, false)}`;
  if (allDay) return { date, time: startKey === endKey ? "Tutto il giorno" : null };
  const startTime = formatTime(startAt);
  if (endAt && startKey === endKey) {
    return { date, time: `dalle ${startTime} alle ${formatTime(endAt)}` };
  }
  return { date, time: `ore ${startTime}` };
}
