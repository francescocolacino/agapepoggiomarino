import type { Metadata } from "next";
import Link from "next/link";
import { AdminTitle, Flash } from "@/components/admin/AdminUi";
import { PollStatusBadge } from "@/components/admin/PollStatusBadge";
import { formatDateKey } from "@/lib/dates";
import { param } from "@/lib/search-params";
import { requirePageActor } from "@/server/authz";
import { adminListPolls } from "@/server/services/polls";

export const metadata: Metadata = { title: "Sondaggi" };

export default async function AdminPollsPage({ searchParams }: PageProps<"/admin/sondaggi">) {
  const sp = await searchParams;
  const actor = await requirePageActor("content:manage");
  const polls = await adminListPolls(actor);
  return (
    <>
      <AdminTitle
        title="Sondaggi"
        lead="Domande brevi per scegliere le prossime attività. I sondaggi sono indicativi: un voto per dispositivo, senza registrazione."
      >
        <Link className="btn" href="/admin/sondaggi/nuovo">
          Nuovo sondaggio
        </Link>
        <Link className="btn subtle" href="/partecipa" prefetch={false}>
          Apri sul sito
        </Link>
      </AdminTitle>
      <Flash value={param(sp, "esito")} messages={{ eliminato: "Sondaggio eliminato." }} />
      {polls.length ? (
        <div className="table-wrap panel">
          <table className="data-table">
            <caption className="visually-hidden">Elenco dei sondaggi</caption>
            <thead>
              <tr>
                <th scope="col">Domanda</th>
                <th scope="col">Stato</th>
                <th scope="col">Voti</th>
                <th scope="col">Ultimo giorno</th>
              </tr>
            </thead>
            <tbody>
              {polls.map((poll) => (
                <tr key={poll.id}>
                  <td>
                    <Link href={`/admin/sondaggi/${poll.id}`}>{poll.question}</Link>
                  </td>
                  <td>
                    <PollStatusBadge poll={poll} />
                  </td>
                  <td>{poll.totalVotes}</td>
                  <td>{poll.closesOn ? formatDateKey(poll.closesOn, false) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="panel empty-state">
          <h2>Nessun sondaggio</h2>
          <p>Crea una domanda con 2–10 risposte: resta in bozza finché non la apri.</p>
        </div>
      )}
    </>
  );
}
