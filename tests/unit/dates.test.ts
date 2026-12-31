import { afterAll, describe, expect, it } from "vitest";
import {
  addDaysToKey,
  buildMonthGrid,
  dbDateToKey,
  describeSchedule,
  eventDayKeys,
  formatDateKey,
  formatMonthYear,
  formatShortMonth,
  formatYearMonth,
  isNonexistentRomeTime,
  keyToDbDate,
  localToInstant,
  monthKeyRange,
  parseYearMonth,
  romeDateKey,
  romeLocalToUtc,
  shiftMonth,
  todayRomeKey,
  toRomeIsoString,
} from "@/lib/dates";

describe("DST Europe/Rome 2027", () => {
  it("spring forward: 02:30 on 2027-03-28 does not exist", () => {
    expect(isNonexistentRomeTime("2027-03-28", "02:30")).toBe(true);
  });
  it("01:59 and 03:00 exist on the spring-forward day", () => {
    expect(isNonexistentRomeTime("2027-03-28", "01:59")).toBe(false);
    expect(isNonexistentRomeTime("2027-03-28", "03:00")).toBe(false);
  });
  it("spring forward instants", () => {
    expect(localToInstant("2027-03-28", "01:59").toISOString()).toBe("2027-03-28T00:59:00.000Z");
    expect(localToInstant("2027-03-28", "03:00").toISOString()).toBe("2027-03-28T01:00:00.000Z");
  });
  it("fall back: 02:30 on 2027-10-31 maps to the first occurrence", () => {
    expect(isNonexistentRomeTime("2027-10-31", "02:30")).toBe(false);
    expect(localToInstant("2027-10-31", "02:30").toISOString()).toBe("2027-10-31T00:30:00.000Z");
    expect(toRomeIsoString("2027-10-31", "02:30")).toBe("2027-10-31T02:30:00+02:00");
  });
  it("03:00 after fall back is +01:00", () => {
    expect(toRomeIsoString("2027-10-31", "03:00")).toBe("2027-10-31T03:00:00+01:00");
  });
  it("offsets in January and July", () => {
    expect(toRomeIsoString("2027-01-06", "19:30")).toBe("2027-01-06T19:30:00+01:00");
    expect(toRomeIsoString("2027-07-15", "21:00")).toBe("2027-07-15T21:00:00+02:00");
  });
  it("toRomeIsoString without time uses midnight", () => {
    expect(toRomeIsoString("2027-01-06")).toBe("2027-01-06T00:00:00+01:00");
  });
  it("romeLocalToUtc winter and summer", () => {
    expect(romeLocalToUtc(2027, 1, 6, 19, 30).toISOString()).toBe("2027-01-06T18:30:00.000Z");
    expect(romeLocalToUtc(2027, 7, 15, 21, 0).toISOString()).toBe("2027-07-15T19:00:00.000Z");
    expect(romeLocalToUtc(2027, 1, 6).toISOString()).toBe("2027-01-05T23:00:00.000Z");
  });
});

describe("romeDateKey and keys", () => {
  it("23:30Z on Jan 5 is already Jan 6 in Rome", () => {
    expect(romeDateKey(new Date("2027-01-05T23:30:00Z"))).toBe("2027-01-06");
    expect(romeDateKey(new Date("2027-01-05T22:59:00Z"))).toBe("2027-01-05");
  });
  it("summer offset shifts the day earlier", () => {
    expect(romeDateKey(new Date("2027-07-15T22:00:00Z"))).toBe("2027-07-16");
  });
  it("todayRomeKey uses the supplied instant", () => {
    expect(todayRomeKey(new Date("2027-12-31T23:30:00Z"))).toBe("2028-01-01");
  });
  it("addDaysToKey crosses months, years, leap days and negatives", () => {
    expect(addDaysToKey("2027-01-31", 1)).toBe("2027-02-01");
    expect(addDaysToKey("2027-12-31", 1)).toBe("2028-01-01");
    expect(addDaysToKey("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDaysToKey("2027-03-01", -1)).toBe("2027-02-28");
    expect(addDaysToKey("2027-03-01", 0)).toBe("2027-03-01");
  });
  it("keyToDbDate / dbDateToKey roundtrip", () => {
    const d = keyToDbDate("2027-03-28");
    expect(d.toISOString()).toBe("2027-03-28T00:00:00.000Z");
    expect(dbDateToKey(d)).toBe("2027-03-28");
  });
});

describe("year-month helpers", () => {
  it("parseYearMonth", () => {
    expect(parseYearMonth("2027-02")).toEqual({ year: 2027, month: 2 });
    expect(parseYearMonth("2027-13")).toBeNull();
    expect(parseYearMonth("2027-00")).toBeNull();
    expect(parseYearMonth("1999-05")).toBeNull();
    expect(parseYearMonth("2101-05")).toBeNull();
    expect(parseYearMonth("abc")).toBeNull();
    expect(parseYearMonth("")).toBeNull();
    expect(parseYearMonth(null)).toBeNull();
    expect(parseYearMonth(undefined)).toBeNull();
  });
  it("formatYearMonth pads month", () => {
    expect(formatYearMonth({ year: 2027, month: 3 })).toBe("2027-03");
  });
  it("shiftMonth wraps years in both directions", () => {
    expect(shiftMonth({ year: 2027, month: 12 }, 1)).toEqual({ year: 2028, month: 1 });
    expect(shiftMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
    expect(shiftMonth({ year: 2027, month: 6 }, 0)).toEqual({ year: 2027, month: 6 });
    expect(shiftMonth({ year: 2027, month: 1 }, -13)).toEqual({ year: 2025, month: 12 });
  });
  it("monthKeyRange handles leap years", () => {
    expect(monthKeyRange({ year: 2027, month: 2 })).toEqual({ first: "2027-02-01", last: "2027-02-28" });
    expect(monthKeyRange({ year: 2028, month: 2 })).toEqual({ first: "2028-02-01", last: "2028-02-29" });
    expect(monthKeyRange({ year: 2027, month: 12 }).last).toBe("2027-12-31");
  });
});

describe("buildMonthGrid", () => {
  it("2027-02 starts on Monday: 4 weeks, no leading padding", () => {
    const grid = buildMonthGrid({ year: 2027, month: 2 });
    expect(grid).toHaveLength(4);
    expect(grid[0][0]).toMatchObject({ key: "2027-02-01", day: 1, inMonth: true, weekday: 0 });
    expect(grid.flat().every((c) => c.inMonth)).toBe(true);
    expect(grid[3][6].key).toBe("2027-02-28");
  });
  it("2027-08 starts on Sunday: 6 weeks, leading July days", () => {
    const grid = buildMonthGrid({ year: 2027, month: 8 });
    expect(grid).toHaveLength(6);
    expect(grid[0][0]).toMatchObject({ key: "2027-07-26", inMonth: false, weekday: 0 });
    expect(grid[0][5]).toMatchObject({ key: "2027-07-31", inMonth: false });
    expect(grid[0][6]).toMatchObject({ key: "2027-08-01", inMonth: true, weekday: 6 });
    expect(grid[5][6]).toMatchObject({ key: "2027-09-05", inMonth: false });
    expect(grid.every((w) => w.length === 7)).toBe(true);
    expect(grid.flat().filter((c) => c.inMonth)).toHaveLength(31);
  });
  it("leading and trailing days belong to adjacent months", () => {
    const grid = buildMonthGrid({ year: 2027, month: 1 });
    expect(grid).toHaveLength(5);
    expect(grid[0][0]).toMatchObject({ key: "2026-12-28", inMonth: false });
    expect(grid[4][6]).toMatchObject({ key: "2027-01-31", inMonth: true });
    const apr = buildMonthGrid({ year: 2027, month: 4 });
    expect(apr).toHaveLength(5);
    expect(apr[4][6]).toMatchObject({ key: "2027-05-02", inMonth: false });
  });
});

describe("eventDayKeys", () => {
  it("single day", () => {
    expect(eventDayKeys("2027-01-06", null, "2027-01-01", "2027-01-31")).toEqual(["2027-01-06"]);
  });
  it("multi-day within range", () => {
    expect(eventDayKeys("2027-01-06", "2027-01-08", "2027-01-01", "2027-01-31")).toEqual([
      "2027-01-06",
      "2027-01-07",
      "2027-01-08",
    ]);
  });
  it("clips an event spanning months to each month", () => {
    expect(eventDayKeys("2027-01-30", "2027-02-02", "2027-01-01", "2027-01-31")).toEqual([
      "2027-01-30",
      "2027-01-31",
    ]);
    expect(eventDayKeys("2027-01-30", "2027-02-02", "2027-02-01", "2027-02-28")).toEqual([
      "2027-02-01",
      "2027-02-02",
    ]);
  });
  it("event outside range yields nothing", () => {
    expect(eventDayKeys("2027-03-05", null, "2027-01-01", "2027-01-31")).toEqual([]);
    expect(eventDayKeys("2026-12-01", "2026-12-05", "2027-01-01", "2027-01-31")).toEqual([]);
  });
  it("endDate before startDate is ignored", () => {
    expect(eventDayKeys("2027-01-10", "2027-01-05", "2027-01-01", "2027-01-31")).toEqual(["2027-01-10"]);
  });
});

describe("formatting", () => {
  it("formatDateKey in Italian", () => {
    expect(formatDateKey("2027-01-06")).toBe("mercoledì 6 gennaio 2027");
    expect(formatDateKey("2027-01-06", false)).toBe("6 gennaio 2027");
  });
  it("formatShortMonth and formatMonthYear", () => {
    expect(formatShortMonth("2027-01-06")).toBe("gen");
    expect(formatMonthYear({ year: 2027, month: 2 })).toBe("Febbraio 2027");
  });
});

describe("describeSchedule", () => {
  const base = { startDate: null, startTime: null, endDate: null, endTime: null };
  it("TIMED single start time", () => {
    expect(
      describeSchedule({ ...base, scheduleKind: "TIMED", startDate: "2027-01-06", startTime: "19:30" }),
    ).toEqual({ date: "Mercoledì 6 gennaio 2027", time: "Ore 19:30" });
  });
  it("TIMED same-day with end time", () => {
    expect(
      describeSchedule({
        ...base,
        scheduleKind: "TIMED",
        startDate: "2027-01-06",
        startTime: "19:30",
        endTime: "22:00",
      }),
    ).toEqual({ date: "Mercoledì 6 gennaio 2027", time: "Dalle 19:30 alle 22:00" });
  });
  it("TIMED with endDate equal to startDate counts as single day", () => {
    expect(
      describeSchedule({
        ...base,
        scheduleKind: "TIMED",
        startDate: "2027-01-06",
        startTime: "19:30",
        endDate: "2027-01-06",
        endTime: "22:00",
      }).time,
    ).toBe("Dalle 19:30 alle 22:00");
  });
  it("TIMED multi-day", () => {
    expect(
      describeSchedule({
        ...base,
        scheduleKind: "TIMED",
        startDate: "2027-01-06",
        startTime: "19:30",
        endDate: "2027-01-08",
        endTime: "22:00",
      }),
    ).toEqual({ date: "Dal 6 gennaio 2027 al 8 gennaio 2027", time: "Ore 19:30" });
  });
  it("TIMED without start time falls back", () => {
    expect(describeSchedule({ ...base, scheduleKind: "TIMED", startDate: "2027-01-06" }).time).toBe(
      "Orario da definire",
    );
  });
  it("ALL_DAY single and multi-day", () => {
    expect(describeSchedule({ ...base, scheduleKind: "ALL_DAY", startDate: "2027-01-06" })).toEqual({
      date: "Mercoledì 6 gennaio 2027",
      time: "Tutto il giorno",
    });
    expect(
      describeSchedule({ ...base, scheduleKind: "ALL_DAY", startDate: "2027-01-06", endDate: "2027-01-07" }),
    ).toEqual({ date: "Dal 6 gennaio 2027 al 7 gennaio 2027", time: null });
  });
  it("TIME_TBD", () => {
    expect(describeSchedule({ ...base, scheduleKind: "TIME_TBD", startDate: "2027-01-06" })).toEqual({
      date: "Mercoledì 6 gennaio 2027",
      time: "Orario da definire",
    });
  });
  it("DATE_TBD and missing startDate", () => {
    expect(describeSchedule({ ...base, scheduleKind: "DATE_TBD" })).toEqual({
      date: "Data da definire",
      time: null,
    });
    expect(describeSchedule({ ...base, scheduleKind: "TIMED" })).toEqual({
      date: "Data da definire",
      time: null,
    });
  });
});

const originalTz = process.env.TZ;
afterAll(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe.each(["UTC", "America/Los_Angeles", "Asia/Tokyo"])("process TZ = %s", (tz) => {
  it("does not affect Rome-based results", () => {
    process.env.TZ = tz;
    expect(romeDateKey(new Date("2027-01-05T23:30:00Z"))).toBe("2027-01-06");
    expect(romeDateKey(new Date("2027-07-15T22:00:00Z"))).toBe("2027-07-16");
    expect(romeLocalToUtc(2027, 1, 6, 19, 30).toISOString()).toBe("2027-01-06T18:30:00.000Z");
    expect(toRomeIsoString("2027-07-15", "21:00")).toBe("2027-07-15T21:00:00+02:00");
    expect(isNonexistentRomeTime("2027-03-28", "02:30")).toBe(true);
    expect(localToInstant("2027-10-31", "02:30").toISOString()).toBe("2027-10-31T00:30:00.000Z");
  });
  it("buildMonthGrid and keys are TZ independent", () => {
    process.env.TZ = tz;
    const grid = buildMonthGrid({ year: 2027, month: 8 });
    expect(grid).toHaveLength(6);
    expect(grid[0][0].key).toBe("2027-07-26");
    expect(grid[0][6].key).toBe("2027-08-01");
    expect(addDaysToKey("2027-03-27", 1)).toBe("2027-03-28");
    expect(dbDateToKey(keyToDbDate("2027-03-28"))).toBe("2027-03-28");
  });
  it("formatDateKey never shifts the day", () => {
    process.env.TZ = tz;
    expect(formatDateKey("2027-01-06")).toBe("mercoledì 6 gennaio 2027");
    expect(formatDateKey("2027-03-28", false)).toBe("28 marzo 2027");
    expect(formatMonthYear({ year: 2027, month: 1 })).toBe("Gennaio 2027");
  });
});
