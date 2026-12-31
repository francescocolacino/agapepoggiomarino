import type { Metadata } from "next";
import { AdminTitle } from "@/components/admin/AdminUi";
import { ChangePasswordForm } from "@/components/admin/AuthForms";
import { ROLE_LABELS } from "@/lib/permissions";
import { requirePageActor } from "@/server/authz";

export const metadata: Metadata = { title: "Il mio account" };

export default async function AccountPage() {
  const actor = await requirePageActor();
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
    </>
  );
}
