"use client";

import { useActionState } from "react";
import { twoFactorAction } from "@/actions/admin/two-factor";
import { FormFeedback, SubmitButton, TextField } from "@/components/ui/forms";
import type { TwoFactorState } from "@/lib/form-state";

const initialState: TwoFactorState = { status: "idle" };

export function TwoFactorPanel({ enabled, recoveryCodesLeft }: { enabled: boolean; recoveryCodesLeft: number }) {
  const [state, formAction] = useActionState(twoFactorAction, initialState);
  const setup = enabled ? undefined : state.setup;

  return (
    <>
      <p>
        Stato: <strong>{enabled ? "attiva" : "non attiva"}</strong>
        {enabled ? ` · codici di recupero rimasti: ${recoveryCodesLeft}` : null}
      </p>
      {!enabled && !setup ? (
        <p className="hint">
          Oltre alla password, l&apos;accesso chiederà un codice generato da un&apos;app sul telefono (Google Authenticator, Microsoft
          Authenticator, Aegis…). Consigliata a tutti, in particolare agli Amministratori.
        </p>
      ) : null}
      <form action={formAction} className="form" noValidate>
        <FormFeedback state={state} />

        {enabled && state.recoveryCodes ? (
          <div className="notice warning">
            <strong>Conserva questi codici di recupero</strong>
            <p>Servono per accedere se perdi il telefono. Ognuno vale una sola volta e non verranno più mostrati.</p>
            <ul className="mfa-codes" aria-label="Codici di recupero">
              {state.recoveryCodes.map((code) => (
                <li key={code}>{code}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {setup ? (
          <>
            <p>1. Inquadra il QR code con l&apos;app di autenticazione.</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- immagine generata al momento (data URI) */}
            <img className="mfa-qr" src={setup.qr} width={220} height={220} alt="QR code per l'app di autenticazione" />
            <p className="hint">
              Non riesci a inquadrarlo? Inserisci questa chiave nell&apos;app: <span className="mfa-key">{setup.key}</span>
            </p>
            <p>2. Scrivi il codice mostrato dall&apos;app.</p>
            <TextField
              key="code"
              name="code"
              label="Codice di verifica"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              error={state.errors?.code}
            />
            <div className="form-actions">
              <SubmitButton name="intent" value="confirm" pendingLabel="Verifica in corso…">
                Attiva
              </SubmitButton>
            </div>
          </>
        ) : (
          <>
            <TextField
              key="password"
              name="mfaPassword"
              type="password"
              label="Conferma con la tua password"
              required
              autoComplete="current-password"
              error={state.errors?.mfaPassword}
            />
            <div className="form-actions">
              {enabled ? (
                <>
                  <SubmitButton name="intent" value="codes" className="btn subtle" pendingLabel="Attendi…">
                    Crea nuovi codici di recupero
                  </SubmitButton>
                  <SubmitButton name="intent" value="disable" className="btn danger" pendingLabel="Attendi…">
                    Disattiva
                  </SubmitButton>
                </>
              ) : (
                <SubmitButton name="intent" value="start" pendingLabel="Attendi…">
                  Configura la verifica
                </SubmitButton>
              )}
            </div>
          </>
        )}
      </form>
    </>
  );
}
