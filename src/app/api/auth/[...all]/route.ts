import { getAuth } from "@/server/auth";

/**
 * Endpoint HTTP di Better Auth, ridotto al minimo indispensabile.
 *
 * Accesso, uscita, recupero e cambio password passano dalle server action
 * (`src/actions/admin/auth.ts`), che chiamano `getAuth().api` nello stesso
 * processo e applicano i propri limiti anti-abuso. Via HTTP resta esposto solo
 * il link contenuto nelle email di invito e recupero
 * (`GET /api/auth/reset-password/<token>?callbackURL=…`), che verifica il
 * token e reindirizza alla pagina per scegliere la password.
 * Tutto il resto risponde 404, così non esiste un secondo ingresso che aggiri
 * i limiti delle server action.
 */
const RESET_LINK = /^\/api\/auth\/reset-password\/[^/]+$/;

function notFound() {
  return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}

export function GET(request: Request) {
  const { pathname } = new URL(request.url);
  if (!RESET_LINK.test(pathname)) return notFound();
  return getAuth().handler(request);
}

export function POST() {
  return notFound();
}
