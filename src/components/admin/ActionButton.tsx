"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import { FormFeedback, SubmitButton } from "@/components/ui/forms";
import { initialFormState, type FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

type Confirm = {
  title: string;
  message: string;
  confirmLabel: string;
};

/**
 * Pulsante che esegue una server action con campi nascosti.
 * Con `confirm` apre prima una finestra di conferma (alertdialog nativo, focus su «Annulla»):
 * mai window.confirm, mai azioni distruttive con un solo clic.
 */
export function ActionButton({
  action,
  fields,
  label,
  pendingLabel = "Attendi…",
  className = "btn subtle small",
  confirm,
  danger = false,
}: {
  action: Action;
  fields: Record<string, string>;
  label: string;
  pendingLabel?: string;
  className?: string;
  confirm?: Confirm;
  danger?: boolean;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const succeeded = useRef(false);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (state.status === "idle") return;
    // Alla chiusura il browser riporta il focus sul pulsante che ha aperto la finestra.
    dialogRef.current?.close();
    succeeded.current = state.status === "success";
  }, [state]);

  useEffect(
    () => () => {
      if (!succeeded.current) return;
      // L'azione ha tolto la riga (es. eliminazione): il focus non deve perdersi sul body.
      setTimeout(() => {
        if (document.activeElement && document.activeElement !== document.body) return;
        const main = document.getElementById("main");
        if (!main) return;
        if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
        main.focus();
      }, 0);
    },
    [],
  );

  function openDialog() {
    dialogRef.current?.showModal();
    // Il focus iniziale va sempre sull'azione non distruttiva.
    cancelRef.current?.focus();
  }

  const buttonClass = danger ? `${className} danger` : className;

  return (
    <form action={formAction} className="action-form">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {confirm ? (
        <>
          <button type="button" className={buttonClass} onClick={openDialog}>
            {label}
          </button>
          <dialog ref={dialogRef} className="confirm-dialog" role="alertdialog" aria-labelledby={titleId} aria-describedby={descId}>
            <h2 id={titleId}>{confirm.title}</h2>
            <p id={descId}>{confirm.message}</p>
            <div className="form-actions">
              <button ref={cancelRef} type="button" className="btn subtle" onClick={() => dialogRef.current?.close()}>
                Annulla
              </button>
              <SubmitButton className={danger ? "btn danger" : "btn"} pendingLabel={pendingLabel}>
                {confirm.confirmLabel}
              </SubmitButton>
            </div>
          </dialog>
        </>
      ) : (
        <SubmitButton className={buttonClass} pendingLabel={pendingLabel}>
          {label}
        </SubmitButton>
      )}
      <FormFeedback state={state} />
    </form>
  );
}
