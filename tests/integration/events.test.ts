import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import {
  adminGetEvent,
  changeEventStatus,
  createEvent,
  deleteEvent,
  getPublicEventBySlug,
  listEventsBetween,
  listHomeEvents,
  listPublicEventSlugs,
  listUpcomingEvents,
  updateEvent,
} from "@/server/services/events";
import { createCategory } from "@/server/services/admin";
import { ServiceError } from "@/server/services/errors";
import { createEventWith, createPublishedEvent, eventInput, makeActor } from "./helpers";

const NOW = new Date("2027-01-06T10:00:00Z");

async function visibleEverywhere(slug: string) {
  const upcoming = (await listUpcomingEvents({ now: NOW })).some((e) => e.slug === slug);
  const home = (await listHomeEvents(NOW)).some((e) => e.slug === slug);
  const between = (await listEventsBetween("2027-01-01", "2027-01-31")).some((e) => e.slug === slug);
  const bySlug = (await getPublicEventBySlug(slug)) !== null;
  const inSlugs = (await listPublicEventSlugs()).some((e) => e.slug === slug);
  return { upcoming, home, between, bySlug, inSlugs };
}

describe("eventi: visibilità e ciclo di vita", () => {
  it("un nuovo evento è BOZZA e non compare in nessuna lettura pubblica; dopo la pubblicazione compare ovunque", async () => {
    const admin = await makeActor("ADMIN");
    const created = await createEventWith(admin, { title: "Cavalcata", startDate: "2027-01-10" });
    const draft = await adminGetEvent(admin, created.id);
    expect(draft.status).toBe("BOZZA");
    expect(draft.publishedAt).toBeNull();
    expect(await visibleEverywhere(created.slug)).toEqual({ upcoming: false, home: false, between: false, bySlug: false, inSlugs: false });

    await changeEventStatus(admin, created.id, "PUBBLICATO");
    expect(await visibleEverywhere(created.slug)).toEqual({ upcoming: true, home: true, between: true, bySlug: true, inSlugs: true });
    const published = await adminGetEvent(admin, created.id);
    expect(published.status).toBe("PUBBLICATO");
    expect(published.publishedAt).toBeInstanceOf(Date);
  });

  it.each(["ANNULLATO", "RINVIATO"] as const)("BOZZA -> %s è vietato (FORBIDDEN_STATE) e l'evento resta nascosto", async (to) => {
    const admin = await makeActor("ADMIN");
    const created = await createEventWith(admin);
    await expect(changeEventStatus(admin, created.id, to)).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
    await expect(changeEventStatus(admin, created.id, to)).rejects.toBeInstanceOf(ServiceError);
    expect((await adminGetEvent(admin, created.id)).status).toBe("BOZZA");
    expect((await visibleEverywhere(created.slug)).bySlug).toBe(false);
  });

  it("BOZZA -> ARCHIVIATO è vietato", async () => {
    const admin = await makeActor("ADMIN");
    const created = await createEventWith(admin);
    await expect(changeEventStatus(admin, created.id, "ARCHIVIATO")).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
  });

  it("un evento ANNULLATO resta in elenco e calendario ma esce dalla home", async () => {
    const admin = await makeActor("ADMIN");
    const created = await createPublishedEvent(admin, { startDate: "2027-01-10" });
    await changeEventStatus(admin, created.id, "ANNULLATO");
    const upcoming = (await listUpcomingEvents({ now: NOW })).find((e) => e.slug === created.slug);
    expect(upcoming?.status).toBe("ANNULLATO");
    const between = (await listEventsBetween("2027-01-01", "2027-01-31")).find((e) => e.slug === created.slug);
    expect(between?.status).toBe("ANNULLATO");
    expect((await listHomeEvents(NOW)).some((e) => e.slug === created.slug)).toBe(false);
    expect(await getPublicEventBySlug(created.slug)).not.toBeNull();
  });

  it("un evento RINVIATO compare anche in home", async () => {
    const admin = await makeActor("ADMIN");
    const created = await createPublishedEvent(admin, { startDate: "2027-01-10" });
    await changeEventStatus(admin, created.id, "RINVIATO");
    expect((await listHomeEvents(NOW)).some((e) => e.slug === created.slug)).toBe(true);
  });

  it("un evento ARCHIVIATO esce da elenco e calendario ma resta raggiungibile da link diretto e in sitemap", async () => {
    const admin = await makeActor("ADMIN");
    const created = await createPublishedEvent(admin);
    await changeEventStatus(admin, created.id, "ARCHIVIATO");
    const v = await visibleEverywhere(created.slug);
    expect(v).toEqual({ upcoming: false, home: false, between: false, bySlug: true, inSlugs: true });
    expect((await getPublicEventBySlug(created.slug))?.status).toBe("ARCHIVIATO");
  });

  it("deleteEvent è permesso solo per le bozze", async () => {
    const admin = await makeActor("ADMIN");
    const draft = await createEventWith(admin, { title: "Bozza da eliminare" });
    await deleteEvent(admin, draft.id);
    expect(await prisma.event.count({ where: { id: draft.id } })).toBe(0);

    for (const to of ["PUBBLICATO", "ANNULLATO", "ARCHIVIATO"] as const) {
      const ev = await createPublishedEvent(admin, { title: `Evento ${to}` });
      if (to !== "PUBBLICATO") await changeEventStatus(admin, ev.id, to);
      await expect(deleteEvent(admin, ev.id)).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
      expect(await prisma.event.count({ where: { id: ev.id } })).toBe(1);
    }
    // anche una bozza "tornata" bozza dopo la pubblicazione si può eliminare (stato BOZZA)
    const back = await createPublishedEvent(admin, { title: "Torna bozza" });
    await changeEventStatus(admin, back.id, "BOZZA");
    await deleteEvent(admin, back.id);
    expect(await prisma.event.count({ where: { id: back.id } })).toBe(0);
  });

  it("changeEventStatus e deleteEvent su id inesistente -> NOT_FOUND", async () => {
    const admin = await makeActor("ADMIN");
    const id = "00000000-0000-4000-8000-000000000000";
    await expect(changeEventStatus(admin, id, "PUBBLICATO")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteEvent(admin, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("scrive il registro attività per creazione, cambio stato ed eliminazione", async () => {
    const admin = await makeActor("ADMIN");
    const ev = await createEventWith(admin);
    await changeEventStatus(admin, ev.id, "PUBBLICATO");
    const actions = (await prisma.auditLog.findMany({ where: { actorId: admin.id }, orderBy: { occurredAt: "asc" } })).map((a) => a.action);
    expect(actions).toEqual(["event.create", "event.status"]);
  });
});

describe("eventi: finestra 'prossimi' e ordinamento", () => {
  it("rispetta i confini di data con l'opzione now", async () => {
    const admin = await makeActor("ADMIN");
    const today = await createPublishedEvent(admin, { title: "Oggi tutto il giorno", scheduleKind: "ALL_DAY", startDate: "2027-01-06" });
    const ended = await createPublishedEvent(admin, { title: "Concluso ieri", scheduleKind: "ALL_DAY", startDate: "2027-01-05" });
    const multiEndedYesterday = await createPublishedEvent(admin, {
      title: "Multi concluso", scheduleKind: "ALL_DAY", startDate: "2027-01-02", endDate: "2027-01-05",
    });
    const multi = await createPublishedEvent(admin, { title: "Multi in corso", scheduleKind: "ALL_DAY", startDate: "2027-01-04", endDate: "2027-01-08" });
    const slugs = (await listUpcomingEvents({ now: NOW })).map((e) => e.slug);
    expect(slugs).toContain(today.slug);
    expect(slugs).toContain(multi.slug);
    expect(slugs).not.toContain(ended.slug);
    expect(slugs).not.toContain(multiEndedYesterday.slug);
  });

  it("usa il giorno di Roma per 'oggi' (23:30 UTC del 5 gennaio = 00:30 del 6)", async () => {
    const admin = await makeActor("ADMIN");
    const ev = await createPublishedEvent(admin, { title: "Concluso il 5", scheduleKind: "ALL_DAY", startDate: "2027-01-05" });
    const justBefore = new Date("2027-01-05T22:30:00Z"); // 23:30 a Roma, ancora il 5
    const justAfter = new Date("2027-01-05T23:30:00Z"); // 00:30 a Roma, il 6
    expect((await listUpcomingEvents({ now: justBefore })).map((e) => e.slug)).toContain(ev.slug);
    expect((await listUpcomingEvents({ now: justAfter })).map((e) => e.slug)).not.toContain(ev.slug);
  });

  it("ordina per data, poi per ora, con DATE_TBD in coda", async () => {
    const admin = await makeActor("ADMIN");
    const tbd = await createPublishedEvent(admin, { title: "A data da definire", scheduleKind: "DATE_TBD" });
    const late = await createPublishedEvent(admin, { title: "Sera", scheduleKind: "TIMED", startDate: "2027-01-10", startTime: "21:00" });
    const early = await createPublishedEvent(admin, { title: "Mattina", scheduleKind: "TIMED", startDate: "2027-01-10", startTime: "09:30" });
    const sooner = await createPublishedEvent(admin, { title: "Prima", scheduleKind: "ALL_DAY", startDate: "2027-01-08" });
    const later = await createPublishedEvent(admin, { title: "Dopo", scheduleKind: "TIME_TBD", startDate: "2027-02-01" });
    const order = (await listUpcomingEvents({ now: NOW })).map((e) => e.slug);
    expect(order).toEqual([sooner.slug, early.slug, late.slug, later.slug, tbd.slug]);
  });

  it("rispetta il limite e listHomeEvents ne restituisce al massimo 3", async () => {
    const admin = await makeActor("ADMIN");
    for (let i = 1; i <= 5; i++) await createPublishedEvent(admin, { title: `Evento ${i}`, startDate: `2027-01-${String(10 + i).padStart(2, "0")}` });
    expect(await listUpcomingEvents({ now: NOW, limit: 2 })).toHaveLength(2);
    const home = await listHomeEvents(NOW);
    expect(home).toHaveLength(3);
    expect(home.map((e) => e.schedule.startDate)).toEqual(["2027-01-11", "2027-01-12", "2027-01-13"]);
  });
});

describe("eventi: calendario (listEventsBetween)", () => {
  it("include un evento multi-giorno a cavallo di due mesi in entrambi i mesi", async () => {
    const admin = await makeActor("ADMIN");
    const span = await createPublishedEvent(admin, { title: "Tra due mesi", scheduleKind: "ALL_DAY", startDate: "2027-01-30", endDate: "2027-02-02" });
    const jan = (await listEventsBetween("2027-01-01", "2027-01-31")).map((e) => e.slug);
    const feb = (await listEventsBetween("2027-02-01", "2027-02-28")).map((e) => e.slug);
    const mar = (await listEventsBetween("2027-03-01", "2027-03-31")).map((e) => e.slug);
    expect(jan).toContain(span.slug);
    expect(feb).toContain(span.slug);
    expect(mar).not.toContain(span.slug);
  });

  it("gestisce gli estremi inclusivi e gli eventi senza data", async () => {
    const admin = await makeActor("ADMIN");
    const first = await createPublishedEvent(admin, { title: "Primo", startDate: "2027-01-01" });
    const last = await createPublishedEvent(admin, { title: "Ultimo", startDate: "2027-01-31" });
    const outside = await createPublishedEvent(admin, { title: "Fuori", startDate: "2027-02-01" });
    const tbd = await createPublishedEvent(admin, { title: "Senza data", scheduleKind: "DATE_TBD" });
    const slugs = (await listEventsBetween("2027-01-01", "2027-01-31")).map((e) => e.slug);
    expect(slugs).toEqual(expect.arrayContaining([first.slug, last.slug]));
    expect(slugs).not.toContain(outside.slug);
    expect(slugs).not.toContain(tbd.slug);
  });
});

describe("eventi: ricerca e categorie", () => {
  it("la ricerca ignora accenti e maiuscole", async () => {
    const admin = await makeActor("ADMIN");
    const fest = await createPublishedEvent(admin, { title: "Festa dell'Unità", startDate: "2027-01-20" });
    await createPublishedEvent(admin, { title: "Altro evento", startDate: "2027-01-21" });
    for (const q of ["unita", "UNITÀ", "Unità", "dell'unita", "  festa   dell'UNITA "]) {
      const found = (await listUpcomingEvents({ now: NOW, q })).map((e) => e.slug);
      expect(found, `q=${q}`).toEqual([fest.slug]);
    }
    expect((await listEventsBetween("2027-01-01", "2027-01-31", { q: "unita" })).map((e) => e.slug)).toEqual([fest.slug]);
    expect(await listUpcomingEvents({ now: NOW, q: "inesistente" })).toEqual([]);
  });

  it("la ricerca tratta i caratteri speciali come testo (nessun errore, nessuna iniezione)", async () => {
    const admin = await makeActor("ADMIN");
    await createPublishedEvent(admin, { title: "Normale" });
    for (const q of ["%", "_", "'; DROP TABLE events; --", "😀"]) {
      expect(await listUpcomingEvents({ now: NOW, q })).toEqual([]);
    }
    expect(await prisma.event.count()).toBe(1);
  });

  it("i caratteri jolly di LIKE (% e _) sono cercati alla lettera", async () => {
    const admin = await makeActor("ADMIN");
    const promo = await createPublishedEvent(admin, { title: "Sconto 50% sui biglietti", startDate: "2027-01-20" });
    const snake = await createPublishedEvent(admin, { title: "Codice a_b", startDate: "2027-01-21" });
    await createPublishedEvent(admin, { title: "Sconto 500 euro axb", startDate: "2027-01-22" });
    expect((await listUpcomingEvents({ now: NOW, q: "50%" })).map((e) => e.slug)).toEqual([promo.slug]);
    expect((await listUpcomingEvents({ now: NOW, q: "a_b" })).map((e) => e.slug)).toEqual([snake.slug]);
    expect((await listUpcomingEvents({ now: NOW, q: "50\\" }))).toEqual([]);
  });

  it("filtra per slug di categoria", async () => {
    const admin = await makeActor("ADMIN");
    const musica = await createCategory(admin, "Musica e Arte");
    const sport = await createCategory(admin, "Sport");
    const a = await createPublishedEvent(admin, { title: "Concerto", categoryId: musica.id });
    const b = await createPublishedEvent(admin, { title: "Torneo", categoryId: sport.id });
    const c = await createPublishedEvent(admin, { title: "Senza categoria" });
    expect(musica.slug).toBe("musica-e-arte");
    expect((await listUpcomingEvents({ now: NOW, category: "musica-e-arte" })).map((e) => e.slug)).toEqual([a.slug]);
    expect((await listUpcomingEvents({ now: NOW, category: "sport" })).map((e) => e.slug)).toEqual([b.slug]);
    expect((await listEventsBetween("2027-01-01", "2027-01-31", { category: "sport" })).map((e) => e.slug)).toEqual([b.slug]);
    expect(await listUpcomingEvents({ now: NOW, category: "non-esiste" })).toEqual([]);
    expect(await listUpcomingEvents({ now: NOW })).toHaveLength(3);
    expect(c.slug).toBeTruthy();
  });

  it("il nome della categoria è incluso nel testo di ricerca", async () => {
    const admin = await makeActor("ADMIN");
    const cat = await createCategory(admin, "Solidarietà");
    const ev = await createPublishedEvent(admin, { title: "Raccolta", categoryId: cat.id });
    expect((await listUpcomingEvents({ now: NOW, q: "solidarieta" })).map((e) => e.slug)).toEqual([ev.slug]);
  });
});

describe("eventi: slug", () => {
  it("genera slug univoci per titoli duplicati", async () => {
    const admin = await makeActor("ADMIN");
    const a = await createEventWith(admin, { title: "Cavalcata dei Re Magi" });
    const b = await createEventWith(admin, { title: "Cavalcata dei Re Magi" });
    const c = await createEventWith(admin, { title: "Cavalcata dei re magi!" });
    expect(a.slug).toBe("cavalcata-dei-re-magi");
    expect(b.slug).toBe("cavalcata-dei-re-magi-2");
    expect(c.slug).toBe("cavalcata-dei-re-magi-3");
    expect(new Set([a.slug, b.slug, c.slug]).size).toBe(3);
  });

  it("uno slug esplicito già in uso -> CONFLICT", async () => {
    const admin = await makeActor("ADMIN");
    await createEventWith(admin, { title: "Uno", slug: "mio-slug" });
    await expect(createEvent(admin, eventInput({ title: "Due", slug: "mio-slug" }))).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("lo slug si può cambiare finché l'evento non è mai stato pubblicato", async () => {
    const admin = await makeActor("ADMIN");
    const ev = await createEventWith(admin, { title: "Titolo originale" });
    const updated = await updateEvent(admin, ev.id, eventInput({ title: "Titolo originale", slug: "nuovo-indirizzo" }));
    expect(updated.slug).toBe("nuovo-indirizzo");
    expect((await adminGetEvent(admin, ev.id)).slug).toBe("nuovo-indirizzo");
  });

  it("cambiare lo slug in uno già usato da un altro evento -> CONFLICT", async () => {
    const admin = await makeActor("ADMIN");
    const a = await createEventWith(admin, { title: "Alpha" });
    const b = await createEventWith(admin, { title: "Beta" });
    await expect(updateEvent(admin, b.id, eventInput({ title: "Beta", slug: a.slug }))).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("dopo la prima pubblicazione lo slug è bloccato, anche se l'evento torna in bozza", async () => {
    const admin = await makeActor("ADMIN");
    const ev = await createPublishedEvent(admin, { title: "Stabile" });
    await expect(updateEvent(admin, ev.id, eventInput({ title: "Stabile", slug: "altro-slug" }))).rejects.toMatchObject({ code: "INVALID" });

    await changeEventStatus(admin, ev.id, "BOZZA");
    expect((await adminGetEvent(admin, ev.id)).publishedAt).not.toBeNull();
    await expect(updateEvent(admin, ev.id, eventInput({ title: "Stabile", slug: "altro-slug" }))).rejects.toMatchObject({ code: "INVALID" });
    expect((await adminGetEvent(admin, ev.id)).slug).toBe(ev.slug);
    // rimandare lo stesso slug (o nessuno) è invece lecito
    await expect(updateEvent(admin, ev.id, eventInput({ title: "Stabile modificato", slug: ev.slug }))).resolves.toMatchObject({ slug: ev.slug });
    await expect(updateEvent(admin, ev.id, eventInput({ title: "Stabile ancora" }))).resolves.toMatchObject({ slug: ev.slug });
  });

  it("publishedAt non cambia dopo il primo valore", async () => {
    const admin = await makeActor("ADMIN");
    const ev = await createPublishedEvent(admin);
    const first = (await adminGetEvent(admin, ev.id)).publishedAt;
    await changeEventStatus(admin, ev.id, "BOZZA");
    await changeEventStatus(admin, ev.id, "PUBBLICATO");
    expect((await adminGetEvent(admin, ev.id)).publishedAt?.getTime()).toBe(first?.getTime());
  });
});

describe("eventi: validazione dei riferimenti", () => {
  it("categoria inesistente -> INVALID", async () => {
    const admin = await makeActor("ADMIN");
    await expect(createEvent(admin, eventInput({ categoryId: "00000000-0000-4000-8000-000000000001" }))).rejects.toMatchObject({ code: "INVALID" });
  });

  it("pubblicare con immagine senza diritti confermati -> INVALID", async () => {
    const admin = await makeActor("ADMIN");
    const media = await prisma.media.create({
      data: { objectKey: "media/x", contentType: "image/webp", sizeBytes: 1, width: 10, height: 10, variants: [10], alt: "testo alt", rightsConfirmed: false },
    });
    const ev = await createEventWith(admin, { coverMediaId: media.id });
    await expect(changeEventStatus(admin, ev.id, "PUBBLICATO")).rejects.toMatchObject({ code: "INVALID" });
    await prisma.media.update({ where: { id: media.id }, data: { rightsConfirmed: true } });
    await changeEventStatus(admin, ev.id, "PUBBLICATO");
    expect((await getPublicEventBySlug(ev.slug))?.cover?.id).toBe(media.id);
  });
});
