import "server-only";
import { notFound } from "next/navigation";
import { ServiceError } from "./services/errors";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Carica un contenuto per id nelle pagine admin: id non validi o inesistenti
 * mostrano la pagina 404 invece di un errore del database.
 */
export async function loadById<T>(id: string, loader: (id: string) => Promise<T>): Promise<T> {
  if (!UUID_RE.test(id)) notFound();
  try {
    return await loader(id);
  } catch (error) {
    if (error instanceof ServiceError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}
