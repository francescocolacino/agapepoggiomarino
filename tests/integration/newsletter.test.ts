import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { sha256, unsubscribeToken } from "@/server/security";
import {
  adminListSubscribers,
  confirmSubscription,
  exportConfirmedSubscribersCsv,
  purgeStalePending,
  requestSubscription,
  requestUnsubscribeLink,
  unsubscribeWithToken,
} from "@/server/services/newsletter";
import { getSiteSettings, updateLegalTexts } from "@/server/services/settings";
import { legalInputSchema } from "@/lib/validation";
import { makeActor, readMails, tokenFromMail } from "./helpers";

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

  it("crea un iscritto PENDING con versione del consenso e invia una sola email di conferma", async () => {
    await openNewsletter("v2.0");
    await subscribe("Maria@Example.test");
    const row = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email: "maria@example.test" } });
    expect(row.status).toBe("PENDING");
    expect(row.consentVersion).toBe("v2.0");
    expect(row.source).toBe("pagina-newsletter");
    expect(row.confirmTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.confirmTokenExpiresAt!.getTime()).toBeGreaterThan(Date.now() + 47 * 3600_000);
    expect(row.confirmTokenExpiresAt!.getTime()).toBeLessThanOrEqual(Date.now() + 48 * 3600_000 + 5000);

    const mails = readMails();
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe("maria@example.test");
    expect(mails[0].text).toMatch(/\/newsletter\/conferma\?token=/);
    expect(mails[0].text).toContain("http://localhost:3000/newsletter/conferma?token=");
    // In DB c'è solo l'hash, mai il token in chiaro.
    expect(sha256(tokenFromMail(mails[0].text))).toBe(row.confirmTokenHash);
  });

  it("normalizza l'email (spazi e maiuscole)", async () => {
    await openNewsletter();
    await subscribe("  Foo@Example.COM ");
    const rows = await prisma.newsletterSubscriber.findMany();
    expect(rows.map((r) => r.email)).toEqual(["foo@example.com"]);
    expect(readMails()[0].to).toBe("foo@example.com");
  });

  it("una seconda richiesta ravvicinata per lo stesso indirizzo PENDING non reinvia (cooldown)", async () => {
    await openNewsletter();
    await subscribe("a@example.test");
    await subscribe("A@example.test");
    expect(readMails()).toHaveLength(1);
    expect(await prisma.newsletterSubscriber.count()).toBe(1);
  });

  it("una richiesta PENDING dopo il cooldown reinvia con un nuovo token", async () => {
    await openNewsletter();
    await subscribe("a@example.test");
    const first = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email: "a@example.test" } });
    await prisma.newsletterSubscriber.update({
      where: { id: first.id },
      data: { lastConfirmationSentAt: new Date(Date.now() - 11 * 60_000) },
    });
    await subscribe("a@example.test");
    const mails = readMails();
    expect(mails).toHaveLength(2);
    const second = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { id: first.id } });
    expect(second.confirmTokenHash).not.toBe(first.confirmTokenHash);
    // il vecchio token non vale più
    expect(await confirmSubscription(tokenFromMail(mails[0].text))).toBe("invalid");
    expect(await confirmSubscription(tokenFromMail(mails[1].text))).toBe("confirmed");
  });

  it("applica il limite per indirizzo email senza errori visibili e senza reinviare", async () => {
    await openNewsletter();
    const email = "limit@example.test";
    for (let i = 0; i < 5; i++) {
      await prisma.newsletterSubscriber.updateMany({ data: { lastConfirmationSentAt: new Date(0) } });
      await subscribe(email, `10.0.1.${i}`);
    }
    expect(readMails().length).toBe(3);
  });

  it("applica il limite per IP con RATE_LIMITED", async () => {
    await openNewsletter();
    for (let i = 0; i < 10; i++) await subscribe(`u${i}@example.test`, "9.9.9.9");
    await expect(subscribe("u11@example.test", "9.9.9.9")).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(subscribe("u12@example.test", "8.8.8.8")).resolves.toBeUndefined();
  });
});

describe("newsletter: conferma", () => {
  it("conferma, azzera l'hash del token e rende il token monouso", async () => {
    await openNewsletter();
    await subscribe("a@example.test");
    const token = tokenFromMail(readMails()[0].text);
    expect(await confirmSubscription(token)).toBe("confirmed");
    const row = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email: "a@example.test" } });
    expect(row.status).toBe("CONFIRMED");
    expect(row.confirmedAt).toBeInstanceOf(Date);
    expect(row.confirmTokenHash).toBeNull();
    expect(row.confirmTokenExpiresAt).toBeNull();
    expect(await confirmSubscription(token)).toBe("invalid");
  });

  it("un token scaduto non conferma", async () => {
    await openNewsletter();
    await subscribe("a@example.test");
    const token = tokenFromMail(readMails()[0].text);
    await prisma.newsletterSubscriber.update({ where: { email: "a@example.test" }, data: { confirmTokenExpiresAt: new Date(Date.now() - 1000) } });
    expect(await confirmSubscription(token)).toBe("invalid");
    expect((await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email: "a@example.test" } })).status).toBe("PENDING");
  });

  it.each(["", "x".repeat(201), "token-inventato", "%00", "' OR 1=1 --"])("token non valido %j -> invalid", async (token) => {
    await openNewsletter();
    await subscribe("a@example.test");
    expect(await confirmSubscription(token)).toBe("invalid");
  });

  it("già iscritto CONFIRMED: la richiesta si risolve senza errori e non invia email", async () => {
    await openNewsletter();
    await subscribe("a@example.test");
    await confirmSubscription(tokenFromMail(readMails()[0].text));
    const before = readMails().length;
    await expect(subscribe("a@example.test")).resolves.toBeUndefined();
    expect(readMails()).toHaveLength(before);
    expect((await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email: "a@example.test" } })).status).toBe("CONFIRMED");
  });

  it("un token di conferma non può riattivare chi si è disiscritto nel frattempo", async () => {
    await openNewsletter();
    await subscribe("a@example.test");
    const token = tokenFromMail(readMails()[0].text);
    const row = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { email: "a@example.test" } });
    await unsubscribeWithToken(unsubscribeToken(row.id));
    expect(await confirmSubscription(token)).toBe("invalid");
  });
});

describe("newsletter: disiscrizione", () => {
  async function confirmed(email = "a@example.test") {
    await subscribe(email);
    const mail = readMails().filter((m) => m.to === email).pop()!;
    await confirmSubscription(tokenFromMail(mail.text));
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

  it("dopo la disiscrizione una nuova iscrizione torna PENDING e invia una nuova email", async () => {
    await openNewsletter();
    const sub = await confirmed();
    await unsubscribeWithToken(unsubscribeToken(sub.id));
    const before = readMails().length;
    await subscribe("a@example.test");
    const row = await prisma.newsletterSubscriber.findUniqueOrThrow({ where: { id: sub.id } });
    expect(row.status).toBe("PENDING");
    expect(row.confirmTokenHash).not.toBeNull();
    expect(readMails()).toHaveLength(before + 1);
    expect(await confirmSubscription(tokenFromMail(readMails().pop()!.text))).toBe("confirmed");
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

  it("purgeStalePending: chi si era disiscritto e non conferma la nuova richiesta torna UNSUBSCRIBED (non viene cancellato)", async () => {
    await openNewsletter();
    const sub = await prisma.newsletterSubscriber.create({
      data: {
        email: "tornato@example.test",
        status: "UNSUBSCRIBED",
        consentVersion: "v1.0",
        consentAt: new Date(Date.now() - 400 * 86400_000),
        source: "api",
        createdAt: new Date(Date.now() - 400 * 86400_000),
        unsubscribedAt: new Date(Date.now() - 100 * 86400_000),
      },
    });
    await subscribe("tornato@example.test");
    // la nuova richiesta è recente: resta in attesa anche se la riga è vecchia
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
