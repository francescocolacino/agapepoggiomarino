import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { normalizeEmail } from "@/lib/text";
import { writeAudit } from "../audit";
import { assertCan, type Actor } from "../authz";
import { escapeLike, prisma } from "../db";
import { getEnv } from "../env";
import { mailConfigurationProblem, sendMail } from "../mail";
import { campaignEmail, newsletterConfirmationEmail, unsubscribeRequestEmail } from "../mail/templates";
import { consumeRateLimit, RULES } from "../rate-limit";
import { absoluteUrl, randomToken, sha256, unsubscribeToken, verifyUnsubscribeToken } from "../security";
import { notFound, ServiceError } from "./errors";
import { paginate, paginated } from "./media-ref";
import { getSiteSettings } from "./settings";

const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 10 * 60 * 1000;
const STALE_CLAIM_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;

export function unsubscribeUrl(subscriberId: string) {
  return absoluteUrl(`/newsletter/disiscrizione?token=${encodeURIComponent(unsubscribeToken(subscriberId))}`);
}

/** URL per List-Unsubscribe: i client di posta vi inviano un POST (RFC 8058), gestito da /api/newsletter/unsubscribe. */
export function oneClickUnsubscribeUrl(subscriberId: string) {
  return absoluteUrl(`/api/newsletter/unsubscribe?token=${encodeURIComponent(unsubscribeToken(subscriberId))}`);
}

// ---------------------------------------------------------------------------
// Flusso pubblico: iscrizione con doppio opt-in, conferma, revoca
// ---------------------------------------------------------------------------

export type SubscribeRequest = { email: string; source: string; ip: string };

/**
 * Registra una richiesta di iscrizione e invia l'email di conferma.
 * La risposta al visitatore è sempre la stessa, che l'indirizzo sia nuovo,
 * già iscritto o in attesa: così non si rivela chi è iscritto.
 */
export async function requestSubscription({ email, source, ip }: SubscribeRequest): Promise<void> {
  const settings = await getSiteSettings();
  if (!settings.newsletterOpen) {
    throw new ServiceError("NOT_AVAILABLE", "Le iscrizioni alla newsletter non sono ancora attive.");
  }
  const normalized = normalizeEmail(email);
  const [byIp, byEmail] = await Promise.all([
    consumeRateLimit("newsletter-ip", ip, RULES.newsletterIp),
    consumeRateLimit("newsletter-email", normalized, RULES.newsletterEmail),
  ]);
  if (!byIp.allowed) throw new ServiceError("RATE_LIMITED", "Troppe richieste da questa connessione. Riprova più tardi.");
  // Per un singolo indirizzo superare il limite non produce errori visibili: semplicemente non si reinvia.
  if (!byEmail.allowed) return;

  const now = new Date();
  const existing = await prisma.newsletterSubscriber.findUnique({ where: { email: normalized } });
  if (existing?.status === "CONFIRMED") return;
  if (
    existing?.status === "PENDING" &&
    existing.lastConfirmationSentAt &&
    now.getTime() - existing.lastConfirmationSentAt.getTime() < RESEND_COOLDOWN_MS
  ) {
    return;
  }

  const token = randomToken();
  const data = {
    status: "PENDING" as const,
    consentVersion: settings.consentVersion,
    consentAt: now,
    source,
    confirmTokenHash: sha256(token),
    confirmTokenExpiresAt: new Date(now.getTime() + CONFIRM_TTL_MS),
    lastConfirmationSentAt: now,
    // Chi si era disiscritto conserva la data della revoca finché non conferma di nuovo.
    unsubscribedAt: existing?.unsubscribedAt ?? null,
  };
  let subscriberId: string;
  if (existing) {
    await prisma.newsletterSubscriber.update({ where: { id: existing.id }, data });
    subscriberId = existing.id;
  } else {
    try {
      const created = await prisma.newsletterSubscriber.create({ data: { ...data, email: normalized }, select: { id: true } });
      subscriberId = created.id;
    } catch (error) {
      // Due richieste simultanee per lo stesso indirizzo: l'altra ha già creato la riga e inviato l'email.
      if (isUniqueViolation(error)) return;
      throw error;
    }
  }
  try {
    await sendMail(
      newsletterConfirmationEmail({
        to: normalized,
        url: absoluteUrl(`/newsletter/conferma?token=${encodeURIComponent(token)}`),
      }),
    );
  } catch (error) {
    // Risposta comunque neutra (non si rivela nulla sull'indirizzo); si annulla il
    // "cooldown" così una nuova richiesta può ripartire subito.
    console.error(`[newsletter] email di conferma non inviata (iscritto ${subscriberId})`, error);
    await prisma.newsletterSubscriber
      .update({ where: { id: subscriberId }, data: { lastConfirmationSentAt: null } })
      .catch((cleanupError: unknown) => console.error("[newsletter] ripristino cooldown non riuscito", cleanupError));
  }
}

function isUniqueViolation(error: unknown) {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}

/** Conferma l'iscrizione. Il token è monouso: dopo l'uso viene cancellato. */
export async function confirmSubscription(token: string): Promise<"confirmed" | "invalid"> {
  if (!token || token.length > 200) return "invalid";
  const now = new Date();
  const result = await prisma.newsletterSubscriber.updateMany({
    where: { confirmTokenHash: sha256(token), status: "PENDING", confirmTokenExpiresAt: { gt: now } },
    data: { status: "CONFIRMED", confirmedAt: now, unsubscribedAt: null, confirmTokenHash: null, confirmTokenExpiresAt: null },
  });
  return result.count === 1 ? "confirmed" : "invalid";
}

/** Revoca tramite il link presente in ogni email. Idempotente. */
export async function unsubscribeWithToken(token: string): Promise<"unsubscribed" | "invalid"> {
  const id = verifyUnsubscribeToken(token);
  if (!id) return "invalid";
  const subscriber = await prisma.newsletterSubscriber.findUnique({ where: { id }, select: { status: true } });
  if (!subscriber) return "invalid";
  if (subscriber.status !== "UNSUBSCRIBED") {
    await prisma.newsletterSubscriber.update({
      where: { id },
      data: { status: "UNSUBSCRIBED", unsubscribedAt: new Date(), confirmTokenHash: null, confirmTokenExpiresAt: null },
    });
  }
  return "unsubscribed";
}

/** Chi non ha più l'email della newsletter può farsi inviare il link di revoca. Risposta sempre neutra. */
export async function requestUnsubscribeLink(email: string, ip: string): Promise<void> {
  const normalized = normalizeEmail(email);
  const [byIp, byEmail] = await Promise.all([
    consumeRateLimit("newsletter-ip", ip, RULES.newsletterIp),
    consumeRateLimit("newsletter-unsub", normalized, RULES.newsletterEmail),
  ]);
  if (!byIp.allowed) throw new ServiceError("RATE_LIMITED", "Troppe richieste da questa connessione. Riprova più tardi.");
  if (!byEmail.allowed) return;
  const subscriber = await prisma.newsletterSubscriber.findUnique({ where: { email: normalized } });
  if (!subscriber || subscriber.status === "UNSUBSCRIBED") return;
  try {
    await sendMail(unsubscribeRequestEmail({ to: normalized, url: unsubscribeUrl(subscriber.id) }));
  } catch (error) {
    // Risposta neutra anche qui: un errore visibile rivelerebbe che l'indirizzo è iscritto.
    console.error(`[newsletter] email con il link di revoca non inviata (iscritto ${subscriber.id})`, error);
  }
}

/**
 * Pulizia periodica delle richieste mai confermate:
 * - chi si era disiscritto e ha chiesto di nuovo l'iscrizione senza confermarla
 *   torna UNSUBSCRIBED appena il link scade (si conserva la traccia della revoca);
 * - le altre richieste senza invii da oltre 30 giorni vengono eliminate.
 */
export async function purgeStalePending(now = new Date()) {
  const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  await prisma.newsletterSubscriber.updateMany({
    where: { status: "PENDING", unsubscribedAt: { not: null }, confirmTokenExpiresAt: { lt: now } },
    data: { status: "UNSUBSCRIBED", confirmTokenHash: null, confirmTokenExpiresAt: null },
  });
  const result = await prisma.newsletterSubscriber.deleteMany({
    where: {
      status: "PENDING",
      unsubscribedAt: null,
      OR: [{ lastConfirmationSentAt: { lt: cutoff } }, { lastConfirmationSentAt: null, createdAt: { lt: cutoff } }],
    },
  });
  return result.count;
}

// ---------------------------------------------------------------------------
// Amministrazione: iscritti
// ---------------------------------------------------------------------------

export async function subscriberStats(actor: Actor | null) {
  assertCan(actor, "newsletter:draft");
  const groups = await prisma.newsletterSubscriber.groupBy({ by: ["status"], _count: { _all: true } });
  const count = (s: string) => groups.find((g) => g.status === s)?._count._all ?? 0;
  return { confirmed: count("CONFIRMED"), pending: count("PENDING"), unsubscribed: count("UNSUBSCRIBED") };
}

export async function adminListSubscribers(
  actor: Actor | null,
  filter: { q?: string; status?: "PENDING" | "CONFIRMED" | "UNSUBSCRIBED"; page?: number } = {},
) {
  assertCan(actor, "newsletter:subscribers");
  const { page, pageSize, skip, take } = paginate(filter.page, 50);
  const where: Prisma.NewsletterSubscriberWhereInput = {
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.q ? { email: { contains: escapeLike(normalizeEmail(filter.q)) } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.newsletterSubscriber.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      select: {
        id: true,
        email: true,
        status: true,
        source: true,
        consentVersion: true,
        consentAt: true,
        confirmedAt: true,
        unsubscribedAt: true,
      },
    }),
    prisma.newsletterSubscriber.count({ where }),
  ]);
  return paginated(items, total, page, pageSize);
}

const csvCell = (value: string) => {
  // Neutralizza formule nei fogli di calcolo (CSV injection) e gestisce virgolette.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** Esportazione CSV degli iscritti confermati (solo Admin, registrata nel registro attività). */
export async function exportConfirmedSubscribersCsv(actor: Actor | null): Promise<string> {
  assertCan(actor, "newsletter:subscribers");
  const rows = await prisma.newsletterSubscriber.findMany({
    where: { status: "CONFIRMED" },
    orderBy: { confirmedAt: "asc" },
    select: { email: true, consentVersion: true, consentAt: true, confirmedAt: true, source: true },
  });
  await writeAudit(prisma, actor, "newsletter.export", "NewsletterSubscriber", null, { rows: rows.length });
  const header = ["email", "versione_informativa", "consenso_il", "confermato_il", "origine"].join(",");
  const lines = rows.map((r) =>
    [r.email, r.consentVersion, r.consentAt.toISOString(), r.confirmedAt?.toISOString() ?? "", r.source].map(csvCell).join(","),
  );
  return [header, ...lines].join("\r\n");
}

// ---------------------------------------------------------------------------
// Amministrazione: campagne
// ---------------------------------------------------------------------------

export async function adminListCampaigns(actor: Actor | null) {
  assertCan(actor, "newsletter:draft");
  return prisma.newsletterCampaign.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
}

export async function adminGetCampaign(actor: Actor | null, id: string) {
  assertCan(actor, "newsletter:draft");
  const campaign = await prisma.newsletterCampaign.findUnique({ where: { id } });
  if (!campaign) throw notFound("Campagna");
  const groups = await prisma.newsletterDelivery.groupBy({ by: ["state"], where: { campaignId: id }, _count: { _all: true } });
  const count = (s: string) => groups.find((g) => g.state === s)?._count._all ?? 0;
  return {
    campaign,
    metrics: {
      pending: count("PENDING") + count("SENDING"),
      sent: count("SENT"),
      failed: count("FAILED"),
      skipped: count("SKIPPED"),
    },
  };
}

export async function saveCampaignDraft(actor: Actor | null, id: string | null, input: { subject: string; body: string }) {
  assertCan(actor, "newsletter:draft");
  if (id) {
    const current = await prisma.newsletterCampaign.findUnique({ where: { id }, select: { subject: true, body: true } });
    if (!current) throw notFound("Campagna");
    // Se il testo cambia, la prova precedente non vale più: serve un nuovo invio di prova.
    const changed = current.subject !== input.subject || current.body !== input.body;
    const result = await prisma.newsletterCampaign.updateMany({
      where: { id, status: "DRAFT" },
      data: { ...input, ...(changed ? { testSentAt: null } : {}) },
    });
    if (result.count !== 1) throw new ServiceError("FORBIDDEN_STATE", "Si possono modificare solo le bozze non ancora inviate.");
    await writeAudit(prisma, actor, "campaign.update", "NewsletterCampaign", id);
    return { id };
  }
  const created = await prisma.newsletterCampaign.create({ data: { ...input, createdById: actor.id }, select: { id: true } });
  await writeAudit(prisma, actor, "campaign.create", "NewsletterCampaign", created.id);
  return created;
}

export async function deleteCampaignDraft(actor: Actor | null, id: string) {
  assertCan(actor, "newsletter:draft");
  const result = await prisma.newsletterCampaign.deleteMany({ where: { id, status: "DRAFT" } });
  if (result.count !== 1) throw new ServiceError("FORBIDDEN_STATE", "Si possono eliminare solo le bozze non inviate.");
  await writeAudit(prisma, actor, "campaign.delete", "NewsletterCampaign", id);
}

/** Invio di prova: sempre e solo all'indirizzo di chi lo richiede. */
export async function sendCampaignTest(actor: Actor | null, id: string) {
  assertCan(actor, "newsletter:draft");
  const campaign = await prisma.newsletterCampaign.findUnique({ where: { id } });
  if (!campaign) throw notFound("Campagna");
  await sendMail(
    await campaignEmail({
      to: actor.email,
      subject: campaign.subject,
      bodyMarkdown: campaign.body,
      unsubscribeUrl: absoluteUrl("/newsletter/disiscrizione"),
      isTest: true,
    }),
  );
  await prisma.newsletterCampaign.update({ where: { id }, data: { testSentAt: new Date() } });
  await writeAudit(prisma, actor, "campaign.test", "NewsletterCampaign", id);
}

export function isSendingEnabled() {
  return getEnv().NEWSLETTER_SENDING_ENABLED;
}

/**
 * Avvia l'invio agli iscritti confermati (solo Admin).
 * - bloccato se NEWSLETTER_SENDING_ENABLED non è true;
 * - richiede un invio di prova dopo l'ultima modifica del testo;
 * - richiede il numero di destinatari visto nella conferma (evita conferme "vecchie");
 * - passaggio DRAFT → SENDING condizionato: un doppio clic non duplica nulla;
 * - una riga di consegna per iscritto (vincolo unico campagna+iscritto).
 */
export async function startCampaignSend(actor: Actor | null, id: string, confirmedRecipients: number) {
  assertCan(actor, "newsletter:send");
  if (!isSendingEnabled()) {
    throw new ServiceError("NOT_AVAILABLE", "L'invio agli iscritti è disattivato in questo ambiente (NEWSLETTER_SENDING_ENABLED).");
  }
  const mailProblem = mailConfigurationProblem();
  if (mailProblem) throw new ServiceError("NOT_AVAILABLE", `Email non configurata: ${mailProblem}.`);
  return prisma.$transaction(async (tx) => {
    const campaign = await tx.newsletterCampaign.findUnique({ where: { id }, select: { status: true, testSentAt: true } });
    if (!campaign) throw notFound("Campagna");
    if (campaign.status !== "DRAFT") throw new ServiceError("FORBIDDEN_STATE", "La campagna è già stata inviata o è in invio.");
    if (!campaign.testSentAt) {
      throw new ServiceError("INVALID", "Prima dell'invio agli iscritti manda una prova a te stesso e controllala.");
    }
    const recipients = await tx.newsletterSubscriber.count({ where: { status: "CONFIRMED" } });
    if (recipients === 0) throw new ServiceError("INVALID", "Non ci sono iscritti confermati.");
    if (recipients !== confirmedRecipients) {
      throw new ServiceError("CONFLICT", `Il numero di iscritti è cambiato (ora ${recipients}). Controlla e conferma di nuovo.`);
    }
    const flipped = await tx.newsletterCampaign.updateMany({
      where: { id, status: "DRAFT", testSentAt: { not: null } },
      data: { status: "SENDING", sendStartedAt: new Date(), sentById: actor.id, recipientCount: recipients },
    });
    if (flipped.count !== 1) throw new ServiceError("FORBIDDEN_STATE", "La campagna è già stata inviata o è in invio.");
    await tx.$executeRaw`
      INSERT INTO "newsletter_deliveries" ("campaignId", "subscriberId", "state")
      SELECT ${id}::uuid, "id", 'PENDING'::"DeliveryState"
      FROM "newsletter_subscribers" WHERE "status" = 'CONFIRMED'
      ON CONFLICT ("campaignId", "subscriberId") DO NOTHING`;
    await writeAudit(tx, actor, "campaign.send.start", "NewsletterCampaign", id, { recipients });
    return { recipients };
  });
}

/**
 * Invia un lotto di email per le campagne in corso. Può essere chiamata più
 * volte in parallelo (pagina admin, cron): ogni riga è prenotata con
 * FOR UPDATE SKIP LOCKED e marcata SENDING prima dell'invio, fuori transazione.
 *
 * Garanzie:
 * - la prenotazione si rinnova subito prima di ogni messaggio, quindi una riga è
 *   considerata abbandonata (e ripresa) solo se nessuno la tocca per STALE_CLAIM_MS;
 * - un messaggio già consegnato al server di posta non torna mai PENDING;
 * - un errore su una consegna non interrompe il resto del lotto.
 */
export async function processSendingBatch(
  batchSize = 25,
  /** Se indicata, "remaining" conta solo le consegne di questa campagna (barra di avanzamento). */
  remainingFor?: string,
): Promise<{ processed: number; remaining: number }> {
  const staleBefore = new Date(Date.now() - STALE_CLAIM_MS);
  await prisma.$executeRaw`
    UPDATE "newsletter_deliveries"
    SET "state" = CASE WHEN "attempts" >= ${MAX_ATTEMPTS} THEN 'FAILED'::"DeliveryState" ELSE 'PENDING'::"DeliveryState" END,
        "lastError" = CASE WHEN "attempts" >= ${MAX_ATTEMPTS} THEN 'Invio interrotto più volte' ELSE "lastError" END,
        "claimedAt" = NULL, "updatedAt" = now()
    WHERE "state" = 'SENDING' AND "claimedAt" < ${staleBefore}`;

  const claimed = await prisma.$queryRaw<{ id: string; campaignId: string; subscriberId: string; attempts: number }[]>`
    UPDATE "newsletter_deliveries" d
    SET "state" = 'SENDING', "claimedAt" = now(), "attempts" = d."attempts" + 1, "updatedAt" = now()
    WHERE d."id" IN (
      SELECT x."id" FROM "newsletter_deliveries" x
      JOIN "newsletter_campaigns" c ON c."id" = x."campaignId"
      WHERE x."state" = 'PENDING' AND c."status" = 'SENDING'
      ORDER BY x."createdAt"
      LIMIT ${batchSize}
      FOR UPDATE OF x SKIP LOCKED
    )
    RETURNING d."id", d."campaignId", d."subscriberId", d."attempts"`;

  const campaigns = new Map<string, { subject: string; body: string }>();
  const campaignFor = async (campaignId: string) => {
    let campaign = campaigns.get(campaignId);
    if (!campaign) {
      campaign = await prisma.newsletterCampaign.findUniqueOrThrow({ where: { id: campaignId }, select: { subject: true, body: true } });
      campaigns.set(campaignId, campaign);
    }
    return campaign;
  };

  for (const delivery of claimed) {
    let messageId: string;
    try {
      // Rinnova la prenotazione; se nel frattempo un altro processo l'ha ripresa, la lascia a lui.
      const stillOurs = await prisma.newsletterDelivery.updateMany({
        where: { id: delivery.id, state: "SENDING" },
        data: { claimedAt: new Date() },
      });
      if (stillOurs.count !== 1) continue;
      const subscriber = await prisma.newsletterSubscriber.findUnique({
        where: { id: delivery.subscriberId },
        select: { email: true, status: true },
      });
      // Revoca avvenuta dopo l'avvio dell'invio: non si invia.
      if (!subscriber || subscriber.status !== "CONFIRMED") {
        await prisma.newsletterDelivery.update({ where: { id: delivery.id }, data: { state: "SKIPPED", claimedAt: null } });
        continue;
      }
      const campaign = await campaignFor(delivery.campaignId);
      const result = await sendMail(
        await campaignEmail({
          to: subscriber.email,
          subject: campaign.subject,
          bodyMarkdown: campaign.body,
          unsubscribeUrl: unsubscribeUrl(delivery.subscriberId),
          oneClickUrl: oneClickUnsubscribeUrl(delivery.subscriberId),
        }),
      );
      messageId = result.messageId;
    } catch (error) {
      await recordFailedAttempt(delivery, error);
      continue;
    }
    try {
      await prisma.newsletterDelivery.update({
        where: { id: delivery.id },
        data: { state: "SENT", providerRef: messageId, claimedAt: null, lastError: null },
      });
    } catch (error) {
      // Il messaggio è partito ma lo stato non è stato salvato: va segnalato, non ritentato qui.
      console.error(`[newsletter] consegna ${delivery.id} inviata ma non registrata come SENT`, error);
    }
  }

  // Campagne senza più consegne da fare → inviate.
  await prisma.$executeRaw`
    UPDATE "newsletter_campaigns" c SET "status" = 'SENT', "sentAt" = now(), "updatedAt" = now()
    WHERE c."status" = 'SENDING' AND NOT EXISTS (
      SELECT 1 FROM "newsletter_deliveries" d
      WHERE d."campaignId" = c."id" AND d."state" IN ('PENDING', 'SENDING'))`;

  const remaining = await prisma.newsletterDelivery.count({
    where: { state: { in: ["PENDING", "SENDING"] }, ...(remainingFor ? { campaignId: remainingFor } : {}) },
  });
  return { processed: claimed.length, remaining };
}

async function recordFailedAttempt(delivery: { id: string; attempts: number }, error: unknown) {
  const retry = delivery.attempts < MAX_ATTEMPTS;
  const message = error instanceof Error ? error.message : "Errore di invio";
  console.error(`[newsletter] consegna ${delivery.id}: tentativo ${delivery.attempts} non riuscito${retry ? ", verrà ritentata" : ""}`, message);
  try {
    await prisma.newsletterDelivery.update({
      where: { id: delivery.id },
      data: { state: retry ? "PENDING" : "FAILED", claimedAt: null, lastError: message.slice(0, 300) },
    });
  } catch (updateError) {
    // La riga resta SENDING e verrà ripresa allo scadere della prenotazione.
    console.error(`[newsletter] stato della consegna ${delivery.id} non aggiornato`, updateError);
  }
}
