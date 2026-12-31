"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { formValues, type FormState } from "@/lib/form-state";
import { fieldErrors, proposalInputSchema } from "@/lib/validation";
import { actionError } from "@/server/action-result";
import { getEnv } from "@/server/env";
import { clientIp, randomToken } from "@/server/security";
import { castVote, VOTER_ID_RE } from "@/server/services/polls";
import { submitProposal } from "@/server/services/proposals";

const PROPOSAL_OK = "Grazie! La tua proposta è arrivata all'associazione: la leggeremo con attenzione.";

export async function submitProposalAction(_prev: FormState, formData: FormData): Promise<FormState> {
  // Il consenso spuntato resta spuntato se c'è da correggere un campo.
  const values = formValues(formData, ["website"]);
  const parsed = proposalInputSchema.safeParse({
    title: formData.get("title") ?? "",
    description: formData.get("description") ?? "",
    name: formData.get("name") ?? "",
    email: formData.get("email") ?? "",
    consent: formData.get("consent") ?? undefined,
    website: formData.get("website") ?? "",
  });
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    // Campo esca compilato: quasi certamente un bot. Risposta neutra, nessuna registrazione.
    if (errors.website) return { status: "success", message: PROPOSAL_OK };
    return { status: "error", errors, values };
  }
  try {
    const { title, description, name, email } = parsed.data;
    await submitProposal({ title, description, name, email }, clientIp(await headers()));
  } catch (error) {
    return actionError(error, values);
  }
  return { status: "success", message: PROPOSAL_OK };
}

/**
 * Cookie tecnico dei sondaggi: un identificativo casuale, creato solo al primo voto,
 * che serve unicamente a non far votare due volte lo stesso browser. Inviato solo
 * alle pagine /partecipa, non leggibile da JavaScript, nessuna profilazione.
 */
const VOTER_COOKIE = "agape_votante";
const VOTER_COOKIE_MAX_AGE = 365 * 24 * 60 * 60;

export async function votePollAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const pollId = String(formData.get("pollId") ?? "");
  const optionId = String(formData.get("optionId") ?? "");
  if (!optionId) return { status: "error", errors: { optionId: "Scegli una delle risposte." } };
  const jar = await cookies();
  const existing = jar.get(VOTER_COOKIE)?.value;
  const voterId = existing && VOTER_ID_RE.test(existing) ? existing : randomToken(16);
  let result: "ok" | "already";
  try {
    result = await castVote(pollId, optionId, voterId, clientIp(await headers()));
  } catch (error) {
    return actionError(error);
  }
  jar.set(VOTER_COOKIE, voterId, {
    httpOnly: true,
    sameSite: "lax",
    secure: getEnv().PUBLIC_URL.startsWith("https://"),
    path: "/partecipa",
    maxAge: VOTER_COOKIE_MAX_AGE,
  });
  revalidatePath("/partecipa");
  return {
    status: "success",
    message: result === "ok" ? "Grazie, il tuo voto è stato registrato." : "Avevi già votato questo sondaggio: resta valido il primo voto.",
  };
}
