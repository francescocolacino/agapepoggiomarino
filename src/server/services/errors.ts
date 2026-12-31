import { ZodError } from "zod";

/** Errore di dominio con messaggio leggibile, mostrato così com'è nell'interfaccia. */
export class ServiceError extends Error {
  constructor(
    public readonly code:
      | "NOT_FOUND"
      | "INVALID"
      | "CONFLICT"
      | "FORBIDDEN_STATE"
      | "NOT_AVAILABLE"
      | "RATE_LIMITED",
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const notFound = (what = "Contenuto") => new ServiceError("NOT_FOUND", `${what} non trovato.`);

const PRISMA_ERRORS: Record<string, [ServiceError["code"], string]> = {
  // vincolo di unicità (es. slug o email già presenti, doppio invio simultaneo)
  P2002: ["CONFLICT", "Esiste già un elemento con questi dati."],
  // riferimento a un elemento inesistente o ancora collegato ad altri contenuti
  P2003: ["FORBIDDEN_STATE", "L'operazione non è possibile: l'elemento è collegato ad altri contenuti o non esiste più."],
  // identificativo in formato non valido
  P2023: ["NOT_FOUND", "Contenuto non trovato."],
  // riga sparita tra lettura e scrittura (eliminata da un'altra persona)
  P2025: ["NOT_FOUND", "Contenuto non trovato: forse è stato eliminato nel frattempo."],
};

/**
 * Converte gli errori "attesi" di Prisma e Zod in ServiceError, così l'interfaccia
 * mostra un messaggio comprensibile invece di un errore generico. Gli altri
 * errori sono restituiti invariati.
 */
export function toServiceError(error: unknown): unknown {
  if (error instanceof ServiceError) return error;
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    return new ServiceError("INVALID", issue ? `Dati non validi: ${issue.message}` : "Dati non validi.");
  }
  const code = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
  if (typeof code === "string" && code in PRISMA_ERRORS && (error as Error).name?.startsWith("PrismaClient")) {
    const [serviceCode, message] = PRISMA_ERRORS[code];
    return new ServiceError(serviceCode, message);
  }
  return error;
}
