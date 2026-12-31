import type { Metadata } from "next";
import { deletePollAction, setPollStatusAction } from "@/actions/admin/participation";
import { ActionButton } from "@/components/admin/ActionButton";
import { AdminTitle, Flash, formatStamp } from "@/components/admin/AdminUi";
import { PollForm } from "@/components/admin/ParticipationForms";
import { PollStatusBadge } from "@/components/admin/PollStatusBadge";
import { PollResults } from "@/components/site/ParticipationForms";
import { param } from "@/lib/search-params";
import { loadById } from "@/server/admin-page";
import { requirePageActor } from "@/server/authz";
import { adminGetPoll } from "@/server/services/polls";

export const metadata: Metadata = { title: "Modifica sondaggio" };

export default async function EditPollPage({ params, searchParams }: PageProps<"/admin/sondaggi/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const actor = await requirePageActor("content:manage");
  const poll = await loadById(id, (pollId) => adminGetPoll(actor, pollId));
  const locked = poll.status !== "BOZZA";
  return (
    <>
      <AdminTitle title={poll.question} back={{ href: "/admin/sondaggi", label: "Sondaggi" }} />
      <Flash value={param(sp, "esito")} messages={{ creato: "Sondaggio creato come bozza." }} />
      <div className="panel-grid">
        <div className="stack-col">
          <div className="panel">
            <PollForm
              initial={{
                id: poll.id,
                question: poll.question,
                description: poll.description ?? "",
                options: poll.options.map((o) => o.label).join("\n"),
                closesOn: poll.closesOn ?? "",
              }}
              locked={locked}
            />
          </div>
          {poll.status !== "BOZZA" ? (
            <section className="panel" aria-labelledby="risultati-sondaggio">
              <h2 id="risultati-sondaggio">Risultati</h2>
              <PollResults results={{ options: poll.options, totalVotes: poll.totalVotes }} votedOptionId={null} />
            </section>
          ) : null}
        </div>
        <div className="stack-col">
          <section className="panel" aria-labelledby="stato-sondaggio">
            <h2 id="stato-sondaggio">Stato</h2>
            <p>
              <PollStatusBadge poll={poll} />
            </p>
            {poll.openedAt ? <p className="hint">Aperto il {formatStamp(poll.openedAt)}</p> : null}
            {poll.closedAt ? <p className="hint">Chiuso il {formatStamp(poll.closedAt)}</p> : null}
            {poll.status === "APERTO" ? (
              <ActionButton
                action={setPollStatusAction}
                fields={{ id: poll.id, to: "CHIUSO" }}
                label="Chiudi il sondaggio"
                confirm={{
                  title: "Chiudere il sondaggio?",
                  message: "Non si potrà più votare; sul sito resteranno visibili i risultati.",
                  confirmLabel: "Chiudi",
                }}
              />
            ) : (
              <ActionButton
                action={setPollStatusAction}
                fields={{ id: poll.id, to: "APERTO" }}
                label={poll.status === "BOZZA" ? "Apri il sondaggio" : "Riapri il sondaggio"}
                className="btn small"
                confirm={
                  poll.status === "BOZZA"
                    ? {
                        title: "Aprire il sondaggio?",
                        message:
                          "Comparirà nella pagina Partecipa e si potrà votare. Dopo l'apertura domanda e risposte non si possono più cambiare.",
                        confirmLabel: "Apri",
                      }
                    : undefined
                }
              />
            )}
          </section>
          <section className="panel" aria-labelledby="elimina-sondaggio">
            <h2 id="elimina-sondaggio">Elimina</h2>
            <ActionButton
              action={deletePollAction}
              fields={{ id: poll.id }}
              label="Elimina il sondaggio"
              danger
              confirm={{
                title: "Eliminare il sondaggio?",
                message:
                  poll.totalVotes > 0
                    ? `Verranno eliminati anche i ${poll.totalVotes} voti ricevuti. L'operazione non si può annullare.`
                    : "Il sondaggio verrà eliminato definitivamente.",
                confirmLabel: "Elimina definitivamente",
              }}
            />
          </section>
        </div>
      </div>
    </>
  );
}
