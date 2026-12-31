import { afterEach, describe, expect, it } from "vitest";
import { campaignInputSchema } from "@/lib/validation";
import { prisma } from "@/server/db";
import { resetEnvCache } from "@/server/env";
import { unsubscribeToken } from "@/server/security";
import {
  adminGetCampaign,
  deleteCampaignDraft,
  processSendingBatch,
  saveCampaignDraft,
  sendCampaignTest,
  startCampaignSend,
  unsubscribeWithToken,
} from "@/server/services/newsletter";
import { makeActor, readMails, setSendingEnabled } from "./helpers";

afterEach(() => {
  process.env.NEWSLETTER_SENDING_ENABLED = "false";
  resetEnvCache();
});

async function subscriber(email: string, status: "PENDING" | "CONFIRMED" | "UNSUBSCRIBED") {
  const now = new Date();
  return prisma.newsletterSubscriber.create({
    data: {
      email,
      status,
      consentVersion: "v1.0",
      consentAt: now,
      source: "api",
      confirmedAt: status === "CONFIRMED" ? now : null,
      unsubscribedAt: status === "UNSUBSCRIBED" ? now : null,
    },
  });
}

/** Bozza già provata: l'invio reale richiede un invio di prova dopo l'ultima modifica. */
async function draft(actor: Awaited<ReturnType<typeof makeActor>>, { tested = true } = {}) {
  const created = await saveCampaignDraft(actor, null, campaignInputSchema.parse({ subject: "Novità di gennaio", body: "Ciao **a tutti**, ecco le novità." }));
  if (tested) await prisma.newsletterCampaign.update({ where: { id: created.id }, data: { testSentAt: new Date() } });
  return created;
}

describe("campagne: bozze e prova", () => {
  it("salva, modifica ed elimina solo bozze", async () => {
    const editor = await makeActor("EDITOR");
    const { id } = await draft(editor);
    await saveCampaignDraft(editor, id, campaignInputSchema.parse({ subject: "Nuovo oggetto", body: "Nuovo corpo del messaggio" }));
    expect((await adminGetCampaign(editor, id)).campaign.subject).toBe("Nuovo oggetto");
    await deleteCampaignDraft(editor, id);
    await expect(adminGetCampaign(editor, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteCampaignDraft(editor, id)).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
  });

  it("l'invio di prova va solo all'indirizzo di chi lo chiede, con prefisso [PROVA] e senza toccare gli iscritti", async () => {
    const editor = await makeActor("EDITOR");
    await subscriber("iscritto@example.test", "CONFIRMED");
    const { id } = await draft(editor);
    await sendCampaignTest(editor, id);
    const mails = readMails();
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe(editor.email);
    expect(mails[0].subject).toBe("[PROVA] Novità di gennaio");
    expect((await adminGetCampaign(editor, id)).campaign.testSentAt).toBeInstanceOf(Date);
    expect(await prisma.newsletterDelivery.count()).toBe(0);
  });

  it("modificare il testo annulla la prova precedente; salvare senza modifiche la conserva", async () => {
    const editor = await makeActor("EDITOR");
    const { id } = await draft(editor);
    const same = campaignInputSchema.parse({ subject: "Novità di gennaio", body: "Ciao **a tutti**, ecco le novità." });
    await saveCampaignDraft(editor, id, same);
    expect((await adminGetCampaign(editor, id)).campaign.testSentAt).toBeInstanceOf(Date);
    await saveCampaignDraft(editor, id, { ...same, body: "Testo corretto dopo la prova" });
    expect((await adminGetCampaign(editor, id)).campaign.testSentAt).toBeNull();
  });

  it("sendCampaignTest su campagna inesistente -> NOT_FOUND", async () => {
    const editor = await makeActor("EDITOR");
    await expect(sendCampaignTest(editor, "00000000-0000-4000-8000-000000000000")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("campagne: invio", () => {
  it("è bloccato con NEWSLETTER_SENDING_ENABLED=false", async () => {
    const admin = await makeActor("ADMIN");
    await subscriber("a@example.test", "CONFIRMED");
    const { id } = await draft(admin);
    await expect(startCampaignSend(admin, id, 1)).rejects.toMatchObject({ code: "NOT_AVAILABLE" });
    expect((await adminGetCampaign(admin, id)).campaign.status).toBe("DRAFT");
    expect(await prisma.newsletterDelivery.count()).toBe(0);
  });

  it("senza un invio di prova dopo l'ultima modifica -> INVALID e nulla viene creato", async () => {
    setSendingEnabled(true);
    const admin = await makeActor("ADMIN");
    await subscriber("a@example.test", "CONFIRMED");
    const { id } = await draft(admin, { tested: false });
    await expect(startCampaignSend(admin, id, 1)).rejects.toMatchObject({ code: "INVALID" });
    expect((await adminGetCampaign(admin, id)).campaign.status).toBe("DRAFT");
    expect(await prisma.newsletterDelivery.count()).toBe(0);
  });

  it("senza iscritti confermati -> INVALID", async () => {
    setSendingEnabled(true);
    const admin = await makeActor("ADMIN");
    await subscriber("p@example.test", "PENDING");
    const { id } = await draft(admin);
    await expect(startCampaignSend(admin, id, 0)).rejects.toMatchObject({ code: "INVALID" });
  });

  it("un numero di destinatari diverso dal reale -> CONFLICT e nulla viene creato", async () => {
    setSendingEnabled(true);
    const admin = await makeActor("ADMIN");
    await subscriber("a@example.test", "CONFIRMED");
    await subscriber("b@example.test", "CONFIRMED");
    const { id } = await draft(admin);
    await expect(startCampaignSend(admin, id, 5)).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await adminGetCampaign(admin, id)).campaign.status).toBe("DRAFT");
    expect(await prisma.newsletterDelivery.count()).toBe(0);
  });

  it("crea una consegna per ogni CONFIRMED (esclusi PENDING e UNSUBSCRIBED) e non si può avviare due volte", async () => {
    setSendingEnabled(true);
    const admin = await makeActor("ADMIN");
    const a = await subscriber("a@example.test", "CONFIRMED");
    const b = await subscriber("b@example.test", "CONFIRMED");
    await subscriber("p@example.test", "PENDING");
    await subscriber("u@example.test", "UNSUBSCRIBED");
    const { id } = await draft(admin);

    await expect(startCampaignSend(admin, id, 2)).resolves.toEqual({ recipients: 2 });
    const deliveries = await prisma.newsletterDelivery.findMany({ where: { campaignId: id } });
    expect(deliveries.map((d) => d.subscriberId).sort()).toEqual([a.id, b.id].sort());
    expect(deliveries.every((d) => d.state === "PENDING")).toBe(true);
    const campaign = (await adminGetCampaign(admin, id)).campaign;
    expect(campaign.status).toBe("SENDING");
    expect(campaign.recipientCount).toBe(2);
    expect(campaign.sentById).toBe(admin.id);

    await expect(startCampaignSend(admin, id, 2)).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
    expect(await prisma.newsletterDelivery.count()).toBe(2);
    // una campagna in invio non si modifica né si elimina
    await expect(saveCampaignDraft(admin, id, campaignInputSchema.parse({ subject: "Altro oggetto", body: "Altro corpo del testo" }))).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
    await expect(deleteCampaignDraft(admin, id)).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
  });

  it("avviare due volte in parallelo crea consegne una sola volta", async () => {
    setSendingEnabled(true);
    const admin = await makeActor("ADMIN");
    await subscriber("a@example.test", "CONFIRMED");
    await subscriber("b@example.test", "CONFIRMED");
    const { id } = await draft(admin);
    const results = await Promise.allSettled([startCampaignSend(admin, id, 2), startCampaignSend(admin, id, 2)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    expect(await prisma.newsletterDelivery.count()).toBe(2);
  });

  it("processSendingBatch: salta chi si è disiscritto, invia agli altri con List-Unsubscribe, chiude la campagna e non reinvia", async () => {
    setSendingEnabled(true);
    const admin = await makeActor("ADMIN");
    const a = await subscriber("a@example.test", "CONFIRMED");
    const b = await subscriber("b@example.test", "CONFIRMED");
    const c = await subscriber("c@example.test", "CONFIRMED");
    const { id } = await draft(admin);
    await startCampaignSend(admin, id, 3);

    // b si disiscrive dopo l'avvio ma prima dell'invio
    expect(await unsubscribeWithToken(unsubscribeToken(b.id))).toBe("unsubscribed");

    const result = await processSendingBatch(25);
    expect(result).toEqual({ processed: 3, remaining: 0 });

    const states = Object.fromEntries((await prisma.newsletterDelivery.findMany({ where: { campaignId: id } })).map((d) => [d.subscriberId, d.state]));
    expect(states).toEqual({ [a.id]: "SENT", [b.id]: "SKIPPED", [c.id]: "SENT" });

    const mails = readMails();
    expect(mails.map((m) => m.to).sort()).toEqual(["a@example.test", "c@example.test"]);
    for (const mail of mails) {
      expect(mail.subject).toBe("Novità di gennaio");
      const sub = mail.to === "a@example.test" ? a : c;
      expect(mail.headers["List-Unsubscribe"]).toBe(`<http://localhost:3000/api/newsletter/unsubscribe?token=${encodeURIComponent(unsubscribeToken(sub.id))}>`);
      expect(mail.text).toContain(`/newsletter/disiscrizione?token=${encodeURIComponent(unsubscribeToken(sub.id))}`);
      expect(mail.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
      expect(mail.text).toContain("/newsletter/disiscrizione?token=");
      expect(mail.html).toContain("<strong>a tutti</strong>");
    }

    const campaign = (await adminGetCampaign(admin, id)).campaign;
    expect(campaign.status).toBe("SENT");
    expect(campaign.sentAt).toBeInstanceOf(Date);
    expect((await adminGetCampaign(admin, id)).metrics).toEqual({ pending: 0, sent: 2, failed: 0, skipped: 1 });

    expect(await processSendingBatch()).toEqual({ processed: 0, remaining: 0 });
    expect(readMails()).toHaveLength(2);
  });

  it("rispetta la dimensione del lotto e termina la campagna solo all'ultimo lotto", async () => {
    setSendingEnabled(true);
    const admin = await makeActor("ADMIN");
    for (const n of [1, 2, 3]) await subscriber(`s${n}@example.test`, "CONFIRMED");
    const { id } = await draft(admin);
    await startCampaignSend(admin, id, 3);
    expect(await processSendingBatch(2)).toEqual({ processed: 2, remaining: 1 });
    expect((await adminGetCampaign(admin, id)).campaign.status).toBe("SENDING");
    expect(await processSendingBatch(2)).toEqual({ processed: 1, remaining: 0 });
    expect((await adminGetCampaign(admin, id)).campaign.status).toBe("SENT");
    expect(readMails()).toHaveLength(3);
  });

  it("lotti concorrenti non inviano mai due volte la stessa email", async () => {
    setSendingEnabled(true);
    const admin = await makeActor("ADMIN");
    for (let n = 0; n < 8; n++) await subscriber(`s${n}@example.test`, "CONFIRMED");
    const { id } = await draft(admin);
    await startCampaignSend(admin, id, 8);
    await Promise.all([processSendingBatch(3), processSendingBatch(3), processSendingBatch(3)]);
    await processSendingBatch(25);
    const to = readMails().map((m) => m.to);
    expect(to).toHaveLength(8);
    expect(new Set(to).size).toBe(8);
    expect((await adminGetCampaign(admin, id)).campaign.status).toBe("SENT");
  });

  it("una consegna rimasta SENDING oltre il timeout viene ripresa", async () => {
    setSendingEnabled(true);
    const admin = await makeActor("ADMIN");
    await subscriber("a@example.test", "CONFIRMED");
    const { id } = await draft(admin);
    await startCampaignSend(admin, id, 1);
    await prisma.newsletterDelivery.updateMany({ data: { state: "SENDING", claimedAt: new Date(Date.now() - 11 * 60_000) } });
    expect(await processSendingBatch()).toEqual({ processed: 1, remaining: 0 });
    expect(readMails()).toHaveLength(1);
  });

  it("una consegna ripresa troppe volte diventa FAILED invece di ripartire", async () => {
    setSendingEnabled(true);
    const admin = await makeActor("ADMIN");
    await subscriber("a@example.test", "CONFIRMED");
    const { id } = await draft(admin);
    await startCampaignSend(admin, id, 1);
    await prisma.newsletterDelivery.updateMany({ data: { state: "SENDING", attempts: 3, claimedAt: new Date(Date.now() - 11 * 60_000) } });
    expect(await processSendingBatch()).toEqual({ processed: 0, remaining: 0 });
    expect(readMails()).toHaveLength(0);
    expect((await adminGetCampaign(admin, id)).metrics).toMatchObject({ failed: 1, pending: 0 });
    expect((await adminGetCampaign(admin, id)).campaign.status).toBe("SENT");
  });

  it("con remainingFor conta solo le consegne della campagna indicata", async () => {
    setSendingEnabled(true);
    const admin = await makeActor("ADMIN");
    for (const n of [1, 2, 3]) await subscriber(`s${n}@example.test`, "CONFIRMED");
    const first = await draft(admin);
    await startCampaignSend(admin, first.id, 3);
    const second = await draft(admin);
    await startCampaignSend(admin, second.id, 3);
    expect(await processSendingBatch(2, second.id)).toEqual({ processed: 2, remaining: 3 });
    expect(await processSendingBatch(2)).toEqual({ processed: 2, remaining: 2 });
  });

  it("il flag di invio viene ripristinato tra un test e l'altro", () => {
    expect(process.env.NEWSLETTER_SENDING_ENABLED).toBe("false");
  });
});
