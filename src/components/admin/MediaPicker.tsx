import { Picture } from "@/components/ui/Picture";
import type { MediaRef } from "@/server/services/media-ref";

export type MediaOption = MediaRef & { rightsConfirmed: boolean };

/**
 * Scelta di un'immagine dalla libreria (gruppo di radio: funziona anche senza JavaScript).
 * Le immagini senza diritti confermati sono mostrate ma segnalate: il server ne impedisce
 * l'uso nei contenuti pubblici.
 */
export function MediaPicker({
  name,
  legend,
  options,
  value,
  error,
  hint,
}: {
  name: string;
  legend: string;
  options: MediaOption[];
  value: string | null | undefined;
  error?: string;
  hint?: string;
}) {
  const hintId = `${name}-hint`;
  const errorId = `${name}-error`;
  return (
    <fieldset className="field" aria-describedby={[hint ? hintId : "", error ? errorId : ""].filter(Boolean).join(" ") || undefined}>
      <legend>{legend}</legend>
      {hint ? (
        <span className="hint" id={hintId}>
          {hint}
        </span>
      ) : null}
      <div className="media-picker" id={`campo-${name}`} tabIndex={-1}>
        <label>
          <span>
            <input type="radio" name={name} value="" defaultChecked={!value} /> Nessuna immagine
          </span>
        </label>
        {options.map((m) => (
          <label key={m.id}>
            <Picture media={m} sizes="150px" decorative />
            <span>
              <input type="radio" name={name} value={m.id} defaultChecked={value === m.id} /> {m.alt}
            </span>
            {!m.rightsConfirmed ? <span className="hint">⚠ Diritti non confermati</span> : null}
          </label>
        ))}
      </div>
      {options.length === 0 ? <p className="hint">La libreria è vuota: carica prima le immagini nella sezione Immagini.</p> : null}
      {error ? (
        <span className="error" id={errorId}>
          {error}
        </span>
      ) : null}
    </fieldset>
  );
}
