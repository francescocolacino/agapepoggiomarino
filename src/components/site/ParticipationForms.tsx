"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { submitProposalAction, votePollAction } from "@/actions/participation";
import { Checkbox, FormFeedback, Honeypot, SubmitButton, TextArea, TextField } from "@/components/ui/forms";
import { initialFormState } from "@/lib/form-state";

/** Messaggio finale che sostituisce un modulo e riceve il focus (lo legge subito lo screen reader). */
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

// ---------------------------------------------------------------------------
// Proponi un'iniziativa
// ---------------------------------------------------------------------------

export function ProposalForm({ policy }: { policy?: ReactNode }) {
  const [state, formAction] = useActionState(submitProposalAction, initialFormState);
  if (state.status === "success") return <Outcome message={state.message ?? "Proposta inviata."} />;
  const e = state.errors ?? {};
  const v = (name: string) => state.values?.[name] ?? "";
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback
        state={state}
        fieldIds={{ title: "prop-title", description: "prop-description", name: "prop-name", email: "prop-email", consent: "prop-consent" }}
      />
      <Honeypot />
      <TextField
        id="prop-title"
        name="title"
        label="La tua idea in poche parole"
        required
        maxLength={120}
        defaultValue={v("title")}
        error={e.title}
        hint="Es. «Un torneo di calcetto per i ragazzi del quartiere»."
      />
      <TextArea
        id="prop-description"
        name="description"
        label="Descrivi la proposta"
        required
        rows={6}
        maxLength={3000}
        defaultValue={v("description")}
        error={e.description}
        hint="Cosa, per chi, dove e quando. Non inserire dati personali di altre persone."
      />
      <div className="form-row">
        <TextField id="prop-name" name="name" label="Nome (facoltativo)" maxLength={80} autoComplete="name" defaultValue={v("name")} error={e.name} />
        <TextField
          id="prop-email"
          name="email"
          type="email"
          label="Email (facoltativa)"
          maxLength={254}
          autoComplete="email"
          inputMode="email"
          defaultValue={v("email")}
          error={e.email}
          hint="Solo se vuoi una risposta."
        />
      </div>
      {policy ? (
        <details className="policy-details">
          <summary>Leggi come trattiamo i tuoi dati (privacy e cookie)</summary>
          <div className="policy-text" tabIndex={0} role="region" aria-label="Informativa privacy e cookie">
            {policy}
          </div>
        </details>
      ) : null}
      <Checkbox
        id="prop-consent"
        name="consent"
        defaultChecked={v("consent") === "on"}
        error={e.consent}
        label={
          <>
            Ho letto l&apos;<Link href="/privacy">informativa privacy</Link> e acconsento al trattamento dei dati inseriti per
            valutare la proposta. (obbligatorio)
          </>
        }
      />
      <div className="form-actions">
        <SubmitButton pendingLabel="Invio in corso…">Invia la proposta</SubmitButton>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Sondaggi
// ---------------------------------------------------------------------------

export type PollResultsData = { options: { id: string; label: string; votes: number }[]; totalVotes: number };

function percent(votes: number, total: number) {
  return total === 0 ? 0 : Math.round((votes / total) * 100);
}

/** Risultati: barre con il testo completo accanto (numero di voti e percentuale), non solo colore. */
export function PollResults({ results, votedOptionId }: { results: PollResultsData; votedOptionId: string | null }) {
  const max = Math.max(0, ...results.options.map((o) => o.votes));
  return (
    <div className="poll-results">
      <ul>
        {results.options.map((option) => {
          const pct = percent(option.votes, results.totalVotes);
          const leading = max > 0 && option.votes === max;
          return (
            <li key={option.id} className={leading ? "leading" : undefined}>
              <div className="poll-row">
                <span className="poll-label">
                  {option.label}
                  {option.id === votedOptionId ? <span className="poll-mine"> · la tua scelta</span> : null}
                </span>
                <span className="poll-count">
                  {pct}% <span className="hint">({option.votes === 1 ? "1 voto" : `${option.votes} voti`})</span>
                </span>
              </div>
              <div className="poll-bar" aria-hidden="true">
                <span style={{ width: `${pct}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="hint">
        {results.totalVotes === 1 ? "1 voto in totale." : `${results.totalVotes} voti in totale.`} Sondaggio indicativo: aiuta
        l&apos;associazione a scegliere, non è una votazione ufficiale.
      </p>
    </div>
  );
}

/**
 * Voto e risultati di un sondaggio. Dopo il voto la pagina si aggiorna con i risultati:
 * lo stesso componente resta montato, quindi la conferma riceve il focus e viene letta.
 */
export function PollBlock({
  pollId,
  question,
  options,
  results,
  votedOptionId,
}: {
  pollId: string;
  question: string;
  options: { id: string; label: string }[];
  results: PollResultsData | null;
  votedOptionId: string | null;
}) {
  const [state, formAction] = useActionState(votePollAction, initialFormState);
  const groupId = `poll-${pollId}`;
  if (results) {
    return (
      <div className="stack">
        {state.status === "success" && state.message ? <Outcome message={state.message} /> : null}
        <PollResults results={results} votedOptionId={votedOptionId} />
      </div>
    );
  }
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} fieldIds={{ optionId: `${groupId}-0` }} />
      <input type="hidden" name="pollId" value={pollId} />
      <fieldset className="field" aria-describedby={state.errors?.optionId ? `${groupId}-error` : undefined}>
        <legend className="visually-hidden">{question}</legend>
        <div className="choice-group">
          {options.map((option, index) => (
            <div className="choice" key={option.id}>
              <input type="radio" id={`${groupId}-${index}`} name="optionId" value={option.id} />
              <label htmlFor={`${groupId}-${index}`}>{option.label}</label>
            </div>
          ))}
        </div>
        {state.errors?.optionId ? (
          <span className="error" id={`${groupId}-error`}>
            {state.errors.optionId}
          </span>
        ) : null}
      </fieldset>
      <div className="form-actions">
        <SubmitButton pendingLabel="Invio del voto…">Vota</SubmitButton>
      </div>
      <p className="hint">Un voto per dispositivo. I risultati compaiono dopo il voto.</p>
    </form>
  );
}
