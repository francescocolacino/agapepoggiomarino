"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formValues, type FormState } from "@/lib/form-state";
import { fieldErrors, pollInputSchema, proposalReviewSchema } from "@/lib/validation";
import { actionError } from "@/server/action-result";
import { requireActor } from "@/server/authz";
import { createPoll, deletePoll, setPollStatus, updatePoll } from "@/server/services/polls";
import { deleteProposal, reviewProposal } from "@/server/services/proposals";

/**
 * Azioni dell'area riservata per la partecipazione: sondaggi (Amministratore e
 * Redattore) e proposte dei cittadini (solo Amministratore). Permessi verificati
 * qui e di nuovo nei servizi.
 */

const id = (fd: FormData) => String(fd.get("id") ?? "");

function ok(message: string, extra: Partial<FormState> = {}): FormState {
  return { status: "success", message, ...extra };
}

// ---------------------------------------------------------------------------
// Sondaggi
// ---------------------------------------------------------------------------

export async function savePollAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("content:manage");
    const parsed = pollInputSchema.safeParse(values);
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    const pollId = id(fd);
    if (pollId) {
      await updatePoll(actor, pollId, parsed.data);
      revalidatePath("/partecipa");
      return ok("Modifiche salvate.", { values });
    }
    const created = await createPoll(actor, parsed.data);
    redirect(`/admin/sondaggi/${created.id}?esito=creato`);
  } catch (error) {
    return actionError(error, values);
  }
}

export async function setPollStatusAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    const to = z.enum(["APERTO", "CHIUSO"]).parse(fd.get("to"));
    await setPollStatus(actor, id(fd), to);
    revalidatePath("/", "layout");
    return ok(to === "APERTO" ? "Sondaggio aperto: è visibile nella pagina Partecipa." : "Sondaggio chiuso: ora si vedono solo i risultati.");
  } catch (error) {
    return actionError(error);
  }
}

export async function deletePollAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    await deletePoll(actor, id(fd));
    revalidatePath("/", "layout");
  } catch (error) {
    return actionError(error);
  }
  redirect("/admin/sondaggi?esito=eliminato");
}

// ---------------------------------------------------------------------------
// Proposte dei cittadini
// ---------------------------------------------------------------------------

export async function reviewProposalAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("proposals:manage");
    const parsed = proposalReviewSchema.safeParse(values);
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    await reviewProposal(actor, id(fd), parsed.data);
    return ok("Proposta aggiornata.", { values });
  } catch (error) {
    return actionError(error, values);
  }
}

export async function deleteProposalAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("proposals:manage");
    await deleteProposal(actor, id(fd));
  } catch (error) {
    return actionError(error);
  }
  redirect("/admin/proposte?esito=eliminata");
}
