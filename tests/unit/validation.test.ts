import { describe, expect, it } from "vitest";
import {
  albumInputSchema,
  eventInputSchema,
  fieldErrors,
  newsletterSubscribeSchema,
  settingsInputSchema,
  storyInputSchema,
} from "@/lib/validation";

const baseEvent = {
  title: "Cavalcata dei Re Magi",
  summary: "Un evento per tutti",
  scheduleKind: "TIMED",
  startDate: "2027-01-06",
  startTime: "19:30",
};

describe("eventInputSchema", () => {
  it("accepts a valid TIMED event and normalizes optional fields to null", () => {
    const r = eventInputSchema.safeParse(baseEvent);
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data).toMatchObject({
      startDate: "2027-01-06",
      startTime: "19:30",
      endDate: null,
      endTime: null,
      location: null,
      description: "",
      categoryId: null,
      statusNote: null,
    });
  });

  it("DATE_TBD clears dates and times", () => {
    const r = eventInputSchema.parse({
      ...baseEvent,
      scheduleKind: "DATE_TBD",
      endDate: "2027-01-08",
      endTime: "22:00",
    });
    expect(r.startDate).toBeNull();
    expect(r.endDate).toBeNull();
    expect(r.startTime).toBeNull();
    expect(r.endTime).toBeNull();
  });

  it("DATE_TBD needs no dates at all", () => {
    const r = eventInputSchema.safeParse({ title: "Titolo", summary: "x", scheduleKind: "DATE_TBD" });
    expect(r.success).toBe(true);
  });

  it("ALL_DAY clears times but keeps dates", () => {
    const r = eventInputSchema.parse({ ...baseEvent, scheduleKind: "ALL_DAY", endDate: "2027-01-08", endTime: "22:00" });
    expect(r.startTime).toBeNull();
    expect(r.endTime).toBeNull();
    expect(r.startDate).toBe("2027-01-06");
    expect(r.endDate).toBe("2027-01-08");
  });

  it("TIME_TBD clears times", () => {
    const r = eventInputSchema.parse({ ...baseEvent, scheduleKind: "TIME_TBD" });
    expect(r.startTime).toBeNull();
    expect(r.startDate).toBe("2027-01-06");
  });

  it("TIMED requires startTime", () => {
    const r = eventInputSchema.safeParse({ ...baseEvent, startTime: "" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).startTime).toMatch(/obbligatorio/);
  });

  it("non-DATE_TBD requires startDate", () => {
    const r = eventInputSchema.safeParse({ ...baseEvent, scheduleKind: "ALL_DAY", startDate: "" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).startDate).toMatch(/obbligatorio/);
  });

  it("rejects invalid calendar date and time formats", () => {
    const d = eventInputSchema.safeParse({ ...baseEvent, startDate: "2027-02-30" });
    expect(d.success).toBe(false);
    const t = eventInputSchema.safeParse({ ...baseEvent, startTime: "25:00" });
    expect(t.success).toBe(false);
    if (!t.success) expect(fieldErrors(t.error).startTime).toMatch(/non valido/);
  });

  it("rejects endDate before startDate", () => {
    const r = eventInputSchema.safeParse({ ...baseEvent, endDate: "2027-01-05" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).endDate).toMatch(/non può precedere/);
  });

  it("rejects same-day endTime before startTime", () => {
    const r = eventInputSchema.safeParse({ ...baseEvent, endTime: "18:00" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).endTime).toMatch(/non può precedere/);
  });

  it("allows an earlier endTime when the event ends on a later day", () => {
    const r = eventInputSchema.safeParse({ ...baseEvent, endDate: "2027-01-07", endTime: "02:00" });
    expect(r.success).toBe(true);
  });

  it("rejects a nonexistent DST start time with a message", () => {
    const r = eventInputSchema.safeParse({ ...baseEvent, startDate: "2027-03-28", startTime: "02:30" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).startTime).toMatch(/non esistono.*ora legale/);
  });

  it("rejects a nonexistent DST end time", () => {
    const r = eventInputSchema.safeParse({
      ...baseEvent,
      startDate: "2027-03-28",
      startTime: "01:00",
      endTime: "02:30",
    });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).endTime).toMatch(/non esiste/);
  });

  it("accepts the repeated hour on fall-back day", () => {
    const r = eventInputSchema.safeParse({ ...baseEvent, startDate: "2027-10-31", startTime: "02:30" });
    expect(r.success).toBe(true);
  });

  it("normalizes endDate equal to startDate to null", () => {
    const r = eventInputSchema.parse({ ...baseEvent, endDate: "2027-01-06", endTime: "22:00" });
    expect(r.endDate).toBeNull();
    expect(r.endTime).toBe("22:00");
  });

  it("rejects invalid slugs and lowercases valid ones", () => {
    expect(eventInputSchema.safeParse({ ...baseEvent, slug: "Bad Slug!" }).success).toBe(false);
    expect(eventInputSchema.safeParse({ ...baseEvent, slug: "-x" }).success).toBe(false);
    expect(eventInputSchema.safeParse({ ...baseEvent, slug: "a" }).success).toBe(false);
    const ok = eventInputSchema.parse({ ...baseEvent, slug: "  Re-Magi-2027 " });
    expect(ok.slug).toBe("re-magi-2027");
  });

  it("empty strings become null / undefined", () => {
    const r = eventInputSchema.parse({
      ...baseEvent,
      slug: "",
      description: "   ",
      location: "",
      locationDetails: "",
      categoryId: "",
      coverMediaId: "",
      posterMediaId: null,
      statusNote: "",
      endDate: "",
      endTime: "",
    });
    expect(r.slug).toBeUndefined();
    expect(r.description).toBe("");
    expect(r.location).toBeNull();
    expect(r.locationDetails).toBeNull();
    expect(r.categoryId).toBeNull();
    expect(r.coverMediaId).toBeNull();
    expect(r.posterMediaId).toBeNull();
    expect(r.statusNote).toBeNull();
    expect(r.endDate).toBeNull();
    expect(r.endTime).toBeNull();
  });

  it("trims title and enforces length limits", () => {
    expect(eventInputSchema.parse({ ...baseEvent, title: "  Ciao  " }).title).toBe("Ciao");
    const short = eventInputSchema.safeParse({ ...baseEvent, title: "ab" });
    expect(short.success).toBe(false);
    if (!short.success) expect(fieldErrors(short.error).title).toMatch(/almeno 3/);
    expect(eventInputSchema.safeParse({ ...baseEvent, title: "x".repeat(141) }).success).toBe(false);
    expect(eventInputSchema.safeParse({ ...baseEvent, summary: "" }).success).toBe(false);
  });

  it("rejects invalid scheduleKind, bad uuid, and missing input", () => {
    expect(eventInputSchema.safeParse({ ...baseEvent, scheduleKind: "NOPE" }).success).toBe(false);
    expect(eventInputSchema.safeParse({ ...baseEvent, categoryId: "not-a-uuid" }).success).toBe(false);
    expect(eventInputSchema.safeParse(undefined).success).toBe(false);
    expect(eventInputSchema.safeParse({}).success).toBe(false);
  });

  it("handles unicode and emoji in text fields", () => {
    const r = eventInputSchema.parse({ ...baseEvent, title: "Festa dell'Unità 🎉", location: "Piazza è" });
    expect(r.title).toBe("Festa dell'Unità 🎉");
    expect(r.location).toBe("Piazza è");
  });
});

describe("newsletterSubscribeSchema", () => {
  it("normalizes email and defaults source", () => {
    const r = newsletterSubscribeSchema.parse({ email: "  Mario@Example.IT ", consent: "on" });
    expect(r.email).toBe("mario@example.it");
    expect(r.consent).toBe(true);
    expect(r.source).toBe("pagina-newsletter");
  });
  it("requires consent", () => {
    for (const consent of [undefined, "", "off", false, "false"]) {
      expect(newsletterSubscribeSchema.safeParse({ email: "a@b.it", consent }).success).toBe(false);
    }
    expect(newsletterSubscribeSchema.safeParse({ email: "a@b.it", consent: "true" }).success).toBe(true);
    expect(newsletterSubscribeSchema.safeParse({ email: "a@b.it", consent: true }).success).toBe(true);
  });
  it("rejects invalid emails", () => {
    for (const email of ["", "nope", "a@", "@b.it", undefined, 42]) {
      expect(newsletterSubscribeSchema.safeParse({ email, consent: "on" }).success).toBe(false);
    }
  });
  it("rejects too long emails", () => {
    expect(newsletterSubscribeSchema.safeParse({ email: `${"a".repeat(250)}@b.it`, consent: "on" }).success).toBe(false);
  });
  it("honeypot must stay empty", () => {
    expect(newsletterSubscribeSchema.safeParse({ email: "a@b.it", consent: "on", website: "" }).success).toBe(true);
    expect(newsletterSubscribeSchema.safeParse({ email: "a@b.it", consent: "on", website: "spam" }).success).toBe(false);
  });
  it("rejects unknown source", () => {
    expect(newsletterSubscribeSchema.safeParse({ email: "a@b.it", consent: "on", source: "x" }).success).toBe(false);
  });
});

describe("settingsInputSchema", () => {
  const base = {
    displayName: "Agape Poggiomarino",
    heroTitle: "Benvenuti",
    heroText: "Testo introduttivo",
  };
  it("accepts minimal input", () => {
    expect(settingsInputSchema.safeParse(base).success).toBe(true);
  });
  it("empty optional URLs are undefined; https accepted", () => {
    const r = settingsInputSchema.parse({ ...base, instagramUrl: "", facebookUrl: "https://facebook.com/agape" });
    expect(r.instagramUrl).toBeUndefined();
    expect(r.facebookUrl).toBe("https://facebook.com/agape");
  });
  it("rejects non-https and malformed URLs", () => {
    expect(settingsInputSchema.safeParse({ ...base, instagramUrl: "http://instagram.com/x" }).success).toBe(false);
    expect(settingsInputSchema.safeParse({ ...base, youtubeUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(settingsInputSchema.safeParse({ ...base, youtubeUrl: "not a url" }).success).toBe(false);
  });
  it("validates contactEmail", () => {
    expect(settingsInputSchema.safeParse({ ...base, contactEmail: "info@agape.it" }).success).toBe(true);
    expect(settingsInputSchema.safeParse({ ...base, contactEmail: "" }).success).toBe(true);
    expect(settingsInputSchema.safeParse({ ...base, contactEmail: "bad" }).success).toBe(false);
  });
  it("requires mandatory fields", () => {
    const r = settingsInputSchema.safeParse({ ...base, displayName: "" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).displayName).toMatch(/Nome visualizzato/);
  });
});

describe("storyInputSchema", () => {
  it("TAPPA requires yearLabel", () => {
    const r = storyInputSchema.safeParse({ kind: "TAPPA", title: "Le origini", body: "Testo" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).yearLabel).toBeDefined();
  });
  it("SEZIONE does not, and nulls are normalized", () => {
    const r = storyInputSchema.parse({ kind: "SEZIONE", title: "Chi siamo", body: "Testo" });
    expect(r.yearLabel).toBeNull();
    expect(r.mediaId).toBeNull();
  });
  it("TAPPA with label passes; invalid kind fails", () => {
    expect(storyInputSchema.safeParse({ kind: "TAPPA", title: "Ab", body: "x", yearLabel: "1998" }).success).toBe(true);
    expect(storyInputSchema.safeParse({ kind: "ALTRO", title: "Ab", body: "x" }).success).toBe(false);
  });
});

describe("albumInputSchema", () => {
  it("normalizes optional fields", () => {
    const r = albumInputSchema.parse({ title: "Estate 2026", eventDate: "" });
    expect(r).toMatchObject({ description: null, categoryId: null, eventId: null, eventDate: null });
  });
  it("validates eventDate", () => {
    expect(albumInputSchema.parse({ title: "Estate", eventDate: "2026-08-15" }).eventDate).toBe("2026-08-15");
    const r = albumInputSchema.safeParse({ title: "Estate", eventDate: "2026-02-31" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).eventDate).toBe("Data non valida.");
  });
});

describe("fieldErrors", () => {
  it("groups errors by field, first message wins", () => {
    const r = eventInputSchema.safeParse({ title: "", summary: "", scheduleKind: "TIMED" });
    expect(r.success).toBe(false);
    if (r.success) return;
    const errs = fieldErrors(r.error);
    expect(typeof errs.title).toBe("string");
    expect(typeof errs.summary).toBe("string");
  });
});
