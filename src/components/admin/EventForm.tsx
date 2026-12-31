"use client";

import { useActionState, useState } from "react";
import { saveEventAction } from "@/actions/admin/content";
import { FormFeedback, SelectField, SubmitButton, TextArea, TextField } from "@/components/ui/forms";
import type { ScheduleKind } from "@/lib/dates";
import { initialFormState } from "@/lib/form-state";
import { SCHEDULE_KINDS, SCHEDULE_LABELS } from "@/lib/validation";
import { MediaPicker, type MediaOption } from "./MediaPicker";

export type EventFormData = {
  id: string;
  title: string;
  slug: string;
  summary: string;
  description: string;
  categoryId: string;
  scheduleKind: ScheduleKind;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  location: string;
  locationDetails: string;
  address: string;
  coverMediaId: string;
  posterMediaId: string;
  statusNote: string;
};

export const MARKDOWN_HINT =
  "Formattazione semplice: **grassetto**, *corsivo*, elenchi con «- » all'inizio della riga, titoli con «## », link [testo](https://…).";

export function EventForm({
  initial,
  categories,
  media,
  slugEditable,
}: {
  initial: EventFormData | null;
  categories: { id: string; name: string }[];
  media: MediaOption[];
  slugEditable: boolean;
}) {
  const [state, formAction] = useActionState(saveEventAction, initialFormState);
  const value = (name: keyof EventFormData) => state.values?.[name] ?? initial?.[name] ?? "";
  const [kind, setKind] = useState<ScheduleKind>((value("scheduleKind") as ScheduleKind) || "TIMED");
  const e = state.errors ?? {};

  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <input type="hidden" name="id" value={initial?.id ?? ""} />
      <p className="required-note">I campi contrassegnati come obbligatori vanno compilati prima di salvare.</p>

      <div className="panel stack">
        <h2>Contenuto</h2>
        <TextField name="title" label="Titolo" required maxLength={140} defaultValue={value("title")} error={e.title} />
        <TextField
          name="slug"
          label="Indirizzo della pagina (slug)"
          maxLength={80}
          defaultValue={value("slug")}
          readOnly={!slugEditable}
          error={e.slug}
          hint={
            slugEditable
              ? "Facoltativo: se lo lasci vuoto viene creato dal titolo. Solo lettere minuscole, numeri e trattini."
              : "L'indirizzo non si può più cambiare: l'evento è già stato pubblicato e il link potrebbe essere stato condiviso."
          }
        />
        <TextArea
          name="summary"
          label="Sommario"
          required
          maxLength={280}
          rows={3}
          defaultValue={value("summary")}
          error={e.summary}
          hint="Una o due frasi, mostrate nelle card e nelle anteprime dei social (massimo 280 caratteri)."
        />
        <TextArea
          name="description"
          label="Descrizione"
          className="input tall"
          maxLength={20000}
          defaultValue={value("description")}
          error={e.description}
          hint={MARKDOWN_HINT}
        />
        <SelectField name="categoryId" label="Categoria" defaultValue={value("categoryId")} error={e.categoryId}>
          <option value="">Nessuna categoria</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
      </div>

      <div className="panel stack">
        <h2>Data e luogo</h2>
        <fieldset className="field" id="campo-scheduleKind" tabIndex={-1}>
          <legend>Quando (obbligatorio)</legend>
          <div className="choice-group">
            {SCHEDULE_KINDS.map((k) => (
              <div className="choice" key={k}>
                <input
                  type="radio"
                  id={`kind-${k}`}
                  name="scheduleKind"
                  value={k}
                  checked={kind === k}
                  onChange={() => setKind(k)}
                />
                <label htmlFor={`kind-${k}`}>{SCHEDULE_LABELS[k]}</label>
              </div>
            ))}
          </div>
          {e.scheduleKind ? <span className="error">{e.scheduleKind}</span> : null}
        </fieldset>

        {/* I campi restano nel DOM (nascosti e disattivati, quindi non inviati): cambiando tipo
            e tornando indietro, date e orari già scritti non vanno persi. */}
        <div className="form-row" hidden={kind === "DATE_TBD"}>
          <TextField
            name="startDate"
            type="date"
            label="Data di inizio"
            required
            disabled={kind === "DATE_TBD"}
            defaultValue={value("startDate")}
            error={e.startDate}
          />
          <TextField
            name="endDate"
            type="date"
            label="Data di fine"
            disabled={kind === "DATE_TBD"}
            defaultValue={value("endDate")}
            error={e.endDate}
            hint="Solo per eventi di più giorni."
          />
        </div>
        <div className="form-row" hidden={kind !== "TIMED"}>
          <TextField
            name="startTime"
            type="time"
            label="Orario di inizio"
            required
            disabled={kind !== "TIMED"}
            defaultValue={value("startTime")}
            error={e.startTime}
            hint="Ora italiana."
          />
          <TextField
            name="endTime"
            type="time"
            label="Orario di fine"
            disabled={kind !== "TIMED"}
            defaultValue={value("endTime")}
            error={e.endTime}
          />
        </div>
        {kind === "DATE_TBD" ? (
          <p className="notice">L&apos;evento comparirà in elenco con «Data da definire» e non nel calendario.</p>
        ) : null}

        <TextField
          name="location"
          label="Luogo"
          maxLength={200}
          defaultValue={value("location")}
          error={e.location}
          hint="Es. il nome della piazza o della sala. Lascia vuoto se non è ancora confermato."
        />
        <TextField
          name="address"
          label="Indirizzo"
          maxLength={200}
          defaultValue={value("address")}
          error={e.address}
          autoComplete="off"
          hint="Facoltativo: via, numero civico e comune, solo se verificati. Serve per il link «Come arrivare» e per Google."
        />
        <TextArea
          name="locationDetails"
          label="Indicazioni sul luogo"
          rows={3}
          maxLength={2000}
          defaultValue={value("locationDetails")}
          error={e.locationDetails}
          hint="Facoltativo: come arrivare, parcheggio, accessibilità."
        />
        <TextArea
          name="statusNote"
          label="Nota sullo stato"
          rows={2}
          maxLength={500}
          defaultValue={value("statusNote")}
          error={e.statusNote}
          hint="Visibile al pubblico se l'evento è annullato o rinviato (es. motivo o nuova data)."
        />
      </div>

      <div className="panel stack">
        <h2>Immagini</h2>
        <MediaPicker
          name="coverMediaId"
          legend="Immagine di copertina"
          options={media}
          value={value("coverMediaId")}
          error={e.coverMediaId}
          hint="Usa solo fotografie autentiche con diritti confermati."
        />
        <MediaPicker name="posterMediaId" legend="Locandina" options={media} value={value("posterMediaId")} error={e.posterMediaId} />
      </div>

      <div className="form-actions">
        <SubmitButton pendingLabel="Salvataggio…">{initial ? "Salva le modifiche" : "Crea la bozza"}</SubmitButton>
      </div>
    </form>
  );
}
