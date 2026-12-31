import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { unsubscribeToken } from "@/server/security";
import {
  adminListSubscribers,
  exportConfirmedSubscribersCsv,
  purgeStalePending,
  requestSubscription,
  requestUnsubscribeLink,
  unsubscribeWithToken,
} from "@/server/services/newsletter";
import { getSiteSettings, updateLegalTexts } from "@/server/services/settings";
import { legalInputSchema } from "@/lib/validation";
import { makeActor, readMails } from "./helpers";

async function openNewsletter(version = "v1.0") {
  const admin = await makeActor("ADMIN");
  await updateLegalTexts(admin, legalInputSchema.parse({ privacyPolicy: "Testo dell'informativa", consentVersion: version }));
  return admin;
}

const subscribe = (email: string, ip = "10.0.0.1") => requestSubscription({ email, source: "pagina-newsletter", ip });

describe("newsletter: iscrizione", () => {
  it("non è disponibile finché l'informativa privacy è vuota", async () => {
    await expect(subscribe("a@example.test")).rejects.toMatchObject({ code: "NOT_AVAILABLE" });
    expect(await prisma.newsletterSubscriber.count()).toBe(0);
    expect(readMails()).toHaveLength(0);

    const settings = await getSiteSettings();
    expect(settings.newsletterOpen).toBe(false);
    expect(settings.consentVersion).toBe("da-definire");
  });

  it("le impostazioni lette dopo updateLegalTexts sono aggiornate (nessuna cache tra richieste)", async () => {
    expect((await getSiteSettings()).newsletterOpen).toBe(false);
    await openNewsletter("v7.0");
    const after = await getSiteSettings();
    expect(after.newsletterOpen).toBe(true);
    expect(after.consentVersion).toBe("v7.0");
  });

  it("una informativa di soli spazi non apre la newsletter", async () => {
    const admin = await makeActor("ADMIN");
    await updateLegalTexts(admin, legalInputSchema.parse({ privacyPolicy: "   ", consentVersion: "v1.0" }));
    await expect(subscribe("a@example.test")).rejects.toMatchObject({ code: "NOT_AVAILABLE" });
  });

  it("iscrive subito (CONFIRMED) registrando versione del consenso, data e origine, senza inviare email", async () => {
    await openNewsletter("v2.0");
    const before = Date.now();
    await subscribe("Maria@Example.test");
    const row = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email: "maria@example.test" } });
    expect(row.status).toBe("CONFIRMED");
    expect(row.consentVersion).toBe("v2.0");
    expect(row.source).toBe("pagina-newsletter");
    expect(row.consentAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(row.confirmedAt?.getTime()).toBe(row.consentAt.getTime());
    expect(row.unsubscribedAt).toBeNull();
    expect(row.confirmTokenHash).toBeNull();
    expect(row.confirmTokenExpiresAt).toBeNull();
    // Funziona anche senza servizio email: nessun messaggio parte all'iscrizione.
    expect(readMails()).toHaveLength(0);
  });

  it("normalizza l'email (spazi e maiuscole)", async () => {
    await openNewsletter();
    await subscribe("  Foo@Example.COM ");
    const rows = await prisma.newsletterSubscriber.findMany();
    expect(rows.map((r) => r.email)).toEqual(["foo@example.com"]);
  });

  it("già iscritto: nessun errore, nessuna riga in più e il consenso originale resta invariato", async () => {
    await openNewsletter("v1.0");
    await subscribe("a@example.test");
    const first = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email: "a@example.test" } });
    await openNewsletter("v2.0");
    await expect(subscribe("A@example.test")).resolves.toBeUndefined();
    const again = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email: "a@example.test" } });
    expect(await prisma.newsletterSubscriber.count()).toBe(1);
    expect(again.consentVersion).toBe("v1.0");
    expect(again.consentAt.getTime()).toBe(first.consentAt.getTime());
    expect(readMails()).toHaveLength(0);
  });

  it("due richieste simultanee per lo stesso indirizzo creano una sola riga", async () => {
    await openNewsletter();
    await Promise.all([subscribe("doppio@example.test", "10.0.2.1"), subscribe("doppio@example.test", "10.0.2.2")]);
    expect(await prisma.newsletterSubscriber.count({ where: { email: "doppio@example.test" } })).toBe(1);
  });

  it("applica il limite per indirizzo email senza errori visibili", async () => {
    await openNewsletter();
    const email = "limit@example.test";
    let created = 0;
    for (let i = 0; i < 5; i++) {
      await prisma.newsletterSubscriber.deleteMany({ where: { email } });
      await subscribe(email, `10.0.1.${i}`);
      created += await prisma.newsletterSubscriber.count({ where: { email } });
    }
    expect(created).toBe(3);
  });

  it("applica il limite per IP con RATE_LIMITED", async () => {
    await openNewsletter();
    for (let i = 0; i < 10; i++) await subscribe(`u${i}@example.test`, "9.9.9.9");
    await expect(subscribe("u11@example.test", "9.9.9.9")).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(subscribe("u12@example.test", "8.8.8.8")).resolves.toBeUndefined();
  });
});

describe("newsletter: disiscrizione", () => {
  async function confirmed(email = "a@example.test") {
    await subscribe(email);
    return prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email } });
  }

  it("unsubscribeWithToken revoca il consenso ed è idempotente", async () => {
    await openNewsletter();
    const sub = await confirmed();
    expect(await unsubscribeWithToken(unsubscribeToken(sub.id))).toBe("unsubscribed");
    const row = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { id: sub.id } });
    expect(row.status).toBe("UNSUBSCRIBED");
    expect(row.unsubscribedAt).toBeInstanceOf(Date);
    expect(await unsubscribeWithToken(unsubscribeToken(sub.id))).toBe("unsubscribed");
  });

  it("rifiuta token manomessi, firme sbagliate e id inesistenti", async () => {
    await openNewsletter();
    const sub = await confirmed();
    const good = unsubscribeToken(sub.id);
    const tampered = good.slice(0, -2) + (good.endsWith("AA") ? "BB" : "AA");
    expect(await unsubscribeWithToken(tampered)).toBe("invalid");
    expect(await unsubscribeWithToken(`${sub.id}.`)).toBe("invalid");
    expect(await unsubscribeWithToken(sub.id)).toBe("invalid");
    expect(await unsubscribeWithToken("")).toBe("invalid");
    expect(await unsubscribeWithToken(`00000000-0000-4000-8000-000000000000.${good.split(".")[1]}`)).toBe("invalid");
    expect(await unsubscribeWithToken(unsubscribeToken("00000000-0000-4000-8000-000000000000"))).toBe("invalid");
    expect((await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { id: sub.id } })).status).toBe("CONFIRMED");
  });

  it("dopo la disiscrizione una nuova iscrizione è un nuovo consenso: di nuovo CONFIRMED, revoca azzerata", async () => {
    await openNewsletter("v1.0");
    const sub = await confirmed();
    await unsubscribeWithToken(unsubscribeToken(sub.id));
    await openNewsletter("v2.0");
    await subscribe("a@example.test");
    const row = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { id: sub.id } });
    expect(row.status).toBe("CONFIRMED");
    expect(row.unsubscribedAt).toBeNull();
    expect(row.consentVersion).toBe("v2.0");
    expect(row.consentAt.getTime()).toBeGreaterThan(sub.consentAt.getTime());
    expect(readMails()).toHaveLength(0);
  });

  it("requestUnsubscribeLink invia il link solo a iscritti non disiscritti, senza rivelare nulla", async () => {
    await openNewsletter();
    const sub = await confirmed("a@example.test");
    const before = readMails().length;
    await requestUnsubscribeLink("sconosciuto@example.test", "1.1.1.1");
    expect(readMails()).toHaveLength(before);
    await requestUnsubscribeLink(" A@Example.test ", "1.1.1.1");
    const mails = readMails();
    expect(mails).toHaveLength(before + 1);
    expect(mails.at(-1)!.text).toContain("/newsletter/disiscrizione?token=");
    const token = decodeURIComponent(mails.at(-1)!.text.match(/token=([^\s]+)/)![1]);
    expect(await unsubscribeWithToken(token)).toBe("unsubscribed");
    await requestUnsubscribeLink("a@example.test", "1.1.1.2");
    expect(readMails()).toHaveLength(before + 1);
    expect(sub.id).toBeTruthy();
  });
});

describe("newsletter: amministrazione", () => {
  it("purgeStalePending elimina solo le richieste PENDING vecchie di oltre 30 giorni", async () => {
    await openNewsletter();
    const old = new Date(Date.now() - 31 * 86400_000);
    const mk = (email: string, status: "PENDING" | "CONFIRMED", createdAt: Date) =>
      prisma.newsletterSubscriber.create({ data: { email, status, consentVersion: "v1.0", consentAt: createdAt, confirmedAt: status === "CONFIRMED" ? createdAt : null, source: "api", createdAt } });
    await mk("old-pending@example.test", "PENDING", old);
    await mk("new-pending@example.test", "PENDING", new Date());
    await mk("old-confirmed@example.test", "CONFIRMED", old);
    expect(await purgeStalePending()).toBe(1);
    const left = (await prisma.newsletterSubscriber.findMany()).map((s) => s.email).sort();
    expect(left).toEqual(["new-pending@example.test", "old-confirmed@example.test"]);
  });

  it("purgeStalePending: una vecchia richiesta in attesa di chi si era disiscritto torna UNSUBSCRIBED (non viene cancellata)", async () => {
    await openNewsletter();
    const longAgo = new Date(Date.now() - 400 * 86400_000);
    // Riga rimasta dal periodo della conferma via email: PENDING con la traccia della revoca precedente.
    const sub = await prisma.newsletterSubscriber.create({
      data: {
        email: "tornato@example.test",
        status: "PENDING",
        consentVersion: "v1.0",
        consentAt: new Date(),
        source: "api",
        createdAt: longAgo,
        unsubscribedAt: new Date(Date.now() - 100 * 86400_000),
        confirmTokenHash: "a".repeat(64),
        confirmTokenExpiresAt: new Date(Date.now() + 3600_000),
        lastConfirmationSentAt: new Date(),
      },
    });
    // il link non è ancora scaduto: resta in attesa anche se la riga è vecchia
    expect(await purgeStalePending()).toBe(0);
    expect((await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { id: sub.id } })).status).toBe("PENDING");
    // il link scade senza conferma
    await prisma.newsletterSubscriber.update({ where: { id: sub.id }, data: { confirmTokenExpiresAt: new Date(Date.now() - 1000) } });
    expect(await purgeStalePending()).toBe(0);
    const row = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { id: sub.id } });
    expect(row.status).toBe("UNSUBSCRIBED");
    expect(row.unsubscribedAt).toBeInstanceOf(Date);
    expect(row.confirmTokenHash).toBeNull();
  });

  it("adminListSubscribers filtra per stato e ricerca (anche con caratteri jolly)", async () => {
    const admin = await openNewsletter();
    const mk = (email: string, status: "PENDING" | "CONFIRMED") =>
      prisma.newsletterSubscriber.create({ data: { email, status, consentVersion: "v1.0", consentAt: new Date(), confirmedAt: status === "CONFIRMED" ? new Date() : null, source: "api" } });
    await mk("anna@example.test", "CONFIRMED");
    await mk("bruno@example.test", "PENDING");
    await mk("a_c@example.test", "CONFIRMED");
    expect((await adminListSubscribers(admin, { status: "CONFIRMED" })).total).toBe(2);
    expect((await adminListSubscribers(admin, { q: "BRUNO" })).items.map((i) => i.email)).toEqual(["bruno@example.test"]);
    expect((await adminListSubscribers(admin, { q: "%" })).total).toBe(0);
    expect((await adminListSubscribers(admin, { q: "a_c" })).items.map((i) => i.email)).toEqual(["a_c@example.test"]);
    // niente token nei dati restituiti
    expect(Object.keys((await adminListSubscribers(admin)).items[0])).not.toContain("confirmTokenHash");
  });

  it("l'esportazione CSV include solo i confermati, neutralizza le formule e scrive l'audit", async () => {
    const admin = await openNewsletter();
    const mk = (email: string, status: "PENDING" | "CONFIRMED", source = "api") =>
      prisma.newsletterSubscriber.create({ data: { email, status, consentVersion: "v1.0", consentAt: new Date(), confirmedAt: new Date(), source } });
    await mk("ok@example.test", "CONFIRMED");
    await mk("=cmd@example.test", "CONFIRMED");
    await mk("pending@example.test", "PENDING");
    const csv = await exportConfirmedSubscribersCsv(admin);
    expect(csv).toContain('"ok@example.test"');
    expect(csv).toContain(`"'=cmd@example.test"`);
    expect(csv).not.toContain("pending@example.test");
    expect(csv.split("\r\n")).toHaveLength(3);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "newsletter.export" } });
    expect(audit.metadata).toEqual({ rows: 2 });
    expect(JSON.stringify(audit.metadata)).not.toContain("@");
  });
});
