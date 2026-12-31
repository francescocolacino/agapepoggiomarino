"use client";

import { useActionState } from "react";
import {
  changePasswordAction,
  loginAction,
  requestPasswordResetAction,
  resetPasswordAction,
  verifyLoginCodeAction,
} from "@/actions/admin/auth";
import { FormFeedback, SubmitButton, TextField } from "@/components/ui/forms";
import { initialFormState } from "@/lib/form-state";

export function LoginForm({ next }: { next: string }) {
  const [state, formAction] = useActionState(loginAction, initialFormState);
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <input type="hidden" name="next" value={state.values?.next ?? next} />
      <TextField
        name="email"
        type="email"
        label="Email"
        required
        autoComplete="username"
        defaultValue={state.values?.email ?? ""}
        error={state.errors?.email}
      />
      <TextField
        name="password"
        type="password"
        label="Password"
        required
        autoComplete="current-password"
        error={state.errors?.password}
      />
      <SubmitButton pendingLabel="Accesso in corso…">Accedi</SubmitButton>
    </form>
  );
}

/** Secondo passaggio dell'accesso; `recovery` usa un codice di recupero al posto dell'app. */
export function LoginCodeForm({ next, recovery }: { next: string; recovery: boolean }) {
  const [state, formAction] = useActionState(verifyLoginCodeAction, initialFormState);
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="method" value={recovery ? "recupero" : "app"} />
      <TextField
        name="code"
        label={recovery ? "Codice di recupero" : "Codice di verifica"}
        hint={recovery ? "Distingue maiuscole e minuscole. Ogni codice vale una sola volta." : "Le 6 cifre mostrate dall'app di autenticazione."}
        required
        inputMode={recovery ? "text" : "numeric"}
        autoComplete={recovery ? "off" : "one-time-code"}
        autoCapitalize="none"
        spellCheck={false}
        error={state.errors?.code}
      />
      <SubmitButton pendingLabel="Verifica in corso…">Verifica e accedi</SubmitButton>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, formAction] = useActionState(requestPasswordResetAction, initialFormState);
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <TextField
        name="email"
        type="email"
        label="Email dell'account"
        required
        autoComplete="username"
        defaultValue={state.values?.email ?? ""}
        error={state.errors?.email}
      />
      <SubmitButton>Invia il link</SubmitButton>
    </form>
  );
}

const PASSWORD_HINT = "Almeno 12 caratteri. Una frase di più parole è sicura e facile da ricordare.";

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction] = useActionState(resetPasswordAction, initialFormState);
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <input type="hidden" name="token" value={token} />
      <TextField
        name="password"
        type="password"
        label="Nuova password"
        required
        minLength={12}
        maxLength={128}
        autoComplete="new-password"
        hint={PASSWORD_HINT}
        error={state.errors?.password}
      />
      <TextField
        name="confirm"
        type="password"
        label="Ripeti la nuova password"
        required
        autoComplete="new-password"
        error={state.errors?.confirm}
      />
      <SubmitButton pendingLabel="Salvataggio…">Imposta la password</SubmitButton>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, formAction] = useActionState(changePasswordAction, initialFormState);
  return (
    <form action={formAction} className="form" noValidate>
      <FormFeedback state={state} />
      <TextField
        name="currentPassword"
        type="password"
        label="Password attuale"
        required
        autoComplete="current-password"
        error={state.errors?.currentPassword}
      />
      <TextField
        name="password"
        type="password"
        label="Nuova password"
        required
        minLength={12}
        maxLength={128}
        autoComplete="new-password"
        hint={PASSWORD_HINT}
        error={state.errors?.password}
      />
      <TextField
        name="confirm"
        type="password"
        label="Ripeti la nuova password"
        required
        autoComplete="new-password"
        error={state.errors?.confirm}
      />
      <div className="form-actions">
        <SubmitButton pendingLabel="Salvataggio…">Cambia password</SubmitButton>
      </div>
    </form>
  );
}
