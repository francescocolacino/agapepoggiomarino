"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { formValues, type FormState } from "@/lib/form-state";
import {
  campaignInputSchema,
  fieldErrors,
  legalInputSchema,
  settingsInputSchema,
  userInviteSchema,
} from "@/lib/validation";
import { actionError } from "@/server/action-result";
import { requireActor } from "@/server/authz";
import {
  deleteCampaignDraft,
  isSendingEnabled,
  processSendingBatch,
  saveCampaignDraft,
  sendCampaignTest,
  startCampaignSend,
} from "@/server/services/newsletter";
import { updateLegalTexts, updateSettings } from "@/server/services/settings";
import { changeUserRole, inviteUser, resendSetupLink, resetUserTwoFactor, setUserState } from "@/server/services/users";

/**
 * Azioni riservate: newsletter, impostazioni, utenti. I permessi sono verificati
 * sul server: l'invio reale della newsletter è consentito solo agli Amministratori
 * e solo con NEWSLETTER_SENDING_ENABLED=true.
 */

const id = (fd: FormData, name = "id") => String(fd.get(name) ?? "");

// ---------------------------------------------------------------------------
// Newsletter
// ---------------------------------------------------------------------------

export async function saveCampaignAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("newsletter:draft");
    const parsed = campaignInputSchema.safeParse(values);
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    const campaignId = id(fd);
    if (campaignId) {
      await saveCampaignDraft(actor, campaignId, parsed.data);
      return { status: "success", message: "Bozza salvata.", values };
    }
    const created = await saveCampaignDraft(actor, null, parsed.data);
    redirect(`/admin/newsletter/${created.id}?esito=creata`);
  } catch (error) {
    return actionError(error, values);
  }
}

export async function deleteCampaignAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("newsletter:draft");
    await deleteCampaignDraft(actor, id(fd));
  } catch (error) {
    return actionError(error);
  }
  redirect("/admin/newsletter?esito=eliminata");
}

/** Prova: arriva solo all'indirizzo di chi la richiede (mai agli iscritti). */
export async function sendTestAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("newsletter:draft");
    await sendCampaignTest(actor, id(fd));
    return { status: "success", message: `Email di prova inviata a ${actor.email}.` };
  } catch (error) {
    return actionError(error);
  }
}

/** Invio reale: richiede il numero di destinatari mostrato nella conferma. */
export async function startSendAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("newsletter:send");
    const recipients = z.coerce.number().int().positive().parse(fd.get("recipients"));
    if (fd.get("confirm") !== "on") {
      return { status: "error", errors: { confirm: "Spunta la casella per confermare l'invio a tutti gli iscritti." } };
    }
    await startCampaignSend(actor, id(fd), recipients);
    revalidatePath("/admin/newsletter", "layout");
    return { status: "success", message: "Invio avviato. Tieni aperta questa pagina finché l'invio non è completato." };
  } catch (error) {
    return actionError(error);
  }
}

/** Avanza l'invio di un lotto (chiamata ripetutamente dalla pagina della campagna). */
/** Un lotto piccolo: ogni chiamata deve concludersi in pochi secondi anche con un server SMTP lento. */
const ADMIN_BATCH_SIZE = 10;

export async function processBatchAction(campaignId: string): Promise<{ remaining: number; processed: number; error?: string }> {
  try {
    await requireActor("newsletter:send");
    if (!isSendingEnabled()) return { remaining: 0, processed: 0, error: "Invio disattivato in questo ambiente." };
    const id = z.uuid().parse(campaignId);
    return await processSendingBatch(ADMIN_BATCH_SIZE, id);
  } catch (error) {
    const state = actionError(error);
    return { remaining: 0, processed: 0, error: state.message };
  }
}

// ---------------------------------------------------------------------------
// Impostazioni
// ---------------------------------------------------------------------------

export async function saveSettingsAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("settings:manage");
    const parsed = settingsInputSchema.safeParse(values);
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    await updateSettings(actor, parsed.data);
    revalidatePath("/", "layout");
    return { status: "success", message: "Impostazioni salvate.", values };
  } catch (error) {
    return actionError(error, values);
  }
}

export async function saveLegalAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("settings:manage");
    const parsed = legalInputSchema.safeParse(values);
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    await updateLegalTexts(actor, parsed.data);
    revalidatePath("/", "layout");
    return { status: "success", message: "Testi legali salvati e pubblicati.", values };
  } catch (error) {
    return actionError(error, values);
  }
}

// ---------------------------------------------------------------------------
// Utenti
// ---------------------------------------------------------------------------

const roleSchema = z.enum(["ADMIN", "EDITOR"]);

export async function inviteUserAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("users:manage");
    const parsed = userInviteSchema.safeParse(values);
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    const invited = await inviteUser(actor, parsed.data);
    revalidatePath("/admin/utenti");
    if (!invited.linkSent) {
      return {
        status: "error",
        message: `Utente ${parsed.data.email} creato, ma l'email con il link non è partita. Controlla la configurazione email e usa "Invia link per la password" nell'elenco.`,
      };
    }
    return { status: "success", message: `Invito inviato a ${parsed.data.email}: riceverà un link per impostare la password.` };
  } catch (error) {
    return actionError(error, values);
  }
}

export async function changeRoleAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("users:manage");
    await changeUserRole(actor, id(fd), roleSchema.parse(fd.get("role")));
    revalidatePath("/admin/utenti");
    return { status: "success", message: "Ruolo aggiornato. L'utente dovrà accedere di nuovo." };
  } catch (error) {
    return actionError(error);
  }
}

export async function setUserStateAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("users:manage");
    const state = z.enum(["ACTIVE", "DISABLED"]).parse(fd.get("state"));
    await setUserState(actor, id(fd), state);
    revalidatePath("/admin/utenti");
    return { status: "success", message: state === "ACTIVE" ? "Account riattivato." : "Account disattivato e sessioni chiuse." };
  } catch (error) {
    return actionError(error);
  }
}

export async function resetTwoFactorAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("users:manage");
    await resetUserTwoFactor(actor, id(fd));
    revalidatePath("/admin/utenti");
    return { status: "success", message: "Verifica in due passaggi azzerata e sessioni chiuse." };
  } catch (error) {
    return actionError(error);
  }
}

export async function resendSetupLinkAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("users:manage");
    await resendSetupLink(actor, id(fd));
    return { status: "success", message: "Nuovo link per la password inviato." };
  } catch (error) {
    return actionError(error);
  }
}
