import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { ProposalInput, ProposalStatus } from "@/lib/validation";
import { writeAudit } from "../audit";
import { assertCan, type Actor } from "../authz";
import { prisma } from "../db";
import { consumeRateLimit, RULES } from "../rate-limit";
import { ServiceError } from "./errors";
import { paginate, paginated } from "./media-ref";
import { getSiteSettings } from "./settings";

/**
 * «Proponi un'iniziativa»: idee inviate dai cittadini con il modulo pubblico.
 * - non vengono mai pubblicate automaticamente: le legge solo l'Amministratore;
 * - nome ed email sono facoltativi e servono solo per rispondere;
 * - il modulo è aperto solo se l'informativa privacy è pubblicata;
 * - ogni proposta si cancella 24 mesi dopo l'invio (purgeExpiredProposals).
 */

export const PROPOSAL_RETENTION_MONTHS = 24;

/** Le proposte si accettano solo con un'informativa privacy pubblicata, come la newsletter. */
export async function proposalsOpen(): Promise<boolean> {
  return (await getSiteSettings()).privacyPolicy.trim().length > 0;
}

export async function submitProposal(input: Omit<ProposalInput, "website">, ip: string): Promise<void> {
  const settings = await getSiteSettings();
  if (!settings.privacyPolicy.trim()) {
    throw new ServiceError("NOT_AVAILABLE", "Le proposte apriranno non appena sarà pubblicata l'informativa privacy.");
  }
  const limit = await consumeRateLimit("proposal-ip", ip, RULES.proposalIp);
  if (!limit.allowed) throw new ServiceError("RATE_LIMITED", "Hai inviato molte proposte in poco tempo. Riprova più tardi.");
  await prisma.proposal.create({
    data: {
      title: input.title,
      description: input.description,
      name: input.name,
      email: input.email,
      consentVersion: settings.consentVersion,
      consentAt: new Date(),
    },
  });
}

/** Cancella le proposte ricevute da oltre 24 mesi (conservazione dichiarata nell'informativa). */
export async function purgeExpiredProposals(now = new Date()): Promise<number> {
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - PROPOSAL_RETENTION_MONTHS);
  const result = await prisma.proposal.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return result.count;
}

// ---------------------------------------------------------------------------
// Amministrazione (solo ADMIN: le proposte possono contenere nome ed email)
// ---------------------------------------------------------------------------

export type ProposalRow = {
  id: string;
  title: string;
  status: ProposalStatus;
  hasContact: boolean;
  createdAt: Date;
};

export async function adminListProposals(
  actor: Actor | null,
  filter: { status?: ProposalStatus; page?: number } = {},
) {
  assertCan(actor, "proposals:manage");
  // La pulizia avviene anche qui: così la conservazione massima è rispettata pure senza cron.
  await purgeExpiredProposals();
  const { page, pageSize, skip, take } = paginate(filter.page, 30);
  const where: Prisma.ProposalWhereInput = filter.status ? { status: filter.status } : {};
  const [rows, total] = await Promise.all([
    prisma.proposal.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      select: { id: true, title: true, status: true, name: true, email: true, createdAt: true },
    }),
    prisma.proposal.count({ where }),
  ]);
  const items: ProposalRow[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status,
    hasContact: Boolean(r.email),
    createdAt: r.createdAt,
  }));
  return paginated(items, total, page, pageSize);
}

export async function adminGetProposal(actor: Actor | null, id: string) {
  assertCan(actor, "proposals:manage");
  const row = await prisma.proposal.findUnique({ where: { id } });
  if (!row) throw new ServiceError("NOT_FOUND", "Proposta non trovata.");
  return row;
}

export async function countNewProposals(actor: Actor | null): Promise<number> {
  assertCan(actor, "proposals:manage");
  return prisma.proposal.count({ where: { status: "NUOVA" } });
}

export async function reviewProposal(
  actor: Actor | null,
  id: string,
  input: { status: ProposalStatus; internalNote: string | null },
) {
  assertCan(actor, "proposals:manage");
  await prisma.$transaction(async (tx) => {
    const found = await tx.proposal.findUnique({ where: { id }, select: { status: true } });
    if (!found) throw new ServiceError("NOT_FOUND", "Proposta non trovata.");
    await tx.proposal.update({ where: { id }, data: { status: input.status, internalNote: input.internalNote } });
    // Nel registro solo lo stato: mai testo, nome o email della proposta.
    await writeAudit(tx, actor, "proposal.review", "Proposal", id, { from: found.status, to: input.status });
  });
}

export async function deleteProposal(actor: Actor | null, id: string) {
  assertCan(actor, "proposals:manage");
  await prisma.$transaction(async (tx) => {
    const found = await tx.proposal.count({ where: { id } });
    if (!found) throw new ServiceError("NOT_FOUND", "Proposta non trovata.");
    await tx.proposal.delete({ where: { id } });
    await writeAudit(tx, actor, "proposal.delete", "Proposal", id);
  });
}
