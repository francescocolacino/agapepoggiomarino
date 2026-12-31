"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { requestUnsubscribeAction, subscribeAction, unsubscribeAction } from "@/actions/newsletter";
import { Checkbox, FormFeedback, Honeypot, SubmitButton, TextField } from "@/components/ui/forms";
import { initialFormState } from "@/lib/form-state";

/**
 * Iscrizione con consenso esplicito: la casella non è preselezionata e, subito sopra,
 * l'informativa completa (privacy e cookie) si apre con un clic. Nessuna email di
 * conferma: l'iscrizione è attiva appena inviato il modulo.
 */
export function SubscribeForm({
  source,
  idPrefix = "nl",
  policy,
}: {
  source: "home" | "pagina-newsletter";
  idPrefix?: string;
  /** Testo dell'informativa (componente server NewsletterPolicy). */
  policy?: ReactNode;
}) {
  const [state, formAction] = useActionState(subscribeAction, initialFormState);
  const emailId = `${idPrefix}-email`;
  const consentId = `${idPrefix}-consent`;
  if (state.status === "success") return <Outcome message={state.message ?? "Iscrizione registrata."} />;
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} fieldIds={{ email: emailId, consent: consentId }} />
      <input type="hidden" name="source" value={source} />
      <Honeypot />
      <TextField
        id={emailId}
        name="email"
        type="email"
        label="Indirizzo email"
        required
        autoComplete="email"
        inputMode="email"
        maxLength={254}
        defaultValue={state.values?.email ?? ""}
        error={state.errors?.email}
      />
      {policy ? (
        <details className="policy-details">
          <summary>Leggi come trattiamo i tuoi dati (privacy e cookie)</summary>
          <div className="policy-text" tabIndex={0} role="region" aria-label="Informativa privacy e cookie">
            {policy}
          </div>
        </details>
      ) : null}
      <Checkbox
        id={consentId}
        name="consent"
        defaultChecked={state.values?.consent === "on"}
        error={state.errors?.consent}
        label={
          <>
            Ho letto e accetto l&apos;<Link href="/privacy">informativa privacy e cookie</Link> e acconsento al trattamento del
            mio indirizzo email per ricevere la newsletter di Agape. (obbligatorio)
          </>
        }
        hint="Usiamo l'indirizzo solo per la newsletter dell'associazione. In fondo a ogni email trovi il link «Disiscriviti dalla newsletter»."
      />
      <div className="form-actions">
        <SubmitButton pendingLabel="Invio in corso…">Iscriviti</SubmitButton>
      </div>
    </form>
  );
}

/**
 * Messaggio finale che sostituisce un modulo: riceve il focus, così chi usa uno screen
 * reader lo sente subito e il focus non resta sul pulsante appena rimosso.
 */
function Outcome({ message, children }: { message: string; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="stack">
      <div ref={ref} tabIndex={-1} className="notice success">
        <p>{message}</p>
      </div>
      {children}
    </div>
  );
}

export function UnsubscribeForm({ token }: { token: string }) {
  const [state, formAction] = useActionState(unsubscribeAction, initialFormState);
  if (state.status === "success") return <Outcome message={state.message ?? "Iscrizione annullata."} />;
  return (
    <form action={formAction} className="form">
      <FormFeedback state={state} />
      <input type="hidden" name="token" value={token} />
      <p>Premi il pulsante per non ricevere più la newsletter.</p>
      <div className="form-actions">
        <SubmitButton pendingLabel="Operazione in corso…">Annulla l&apos;iscrizione</SubmitButton>
      </div>
    </form>
  );
}

export function UnsubscribeRequestForm() {
  const [state, formAction] = useActionState(requestUnsubscribeAction, initialFormState);
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} fieldIds={{ email: "unsub-email" }} />
      <Honeypot />
      <TextField
        id="unsub-email"
        name="email"
        type="email"
        label="Indirizzo email iscritto"
        required
        autoComplete="email"
        maxLength={254}
        defaultValue={state.values?.email ?? ""}
        error={state.errors?.email}
        hint="Ti invieremo un link per annullare l'iscrizione."
      />
      <div className="form-actions">
        <SubmitButton className="btn secondary">Invia il link</SubmitButton>
      </div>
    </form>
  );
}
