/** Stato restituito dalle Server Action ai form (useActionState). */
export type FormState = {
  status: "idle" | "success" | "error";
  message?: string;
  /** Errori per campo: chiave = attributo name del campo. */
  errors?: Record<string, string>;
  /** Valori inviati, per ripopolare il form dopo un errore. */
  values?: Record<string, string>;
  /** Per azioni che creano qualcosa (es. id della bozza salvata). */
  id?: string;
};

export const initialFormState: FormState = { status: "idle" };

/** Valori testuali di un FormData (i file sono esclusi). */
export function formValues(formData: FormData, exclude: string[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !key.startsWith("$") && !exclude.includes(key)) out[key] = value;
  }
  return out;
}

/** Stato del pannello «Verifica in due passaggi». */
export type TwoFactorState = FormState & {
  /** Attivazione in corso: QR code (data URI) e chiave da digitare a mano. */
  setup?: { qr: string; key: string };
  /** Mostrati una sola volta, subito dopo la creazione. */
  recoveryCodes?: string[];
};
