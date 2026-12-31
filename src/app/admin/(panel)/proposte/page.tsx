import type { Metadata } from "next";
import Link from "next/link";
import { AdminTitle, Flash, formatStamp, Pagination, withQuery } from "@/components/admin/AdminUi";
import { ProposalBadge } from "@/components/admin/ParticipationForms";
import { intParam, param } from "@/lib/search-params";
import { PROPOSAL_STATUS_LABELS, PROPOSAL_STATUSES, type ProposalStatus } from "@/lib/validation";
import { requirePageActor } from "@/server/authz";
import { adminListProposals, PROPOSAL_RETENTION_MONTHS } from "@/server/services/proposals";

export const metadata: Metadata = { title: "Proposte dei cittadini" };

export default async function AdminProposalsPage({ searchParams }: PageProps<"/admin/proposte">) {
  const sp = await searchParams;
  const actor = await requirePageActor("proposals:manage");
  const rawStatus = param(sp, "stato");
  const status = (PROPOSAL_STATUSES as readonly string[]).includes(rawStatus) ? (rawStatus as ProposalStatus) : undefined;
  const result = await adminListProposals(actor, { status, page: intParam(sp, "pagina") });
  return (
    <>
      <AdminTitle
        title="Proposte dei cittadini"
        lead={`Idee arrivate dal modulo «Proponi un'iniziativa». Non sono pubbliche e si cancellano da sole ${PROPOSAL_RETENTION_MONTHS} mesi dopo l'invio.`}
      >
        <Link className="btn subtle" href="/partecipa" prefetch={false}>
          Apri il modulo sul sito
        </Link>
      </AdminTitle>
      <Flash value={param(sp, "esito")} messages={{ eliminata: "Proposta eliminata." }} />

      <nav className="view-switch many" aria-label="Filtra per stato">
        <Link href="/admin/proposte" aria-current={status ? undefined : "page"}>
          Tutte
        </Link>
        {PROPOSAL_STATUSES.map((s) => (
          <Link key={s} href={`/admin/proposte?stato=${s}`} aria-current={status === s ? "page" : undefined}>
            {PROPOSAL_STATUS_LABELS[s]}
          </Link>
        ))}
      </nav>

      <p role="status" className="result-count">
        {result.total === 1 ? "1 proposta" : `${result.total} proposte`}
      </p>

      {result.items.length ? (
        <>
          <div className="table-wrap panel">
            <table className="data-table">
              <caption className="visually-hidden">Elenco delle proposte</caption>
              <thead>
                <tr>
                  <th scope="col">Proposta</th>
                  <th scope="col">Stato</th>
                  <th scope="col">Contatto</th>
                  <th scope="col">Ricevuta il</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link href={`/admin/proposte/${item.id}`}>{item.title}</Link>
                    </td>
                    <td>
                      <ProposalBadge status={item.status} />
                    </td>
                    <td>{item.hasContact ? "Email lasciata" : "—"}</td>
                    <td>{formatStamp(item.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={result.page}
            pageCount={result.pageCount}
            href={(p) => withQuery("/admin/proposte", { stato: status, pagina: p > 1 ? p : undefined })}
          />
        </>
      ) : (
        <div className="panel empty-state">
          <h2>Nessuna proposta</h2>
          <p>Le idee inviate dal sito compariranno qui.</p>
        </div>
      )}
    </>
  );
}
