import type { Metadata } from "next";
import { resendSetupLinkAction, resetTwoFactorAction, setUserStateAction } from "@/actions/admin/management";
import { ActionButton } from "@/components/admin/ActionButton";
import { AdminTitle, formatStamp } from "@/components/admin/AdminUi";
import { InviteUserForm, RoleForm } from "@/components/admin/ManagementForms";
import { ROLE_LABELS } from "@/lib/permissions";
import { requirePageActor } from "@/server/authz";
import { adminListUsers } from "@/server/services/users";

export const metadata: Metadata = { title: "Utenti" };

export default async function UsersPage() {
  const actor = await requirePageActor("users:manage");
  const users = await adminListUsers(actor);
  return (
    <>
      <AdminTitle title="Utenti" lead="Chi può accedere all'area amministrativa." />
      <div className="notice">
        <p>
          <strong>Redattore:</strong> eventi, archivio, storia, immagini, categorie e bozze della newsletter (con invio di prova al
          proprio indirizzo). <strong>Amministratore:</strong> in più utenti, impostazioni, testi legali, elenco ed esportazione
          degli iscritti, invio della newsletter e registro attività.
        </p>
      </div>

      <section className="panel" aria-labelledby="invita">
        <h2 id="invita">Invita una persona</h2>
        <p className="hint">Riceverà un&apos;email con un link per impostare la propria password (valido 12 ore).</p>
        <InviteUserForm />
      </section>

      <section className="panel" aria-labelledby="elenco-utenti">
        <h2 id="elenco-utenti">Account</h2>
        <div className="table-wrap">
          <table className="data-table">
            <caption className="visually-hidden">Account dell&apos;area amministrativa</caption>
            <thead>
              <tr>
                <th scope="col">Persona</th>
                <th scope="col">Ruolo</th>
                <th scope="col">Stato</th>
                <th scope="col">Due passaggi</th>
                <th scope="col">Creato</th>
                <th scope="col">Azioni</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const self = u.id === actor.id;
                const active = u.state === "ACTIVE";
                return (
                  <tr key={u.id}>
                    <td>
                      {u.name}
                      <span className="sub">{u.email}</span>
                    </td>
                    <td>{self ? `${ROLE_LABELS[u.role]} (sei tu)` : <RoleForm id={u.id} role={u.role} name={u.name} />}</td>
                    <td>{active ? "Attivo" : "Disattivato"}</td>
                    <td>{u.twoFactorEnabled ? "Attiva" : "Non attiva"}</td>
                    <td>{formatStamp(u.createdAt)}</td>
                    <td>
                      {self ? (
                        <span className="hint">Gestisci il tuo account da «Il mio account».</span>
                      ) : (
                        <div className="row-actions">
                          <ActionButton
                            action={setUserStateAction}
                            fields={{ id: u.id, state: active ? "DISABLED" : "ACTIVE" }}
                            label={active ? "Disattiva" : "Riattiva"}
                            danger={active}
                            confirm={
                              active
                                ? {
                                    title: `Disattivare ${u.name}?`,
                                    message: "Non potrà più accedere e le sue sessioni verranno chiuse. Potrai riattivarlo in seguito.",
                                    confirmLabel: "Disattiva",
                                  }
                                : undefined
                            }
                          />
                          {active ? (
                            <ActionButton action={resendSetupLinkAction} fields={{ id: u.id }} label="Invia link per la password" />
                          ) : null}
                          {u.twoFactorEnabled ? (
                            <ActionButton
                              action={resetTwoFactorAction}
                              fields={{ id: u.id }}
                              label="Azzera verifica in due passaggi"
                              danger
                              confirm={{
                                title: `Azzerare la verifica di ${u.name}?`,
                                message:
                                  "Fallo solo se ha perso il telefono e i codici di recupero, dopo aver verificato di persona che la richiesta sia sua. Fino alla nuova attivazione basterà la password.",
                                confirmLabel: "Azzera",
                              }}
                            />
                          ) : null}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
