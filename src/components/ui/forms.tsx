"use client";

import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/form-state";

function describedBy(...ids: (string | undefined | false)[]) {
  const value = ids.filter(Boolean).join(" ");
  return value || undefined;
}

type BaseFieldProps = {
  name: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  id?: string;
};

function FieldShell({
  id,
  label,
  hint,
  error,
  required,
  children,
}: BaseFieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required ? <span> (obbligatorio)</span> : null}
      </label>
      {hint ? (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      ) : null}
      {children}
      {error ? (
        <span className="error" id={`${id}-error`}>
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function TextField({
  name,
  label,
  hint,
  error,
  required,
  id,
  className = "input",
  ...input
}: BaseFieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, "name" | "id" | "required">) {
  const fieldId = id ?? `campo-${name}`;
  return (
    <FieldShell id={fieldId} name={name} label={label} hint={hint} error={error} required={required}>
      <input
        id={fieldId}
        name={name}
        className={className}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hint ? `${fieldId}-hint` : undefined, error ? `${fieldId}-error` : undefined)}
        {...input}
      />
    </FieldShell>
  );
}

export function TextArea({
  name,
  label,
  hint,
  error,
  required,
  id,
  className = "input",
  ...input
}: BaseFieldProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "name" | "id" | "required">) {
  const fieldId = id ?? `campo-${name}`;
  return (
    <FieldShell id={fieldId} name={name} label={label} hint={hint} error={error} required={required}>
      <textarea
        id={fieldId}
        name={name}
        className={className}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hint ? `${fieldId}-hint` : undefined, error ? `${fieldId}-error` : undefined)}
        {...input}
      />
    </FieldShell>
  );
}

export function SelectField({
  name,
  label,
  hint,
  error,
  required,
  id,
  children,
  className = "input",
  ...select
}: BaseFieldProps & Omit<SelectHTMLAttributes<HTMLSelectElement>, "name" | "id" | "required">) {
  const fieldId = id ?? `campo-${name}`;
  return (
    <FieldShell id={fieldId} name={name} label={label} hint={hint} error={error} required={required}>
      <select
        id={fieldId}
        name={name}
        className={className}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hint ? `${fieldId}-hint` : undefined, error ? `${fieldId}-error` : undefined)}
        {...select}
      >
        {children}
      </select>
    </FieldShell>
  );
}

export function Checkbox({
  name,
  label,
  error,
  id,
  hint,
  ...input
}: { name: string; label: ReactNode; error?: string; id?: string; hint?: ReactNode } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "name" | "id" | "type"
>) {
  const fieldId = id ?? `campo-${name}`;
  return (
    <div className="field">
      <div className="choice">
        <input
          type="checkbox"
          id={fieldId}
          name={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(hint ? `${fieldId}-hint` : undefined, error ? `${fieldId}-error` : undefined)}
          {...input}
        />
        <label htmlFor={fieldId}>{label}</label>
      </div>
      {hint ? (
        <span className="hint" id={`${fieldId}-hint`}>
          {hint}
        </span>
      ) : null}
      {error ? (
        <span className="error" id={`${fieldId}-error`}>
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** Campo esca per i bot: invisibile e fuori dall'ordine di tabulazione. Id unico anche con più moduli nella pagina. */
export function Honeypot() {
  const id = `campo-website-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <div className="honeypot" aria-hidden="true">
      <label htmlFor={id}>Lascia vuoto questo campo</label>
      <input id={id} name="website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
    </div>
  );
}

export function SubmitButton({
  children,
  pendingLabel = "Invio in corso…",
  className = "btn",
  ...props
}: { children: ReactNode; pendingLabel?: string; className?: string } & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "className" | "children" | "onClick"
>) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      aria-disabled={pending || undefined}
      onClick={(event) => {
        if (pending) event.preventDefault();
      }}
      {...props}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}

/**
 * Esito dell'invio. La regione di stato esiste sempre (annunci affidabili per gli screen
 * reader); in caso di errore compare un riepilogo che riceve il focus (e viene letto per
 * questo: niente role="alert", che lo farebbe annunciare due volte), con i link ai campi.
 */
export function FormFeedback({ state, fieldIds = {} }: { state: FormState; fieldIds?: Record<string, string> }) {
  const summaryRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === "error") summaryRef.current?.focus();
  }, [state]);

  const fieldErrors = Object.entries(state.errors ?? {}).filter(([key]) => key !== "_form");
  return (
    <>
      <div role="status" className="status-region">
        {state.status === "success" && state.message ? (
          <div className="notice success">
            <p>{state.message}</p>
          </div>
        ) : null}
      </div>
      {state.status === "error" ? (
        <div className="notice error" tabIndex={-1} ref={summaryRef}>
          <strong>{fieldErrors.length ? "Controlla i campi indicati" : "Operazione non riuscita"}</strong>
          {state.message ? <p>{state.message}</p> : null}
          {fieldErrors.length ? (
            <ul>
              {fieldErrors.map(([key, message]) => (
                <li key={key}>
                  <a
                    href={`#${fieldIds[key] ?? `campo-${key}`}`}
                    onClick={(event) => {
                      // Non tutti i browser spostano il focus seguendo un'ancora: lo si fa esplicitamente.
                      const target = document.getElementById(fieldIds[key] ?? `campo-${key}`);
                      if (target) {
                        event.preventDefault();
                        target.focus();
                      }
                    }}
                  >
                    {message}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
