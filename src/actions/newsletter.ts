"use server";

import { headers } from "next/headers";
import { formValues, type FormState } from "@/lib/form-state";
import { emailSchema, fieldErrors, newsletterSubscribeSchema } from "@/lib/validation";
import { actionError } from "@/server/action-result";
import { clientIp } from "@/server/security";
import {
  confirmSubscription,
  requestSubscription,
  requestUnsubscribeLink,
  unsubscribeWithToken,
} from "@/server/services/newsletter";

/** Messaggio identico in ogni caso (nuovo, già iscritto, in attesa): non rivela chi è iscritto. */
const SUBSCRIBE_OK =
  "Grazie! Se l'indirizzo è corretto riceverai a breve un'email con il link per confermare l'iscrizione. Il link vale 48 ore: se non lo trovi, controlla anche la posta indesiderata.";

const UNSUBSCRIBE_LINK_OK =
  "Se l'indirizzo risulta iscritto, riceverai a breve un'email con il link per annullare l'iscrizione.";

export async function subscribeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  // Il consenso spuntato resta spuntato se c'è da correggere l'email (è comunque una scelta appena fatta).
  const values = formValues(formData, ["website"]);
  const parsed = newsletterSubscribeSchema.safeParse({
    email: formData.get("email") ?? "",
    consent: formData.get("consent") ?? undefined,
    source: formData.get("source") === "home" ? "home" : "pagina-newsletter",
    website: formData.get("website") ?? "",
  });
  if (!parsed.success) {
    const errors = fieldErrors(parsed.error);
    // Campo esca compilato: quasi certamente un bot. Risposta neutra, nessuna registrazione.
    if (errors.website) return { status: "success", message: SUBSCRIBE_OK };
    return { status: "error", errors, values };
  }
  try {
    await requestSubscription({ email: parsed.data.email, source: parsed.data.source, ip: clientIp(await headers()) });
  } catch (error) {
    return actionError(error, values);
  }
  return { status: "success", message: SUBSCRIBE_OK };
}

/** La conferma avviene con un POST esplicito: l'anteprima dei link nelle app di posta non conferma da sola. */
export async function confirmAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  try {
    const result = await confirmSubscription(token);
    if (result === "confirmed") {
      return { status: "success", message: "Iscrizione confermata. Riceverai le prossime comunicazioni di Agape." };
    }
    return {
      status: "error",
      message: "Il link di conferma non è valido o è scaduto (vale 48 ore). Puoi ripetere l'iscrizione dalla pagina Newsletter.",
    };
  } catch (error) {
    return actionError(error);
  }
}

export async function unsubscribeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  try {
    const result = await unsubscribeWithToken(token);
    if (result === "unsubscribed") {
      return { status: "success", message: "Fatto: non riceverai più la newsletter. Puoi iscriverti di nuovo quando vuoi." };
    }
    return { status: "error", message: "Il link non è valido. Puoi chiedere un nuovo link inserendo il tuo indirizzo email qui sotto." };
  } catch (error) {
    return actionError(error);
  }
}

export async function requestUnsubscribeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["website"]);
  if (String(formData.get("website") ?? "") !== "") {
    return { status: "success", message: UNSUBSCRIBE_LINK_OK };
  }
  const parsed = emailSchema.safeParse(formData.get("email") ?? "");
  if (!parsed.success) {
    return { status: "error", errors: { email: parsed.error.issues[0].message }, values };
  }
  try {
    await requestUnsubscribeLink(parsed.data, clientIp(await headers()));
  } catch (error) {
    return actionError(error, values);
  }
  return { status: "success", message: UNSUBSCRIBE_LINK_OK };
}
