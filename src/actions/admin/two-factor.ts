"use server";

import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { renderSVG } from "uqr";
import type { TwoFactorState } from "@/lib/form-state";
import { actionError } from "@/server/action-result";
import { writeAudit } from "@/server/audit";
import { getAuth } from "@/server/auth";
import { requireActor } from "@/server/authz";
import { prisma } from "@/server/db";
import { enforceRateLimit, RULES } from "@/server/rate-limit";

/**
 * Verifica in due passaggi del proprio account. Un'unica azione con `intent`, così il
 * pannello mostra sempre e solo l'esito dell'ultima operazione:
 * - start:   password → QR code (la verifica non è ancora attiva);
 * - confirm: primo codice corretto → attiva e mostra i codici di recupero;
 * - codes:   password → nuovi codici di recupero (i precedenti non valgono più);
 * - disable: password → disattiva.
 */
export async function twoFactorAction(prev: TwoFactorState, formData: FormData): Promise<TwoFactorState> {
  const intent = String(formData.get("intent") ?? "");
  const setup = intent === "confirm" ? prev.setup : undefined;
  try {
    const actor = await requireActor();
    const requestHeaders = await headers();
    const api = getAuth().api;

    if (intent === "confirm") {
      const code = String(formData.get("code") ?? "").replace(/\s+/g, "");
      if (!/^\d{6}$/.test(code)) return { status: "error", errors: { code: "Inserisci le 6 cifre mostrate dall'app." }, setup };
      await enforceRateLimit("2fa-confirm", actor.id, RULES.twoFactorSettings);
      await api.verifyTOTP({ body: { code }, headers: requestHeaders });
      await writeAudit(prisma, actor, "user.mfa-enable", "User", actor.id);
      const { backupCodes } = await api.viewBackupCodes({ body: { userId: actor.id } });
      revalidatePath("/admin/account");
      return { status: "success", message: "Verifica in due passaggi attivata.", recoveryCodes: backupCodes };
    }

    const password = String(formData.get("mfaPassword") ?? "");
    if (!password) return { status: "error", errors: { mfaPassword: "Inserisci la tua password." } };
    await enforceRateLimit("2fa-settings", actor.id, RULES.twoFactorSettings);

    switch (intent) {
      case "start": {
        const result = await api.enableTwoFactor({ body: { password, method: "totp" }, headers: requestHeaders });
        if (result.method !== "totp") throw new Error("Metodo di verifica inatteso.");
        return {
          status: "idle",
          setup: {
            qr: `data:image/svg+xml,${encodeURIComponent(renderSVG(result.totpURI, { border: 2 }))}`,
            key: new URL(result.totpURI).searchParams.get("secret") ?? "",
          },
        };
      }
      case "codes": {
        const { backupCodes } = await api.generateBackupCodes({ body: { password }, headers: requestHeaders });
        await writeAudit(prisma, actor, "user.mfa-codes", "User", actor.id);
        revalidatePath("/admin/account");
        return { status: "success", message: "Nuovi codici di recupero creati: i precedenti non valgono più.", recoveryCodes: backupCodes };
      }
      case "disable": {
        await api.disableTwoFactor({ body: { password }, headers: requestHeaders });
        await writeAudit(prisma, actor, "user.mfa-disable", "User", actor.id);
        revalidatePath("/admin/account");
        return { status: "success", message: "Verifica in due passaggi disattivata." };
      }
      default:
        return { status: "error", message: "Operazione non riconosciuta." };
    }
  } catch (error) {
    if (!isAPIError(error)) return { ...actionError(error), setup };
    switch (error.body?.code) {
      case "INVALID_PASSWORD":
        return { status: "error", errors: { mfaPassword: "La password non è corretta." } };
      case "INVALID_CODE":
        return {
          status: "error",
          errors: { code: "Codice non corretto. Controlla che l'ora del telefono sia automatica e riprova." },
          setup,
        };
      default:
        // Stato cambiato altrove (es. già attivata in un'altra scheda): la pagina si aggiorna.
        revalidatePath("/admin/account");
        return { status: "error", message: "La verifica in due passaggi è cambiata nel frattempo. Ricarica la pagina e riprova." };
    }
  }
}
