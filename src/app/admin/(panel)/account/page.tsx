import type { Metadata } from "next";
import { AdminTitle } from "@/components/admin/AdminUi";
import { ChangePasswordForm } from "@/components/admin/AuthForms";
import { TwoFactorPanel } from "@/components/admin/TwoFactorPanel";
import { ROLE_LABELS } from "@/lib/permissions";
import { requirePageActor } from "@/server/authz";
import { ownTwoFactorStatus } from "@/server/services/users";

export const metadata: Metadata = { title: "Il mio account" };

export default async function AccountPage() {
  const actor = await requirePageActor();
  const twoFactor = await ownTwoFactorStatus(actor);
  return (
    <>
      <AdminTitle title="Il mio account" />
      <section className="panel" aria-labelledby="dati-account">
        <h2 id="dati-account">Dati</h2>
        <dl className="meta-list">
          <dt>Nome</dt>
          <dd>{actor.name}</dd>
          <dt>Email</dt>
          <dd>{actor.email}</dd>
          <dt>Ruolo</dt>
          <dd>{ROLE_LABELS[actor.role]}</dd>
        </dl>
        <p className="hint">Per cambiare nome, email o ruolo rivolgiti a un Amministratore.</p>
      </section>
      <section className="panel" aria-labelledby="cambia-password">
        <h2 id="cambia-password">Cambia password</h2>
        <p className="hint">Dopo il cambio verranno chiuse le sessioni aperte sugli altri dispositivi.</p>
        <ChangePasswordForm />
      </section>
      <section className="panel" aria-labelledby="verifica">
        <h2 id="verifica">Verifica in due passaggi</h2>
        <TwoFactorPanel enabled={twoFactor.enabled} recoveryCodesLeft={twoFactor.recoveryCodesLeft} />
      </section>
    </>
  );
}
