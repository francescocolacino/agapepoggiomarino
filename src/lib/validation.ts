import { z } from "zod";
import { formatDateKey, isNonexistentRomeTime, isValidDateKey, isValidTime, type ScheduleKind } from "./dates";
import { isValidSlug } from "./text";

/** Stringa da form: spazi rimossi, vuota → undefined. */
const text = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? undefined : v.trim()) : v),
    z.string().max(max, `Massimo ${max} caratteri.`).optional(),
  );

const requiredText = (label: string, min: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim() : v),
    z
      .string({ error: `${label}: campo obbligatorio.` })
      .min(min, min <= 1 ? `${label}: campo obbligatorio.` : `${label}: almeno ${min} caratteri.`)
      .max(max, `${label}: massimo ${max} caratteri.`),
  );

const optionalUuid = z.preprocess(
  (v) => (v === "" || v === null ? undefined : v),
  z.uuid("Valore non valido.").optional(),
);

const optionalSlug = z.preprocess(
  (v) => (typeof v === "string" ? (v.trim() === "" ? undefined : v.trim().toLowerCase()) : v),
  z
    .string()
    .refine(isValidSlug, "Lo slug può contenere solo lettere minuscole, numeri e trattini (2–80 caratteri).")
    .optional(),
);

const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

export const SCHEDULE_KINDS = ["TIMED", "ALL_DAY", "TIME_TBD", "DATE_TBD"] as const satisfies readonly ScheduleKind[];

export const SCHEDULE_LABELS: Record<ScheduleKind, string> = {
  TIMED: "Data e orario",
  ALL_DAY: "Tutto il giorno (senza orario)",
  TIME_TBD: "Data confermata, orario da definire",
  DATE_TBD: "Data da definire",
};

export const eventInputSchema = z
  .object({
    title: requiredText("Titolo", 3, 140),
    slug: optionalSlug,
    summary: requiredText("Sommario", 1, 280),
    description: text(20_000),
    categoryId: optionalUuid,
    scheduleKind: z.enum(SCHEDULE_KINDS, { error: "Scegli come è definita la data." }),
    startDate: text(10),
    startTime: text(5),
    endDate: text(10),
    endTime: text(5),
    location: text(200),
    locationDetails: text(2_000),
    address: text(200),
    coverMediaId: optionalUuid,
    posterMediaId: optionalUuid,
    statusNote: text(500),
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (v.scheduleKind === "DATE_TBD") return;

    if (!v.startDate) return issue("startDate", "Data di inizio: campo obbligatorio.");
    if (!isValidDateKey(v.startDate)) return issue("startDate", "Data di inizio non valida.");
    if (v.endDate) {
      if (!isValidDateKey(v.endDate)) issue("endDate", "Data di fine non valida.");
      else if (v.endDate < v.startDate) issue("endDate", "La data di fine non può precedere quella di inizio.");
    }

    if (v.scheduleKind !== "TIMED") return;
    if (!v.startTime) return issue("startTime", "Orario di inizio: campo obbligatorio.");
    if (!isValidTime(v.startTime)) return issue("startTime", "Orario di inizio non valido (formato HH:MM).");
    if (isNonexistentRomeTime(v.startDate, v.startTime)) {
      issue(
        "startTime",
        `Le ${v.startTime} del ${formatDateKey(v.startDate, false)} non esistono: in quella notte si passa all'ora legale. Scegli un altro orario.`,
      );
    }
    if (v.endTime) {
      if (!isValidTime(v.endTime)) return issue("endTime", "Orario di fine non valido (formato HH:MM).");
      const endDay = v.endDate ?? v.startDate;
      if (isNonexistentRomeTime(endDay, v.endTime)) {
        issue("endTime", "Questo orario non esiste per il passaggio all'ora legale.");
      }
      if (endDay === v.startDate && v.endTime < v.startTime) {
        issue("endTime", "L'orario di fine non può precedere quello di inizio.");
      }
    }
  })
  .transform((v) => {
    // Normalizza in base al tipo di programmazione: niente valori incoerenti nel DB.
    const timed = v.scheduleKind === "TIMED";
    const dated = v.scheduleKind !== "DATE_TBD";
    return {
      ...v,
      description: v.description ?? "",
      startDate: dated ? (v.startDate ?? null) : null,
      endDate: dated && v.endDate && v.endDate !== v.startDate ? v.endDate : null,
      startTime: timed ? (v.startTime ?? null) : null,
      endTime: timed ? (v.endTime ?? null) : null,
      location: v.location ?? null,
      locationDetails: v.locationDetails ?? null,
      address: v.address ?? null,
      categoryId: v.categoryId ?? null,
      coverMediaId: v.coverMediaId ?? null,
      posterMediaId: v.posterMediaId ?? null,
      statusNote: v.statusNote ?? null,
    };
  });

export type EventInput = z.output<typeof eventInputSchema>;

export const albumInputSchema = z
  .object({
    title: requiredText("Titolo", 3, 140),
    slug: optionalSlug,
    description: text(5_000),
    categoryId: optionalUuid,
    eventId: optionalUuid,
    eventDate: text(10),
  })
  .superRefine((v, ctx) => {
    if (v.eventDate && !isValidDateKey(v.eventDate)) {
      ctx.addIssue({ code: "custom", path: ["eventDate"], message: "Data non valida." });
    }
  })
  .transform((v) => ({
    ...v,
    description: v.description ?? null,
    categoryId: v.categoryId ?? null,
    eventId: v.eventId ?? null,
    eventDate: v.eventDate ?? null,
  }));

export type AlbumInput = z.output<typeof albumInputSchema>;

export const storyInputSchema = z
  .object({
    kind: z.enum(["SEZIONE", "TAPPA"], { error: "Scegli il tipo di contenuto." }),
    title: requiredText("Titolo", 2, 140),
    body: requiredText("Testo", 1, 20_000),
    yearLabel: text(60),
    mediaId: optionalUuid,
  })
  .superRefine((v, ctx) => {
    if (v.kind === "TAPPA" && !v.yearLabel) {
      ctx.addIssue({ code: "custom", path: ["yearLabel"], message: "Indica l'etichetta della tappa (es. un anno o «Le origini»)." });
    }
  })
  .transform((v) => ({ ...v, yearLabel: v.yearLabel ?? null, mediaId: v.mediaId ?? null }));

export type StoryInput = z.output<typeof storyInputSchema>;

export const mediaMetaSchema = z.object({
  alt: requiredText("Testo alternativo", 3, 300),
  caption: text(500),
  rightsNote: text(300),
  rightsConfirmed: checkbox,
});

export const categoryInputSchema = z.object({
  name: requiredText("Nome", 2, 60),
});

const optionalUrl = z.preprocess(
  (v) => (typeof v === "string" ? (v.trim() === "" ? undefined : v.trim()) : v),
  z
    .url({ protocol: /^https$/, error: "Inserisci un indirizzo completo che inizi con https://" })
    .max(300)
    .optional(),
);

export const settingsInputSchema = z.object({
  displayName: requiredText("Nome visualizzato", 3, 120),
  tagline: text(200),
  heroTitle: requiredText("Titolo principale", 3, 80),
  heroText: requiredText("Testo introduttivo", 3, 300),
  instagramUrl: optionalUrl,
  facebookUrl: optionalUrl,
  youtubeUrl: optionalUrl,
  contactEmail: z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? undefined : v.trim()) : v),
    z.email("Indirizzo email non valido.").optional(),
  ),
  contactPhone: text(40),
  addressText: text(300),
  heroMediaId: optionalUuid,
  logoMediaId: optionalUuid,
});

export const legalInputSchema = z.object({
  privacyPolicy: text(60_000),
  cookiePolicy: text(60_000),
  consentVersion: requiredText("Versione dell'informativa", 3, 40),
});

export const campaignInputSchema = z.object({
  subject: requiredText("Oggetto", 3, 150),
  body: requiredText("Messaggio", 10, 50_000),
});

export const newsletterSubscribeSchema = z.object({
  email: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toLowerCase() : v),
    z.email("Inserisci un indirizzo email valido, ad esempio nome@esempio.it.").max(254),
  ),
  consent: z.preprocess(
    (v) => v === "on" || v === "true" || v === true,
    z.literal(true, { error: "Per iscriverti devi dichiarare di aver letto l'informativa privacy." }),
  ),
  source: z.enum(["home", "pagina-newsletter", "api"]).default("pagina-newsletter"),
  /** Campo esca per i bot: deve restare vuoto. */
  website: z.string().max(0).optional().or(z.literal("")),
});

export const emailSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toLowerCase() : v),
  z.email("Inserisci un indirizzo email valido.").max(254),
);

export const passwordSchema = z
  .string()
  .min(12, "La password deve avere almeno 12 caratteri.")
  .max(128, "La password può avere al massimo 128 caratteri.");

export const userInviteSchema = z.object({
  name: requiredText("Nome", 2, 80),
  email: emailSchema,
  role: z.enum(["ADMIN", "EDITOR"], { error: "Scegli un ruolo." }),
});

/** Errori di validazione raggruppati per campo, nel formato usato dai form. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
