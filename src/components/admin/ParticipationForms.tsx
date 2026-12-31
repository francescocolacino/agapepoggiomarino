"use client";

import { useActionState } from "react";
import { saveNewsAction } from "@/actions/admin/content";
import { reviewProposalAction, savePollAction } from "@/actions/admin/participation";
import { FormFeedback, SelectField, SubmitButton, TextArea, TextField } from "@/components/ui/forms";
import { initialFormState } from "@/lib/form-state";
import {
  NEWS_KIND_LABELS,
  NEWS_KINDS,
  POLL_MAX_OPTIONS,
  PROPOSAL_STATUS_LABELS,
  PROPOSAL_STATUSES,
  type ProposalStatus,
} from "@/lib/validation";
import { MARKDOWN_HINT } from "./EventForm";
import { MediaPicker, type MediaOption } from "./MediaPicker";

// ---------------------------------------------------------------------------
// Notizie e comunicati
// ---------------------------------------------------------------------------

export type NewsFormData = { id: string; kind: string; title: string; slug: string; summary: string; body: string; coverMediaId: string };

export function NewsForm({ initial, media, slugEditable }: { initial: NewsFormData | null; media: MediaOption[]; slugEditable: boolean }) {
  const [state, formAction] = useActionState(saveNewsAction, initialFormState);
  const value = (name: keyof NewsFormData) => state.values?.[name] ?? initial?.[name] ?? "";
  const e = state.errors ?? {};
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <input type="hidden" name="id" value={initial?.id ?? ""} />
      <SelectField name="kind" label="Tipo" required defaultValue={value("kind") || "NOTIZIA"} error={e.kind}>
        {NEWS_KINDS.map((k) => (
          <option key={k} value={k}>
            {NEWS_KIND_LABELS[k]}
          </option>
        ))}
      </SelectField>
      <TextField name="title" label="Titolo" required maxLength={140} defaultValue={value("title")} error={e.title} />
      <TextField
        name="slug"
        label="Indirizzo della pagina (slug)"
        maxLength={80}
        defaultValue={value("slug")}
        readOnly={!slugEditable}
        error={e.slug}
        hint={slugEditable ? "Facoltativo: se vuoto viene creato dal titolo." : "Non modificabile dopo la prima pubblicazione."}
      />
      <TextArea
        name="summary"
        label="Sommario"
        required
        rows={3}
        maxLength={280}
        defaultValue={value("summary")}
        error={e.summary}
        hint="Una o due frasi: compare negli elenchi, nelle anteprime social e nei motori di ricerca."
      />
      <TextArea name="body" label="Testo" required className="input tall" maxLength={30000} defaultValue={value("body")} error={e.body} hint={MARKDOWN_HINT} />
      <MediaPicker name="coverMediaId" legend="Immagine di copertina (facoltativa)" options={media} value={value("coverMediaId")} error={e.coverMediaId} />
      <div className="form-actions">
        <SubmitButton pendingLabel="Salvataggio…">{initial ? "Salva le modifiche" : "Crea la bozza"}</SubmitButton>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Sondaggi
// ---------------------------------------------------------------------------

export type PollFormData = { id: string; question: string; description: string; options: string; closesOn: string };

export function PollForm({ initial, locked }: { initial: PollFormData | null; locked: boolean }) {
  const [state, formAction] = useActionState(savePollAction, initialFormState);
  const value = (name: keyof PollFormData) => state.values?.[name] ?? initial?.[name] ?? "";
  const e = state.errors ?? {};
  const lockedHint = "Non modificabile dopo l'apertura: i voti già dati si riferiscono a questo testo.";
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <input type="hidden" name="id" value={initial?.id ?? ""} />
      <TextField
        name="question"
        label="Domanda"
        required
        maxLength={200}
        readOnly={locked}
        defaultValue={value("question")}
        error={e.question}
        hint={locked ? lockedHint : "Es. «Quale attività vorreste per la prossima estate?»"}
      />
      <TextArea
        name="description"
        label="Spiegazione (facoltativa)"
        rows={3}
        maxLength={1000}
        defaultValue={value("description")}
        error={e.description}
      />
      <TextArea
        name="options"
        label="Risposte possibili"
        required
        rows={6}
        readOnly={locked}
        defaultValue={value("options")}
        error={e.options}
        hint={locked ? lockedHint : `Una per riga, da 2 a ${POLL_MAX_OPTIONS}. Chi vota ne sceglie una.`}
      />
      <TextField
        name="closesOn"
        type="date"
        label="Ultimo giorno per votare (facoltativo)"
        defaultValue={value("closesOn")}
        error={e.closesOn}
        hint="Dal giorno dopo il sondaggio si chiude da solo. Se vuoto resta aperto finché non lo chiudi."
      />
      <div className="form-actions">
        <SubmitButton pendingLabel="Salvataggio…">{initial ? "Salva le modifiche" : "Crea la bozza"}</SubmitButton>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Proposte
// ---------------------------------------------------------------------------

export function ProposalBadge({ status }: { status: ProposalStatus }) {
  return <span className={`status-badge proposta-${status.toLowerCase()}`}>{PROPOSAL_STATUS_LABELS[status]}</span>;
}

export function ProposalReviewForm({ id, status, internalNote }: { id: string; status: string; internalNote: string }) {
  const [state, formAction] = useActionState(reviewProposalAction, initialFormState);
  const e = state.errors ?? {};
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <input type="hidden" name="id" value={id} />
      <SelectField name="status" label="Stato" required defaultValue={state.values?.status ?? status} error={e.status}>
        {PROPOSAL_STATUSES.map((s) => (
          <option key={s} value={s}>
            {PROPOSAL_STATUS_LABELS[s]}
          </option>
        ))}
      </SelectField>
      <TextArea
        name="internalNote"
        label="Nota interna (facoltativa)"
        rows={4}
        maxLength={2000}
        defaultValue={state.values?.internalNote ?? internalNote}
        error={e.internalNote}
        hint="Visibile solo agli amministratori. Non inserire altri dati personali."
      />
      <div className="form-actions">
        <SubmitButton pendingLabel="Salvataggio…">Salva</SubmitButton>
      </div>
    </form>
  );
}
