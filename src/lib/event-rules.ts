/**
 * Regole sugli stati degli eventi (specifiche §3.1). Funzioni pure, condivise
 * da servizi, interfaccia admin e test.
 */

export const EVENT_STATUSES = ["BOZZA", "PUBBLICATO", "ANNULLATO", "RINVIATO", "ARCHIVIATO"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

/** Stati che compaiono nell'elenco eventi e nel calendario pubblici. */
export const LISTED_STATUSES = ["PUBBLICATO", "ANNULLATO", "RINVIATO"] as const satisfies readonly EventStatus[];

/** Stati raggiungibili tramite link diretto (gli archiviati restano consultabili). */
export const DETAIL_STATUSES = [
  "PUBBLICATO",
  "ANNULLATO",
  "RINVIATO",
  "ARCHIVIATO",
] as const satisfies readonly EventStatus[];

/** Stati mostrati tra i "Prossimi eventi" della homepage: gli annullati non sono appuntamenti. */
export const HOME_STATUSES = ["PUBBLICATO", "RINVIATO"] as const satisfies readonly EventStatus[];

export const STATUS_LABELS: Record<EventStatus, string> = {
  BOZZA: "Bozza",
  PUBBLICATO: "Pubblicato",
  ANNULLATO: "Annullato",
  RINVIATO: "Rinviato",
  ARCHIVIATO: "Archiviato",
};

/**
 * Transizioni consentite. Una bozza può soltanto essere pubblicata: annullare o
 * rinviare ha senso solo per un evento già annunciato, così una bozza non può
 * diventare pubblica passando per "Annullato" o "Rinviato".
 */
export const ALLOWED_TRANSITIONS: Record<EventStatus, readonly EventStatus[]> = {
  BOZZA: ["PUBBLICATO"],
  PUBBLICATO: ["BOZZA", "ANNULLATO", "RINVIATO", "ARCHIVIATO"],
  ANNULLATO: ["PUBBLICATO", "ARCHIVIATO", "BOZZA"],
  RINVIATO: ["PUBBLICATO", "ANNULLATO", "ARCHIVIATO", "BOZZA"],
  ARCHIVIATO: ["PUBBLICATO", "BOZZA"],
};

export function canTransition(from: EventStatus, to: EventStatus): boolean {
  return from === to || ALLOWED_TRANSITIONS[from].includes(to);
}

/** Etichetta dell'azione che porta allo stato indicato. */
export const TRANSITION_LABELS: Record<EventStatus, string> = {
  BOZZA: "Sospendi (torna bozza)",
  PUBBLICATO: "Pubblica",
  ANNULLATO: "Segna come annullato",
  RINVIATO: "Segna come rinviato",
  ARCHIVIATO: "Archivia",
};

export function isListed(status: EventStatus): boolean {
  return (LISTED_STATUSES as readonly EventStatus[]).includes(status);
}

export function isPubliclyReachable(status: EventStatus): boolean {
  return (DETAIL_STATUSES as readonly EventStatus[]).includes(status);
}

/** Si elimina definitivamente solo una bozza; un evento annunciato va archiviato. */
export function canDelete(status: EventStatus): boolean {
  return status === "BOZZA";
}

/** Lo slug è stabile: modificabile solo se l'evento non è mai stato pubblicato. */
export function isSlugEditable(publishedAt: Date | null): boolean {
  return publishedAt === null;
}
