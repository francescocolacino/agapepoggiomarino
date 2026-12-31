import { NextResponse, type NextRequest } from "next/server";
import { apiError, json, jsonError } from "@/server/http";
import { absoluteUrl } from "@/server/security";
import { unsubscribeWithToken } from "@/server/services/newsletter";

/**
 * Disiscrizione con un clic (RFC 8058): i client di posta inviano un POST all'URL
 * dell'intestazione List-Unsubscribe. Il token firmato (HMAC) è l'unica autorizzazione
 * necessaria, quindi qui non si richiede l'Origin del sito.
 */
export async function POST(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  try {
    const result = await unsubscribeWithToken(token);
    if (result === "invalid") return jsonError(400, "Link di disiscrizione non valido.");
    return json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}

/** Apertura nel browser: si mostra la pagina con il pulsante di conferma (nessuna modifica in GET). */
export function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const target = token ? `/newsletter/disiscrizione?token=${encodeURIComponent(token)}` : "/newsletter/disiscrizione";
  return NextResponse.redirect(absoluteUrl(target), 303);
}
