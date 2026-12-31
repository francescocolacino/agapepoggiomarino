import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { dbDateToKey, keyToDbDate, todayRomeKey } from "@/lib/dates";
import type { PollInput } from "@/lib/validation";
import { writeAudit } from "../audit";
import { assertCan, type Actor } from "../authz";
import { prisma } from "../db";
import { consumeRateLimit, RULES } from "../rate-limit";
import { pollVoterHash } from "../security";
import { notFound, ServiceError } from "./errors";

/**
 * Sondaggi della comunità: indicativi, senza registrazione.
 * - un voto per browser: un cookie tecnico con un identificativo casuale, salvato in
 *   database solo come HMAC per sondaggio (voterHash, vincolo unico);
 * - un tetto di voti per connessione e giorno frena chi svuota i cookie e rivota;
 * - i risultati si vedono dopo aver votato o a sondaggio chiuso, così chi vota non è
 *   influenzato dai voti degli altri;
 * - domanda e risposte non cambiano dopo l'apertura: i voti si riferiscono a quelle.
 */

export type PollStatus = "BOZZA" | "APERTO" | "CHIUSO";

export type PollOptionView = { id: string; label: string; votes: number };

export type PollView = {
  id: string;
  question: string;
  description: string | null;
  status: PollStatus;
  /** Aperto e non ancora oltre l'ultimo giorno utile. */
  open: boolean;
  closesOn: string | null;
  openedAt: Date | null;
  closedAt: Date | null;
  options: PollOptionView[];
  totalVotes: number;
  updatedAt: Date;
};

export type PublicPoll = Omit<PollView, "options" | "totalVotes"> & {
  options: { id: string; label: string }[];
  /** Risposta scelta da questo browser, se ha già votato. */
  votedOptionId: string | null;
  /** Risultati: solo dopo il voto o a sondaggio chiuso. */
  results: { options: PollOptionView[]; totalVotes: number } | null;
};

const include = {
  options: { orderBy: { position: "asc" }, include: { _count: { select: { votes: true } } } },
} satisfies Prisma.PollInclude;
type Row = Prisma.PollGetPayload<{ include: typeof include }>;

export function isPollOpen(status: PollStatus, closesOn: string | null, today = todayRomeKey()): boolean {
  return status === "APERTO" && (!closesOn || closesOn >= today);
}

function toView(row: Row, today: string): PollView {
  const closesOn = row.closesOn ? dbDateToKey(row.closesOn) : null;
  const options = row.options.map((o) => ({ id: o.id, label: o.label, votes: o._count.votes }));
  return {
    id: row.id,
    question: row.question,
    description: row.description,
    status: row.status,
    open: isPollOpen(row.status, closesOn, today),
    closesOn,
    openedAt: row.openedAt,
    closedAt: row.closedAt,
    options,
    totalVotes: options.reduce((sum, o) => sum + o.votes, 0),
    updatedAt: row.updatedAt,
  };
}

/** Identificativo del browser nel cookie: 16 byte casuali in base64url. */
export const VOTER_ID_RE = /^[A-Za-z0-9_-]{22}$/;

// ---------------------------------------------------------------------------
// Lettura pubblica e voto
// ---------------------------------------------------------------------------

/** Sondaggi aperti e gli ultimi conclusi (mai le bozze), con lo stato del voto di questo browser. */
export async function listPublicPolls(voterId: string | null): Promise<{ open: PublicPoll[]; closed: PublicPoll[] }> {
  const today = todayRomeKey();
  const rows = await prisma.poll.findMany({
    where: { status: { in: ["APERTO", "CHIUSO"] } },
    include,
    orderBy: [{ openedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: 30,
  });
  const validVoter = voterId && VOTER_ID_RE.test(voterId) ? voterId : null;
  const hashes = validVoter ? rows.map((r) => pollVoterHash(r.id, validVoter)) : [];
  const votes = hashes.length
    ? await prisma.pollVote.findMany({ where: { voterHash: { in: hashes } }, select: { pollId: true, optionId: true } })
    : [];
  const votedBy = new Map(votes.map((v) => [v.pollId, v.optionId]));

  const polls = rows.map((row): PublicPoll => {
    const view = toView(row, today);
    const votedOptionId = votedBy.get(row.id) ?? null;
    const showResults = !view.open || votedOptionId !== null;
    return {
      ...view,
      options: view.options.map(({ id, label }) => ({ id, label })),
      votedOptionId,
      results: showResults ? { options: view.options, totalVotes: view.totalVotes } : null,
    };
  });
  return { open: polls.filter((p) => p.open), closed: polls.filter((p) => !p.open).slice(0, 10) };
}

export async function countOpenPolls(): Promise<number> {
  const today = keyToDbDate(todayRomeKey());
  return prisma.poll.count({ where: { status: "APERTO", OR: [{ closesOn: null }, { closesOn: { gte: today } }] } });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Registra un voto. "already" se questo browser ha già votato il sondaggio. */
export async function castVote(pollId: string, optionId: string, voterId: string, ip: string): Promise<"ok" | "already"> {
  if (!VOTER_ID_RE.test(voterId)) throw new ServiceError("INVALID", "Impossibile registrare il voto: ricarica la pagina e riprova.");
  if (!UUID_RE.test(pollId)) throw notFound("Sondaggio");
  if (!UUID_RE.test(optionId)) throw new ServiceError("INVALID", "Scegli una delle risposte.", { optionId: "Scegli una delle risposte." });
  const poll = await prisma.poll.findUnique({
    where: { id: pollId },
    select: { status: true, closesOn: true, options: { where: { id: optionId }, select: { id: true } } },
  });
  if (!poll || poll.status === "BOZZA") throw notFound("Sondaggio");
  if (!isPollOpen(poll.status, poll.closesOn ? dbDateToKey(poll.closesOn) : null)) {
    throw new ServiceError("FORBIDDEN_STATE", "Il sondaggio è chiuso: non si può più votare.");
  }
  // La risposta deve appartenere proprio a questo sondaggio.
  if (poll.options.length !== 1) throw new ServiceError("INVALID", "Scegli una delle risposte.", { optionId: "Scegli una delle risposte." });

  const voterHash = pollVoterHash(pollId, voterId);
  if (await prisma.pollVote.count({ where: { pollId, voterHash } })) return "already";
  const limit = await consumeRateLimit("poll-vote-ip", `${pollId}:${ip}`, RULES.pollVoteIp);
  if (!limit.allowed) {
    throw new ServiceError("RATE_LIMITED", "Da questa connessione sono già arrivati molti voti per questo sondaggio. Riprova domani.");
  }
  try {
    await prisma.pollVote.create({ data: { pollId, optionId, voterHash } });
    return "ok";
  } catch (error) {
    // Doppio clic o due schede aperte: il vincolo unico tiene un solo voto.
    if (typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002") return "already";
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Amministrazione
// ---------------------------------------------------------------------------

export async function adminListPolls(actor: Actor | null): Promise<PollView[]> {
  assertCan(actor, "content:manage");
  const today = todayRomeKey();
  const rows = await prisma.poll.findMany({ include, orderBy: [{ updatedAt: "desc" }], take: 200 });
  return rows.map((row) => toView(row, today));
}

export async function adminGetPoll(actor: Actor | null, id: string): Promise<PollView> {
  assertCan(actor, "content:manage");
  const row = await prisma.poll.findUnique({ where: { id }, include });
  if (!row) throw notFound("Sondaggio");
  return toView(row, todayRomeKey());
}

export async function createPoll(actor: Actor | null, input: PollInput) {
  assertCan(actor, "content:manage");
  return prisma.$transaction(async (tx) => {
    const created = await tx.poll.create({
      data: {
        question: input.question,
        description: input.description,
        closesOn: input.closesOn ? keyToDbDate(input.closesOn) : null,
        createdById: actor.id,
        options: { create: input.options.map((label, position) => ({ label, position })) },
      },
      select: { id: true },
    });
    await writeAudit(tx, actor, "poll.create", "Poll", created.id, { options: input.options.length });
    return created;
  });
}

export async function updatePoll(actor: Actor | null, id: string, input: PollInput) {
  assertCan(actor, "content:manage");
  await prisma.$transaction(async (tx) => {
    const current = await tx.poll.findUnique({
      where: { id },
      select: { status: true, question: true, options: { orderBy: { position: "asc" }, select: { label: true } } },
    });
    if (!current) throw notFound("Sondaggio");
    const closesOn = input.closesOn ? keyToDbDate(input.closesOn) : null;
    if (current.status === "BOZZA") {
      await tx.pollOption.deleteMany({ where: { pollId: id } });
      await tx.poll.update({
        where: { id },
        data: {
          question: input.question,
          description: input.description,
          closesOn,
          options: { create: input.options.map((label, position) => ({ label, position })) },
        },
      });
    } else {
      const sameOptions =
        current.options.length === input.options.length && current.options.every((o, i) => o.label === input.options[i]);
      if (current.question !== input.question || !sameOptions) {
        throw new ServiceError(
          "FORBIDDEN_STATE",
          "Domanda e risposte non si possono cambiare dopo l'apertura: i voti già dati si riferiscono a quelle.",
        );
      }
      await tx.poll.update({ where: { id }, data: { description: input.description, closesOn } });
    }
    await writeAudit(tx, actor, "poll.update", "Poll", id);
  });
}

/** BOZZA → APERTO, APERTO → CHIUSO, CHIUSO → APERTO (riapertura). */
export async function setPollStatus(actor: Actor | null, id: string, to: "APERTO" | "CHIUSO") {
  assertCan(actor, "content:manage");
  await prisma.$transaction(async (tx) => {
    const poll = await tx.poll.findUnique({ where: { id }, select: { status: true, closesOn: true, openedAt: true } });
    if (!poll) throw notFound("Sondaggio");
    if (to === "APERTO") {
      if (poll.status === "APERTO") return;
      if (poll.closesOn && dbDateToKey(poll.closesOn) < todayRomeKey()) {
        throw new ServiceError("INVALID", "L'ultimo giorno per votare è già passato: cambialo prima di aprire il sondaggio.", {
          closesOn: "Scegli una data da oggi in poi oppure lascia vuoto.",
        });
      }
      await tx.poll.update({ where: { id }, data: { status: "APERTO", openedAt: poll.openedAt ?? new Date(), closedAt: null } });
    } else {
      if (poll.status !== "APERTO") throw new ServiceError("FORBIDDEN_STATE", "Si possono chiudere solo i sondaggi aperti.");
      await tx.poll.update({ where: { id }, data: { status: "CHIUSO", closedAt: new Date() } });
    }
    await writeAudit(tx, actor, to === "APERTO" ? "poll.open" : "poll.close", "Poll", id);
  });
}

export async function deletePoll(actor: Actor | null, id: string) {
  assertCan(actor, "content:manage");
  await prisma.$transaction(async (tx) => {
    const found = await tx.poll.count({ where: { id } });
    if (!found) throw notFound("Sondaggio");
    const votes = await tx.pollVote.count({ where: { pollId: id } });
    await tx.poll.delete({ where: { id } });
    await writeAudit(tx, actor, "poll.delete", "Poll", id, { votes });
  });
}
