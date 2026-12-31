"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { normalizeEmail } from "@/lib/text";
import { emailSchema, passwordSchema } from "@/lib/validation";
import { actionError } from "@/server/action-result";
import { getAuth } from "@/server/auth";
import { requireActor } from "@/server/authz";
import { consumeRateLimit, RULES } from "@/server/rate-limit";
import { absoluteUrl, clientIp } from "@/server/security";

/** Solo percorsi interni all'area admin: niente redirect verso siti esterni. */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "";
  return /^\/admin(?:\/[\w\-/?=&%.]*)?$/.test(next) && !next.startsWith("//") ? next : "/admin";
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));
  const values = { email, next };
  if (!email || !password) {
    return {
      status: "error",
      errors: { ...(email ? {} : { email: "Inserisci l'email." }), ...(password ? {} : { password: "Inserisci la password." }) },
      values,
    };
  }

  const requestHeaders = await headers();
  let needsCode = false;
  try {
    // Le chiamate dirette a auth.api non passano dal limitatore HTTP di Better Auth: limiti propri per IP, email+IP ed email.
    const ip = clientIp(requestHeaders);
    const [byIp, byEmailIp, byEmail] = await Promise.all([
      consumeRateLimit("login-ip", ip, RULES.loginIp),
      consumeRateLimit("login-email-ip", `${email}|${ip}`, RULES.loginEmailIp),
      consumeRateLimit("login-email", email, RULES.loginEmail),
    ]);
    if (!byIp.allowed || !byEmailIp.allowed || !byEmail.allowed) {
      return { status: "error", message: "Troppi tentativi di accesso. Attendi qualche minuto e riprova.", values };
    }
    const result = await getAuth().api.signInEmail({ body: { email, password }, headers: requestHeaders });
    // Password corretta ma verifica in due passaggi attiva: nessuna sessione finché non arriva il codice.
    needsCode = "twoFactorRedirect" in result && result.twoFactorRedirect === true;
  } catch (error) {
    if (isAPIError(error)) {
      // Messaggio unico: non rivela se l'account esiste o è disattivato.
      return { status: "error", message: "Email o password non corretti, oppure account non attivo.", values };
    }
    return actionError(error, values);
  }
  redirect(needsCode ? `/admin/login/verifica?next=${encodeURIComponent(next)}` : next);
}

/** Secondo passaggio dell'accesso: codice dell'app di autenticazione oppure codice di recupero. */
export async function verifyLoginCodeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const next = safeNext(formData.get("next"));
  const recovery = formData.get("method") === "recupero";
  const code = String(formData.get("code") ?? "").replace(/\s+/g, "");
  if (recovery ? !code : !/^\d{6}$/.test(code)) {
    return { status: "error", errors: { code: recovery ? "Inserisci un codice di recupero." : "Inserisci le 6 cifre mostrate dall'app." } };
  }
  let expired = false;
  try {
    const requestHeaders = await headers();
    const byIp = await consumeRateLimit("login-2fa-ip", clientIp(requestHeaders), RULES.twoFactorIp);
    if (!byIp.allowed) return { status: "error", message: "Troppi tentativi. Attendi qualche minuto e riprova." };
    const api = getAuth().api;
    if (recovery) await api.verifyBackupCode({ body: { code }, headers: requestHeaders });
    else await api.verifyTOTP({ body: { code }, headers: requestHeaders });
  } catch (error) {
    if (!isAPIError(error)) return actionError(error);
    switch (error.body?.code) {
      case "INVALID_CODE":
      case "INVALID_BACKUP_CODE":
        return { status: "error", errors: { code: recovery ? "Codice non valido o già usato." : "Codice non corretto: controlla l'app e riprova." } };
      case "ACCOUNT_TEMPORARILY_LOCKED":
        return { status: "error", message: "Troppi codici errati: per sicurezza l'accesso è sospeso per 15 minuti." };
      default:
        // Tempo scaduto, troppi tentativi o verifica azzerata nel frattempo: si riparte dalla password.
        expired = true;
    }
  }
  redirect(expired ? "/admin/login?verifica=scaduta" : next);
}

export async function logoutAction() {
  try {
    await getAuth().api.signOut({ headers: await headers() });
  } catch (error) {
    // Sessione già scaduta o revocata: l'uscita è comunque riuscita.
    if (!isAPIError(error)) throw error;
  }
  redirect("/admin/login?uscita=1");
}

const RESET_REQUEST_OK =
  "Se l'indirizzo corrisponde a un account attivo, riceverai a breve un'email con il link per impostare una nuova password (valido 12 ore).";

export async function requestPasswordResetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = emailSchema.safeParse(formData.get("email") ?? "");
  const values = { email: String(formData.get("email") ?? "") };
  if (!parsed.success) return { status: "error", errors: { email: parsed.error.issues[0].message }, values };
  try {
    const requestHeaders = await headers();
    const [byIp, byEmail] = await Promise.all([
      consumeRateLimit("reset-ip", clientIp(requestHeaders), RULES.passwordResetIp),
      consumeRateLimit("reset-email", parsed.data, RULES.passwordResetEmail),
    ]);
    if (!byIp.allowed) return { status: "error", message: "Troppe richieste. Riprova più tardi.", values };
    if (byEmail.allowed) {
      const email = parsed.data;
      const redirectTo = absoluteUrl("/admin/reimposta-password");
      // Dopo la risposta: il tempo di invio dell'email non deve rivelare se l'account esiste.
      after(async () => {
        try {
          await getAuth().api.requestPasswordReset({ body: { email, redirectTo } });
        } catch (error) {
          console.error("[auth] invio del link di reimpostazione non riuscito", error);
        }
      });
    }
  } catch (error) {
    if (!isAPIError(error)) return actionError(error, values);
  }
  return { status: "success", message: RESET_REQUEST_OK };
}

export async function resetPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success) return { status: "error", errors: { password: parsed.error.issues[0].message } };
  if (password !== confirm) return { status: "error", errors: { confirm: "Le due password non coincidono." } };
  if (!token) return { status: "error", message: "Link non valido: richiedi un nuovo link di reimpostazione." };
  try {
    await getAuth().api.resetPassword({ body: { newPassword: parsed.data, token } });
  } catch (error) {
    if (isAPIError(error)) {
      return { status: "error", message: "Il link non è valido o è scaduto. Richiedi un nuovo link di reimpostazione." };
    }
    return actionError(error);
  }
  redirect("/admin/login?password=aggiornata");
}

export async function changePasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const current = String(formData.get("currentPassword") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (!current) return { status: "error", errors: { currentPassword: "Inserisci la password attuale." } };
  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success) return { status: "error", errors: { password: parsed.error.issues[0].message } };
  if (password !== confirm) return { status: "error", errors: { confirm: "Le due password non coincidono." } };
  try {
    await requireActor();
    await getAuth().api.changePassword({
      body: { currentPassword: current, newPassword: parsed.data, revokeOtherSessions: true },
      headers: await headers(),
    });
  } catch (error) {
    if (isAPIError(error)) return { status: "error", errors: { currentPassword: "La password attuale non è corretta." } };
    return actionError(error);
  }
  return { status: "success", message: "Password aggiornata. Le altre sessioni aperte sono state chiuse." };
}
