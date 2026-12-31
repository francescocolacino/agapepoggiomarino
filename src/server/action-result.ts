import "server-only";
import { unstable_rethrow } from "next/navigation";
import type { FormState } from "@/lib/form-state";
import { AuthError } from "./authz";
import { RateLimitError } from "./rate-limit";
import { ServiceError, toServiceError } from "./services/errors";

/**
 * Traduce un errore in stato del form. Gli errori di dominio hanno già un messaggio
 * leggibile; quelli imprevisti vengono registrati sul server e al visitatore arriva
 * un messaggio generico, senza dettagli interni. redirect()/notFound() proseguono.
 */
export function actionError(caught: unknown, values?: Record<string, string>): FormState {
  unstable_rethrow(caught);
  const error = toServiceError(caught);
  if (error instanceof ServiceError) {
    return { status: "error", message: error.message, errors: error.fields, values };
  }
  if (error instanceof RateLimitError) {
    const minutes = Math.max(1, Math.ceil(error.retryAfterSeconds / 60));
    return { status: "error", message: `Troppi tentativi. Riprova tra ${minutes} ${minutes === 1 ? "minuto" : "minuti"}.`, values };
  }
  if (error instanceof AuthError) {
    return {
      status: "error",
      message: error.status === 401 ? "La sessione è scaduta: accedi di nuovo." : "Non hai i permessi per questa operazione.",
      values,
    };
  }
  console.error("[azione] errore imprevisto", error);
  return { status: "error", message: "Si è verificato un errore imprevisto. Riprova tra qualche istante.", values };
}
