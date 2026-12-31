import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { can, type Permission, type Role } from "@/lib/permissions";
import { getAuth } from "./auth";
import { prisma } from "./db";

/**
 * Autorizzazione lato server (RBAC). Ogni pagina admin, server action e route
 * handler riservato chiama una di queste funzioni: nascondere un pulsante
 * nell'interfaccia non basta mai.
 */

export type Actor = { id: string; name: string; email: string; role: Role };

export class AuthError extends Error {
  constructor(
    public readonly status: 401 | 403,
    message = status === 401 ? "Accesso richiesto." : "Non hai i permessi per questa operazione.",
  ) {
    super(message);
  }
}

/** Utente autenticato e attivo; ruolo e stato letti dal database a ogni richiesta. */
export async function actorFromHeaders(requestHeaders: Headers): Promise<Actor | null> {
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, role: true, state: true },
  });
  if (!user || user.state !== "ACTIVE") return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

export const getCurrentActor = cache(async (): Promise<Actor | null> => {
  // headers() conserva i cookie della richiesta originale. Se una server action ha appena sostituito
  // la sessione (cambio password, verifica in due passaggi), la pagina ridisegnata nella stessa
  // risposta deve usare il cookie nuovo, che si legge solo da cookies().
  const requestHeaders = new Headers(await headers());
  requestHeaders.set("cookie", (await cookies()).toString());
  return actorFromHeaders(requestHeaders);
});

export function assertCan(actor: Actor | null, permission?: Permission): asserts actor is Actor {
  if (!actor) throw new AuthError(401);
  if (permission && !can(actor.role, permission)) throw new AuthError(403);
}

/** Per server action e servizi: lancia AuthError se non autorizzato. */
export async function requireActor(permission?: Permission): Promise<Actor> {
  const actor = await getCurrentActor();
  assertCan(actor, permission);
  return actor;
}

/** Per le pagine admin: rimanda al login o alla dashboard con un avviso. */
export async function requirePageActor(permission?: Permission): Promise<Actor> {
  const actor = await getCurrentActor();
  if (!actor) {
    // Torna alla pagina richiesta dopo l'accesso (il valore è ricontrollato da loginAction).
    const requested = (await headers()).get("x-agape-path") ?? "";
    const next = /^\/admin\/[\w\-/?=&%.]*$/.test(requested) && !requested.startsWith("//") ? requested : "";
    redirect(next ? `/admin/login?next=${encodeURIComponent(next)}` : "/admin/login");
  }
  if (permission && !can(actor.role, permission)) redirect("/admin?avviso=permessi");
  return actor;
}
