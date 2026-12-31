"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { confirmAction, requestUnsubscribeAction, subscribeAction, unsubscribeAction } from "@/actions/newsletter";
import { Checkbox, FormFeedback, Honeypot, SubmitButton, TextField } from "@/components/ui/forms";
import { initialFormState } from "@/lib/form-state";

export function SubscribeForm({ source, idPrefix = "nl" }: { source: "home" | "pagina-newsletter"; idPrefix?: string }) {
  const [state, formAction] = useActionState(subscribeAction, initialFormState);
  const emailId = `${idPrefix}-email`;
  const consentId = `${idPrefix}-consent`;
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
      <Checkbox
        id={consentId}
        name="consent"
        defaultChecked={state.values?.consent === "on"}
        error={state.errors?.consent}
        label={
          <>
            Ho letto l&apos;<Link href="/privacy">informativa privacy</Link> e voglio ricevere la newsletter di Agape.
            (obbligatorio)
          </>
        }
        hint="Ti chiederemo di confermare via email. Potrai annullare l'iscrizione in qualsiasi momento dal link presente in ogni messaggio."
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

export function ConfirmSubscriptionForm({ token }: { token: string }) {
  const [state, formAction] = useActionState(confirmAction, initialFormState);
  if (state.status === "success") {
    return (
      <Outcome message={state.message ?? "Iscrizione confermata."}>
        <p>
          <Link className="btn secondary" href="/eventi">
            Scopri i prossimi eventi
          </Link>
        </p>
      </Outcome>
    );
  }
  return (
    <form action={formAction} className="form">
      <FormFeedback state={state} />
      <input type="hidden" name="token" value={token} />
      <p>Premi il pulsante per completare l&apos;iscrizione alla newsletter.</p>
      <div className="form-actions">
        <SubmitButton pendingLabel="Conferma in corso…">Conferma l&apos;iscrizione</SubmitButton>
      </div>
    </form>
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
