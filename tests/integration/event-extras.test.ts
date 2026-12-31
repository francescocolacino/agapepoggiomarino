import { describe, expect, it } from "vitest";
import { GET as feedGet } from "@/app/calendario.ics/route";
import { GET as eventIcsGet } from "@/app/(public)/eventi/[slug]/calendario.ics/route";
import { albumInputSchema } from "@/lib/validation";
import { addPhotosToAlbum, createAlbum, listPublishedAlbums, setAlbumStatus } from "@/server/services/albums";
import {
  adminGetEvent,
  changeEventStatus,
  getPublicEventBySlug,
  listCalendarFeedEvents,
  listPastEvents,
  listUpcomingEvents,
  updateEvent,
} from "@/server/services/events";
import { uploadImage } from "@/server/services/media";
import { createEventWith, createPublishedEvent, eventInput, makeActor, pngBuffer } from "./helpers";

const NOW = new Date("2027-01-06T10:00:00Z");

describe("eventi: indirizzo", () => {
  it("si salva, compare nella vista pubblica, entra nella ricerca e si svuota", async () => {
    const admin = await makeActor("ADMIN");
    const ev = await createPublishedEvent(admin, { title: "Concerto", location: "Sala grande", address: "  Via Esempio 1, Comune  " });
    expect((await getPublicEventBySlug(ev.slug))?.address).toBe("Via Esempio 1, Comune");
    expect((await listUpcomingEvents({ q: "via esempio", now: NOW })).map((e) => e.slug)).toEqual([ev.slug]);

    await updateEvent(admin, ev.id, eventInput({ title: "Concerto", location: "Sala grande", address: "" }));
    expect((await adminGetEvent(admin, ev.id)).address).toBeNull();
  });
});

describe("eventi: passati", () => {
  it("solo pubblicati e archiviati già conclusi, dal più recente, con paginazione", async () => {
    const admin = await makeActor("ADMIN");
    const recent = await createPublishedEvent(admin, { title: "Recente", startDate: "2027-01-02" });
    const archived = await createPublishedEvent(admin, { title: "Archiviato", startDate: "2026-12-20" });
    await changeEventStatus(admin, archived.id, "ARCHIVIATO");
    const cancelled = await createPublishedEvent(admin, { title: "Annullato", startDate: "2027-01-03" });
    await changeEventStatus(admin, cancelled.id, "ANNULLATO");
    const postponed = await createPublishedEvent(admin, { title: "Rinviato", startDate: "2027-01-04" });
    await changeEventStatus(admin, postponed.id, "RINVIATO");
    await createEventWith(admin, { title: "Bozza passata", startDate: "2027-01-01" });
    // Su più giorni, finisce oggi: non è ancora concluso.
    await createPublishedEvent(admin, { title: "In corso", startDate: "2027-01-05", endDate: "2027-01-06" });
    await createPublishedEvent(admin, { title: "Futuro", startDate: "2027-02-01" });
    await createPublishedEvent(admin, { title: "Senza data", scheduleKind: "DATE_TBD", startDate: undefined });

    const all = await listPastEvents({ now: NOW });
    expect(all.items.map((e) => e.slug)).toEqual([recent.slug, archived.slug]);
    expect(all.total).toBe(2);

    const second = await listPastEvents({ now: NOW, page: 2, pageSize: 1 });
    expect(second.items.map((e) => e.slug)).toEqual([archived.slug]);
    expect(second.pageCount).toBe(2);

    expect((await listPastEvents({ now: NOW, q: "archiviato" })).items.map((e) => e.slug)).toEqual([archived.slug]);
  });
});

describe("eventi: feed del calendario e file .ics", () => {
  it("il feed contiene gli eventi in elenco con data, dagli ultimi 90 giorni", async () => {
    const admin = await makeActor("ADMIN");
    const upcoming = await createPublishedEvent(admin, { title: "Prossimo", startDate: "2027-01-20" });
    const recent = await createPublishedEvent(admin, { title: "Di dicembre", startDate: "2026-12-01" });
    const cancelled = await createPublishedEvent(admin, { title: "Annullato", startDate: "2027-01-15" });
    await changeEventStatus(admin, cancelled.id, "ANNULLATO");
    await createPublishedEvent(admin, { title: "Troppo vecchio", startDate: "2026-09-01" });
    await createPublishedEvent(admin, { title: "Senza data", scheduleKind: "DATE_TBD", startDate: undefined });
    await createEventWith(admin, { title: "Bozza", startDate: "2027-01-21" });
    const archived = await createPublishedEvent(admin, { title: "Archiviato", startDate: "2026-12-10" });
    await changeEventStatus(admin, archived.id, "ARCHIVIATO");

    const slugs = (await listCalendarFeedEvents(NOW)).map((e) => e.slug);
    expect(slugs).toEqual([recent.slug, cancelled.slug, upcoming.slug]);
  });

  it("le route rispondono con text/calendar e 404 per bozze ed eventi senza data", async () => {
    const admin = await makeActor("ADMIN");
    const ev = await createPublishedEvent(admin, { title: "Festa", startDate: "2099-05-10" });
    const draft = await createEventWith(admin, { title: "Bozza", startDate: "2099-05-11" });
    const undated = await createPublishedEvent(admin, { title: "Da fissare", scheduleKind: "DATE_TBD", startDate: undefined });

    const call = (slug: string) => eventIcsGet(new Request(`http://test/eventi/${slug}/calendario.ics`), { params: Promise.resolve({ slug }) });
    const ok = await call(ev.slug);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(ok.headers.get("content-disposition")).toBe(`attachment; filename="${ev.slug}.ics"`);
    expect(ok.headers.get("x-robots-tag")).toBe("noindex");
    const body = await ok.text();
    expect(body).toContain(`UID:${ev.id}@`);
    expect(body).toContain("DTSTART;VALUE=DATE:20990510");

    expect((await call(draft.slug)).status).toBe(404);
    expect((await call(undated.slug)).status).toBe(404);
    expect((await call("non-esiste")).status).toBe(404);

    const feed = await feedGet();
    expect(feed.status).toBe(200);
    const feedBody = await feed.text();
    expect(feedBody).toContain("X-WR-CALNAME:");
    expect(feedBody).toContain(`UID:${ev.id}@`);
    expect(feedBody).not.toContain(draft.id);
  });
});

describe("album collegati a un evento", () => {
  it("listPublishedAlbums con eventId restituisce solo gli album pubblicati di quell'evento", async () => {
    const editor = await makeActor("EDITOR");
    const ev = await createPublishedEvent(editor, { title: "Sagra", startDate: "2026-12-01" });
    const other = await createPublishedEvent(editor, { title: "Altro", startDate: "2026-12-02" });
    const photo = await uploadImage(editor, await pngBuffer(), { alt: "Foto della sagra", rightsConfirmed: true });

    const published = await createAlbum(editor, albumInputSchema.parse({ title: "Foto della sagra", eventId: ev.id }));
    await addPhotosToAlbum(editor, published.id, [photo.id]);
    await setAlbumStatus(editor, published.id, "PUBBLICATO");
    await createAlbum(editor, albumInputSchema.parse({ title: "Bozza della sagra", eventId: ev.id }));
    const foreign = await createAlbum(editor, albumInputSchema.parse({ title: "Altro album", eventId: other.id }));
    await addPhotosToAlbum(editor, foreign.id, [photo.id]);
    await setAlbumStatus(editor, foreign.id, "PUBBLICATO");

    const albums = await listPublishedAlbums({ eventId: ev.id });
    expect(albums.map((a) => a.id)).toEqual([published.id]);
    expect(albums[0].photoCount).toBe(1);
  });
});
