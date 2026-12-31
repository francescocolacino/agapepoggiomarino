import type { Metadata } from "next";
import { deleteProposalAction } from "@/actions/admin/participation";
import { ActionButton } from "@/components/admin/ActionButton";
import { AdminTitle, formatStamp } from "@/components/admin/AdminUi";
import { ProposalBadge, ProposalReviewForm } from "@/components/admin/ParticipationForms";
import { loadById } from "@/server/admin-page";
import { requirePageActor } from "@/server/authz";
import { adminGetProposal } from "@/server/services/proposals";

export const metadata: Metadata = { title: "Proposta" };

export default async function ProposalPage({ params }: PageProps<"/admin/proposte/[id]">) {
  const { id } = await params;
  const actor = await requirePageActor("proposals:manage");
  const proposal = await loadById(id, (proposalId) => adminGetProposal(actor, proposalId));
  return (
    <>
      <AdminTitle title={proposal.title} back={{ href: "/admin/proposte", label: "Proposte dei cittadini" }} />
      <div className="panel-grid">
        <div className="stack-col">
          <section className="panel" aria-labelledby="testo-proposta">
            <h2 id="testo-proposta">La proposta</h2>
            <p>
              <ProposalBadge status={proposal.status} />
            </p>
            {/* Testo libero del cittadino: mostrato come testo semplice, a capo compresi. */}
            <p className="pre-line">{proposal.description}</p>
            <dl className="meta-list">
              <div>
                <dt>Ricevuta il</dt>
                <dd>{formatStamp(proposal.createdAt)}</dd>
              </div>
              <div>
                <dt>Nome</dt>
                <dd>{proposal.name ?? "Non indicato"}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{proposal.email ? <a href={`mailto:${proposal.email}`}>{proposal.email}</a> : "Non indicata"}</dd>
              </div>
              <div>
                <dt>Informativa accettata</dt>
                <dd>
                  versione {proposal.consentVersion}, il {formatStamp(proposal.consentAt)}
                </dd>
              </div>
            </dl>
          </section>
        </div>
        <div className="stack-col">
          <section className="panel" aria-labelledby="valuta-proposta">
            <h2 id="valuta-proposta">Valutazione</h2>
            <ProposalReviewForm id={proposal.id} status={proposal.status} internalNote={proposal.internalNote ?? ""} />
          </section>
          <section className="panel" aria-labelledby="elimina-proposta">
            <h2 id="elimina-proposta">Elimina</h2>
            <p className="hint">Da usare anche quando chi l&apos;ha inviata chiede la cancellazione dei suoi dati.</p>
            <ActionButton
              action={deleteProposalAction}
              fields={{ id: proposal.id }}
              label="Elimina la proposta"
              danger
              confirm={{
                title: "Eliminare la proposta?",
                message: "La proposta e gli eventuali dati di contatto verranno cancellati definitivamente.",
                confirmLabel: "Elimina definitivamente",
              }}
            />
          </section>
        </div>
      </div>
    </>
  );
}
