import { describe, expect, it } from "vitest";
import { buildCalendar, escapeText, foldLine, formatUtc, hasCalendarDate, type IcsEvent } from "@/lib/ical";

const OPTIONS = { siteUrl: "https://agape.example", productName: "Associazione Agape Poggiomarino" };

type Overrides = Omit<Partial<IcsEvent>, "schedule"> & { schedule?: Partial<IcsEvent["schedule"]> };

function event(overrides: Overrides = {}): IcsEvent {
  const { schedule, ...rest } = overrides;
  return {
    id: "11111111-2222-4333-8444-555555555555",
    slug: "festa-di-comunita",
    title: "Festa di comunità",
    summary: "Musica e giochi in piazza.",
    status: "PUBBLICATO",
    statusNote: null,
    location: "Piazza centrale",
    address: null,
    updatedAt: new Date("2026-12-20T09:30:00Z"),
    ...rest,
    schedule: {
      scheduleKind: "TIMED",
      startDate: "2027-01-06",
      startTime: "18:00",
      endDate: null,
      endTime: "21:30",
      ...schedule,
    },
  };
}

/** Righe logiche: si annulla il ripiegamento (CRLF + spazio). */
function unfold(ics: string): string[] {
  return ics.replace(/\r\n /g, "").split("\r\n");
}

describe("ical: testo e righe", () => {
  it("protegge barra rovesciata, punto e virgola, virgola e a capo", () => {
    expect(escapeText("a\\b; c, d\ne\r\nf")).toBe("a\\\\b\\; c\\, d\\ne\\nf");
  });

  it("ripiega le righe lunghe a 75 byte senza spezzare le lettere accentate", () => {
    const line = `DESCRIPTION:${"Perché è già così ".repeat(12)}`;
    const folded = foldLine(line);
    for (const physical of folded.split("\r\n")) {
      expect(Buffer.byteLength(physical, "utf8")).toBeLessThanOrEqual(75);
    }
    expect(folded.replace(/\r\n /g, "")).toBe(line);
    expect(foldLine("SUMMARY:breve")).toBe("SUMMARY:breve");
  });

  it("formatta gli istanti in UTC", () => {
    expect(formatUtc(new Date("2027-01-06T17:05:09Z"))).toBe("20270106T170509Z");
  });
});

describe("ical: eventi", () => {
  it("orari di Roma convertiti in UTC, con ora solare e ora legale", () => {
    const winter = unfold(buildCalendar([event()], OPTIONS));
    expect(winter).toContain("DTSTART:20270106T170000Z");
    expect(winter).toContain("DTEND:20270106T203000Z");

    const summer = unfold(buildCalendar([event({ schedule: { startDate: "2027-07-10", startTime: "21:00", endTime: null } })], OPTIONS));
    expect(summer).toContain("DTSTART:20270710T190000Z");
    // Senza orario di fine non si inventa una durata.
    expect(summer.some((l) => l.startsWith("DTEND"))).toBe(false);
  });

  it("eventi giornalieri su più giorni: date intere con fine esclusiva", () => {
    const lines = unfold(
      buildCalendar([event({ schedule: { scheduleKind: "ALL_DAY", startDate: "2027-01-10", endDate: "2027-01-12", startTime: null, endTime: null } })], OPTIONS),
    );
    expect(lines).toContain("DTSTART;VALUE=DATE:20270110");
    expect(lines).toContain("DTEND;VALUE=DATE:20270113");
  });

  it("orario da definire: giorno intero e avviso nella descrizione", () => {
    const lines = unfold(
      buildCalendar([event({ schedule: { scheduleKind: "TIME_TBD", startTime: null, endTime: null } })], OPTIONS),
    );
    expect(lines).toContain("DTSTART;VALUE=DATE:20270106");
    expect(lines).toContain("DTEND;VALUE=DATE:20270107");
    expect(lines.find((l) => l.startsWith("DESCRIPTION:"))).toContain("Orario da definire.");
  });

  it("data da definire: nessun VEVENT", () => {
    const schedule = { scheduleKind: "DATE_TBD" as const, startDate: null, startTime: null, endTime: null };
    expect(hasCalendarDate(event({ schedule }).schedule)).toBe(false);
    expect(buildCalendar([event({ schedule })], OPTIONS)).not.toContain("BEGIN:VEVENT");
  });

  it("annullati e rinviati: stato e titolo lo dicono", () => {
    const cancelled = unfold(buildCalendar([event({ status: "ANNULLATO", statusNote: "Maltempo" })], OPTIONS));
    expect(cancelled).toContain("STATUS:CANCELLED");
    expect(cancelled).toContain("SUMMARY:Annullato: Festa di comunità");
    expect(cancelled.find((l) => l.startsWith("DESCRIPTION:"))).toContain("Maltempo");

    const postponed = unfold(buildCalendar([event({ status: "RINVIATO" })], OPTIONS));
    expect(postponed).toContain("STATUS:TENTATIVE");
    expect(unfold(buildCalendar([event()], OPTIONS))).toContain("STATUS:CONFIRMED");
  });

  it("luogo con indirizzo, UID stabile, link all'evento e righe CRLF", () => {
    const ics = buildCalendar([event({ address: "Via Esempio 1, Comune" })], OPTIONS);
    const lines = unfold(ics);
    expect(lines).toContain("LOCATION:Piazza centrale\\, Via Esempio 1\\, Comune");
    expect(lines).toContain("UID:11111111-2222-4333-8444-555555555555@agape.example");
    expect(lines).toContain("URL:https://agape.example/eventi/festa-di-comunita");
    expect(lines).toContain("DTSTAMP:20261220T093000Z");
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/\n/);
  });

  it("feed in abbonamento: nome del calendario e frequenza di aggiornamento", () => {
    const lines = unfold(buildCalendar([], { ...OPTIONS, calendarName: "Eventi · Agape", refreshHours: 6 }));
    expect(lines).toContain("X-WR-CALNAME:Eventi · Agape");
    expect(lines).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT6H");
    expect(lines).toContain("PRODID:-//Associazione Agape Poggiomarino//Sito//IT");
  });
});
