"use client";

import { useActionState, useState } from "react";
import {
  addPhotosAction,
  albumPhotoCaptionAction,
  createCategoryAction,
  renameCategoryAction,
  saveAlbumAction,
  saveStoryAction,
  updateMediaAction,
} from "@/actions/admin/content";
import { Checkbox, FormFeedback, SelectField, SubmitButton, TextArea, TextField } from "@/components/ui/forms";
import { Picture } from "@/components/ui/Picture";
import { initialFormState } from "@/lib/form-state";
import { MARKDOWN_HINT } from "./EventForm";
import { MediaPicker, type MediaOption } from "./MediaPicker";

// ---------------------------------------------------------------------------
// Album
// ---------------------------------------------------------------------------

export type AlbumFormData = {
  id: string;
  title: string;
  slug: string;
  description: string;
  categoryId: string;
  eventId: string;
  eventDate: string;
};

export function AlbumForm({
  initial,
  categories,
  events,
  slugEditable,
}: {
  initial: AlbumFormData | null;
  categories: { id: string; name: string }[];
  events: { id: string; title: string }[];
  slugEditable: boolean;
}) {
  const [state, formAction] = useActionState(saveAlbumAction, initialFormState);
  const value = (name: keyof AlbumFormData) => state.values?.[name] ?? initial?.[name] ?? "";
  const e = state.errors ?? {};
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <input type="hidden" name="id" value={initial?.id ?? ""} />
      <TextField name="title" label="Titolo dell'album" required maxLength={140} defaultValue={value("title")} error={e.title} />
      <TextField
        name="slug"
        label="Indirizzo della pagina (slug)"
        maxLength={80}
        defaultValue={value("slug")}
        readOnly={!slugEditable}
        error={e.slug}
        hint={slugEditable ? "Facoltativo: se vuoto viene creato dal titolo." : "Non modificabile dopo la pubblicazione."}
      />
      <TextArea name="description" label="Descrizione" rows={4} maxLength={5000} defaultValue={value("description")} error={e.description} />
      <div className="form-row three">
        <TextField name="eventDate" type="date" label="Data dell'evento" defaultValue={value("eventDate")} error={e.eventDate} />
        <SelectField name="categoryId" label="Categoria" defaultValue={value("categoryId")} error={e.categoryId}>
          <option value="">Nessuna categoria</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <SelectField name="eventId" label="Evento collegato" defaultValue={value("eventId")} error={e.eventId}>
          <option value="">Nessun evento</option>
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.title}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="form-actions">
        <SubmitButton pendingLabel="Salvataggio…">{initial ? "Salva le modifiche" : "Crea l'album"}</SubmitButton>
      </div>
    </form>
  );
}

export function AlbumPhotoCaptionForm({ albumId, mediaId, caption }: { albumId: string; mediaId: string; caption: string }) {
  const [state, formAction] = useActionState(albumPhotoCaptionAction, initialFormState);
  return (
    <form action={formAction} className="form">
      <input type="hidden" name="id" value={albumId} />
      <input type="hidden" name="mediaId" value={mediaId} />
      <TextField
        id={`caption-${mediaId}`}
        name="caption"
        label="Didascalia nell'album"
        maxLength={500}
        defaultValue={state.values?.caption ?? caption}
        error={state.errors?.caption}
      />
      <div className="form-actions">
        <SubmitButton className="btn subtle small">Salva didascalia</SubmitButton>
      </div>
      <FormFeedback state={state} />
    </form>
  );
}

/** Aggiunta di foto già presenti nella libreria. */
export function AddPhotosForm({ albumId, options }: { albumId: string; options: MediaOption[] }) {
  const [state, formAction] = useActionState(addPhotosAction, initialFormState);
  if (!options.length) return <p className="hint">Tutte le immagini della libreria sono già in questo album.</p>;
  return (
    <form action={formAction} className="form">
      <FormFeedback state={state} />
      <input type="hidden" name="id" value={albumId} />
      <fieldset className="field">
        <legend>Scegli le foto da aggiungere</legend>
        <div className="media-picker">
          {options.map((m) => (
            <label key={m.id}>
              <Picture media={m} sizes="150px" decorative />
              <span>
                <input type="checkbox" name="mediaId" value={m.id} /> {m.alt}
              </span>
              {!m.rightsConfirmed ? <span className="hint">⚠ Diritti non confermati</span> : null}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="form-actions">
        <SubmitButton className="btn secondary">Aggiungi all&apos;album</SubmitButton>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Storia
// ---------------------------------------------------------------------------

export type StoryFormData = { id: string; kind: "SEZIONE" | "TAPPA"; title: string; body: string; yearLabel: string; mediaId: string };

export function StoryForm({ initial, media }: { initial: StoryFormData | null; media: MediaOption[] }) {
  const [state, formAction] = useActionState(saveStoryAction, initialFormState);
  const value = (name: keyof StoryFormData) => state.values?.[name] ?? initial?.[name] ?? "";
  const [kind, setKind] = useState(value("kind") || "SEZIONE");
  const e = state.errors ?? {};
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <input type="hidden" name="id" value={initial?.id ?? ""} />
      <fieldset className="field" id="campo-kind" tabIndex={-1}>
        <legend>Tipo di contenuto (obbligatorio)</legend>
        <div className="choice-group">
          <div className="choice">
            <input type="radio" id="kind-sezione" name="kind" value="SEZIONE" checked={kind === "SEZIONE"} onChange={() => setKind("SEZIONE")} />
            <label htmlFor="kind-sezione">Sezione di testo (racconto, presentazione)</label>
          </div>
          <div className="choice">
            <input type="radio" id="kind-tappa" name="kind" value="TAPPA" checked={kind === "TAPPA"} onChange={() => setKind("TAPPA")} />
            <label htmlFor="kind-tappa">Tappa della cronologia</label>
          </div>
        </div>
      </fieldset>
      {/* Sempre nel DOM (nascosto e non inviato per le sezioni): il testo scritto non si perde cambiando tipo. */}
      <div hidden={kind !== "TAPPA"}>
        <TextField
          name="yearLabel"
          label="Etichetta della tappa"
          required
          disabled={kind !== "TAPPA"}
          maxLength={60}
          defaultValue={value("yearLabel")}
          error={e.yearLabel}
          hint="Un anno o un periodo verificato (es. «Le origini»). Non inserire date non confermate."
        />
      </div>
      <TextField name="title" label="Titolo" required maxLength={140} defaultValue={value("title")} error={e.title} />
      <TextArea name="body" label="Testo" required className="input tall" maxLength={20000} defaultValue={value("body")} error={e.body} hint={MARKDOWN_HINT} />
      <MediaPicker name="mediaId" legend="Immagine (facoltativa)" options={media} value={value("mediaId")} error={e.mediaId} />
      <div className="form-actions">
        <SubmitButton pendingLabel="Salvataggio…">{initial ? "Salva le modifiche" : "Crea la bozza"}</SubmitButton>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Immagini
// ---------------------------------------------------------------------------

export function MediaMetaForm({
  media,
}: {
  media: { id: string; alt: string; caption: string | null; rightsNote: string | null; rightsConfirmed: boolean };
}) {
  const [state, formAction] = useActionState(updateMediaAction, initialFormState);
  const e = state.errors ?? {};
  const prefix = `m-${media.id}`;
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} fieldIds={{ alt: `${prefix}-alt` }} />
      <input type="hidden" name="id" value={media.id} />
      <TextField id={`${prefix}-alt`} name="alt" label="Testo alternativo" required maxLength={300} defaultValue={state.values?.alt ?? media.alt} error={e.alt} />
      <TextField id={`${prefix}-caption`} name="caption" label="Didascalia" maxLength={500} defaultValue={state.values?.caption ?? media.caption ?? ""} />
      <TextField id={`${prefix}-rights`} name="rightsNote" label="Autore o credito" maxLength={300} defaultValue={state.values?.rightsNote ?? media.rightsNote ?? ""} />
      <Checkbox
        id={`${prefix}-confirmed`}
        name="rightsConfirmed"
        defaultChecked={state.values ? state.values.rightsConfirmed === "on" : media.rightsConfirmed}
        label="Diritti e consensi confermati: l'immagine può essere pubblicata"
      />
      <div className="form-actions">
        <SubmitButton className="btn subtle small">Salva</SubmitButton>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Categorie
// ---------------------------------------------------------------------------

export function CategoryCreateForm() {
  const [state, formAction] = useActionState(createCategoryAction, initialFormState);
  return (
    <form action={formAction} className="inline-form" noValidate>
      <FormFeedback state={state} fieldIds={{ name: "nuova-categoria" }} />
      <TextField id="nuova-categoria" name="name" label="Nuova categoria" required maxLength={60} defaultValue={state.status === "error" ? state.values?.name ?? "" : ""} error={state.errors?.name} />
      <SubmitButton className="btn">Aggiungi</SubmitButton>
    </form>
  );
}

export function CategoryRenameForm({ id, name }: { id: string; name: string }) {
  const [state, formAction] = useActionState(renameCategoryAction, initialFormState);
  return (
    <form action={formAction} className="inline-form" noValidate>
      <input type="hidden" name="id" value={id} />
      <TextField id={`cat-${id}`} name="name" label={`Nome della categoria «${name}»`} required maxLength={60} defaultValue={state.values?.name ?? name} error={state.errors?.name} />
      <SubmitButton className="btn subtle small">Rinomina</SubmitButton>
      <div className="full">
        <FormFeedback state={state} fieldIds={{ name: `cat-${id}` }} />
      </div>
    </form>
  );
}
