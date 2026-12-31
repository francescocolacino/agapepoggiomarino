import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { addDaysToKey, todayRomeKey } from "@/lib/dates";
import { legalInputSchema, pollInputSchema, proposalInputSchema } from "@/lib/validation";
import { pollVoterHash } from "@/server/security";
import {
  adminGetPoll,
  castVote,
  countOpenPolls,
  createPoll,
  deletePoll,
  isPollOpen,
  listPublicPolls,
  setPollStatus,
  updatePoll,
} from "@/server/services/polls";
import {
  adminGetProposal,
  adminListProposals,
  countNewProposals,
  deleteProposal,
  proposalsOpen,
  purgeExpiredProposals,
  reviewProposal,
  submitProposal,
} from "@/server/services/proposals";
import { updateLegalTexts } from "@/server/services/settings";
import { makeActor } from "./helpers";

// Identificativi del browser come quelli del cookie (16 byte in base64url = 22 caratteri).
const VOTER_A = "AAAAAAAAAAAAAAAAAAAAAA";
const VOTER_B = "BBBBBBBBBBBBBBBBBBBBBB";

async function publishPrivacy(version = "v1.0") {
  const admin = await makeActor("ADMIN");
  await updateLegalTexts(admin, legalInputSchema.parse({ privacyPolicy: "Informativa privacy di prova", consentVersion: version }));
  return admin;
}

const proposal = (overrides: Record<string, unknown> = {}) => {
  const { title, description, name, email } = proposalInputSchema.parse({
    title: "Un torneo di calcetto",
    description: "Organizziamo un torneo di calcetto per i ragazzi del quartiere.",
    consent: "on",
    ...overrides,
  });
  return { title, description, name, email };
};

describe("proposte dei cittadini", () => {
  it("restano chiuse finché manca l'informativa privacy", async () => {
    expect(await proposalsOpen()).toBe(false);
    await expect(submitProposal(proposal(), "10.0.0.1")).rejects.toMatchObject({ code: "NOT_AVAILABLE" });
    expect(await prisma.proposal.count()).toBe(0);
  });

  it("registra la proposta con versione e data del consenso; nome ed email sono facoltativi", async () => {
    await publishPrivacy("v3.0");
    expect(await proposalsOpen()).toBe(true);
    await submitProposal(proposal(), "10.0.0.1");
    await submitProposal(proposal({ name: "Anna", email: "Anna@Example.test" }), "10.0.0.1");
    const rows = await prisma.proposal.findMany({ orderBy: { createdAt: "asc" } });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ status: "NUOVA", name: null, email: null, consentVersion: "v3.0" });
    expect(rows[1]).toMatchObject({ name: "Anna", email: "anna@example.test" });
  });

  it("richiede il consenso e testi di lunghezza adeguata", () => {
    expect(proposalInputSchema.safeParse({ title: "Un torneo", description: "Descrizione abbastanza lunga da passare." }).success).toBe(false);
    expect(proposalInputSchema.safeParse({ title: "Idea", description: "corta", consent: "on" }).success).toBe(false);
    expect(
      proposalInputSchema.safeParse({ title: "Un torneo", description: "Descrizione abbastanza lunga.", email: "non-valida", consent: "on" })
        .success,
    ).toBe(false);
  });

  it("limita gli invii dalla stessa connessione", async () => {
    await publishPrivacy();
    for (let i = 0; i < 5; i++) await submitProposal(proposal(), "9.9.9.9");
    await expect(submitProposal(proposal(), "9.9.9.9")).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(submitProposal(proposal(), "8.8.8.8")).resolves.toBeUndefined();
  });

  it("si cancellano da sole dopo 24 mesi, anche aprendo l'elenco admin", async () => {
    const admin = await publishPrivacy();
    await submitProposal(proposal({ title: "Proposta recente" }), "10.0.0.1");
    await submitProposal(proposal({ title: "Proposta vecchia" }), "10.0.0.2");
    const old = await prisma.proposal.findFirstOrThrow({ where: { title: "Proposta vecchia" } });
    const now = new Date();
    const past = new Date(now);
    past.setMonth(past.getMonth() - 25);
    await prisma.proposal.update({ where: { id: old.id }, data: { createdAt: past } });

    const list = await adminListProposals(admin);
    expect(list.items.map((p) => p.title)).toEqual(["Proposta recente"]);
    expect(await purgeExpiredProposals()).toBe(0);
    expect(await prisma.proposal.count()).toBe(1);
  });

  it("solo l'Admin le legge, le valuta e le elimina; nel registro non finiscono testo né contatti", async () => {
    const admin = await publishPrivacy();
    const editor = await makeActor("EDITOR");
    await submitProposal(proposal({ name: "Anna", email: "anna@example.test" }), "10.0.0.1");
    const { id } = await prisma.proposal.findFirstOrThrow();

    await expect(adminListProposals(editor)).rejects.toMatchObject({ status: 403 });
    await expect(adminGetProposal(editor, id)).rejects.toMatchObject({ status: 403 });
    await expect(countNewProposals(editor)).rejects.toMatchObject({ status: 403 });
    await expect(reviewProposal(editor, id, { status: "ACCOLTA", internalNote: null })).rejects.toMatchObject({ status: 403 });
    await expect(deleteProposal(editor, id)).rejects.toMatchObject({ status: 403 });

    expect(await countNewProposals(admin)).toBe(1);
    expect((await adminListProposals(admin)).items[0]).toMatchObject({ hasContact: true, status: "NUOVA" });
    await reviewProposal(admin, id, { status: "IN_VALUTAZIONE", internalNote: "Ne parliamo in riunione." });
    expect(await adminGetProposal(admin, id)).toMatchObject({ status: "IN_VALUTAZIONE", internalNote: "Ne parliamo in riunione." });
    expect(await countNewProposals(admin)).toBe(0);
    expect((await adminListProposals(admin, { status: "NUOVA" })).total).toBe(0);

    const entry = await prisma.auditLog.findFirstOrThrow({ where: { action: "proposal.review", entityId: id } });
    expect(entry.metadata).toEqual({ from: "NUOVA", to: "IN_VALUTAZIONE" });
    expect(JSON.stringify(entry.metadata)).not.toContain("anna");

    await deleteProposal(admin, id);
    await expect(adminGetProposal(admin, id)).rejects.toMatchObject({ code: "NOT_FOUND", message: "Proposta non trovata." });
  });
});

const pollInput = (overrides: Record<string, unknown> = {}) =>
  pollInputSchema.parse({
    question: "Quale attività organizziamo in primavera?",
    options: "Passeggiata ecologica\nTorneo di carte\n\nCena sociale",
    ...overrides,
  });

async function openPoll(overrides: Record<string, unknown> = {}) {
  const editor = await makeActor("EDITOR");
  const { id } = await createPoll(editor, pollInput(overrides));
  await setPollStatus(editor, id, "APERTO");
  const poll = await adminGetPoll(editor, id);
  return { editor, poll };
}

describe("sondaggi: preparazione", () => {
  it("le risposte sono una per riga, almeno 2, al massimo 10, tutte diverse", () => {
    expect(pollInputSchema.parse({ question: "Domanda di prova?", options: " Sì \r\nNo\n" }).options).toEqual(["Sì", "No"]);
    expect(pollInputSchema.safeParse({ question: "Domanda di prova?", options: "Solo una" }).success).toBe(false);
    expect(pollInputSchema.safeParse({ question: "Domanda di prova?", options: "Sì\nsì" }).success).toBe(false);
    const eleven = Array.from({ length: 11 }, (_, i) => `Risposta ${i + 1}`).join("\n");
    expect(pollInputSchema.safeParse({ question: "Domanda di prova?", options: eleven }).success).toBe(false);
    expect(pollInputSchema.safeParse({ question: "Domanda di prova?", options: "Sì\nNo", closesOn: "2027-02-30" }).success).toBe(false);
  });

  it("in bozza non è pubblico e si modifica liberamente; dopo l'apertura domanda e risposte restano fisse", async () => {
    const editor = await makeActor("EDITOR");
    const { id } = await createPoll(editor, pollInput());
    expect(await listPublicPolls(null)).toEqual({ open: [], closed: [] });
    expect(await countOpenPolls()).toBe(0);

    await updatePoll(editor, id, pollInput({ options: "Gita al mare\nCinema all'aperto" }));
    expect((await adminGetPoll(editor, id)).options.map((o) => o.label)).toEqual(["Gita al mare", "Cinema all'aperto"]);

    await setPollStatus(editor, id, "APERTO");
    expect(await countOpenPolls()).toBe(1);
    await expect(updatePoll(editor, id, pollInput({ options: "Gita al mare\nAltro" }))).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
    await expect(
      updatePoll(editor, id, pollInput({ question: "Domanda cambiata?", options: "Gita al mare\nCinema all'aperto" })),
    ).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
    await expect(
      updatePoll(editor, id, pollInput({ options: "Gita al mare\nCinema all'aperto", description: "Si vota fino a fine mese." })),
    ).resolves.toBeUndefined();
    expect((await adminGetPoll(editor, id)).description).toBe("Si vota fino a fine mese.");
  });

  it("non si apre con un ultimo giorno già passato; chiudere e riaprire conserva la data di apertura", async () => {
    const editor = await makeActor("EDITOR");
    const yesterday = addDaysToKey(todayRomeKey(), -1);
    const late = await createPoll(editor, pollInput({ closesOn: yesterday }));
    await expect(setPollStatus(editor, late.id, "APERTO")).rejects.toMatchObject({ code: "INVALID", fields: { closesOn: expect.any(String) } });

    const { id } = await createPoll(editor, pollInput());
    await expect(setPollStatus(editor, id, "CHIUSO")).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
    await setPollStatus(editor, id, "APERTO");
    const openedAt = (await adminGetPoll(editor, id)).openedAt;
    await setPollStatus(editor, id, "CHIUSO");
    expect((await adminGetPoll(editor, id)).closedAt).not.toBeNull();
    await setPollStatus(editor, id, "APERTO");
    const reopened = await adminGetPoll(editor, id);
    expect(reopened.openedAt?.getTime()).toBe(openedAt?.getTime());
    expect(reopened.closedAt).toBeNull();
  });

  it("isPollOpen considera lo stato e l'ultimo giorno incluso", () => {
    expect(isPollOpen("APERTO", null, "2027-01-10")).toBe(true);
    expect(isPollOpen("APERTO", "2027-01-10", "2027-01-10")).toBe(true);
    expect(isPollOpen("APERTO", "2027-01-09", "2027-01-10")).toBe(false);
    expect(isPollOpen("CHIUSO", null, "2027-01-10")).toBe(false);
    expect(isPollOpen("BOZZA", null, "2027-01-10")).toBe(false);
  });
});

describe("sondaggi: voto", () => {
  it("un voto per browser; i risultati si vedono solo dopo aver votato", async () => {
    const { poll } = await openPoll();
    const [first, second] = poll.options;

    const before = await listPublicPolls(VOTER_A);
    expect(before.open).toHaveLength(1);
    expect(before.open[0].results).toBeNull();
    expect(before.open[0].votedOptionId).toBeNull();
    expect(before.open[0].options[0]).not.toHaveProperty("votes");

    expect(await castVote(poll.id, first.id, VOTER_A, "10.0.0.1")).toBe("ok");
    expect(await castVote(poll.id, second.id, VOTER_A, "10.0.0.1")).toBe("already");
    expect(await castVote(poll.id, second.id, VOTER_B, "10.0.0.1")).toBe("ok");

    const mine = (await listPublicPolls(VOTER_A)).open[0];
    expect(mine.votedOptionId).toBe(first.id);
    expect(mine.results?.totalVotes).toBe(2);
    expect(mine.results?.options.map((o) => o.votes)).toEqual([1, 1, 0]);
    expect((await listPublicPolls(null)).open[0].results).toBeNull();

    // Nel database c'è solo l'impronta del browser, legata al singolo sondaggio.
    const votes = await prisma.pollVote.findMany({ where: { pollId: poll.id } });
    expect(votes.map((v) => v.voterHash)).toContain(pollVoterHash(poll.id, VOTER_A));
    expect(JSON.stringify(votes)).not.toContain(VOTER_A);
  });

  it("rifiuta risposte di un altro sondaggio, identificativi non validi e sondaggi in bozza", async () => {
    const { editor, poll } = await openPoll();
    const other = await openPoll({ question: "Un'altra domanda di prova?" });
    await expect(castVote(poll.id, other.poll.options[0].id, VOTER_A, "10.0.0.1")).rejects.toMatchObject({ code: "INVALID" });
    await expect(castVote(poll.id, "non-un-uuid", VOTER_A, "10.0.0.1")).rejects.toMatchObject({ code: "INVALID" });
    await expect(castVote(poll.id, poll.options[0].id, "troppo-corto", "10.0.0.1")).rejects.toMatchObject({ code: "INVALID" });

    const draft = await createPoll(editor, pollInput({ question: "Sondaggio ancora in bozza?" }));
    const draftView = await adminGetPoll(editor, draft.id);
    await expect(castVote(draft.id, draftView.options[0].id, VOTER_A, "10.0.0.1")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await prisma.pollVote.count()).toBe(0);
  });

  it("a sondaggio chiuso non si vota più e i risultati diventano pubblici", async () => {
    const { editor, poll } = await openPoll();
    await castVote(poll.id, poll.options[2].id, VOTER_A, "10.0.0.1");
    await setPollStatus(editor, poll.id, "CHIUSO");
    await expect(castVote(poll.id, poll.options[0].id, VOTER_B, "10.0.0.1")).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });

    const { open, closed } = await listPublicPolls(null);
    expect(open).toHaveLength(0);
    expect(closed[0].results?.options.map((o) => o.votes)).toEqual([0, 0, 1]);
  });

  it("oltre l'ultimo giorno il sondaggio aperto conta come chiuso", async () => {
    const { poll } = await openPoll();
    await prisma.poll.update({ where: { id: poll.id }, data: { closesOn: new Date("2020-01-31T00:00:00Z") } });
    await expect(castVote(poll.id, poll.options[0].id, VOTER_A, "10.0.0.1")).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
    expect(await countOpenPolls()).toBe(0);
    expect((await listPublicPolls(null)).closed).toHaveLength(1);
  });

  it("limita i voti allo stesso sondaggio dalla stessa connessione", async () => {
    const { poll } = await openPoll();
    for (let i = 0; i < 30; i++) {
      const voter = `voter${String(i).padStart(17, "0")}`;
      expect(await castVote(poll.id, poll.options[0].id, voter, "7.7.7.7")).toBe("ok");
    }
    await expect(castVote(poll.id, poll.options[0].id, VOTER_A, "7.7.7.7")).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(castVote(poll.id, poll.options[0].id, VOTER_A, "6.6.6.6")).resolves.toBe("ok");
  });

  it("eliminare il sondaggio elimina anche i voti e lo annota nel registro", async () => {
    const { editor, poll } = await openPoll();
    await castVote(poll.id, poll.options[0].id, VOTER_A, "10.0.0.1");
    await deletePoll(editor, poll.id);
    expect(await prisma.pollVote.count()).toBe(0);
    const entry = await prisma.auditLog.findFirstOrThrow({ where: { action: "poll.delete", entityId: poll.id } });
    expect(entry.metadata).toEqual({ votes: 1 });
  });
});
