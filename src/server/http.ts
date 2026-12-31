import "server-only";
import { AuthError } from "./authz";
import { RateLimitError } from "./rate-limit";
import { ServiceError, toServiceError } from "./services/errors";

const NO_STORE = { "Cache-Control": "no-store" };

export function json(data: unknown, init: ResponseInit = {}) {
  return Response.json(data, { ...init, headers: { ...NO_STORE, ...init.headers } });
}

export function jsonError(status: number, message: string, extra: Record<string, unknown> = {}) {
  return json({ error: message, ...extra }, { status });
}

/**
 * File iCalendar. `download` = file da aprire con l'app calendario (singolo evento);
 * altrimenti feed in abbonamento. Breve cache pubblica, fuori dall'indice dei motori.
 */
export function calendarResponse(body: string, { filename, download }: { filename: string; download: boolean }) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename}"`,
      "Cache-Control": "public, max-age=300",
      "X-Robots-Tag": "noindex",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function plainError(status: number, message: string) {
  return new Response(message, { status, headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" } });
}

const SERVICE_STATUS: Record<ServiceError["code"], number> = {
  NOT_FOUND: 404,
  INVALID: 400,
  CONFLICT: 409,
  FORBIDDEN_STATE: 409,
  NOT_AVAILABLE: 503,
  RATE_LIMITED: 429,
};

/** Converte gli errori noti in risposte JSON; quelli imprevisti diventano 500 senza dettagli interni. */
export function apiError(caught: unknown): Response {
  const error = toServiceError(caught);
  if (error instanceof ServiceError) {
    const response = jsonError(SERVICE_STATUS[error.code], error.message, error.fields ? { fields: error.fields } : {});
    // Il limite per IP dell'iscrizione dura al massimo un'ora.
    if (error.code === "RATE_LIMITED") response.headers.set("Retry-After", "3600");
    return response;
  }
  if (error instanceof AuthError) return jsonError(error.status, error.message);
  if (error instanceof RateLimitError) {
    return json(
      { error: error.message },
      { status: 429, headers: { "Retry-After": String(error.retryAfterSeconds) } },
    );
  }
  console.error("[api] errore imprevisto", error);
  return jsonError(500, "Errore interno. Riprova più tardi.");
}

/** Corpo JSON della richiesta, con limite di dimensione. */
export async function readJson(request: Request, maxBytes = 16_384): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > maxBytes) throw new ServiceError("INVALID", "Richiesta troppo grande.");
  const text = await request.text();
  if (text.length > maxBytes) throw new ServiceError("INVALID", "Richiesta troppo grande.");
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new ServiceError("INVALID", "JSON non valido.");
  }
}
