/**
 * Date e orari degli eventi.
 *
 * Gli eventi dell'associazione si svolgono a Poggiomarino: data e orario sono
 * salvati come "ora locale di Roma" (DATE + "HH:MM"), cioè esattamente come li
 * scrive la redazione. Così un evento del 6 gennaio resta il 6 gennaio qualunque
 * sia il fuso del server o del visitatore, e i cambi d'ora non spostano nulla.
 *
 * Gli istanti assoluti (UTC) servono solo dove un formato esterno li richiede,
 * ad esempio i dati strutturati schema.org: li calcola `romeLocalToUtc`.
 */

export const SITE_TIME_ZONE = "Europe/Rome";

const HOUR = 3_600_000;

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

/** Componenti di calendario di un istante nel fuso Europe/Rome. */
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

/** Scostamento di Europe/Rome da UTC (ms) in un dato istante. */
export function zoneOffsetMs(instant: Date): number {
  const wholeSeconds = Math.floor(instant.getTime() / 1000) * 1000;
  const p = zonedParts(new Date(wholeSeconds));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - wholeSeconds;
}

/**
 * Istante UTC corrispondente a data e ora locali di Roma.
 * - Ora inesistente (salto in avanti di fine marzo): spostata avanti di un'ora.
 * - Ora ripetuta (ritorno all'ora solare di fine ottobre): prima occorrenza.
 * La validazione dei form rifiuta comunque le ore inesistenti.
 */
export function romeLocalToUtc(year: number, month: number, day: number, hour = 0, minute = 0): Date {
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  const offsetBefore = zoneOffsetMs(new Date(naive - 12 * HOUR));
  const offsetAfter = zoneOffsetMs(new Date(naive + 12 * HOUR));
  const candidates = [naive - offsetBefore, naive - offsetAfter].filter(
    (t) => naive - zoneOffsetMs(new Date(t)) === t,
  );
  if (candidates.length > 0) return new Date(Math.min(...candidates));
  return new Date(naive - offsetBefore);
}

const pad = (n: number) => String(n).padStart(2, "0");
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidDateKey(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // Intervallo ragionevole: evita date assurde (anno 0001, 9999) da errori di battitura o URL manipolati.
  return y >= 1900 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

export function isValidTime(value: string): boolean {
  return TIME_RE.test(value);
}

function splitKey(key: string): [number, number, number] {
  const [y, m, d] = key.split("-").map(Number);
  return [y, m, d];
}

function splitTime(time: string): [number, number] {
  const [h, m] = time.split(":").map(Number);
  return [h, m];
}

/** Istante UTC di una data (e ora facoltativa) locale di Roma. */
export function localToInstant(dateKey: string, time?: string | null): Date {
  const [y, m, d] = splitKey(dateKey);
  const [h, mi] = time ? splitTime(time) : [0, 0];
  return romeLocalToUtc(y, m, d, h, mi);
}

/** true se l'ora non esiste a Roma in quel giorno (salto all'ora legale). */
export function isNonexistentRomeTime(dateKey: string, time: string): boolean {
  const instant = localToInstant(dateKey, time);
  const p = zonedParts(instant);
  const [h, mi] = splitTime(time);
  const [y, mo, d] = splitKey(dateKey);
  return p.year !== y || p.month !== mo || p.day !== d || p.hour !== h || p.minute !== mi;
}

/** Stringa ISO 8601 con scostamento locale (es. 2027-01-06T19:30:00+01:00). */
export function toRomeIsoString(dateKey: string, time?: string | null): string {
  const instant = localToInstant(dateKey, time);
  const offsetMin = Math.round(zoneOffsetMs(instant) / 60_000);
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const hm = time ?? "00:00";
  return `${dateKey}T${hm}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** Giorno di calendario di Roma (YYYY-MM-DD) di un istante. */
export function romeDateKey(instant: Date): string {
  const p = zonedParts(instant);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function todayRomeKey(now: Date = new Date()): string {
  return romeDateKey(now);
}

export function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = splitKey(key);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Converte la chiave in Date a mezzanotte UTC, il formato che Prisma usa per le colonne DATE. */
export function keyToDbDate(key: string): Date {
  const [y, m, d] = splitKey(key);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Converte una colonna DATE letta da Prisma nella chiave YYYY-MM-DD. */
export function dbDateToKey(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export type YearMonth = { year: number; month: number };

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

/** Primo e ultimo giorno del mese (chiavi incluse). */
export function monthKeyRange({ year, month }: YearMonth): { first: string; last: string } {
  return {
    first: `${year}-${pad(month)}-01`,
    last: `${year}-${pad(month)}-${pad(daysInMonth(year, month))}`,
  };
}

export type CalendarDay = {
  key: string;
  day: number;
  inMonth: boolean;
  weekday: number; // 0 = lunedì … 6 = domenica
};

/** Settimane da lunedì a domenica che coprono il mese. */
export function buildMonthGrid({ year, month }: YearMonth): CalendarDay[][] {
  const firstWeekday = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const cells = Math.ceil((firstWeekday + daysInMonth(year, month)) / 7) * 7;
  const firstKey = `${year}-${pad(month)}-01`;
  const weeks: CalendarDay[][] = [];
  for (let i = 0; i < cells; i++) {
    const key = addDaysToKey(firstKey, i - firstWeekday);
    const [, m, d] = splitKey(key);
    if (i % 7 === 0) weeks.push([]);
    weeks[weeks.length - 1].push({ key, day: d, inMonth: m === month, weekday: i % 7 });
  }
  return weeks;
}

/** Giorni occupati da un evento, limitati all'intervallo [rangeFirst, rangeLast]. */
export function eventDayKeys(
  startDate: string,
  endDate: string | null,
  rangeFirst: string,
  rangeLast: string,
): string[] {
  const last = endDate && endDate > startDate ? endDate : startDate;
  const keys: string[] = [];
  let key = startDate < rangeFirst ? rangeFirst : startDate;
  const stop = last > rangeLast ? rangeLast : last;
  for (let guard = 0; key <= stop && guard < 400; guard++) {
    keys.push(key);
    key = addDaysToKey(key, 1);
  }
  return keys;
}

// Formattazione: le chiavi sono date di calendario, quindi si formattano in UTC
// a mezzogiorno per evitare qualunque slittamento di giorno.
const fmtLong = new Intl.DateTimeFormat("it-IT", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const fmtLongNoWeekday = new Intl.DateTimeFormat("it-IT", {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const fmtShortMonth = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", month: "short" });
const fmtMonthYear = new Intl.DateTimeFormat("it-IT", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});
const fmtDateTime = new Intl.DateTimeFormat("it-IT", {
  timeZone: SITE_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function keyAtNoonUtc(key: string): Date {
  const [y, m, d] = splitKey(key);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

export function formatDateKey(key: string, withWeekday = true): string {
  return (withWeekday ? fmtLong : fmtLongNoWeekday).format(keyAtNoonUtc(key));
}

export function formatDayNumber(key: string): string {
  return String(splitKey(key)[2]);
}

export function formatShortMonth(key: string): string {
  return fmtShortMonth.format(keyAtNoonUtc(key)).replace(".", "");
}

export function formatMonthYear({ year, month }: YearMonth): string {
  const label = fmtMonthYear.format(new Date(Date.UTC(year, month - 1, 15)));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Data e ora di un istante (es. registro attività), nel fuso di Roma. */
export function formatInstant(instant: Date): string {
  return fmtDateTime.format(instant);
}

export type ScheduleKind = "TIMED" | "ALL_DAY" | "TIME_TBD" | "DATE_TBD";

export type EventSchedule = {
  scheduleKind: ScheduleKind;
  startDate: string | null;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
};

/** Descrizione leggibile di data e orario di un evento. */
export function describeSchedule(s: EventSchedule): { date: string; time: string | null } {
  if (s.scheduleKind === "DATE_TBD" || !s.startDate) {
    return { date: "Data da definire", time: null };
  }
  const multiDay = Boolean(s.endDate && s.endDate !== s.startDate);
  const date = multiDay
    ? `Dal ${formatDateKey(s.startDate, false)} al ${formatDateKey(s.endDate as string, false)}`
    : capitalize(formatDateKey(s.startDate));
  switch (s.scheduleKind) {
    case "ALL_DAY":
      return { date, time: multiDay ? null : "Tutto il giorno" };
    case "TIME_TBD":
      return { date, time: "Orario da definire" };
    default: {
      if (!s.startTime) return { date, time: "Orario da definire" };
      if (s.endTime && !multiDay) return { date, time: `Dalle ${s.startTime} alle ${s.endTime}` };
      return { date, time: `Ore ${s.startTime}` };
    }
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
