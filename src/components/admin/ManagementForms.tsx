"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import {
  changeRoleAction,
  inviteUserAction,
  processBatchAction,
  saveCampaignAction,
  saveLegalAction,
  saveSettingsAction,
  startSendAction,
} from "@/actions/admin/management";
import { Checkbox, FormFeedback, SelectField, SubmitButton, TextArea, TextField } from "@/components/ui/forms";
import { initialFormState } from "@/lib/form-state";
import { MARKDOWN_HINT } from "./EventForm";
import { MediaPicker, type MediaOption } from "./MediaPicker";

// ---------------------------------------------------------------------------
// Newsletter
// ---------------------------------------------------------------------------

export function CampaignForm({ initial }: { initial: { id: string; subject: string; body: string } | null }) {
  const [state, formAction] = useActionState(saveCampaignAction, initialFormState);
  const e = state.errors ?? {};
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <input type="hidden" name="id" value={initial?.id ?? ""} />
      <TextField name="subject" label="Oggetto" required maxLength={150} defaultValue={state.values?.subject ?? initial?.subject ?? ""} error={e.subject} />
      <TextArea
        name="body"
        label="Messaggio"
        required
        className="input tall"
        maxLength={50000}
        defaultValue={state.values?.body ?? initial?.body ?? ""}
        error={e.body}
        hint={`${MARKDOWN_HINT} Il link per annullare l'iscrizione viene aggiunto automaticamente in fondo.`}
      />
      <div className="form-actions">
        <SubmitButton pendingLabel="Salvataggio…">{initial ? "Salva la bozza" : "Crea la bozza"}</SubmitButton>
      </div>
    </form>
  );
}

/** Conferma esplicita dell'invio reale, con il numero di destinatari che il server verifica di nuovo. */
export function SendCampaignForm({ id, recipients, subject }: { id: string; recipients: number; subject: string }) {
  const [state, formAction] = useActionState(startSendAction, initialFormState);
  const router = useRouter();
  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} fieldIds={{ confirm: "conferma-invio" }} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="recipients" value={recipients} />
      <div className="notice warning">
        <strong>Stai per inviare «{subject}» a {recipients} iscritti confermati.</strong>
        <p>L&apos;invio non si può annullare. Controlla prima l&apos;email di prova.</p>
      </div>
      <Checkbox
        id="conferma-invio"
        name="confirm"
        error={state.errors?.confirm}
        label={`Confermo l'invio a ${recipients} iscritti.`}
      />
      <div className="form-actions">
        <SubmitButton pendingLabel="Avvio dell'invio…">Invia la newsletter</SubmitButton>
      </div>
    </form>
  );
}

/**
 * Avanza l'invio a lotti mentre la pagina è aperta e mostra l'avanzamento.
 * Più cicli in parallelo (doppio montaggio in sviluppo, due schede aperte) sono
 * innocui: il server prenota ogni consegna una sola volta.
 */
export function SendProgress({
  campaignId,
  total,
  initialRemaining,
}: {
  campaignId: string;
  total: number;
  initialRemaining: number;
}) {
  const router = useRouter();
  const [remaining, setRemaining] = useState(initialRemaining);
  const [error, setError] = useState("");
  const [run, setRun] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pause = (ms: number) => new Promise<void>((resolve) => (timer = setTimeout(resolve, ms)));

    async function loop() {
      let networkFailures = 0;
      while (!cancelled) {
        let result: Awaited<ReturnType<typeof processBatchAction>>;
        try {
          result = await processBatchAction(campaignId);
        } catch {
          // Rete assente o server riavviato: qualche nuovo tentativo, poi si chiede di riprovare.
          if (cancelled) return;
          networkFailures += 1;
          if (networkFailures >= 3) {
            setError("Connessione con il server non riuscita. L'invio è in pausa: nessuna email andrà persa.");
            return;
          }
          await pause(5000);
          continue;
        }
        if (cancelled) return;
        networkFailures = 0;
        if (result.error) {
          setError(result.error);
          return;
        }
        setRemaining(result.remaining);
        if (result.remaining === 0) {
          router.refresh();
          return;
        }
        if (result.processed === 0) await pause(3000);
      }
    }

    void loop();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [router, campaignId, run]);

  const done = Math.max(0, total - remaining);
  return (
    <div className="stack">
      <label htmlFor="avanzamento-invio">Avanzamento dell&apos;invio</label>
      <progress id="avanzamento-invio" className="progress" max={Math.max(total, 1)} value={done} />
      <p role="status">
        {remaining === 0
          ? "Invio completato. Il riepilogo qui sotto indica eventuali email non consegnate."
          : `Elaborate ${done} di ${total}. Non chiudere questa pagina finché l'invio non è completato.`}
      </p>
      {error ? (
        <div className="notice error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="btn secondary"
            onClick={() => {
              setError("");
              setRun((n) => n + 1);
            }}
          >
            Riprendi l&apos;invio
          </button>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Impostazioni
// ---------------------------------------------------------------------------

export type SettingsFormData = {
  displayName: string;
  tagline: string;
  heroTitle: string;
  heroText: string;
  instagramUrl: string;
  facebookUrl: string;
  youtubeUrl: string;
  contactEmail: string;
  contactPhone: string;
  addressText: string;
  heroMediaId: string;
  /** Conservato così com'è: il sito usa il logo originale in /brand. */
  logoMediaId: string;
};

export function SettingsForm({ initial, media }: { initial: SettingsFormData; media: MediaOption[] }) {
  const [state, formAction] = useActionState(saveSettingsAction, initialFormState);
  const value = (name: keyof SettingsFormData) => state.values?.[name] ?? initial[name] ?? "";
  const e = state.errors ?? {};
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <input type="hidden" name="logoMediaId" value={initial.logoMediaId} />
      <div className="panel stack">
        <h2>Identità</h2>
        <TextField name="displayName" label="Nome visualizzato" required maxLength={120} defaultValue={value("displayName")} error={e.displayName} />
        <TextField name="tagline" label="Motto" maxLength={200} defaultValue={value("tagline")} error={e.tagline} />
      </div>
      <div className="panel stack">
        <h2>Homepage</h2>
        <TextField name="heroTitle" label="Titolo principale" required maxLength={80} defaultValue={value("heroTitle")} error={e.heroTitle} />
        <TextArea name="heroText" label="Testo introduttivo" required rows={3} maxLength={300} defaultValue={value("heroText")} error={e.heroText} />
        <MediaPicker
          name="heroMediaId"
          legend="Fotografia principale"
          options={media}
          value={value("heroMediaId")}
          error={e.heroMediaId}
          hint="Solo una foto autentica dell'associazione con diritti confermati. Senza foto viene mostrato il logo."
        />
      </div>
      <div className="panel stack">
        <h2>Social e contatti ufficiali</h2>
        <p className="hint">Compila solo con dati verificati: i campi vuoti non compaiono sul sito.</p>
        <TextField name="instagramUrl" type="url" label="Instagram" defaultValue={value("instagramUrl")} error={e.instagramUrl} hint="Indirizzo completo, es. https://www.instagram.com/…" />
        <TextField name="facebookUrl" type="url" label="Facebook" defaultValue={value("facebookUrl")} error={e.facebookUrl} />
        <TextField name="youtubeUrl" type="url" label="YouTube" defaultValue={value("youtubeUrl")} error={e.youtubeUrl} />
        <TextField name="contactEmail" type="email" label="Email pubblica" defaultValue={value("contactEmail")} error={e.contactEmail} />
        <TextField name="contactPhone" type="tel" label="Telefono pubblico" maxLength={40} defaultValue={value("contactPhone")} error={e.contactPhone} />
        <TextArea name="addressText" label="Sede o indirizzo" rows={2} maxLength={300} defaultValue={value("addressText")} error={e.addressText} />
      </div>
      <div className="form-actions">
        <SubmitButton pendingLabel="Salvataggio…">Salva le impostazioni</SubmitButton>
      </div>
    </form>
  );
}

export function LegalForm({ initial }: { initial: { privacyPolicy: string; cookiePolicy: string; consentVersion: string } }) {
  const [state, formAction] = useActionState(saveLegalAction, initialFormState);
  const e = state.errors ?? {};
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <div className="notice warning">
        <strong>Testi da far approvare all&apos;associazione.</strong>
        <p>
          Inserisci solo testi verificati (titolare del trattamento, finalità, contatti). Finché l&apos;informativa privacy è vuota
          le iscrizioni alla newsletter restano chiuse. Se modifichi l&apos;informativa, aggiorna anche la versione: ogni iscrizione
          registra la versione accettata.
        </p>
      </div>
      <TextField name="consentVersion" label="Versione dell'informativa" required maxLength={40} defaultValue={state.values?.consentVersion ?? initial.consentVersion} error={e.consentVersion} hint="Es. la data di approvazione: 2027-01." />
      <TextArea name="privacyPolicy" label="Informativa privacy" className="input tall" maxLength={60000} defaultValue={state.values?.privacyPolicy ?? initial.privacyPolicy} error={e.privacyPolicy} hint={MARKDOWN_HINT} />
      <TextArea name="cookiePolicy" label="Informativa cookie" className="input tall" maxLength={60000} defaultValue={state.values?.cookiePolicy ?? initial.cookiePolicy} error={e.cookiePolicy} />
      <div className="form-actions">
        <SubmitButton pendingLabel="Salvataggio…">Salva e pubblica i testi</SubmitButton>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Utenti
// ---------------------------------------------------------------------------

export function InviteUserForm() {
  const [state, formAction] = useActionState(inviteUserAction, initialFormState);
  const e = state.errors ?? {};
  const keep = state.status === "error";
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <div className="form-row three">
        <TextField name="name" label="Nome" required maxLength={80} autoComplete="off" defaultValue={keep ? state.values?.name ?? "" : ""} error={e.name} />
        <TextField name="email" type="email" label="Email" required autoComplete="off" defaultValue={keep ? state.values?.email ?? "" : ""} error={e.email} />
        <SelectField name="role" label="Ruolo" required defaultValue={keep ? state.values?.role ?? "EDITOR" : "EDITOR"} error={e.role}>
          <option value="EDITOR">Redattore – gestisce i contenuti e prepara le newsletter</option>
          <option value="ADMIN">Amministratore – anche utenti, impostazioni e invio newsletter</option>
        </SelectField>
      </div>
      <div className="form-actions">
        <SubmitButton pendingLabel="Invio dell'invito…">Invia l&apos;invito</SubmitButton>
      </div>
    </form>
  );
}

export function RoleForm({ id, role, name }: { id: string; role: "ADMIN" | "EDITOR"; name: string }) {
  const [state, formAction] = useActionState(changeRoleAction, initialFormState);
  return (
    <form action={formAction} className="row-actions">
      <input type="hidden" name="id" value={id} />
      <label className="visually-hidden" htmlFor={`ruolo-${id}`}>
        Ruolo di {name}
      </label>
      <select id={`ruolo-${id}`} name="role" className="input" defaultValue={role} style={{ width: "auto" }}>
        <option value="EDITOR">Redattore</option>
        <option value="ADMIN">Amministratore</option>
      </select>
      <SubmitButton className="btn subtle small">Cambia ruolo</SubmitButton>
      <FormFeedback state={state} />
    </form>
  );
}
