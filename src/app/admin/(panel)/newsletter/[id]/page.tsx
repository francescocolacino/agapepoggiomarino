import type { Metadata } from "next";
import { deleteCampaignAction, sendTestAction } from "@/actions/admin/management";
import { ActionButton } from "@/components/admin/ActionButton";
import { AdminTitle, Flash, formatStamp } from "@/components/admin/AdminUi";
import { CampaignBadge } from "@/components/admin/CampaignBadge";
import { CampaignForm, SendCampaignForm, SendProgress } from "@/components/admin/ManagementForms";
import { Markdown } from "@/components/ui/Markdown";
import { can } from "@/lib/permissions";
import { param } from "@/lib/search-params";
import { loadById } from "@/server/admin-page";
import { requirePageActor } from "@/server/authz";
import { adminGetCampaign, isSendingEnabled, subscriberStats } from "@/server/services/newsletter";

export const metadata: Metadata = { title: "Newsletter" };

export default async function CampaignPage({ params, searchParams }: PageProps<"/admin/newsletter/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const actor = await requirePageActor("newsletter:draft");
  const { campaign, metrics } = await loadById(id, (campaignId) => adminGetCampaign(actor, campaignId));
  const stats = await subscriberStats(actor);
  const canSend = can(actor.role, "newsletter:send");
  const sendingEnabled = isSendingEnabled();
  const isDraft = campaign.status === "DRAFT";

  return (
    <>
      <AdminTitle title={campaign.subject} back={{ href: "/admin/newsletter", label: "Newsletter" }} />
      <Flash value={param(sp, "esito")} messages={{ creata: "Bozza creata." }} />
      <p>
        <CampaignBadge status={campaign.status} />
      </p>

      {isDraft ? (
        <div className="panel-grid">
          <div className="panel">
            <h2>Testo</h2>
            <CampaignForm initial={{ id: campaign.id, subject: campaign.subject, body: campaign.body }} />
          </div>
          <div className="stack-col">
            <section className="panel" aria-labelledby="prova">
              <h2 id="prova">1. Invia una prova</h2>
              <p className="hint">
                La prova arriva solo a {actor.email}. Salva il testo prima di inviarla.
                {campaign.testSentAt ? ` Ultima prova: ${formatStamp(campaign.testSentAt)}.` : ""}
              </p>
              <ActionButton action={sendTestAction} fields={{ id: campaign.id }} label="Inviami una prova" pendingLabel="Invio della prova…" />
            </section>
            <section className="panel" aria-labelledby="invio">
              <h2 id="invio">2. Invia agli iscritti</h2>
              {!canSend ? (
                <p className="hint">Solo un Amministratore può inviare la newsletter agli iscritti.</p>
              ) : !sendingEnabled ? (
                <div className="notice warning">
                  <strong>Invio reale disattivato in questo ambiente.</strong>
                  <p>Si attiva solo in produzione con NEWSLETTER_SENDING_ENABLED=true, dopo la verifica del provider email.</p>
                </div>
              ) : stats.confirmed === 0 ? (
                <p className="hint">Non ci sono ancora iscritti confermati.</p>
              ) : !campaign.testSentAt ? (
                <p className="hint">Prima dell&apos;invio agli iscritti mandati una prova e controllala.</p>
              ) : (
                <SendCampaignForm id={campaign.id} recipients={stats.confirmed} subject={campaign.subject} />
              )}
            </section>
            <section className="panel" aria-labelledby="elimina-campagna">
              <h2 id="elimina-campagna">Elimina</h2>
              <ActionButton
                action={deleteCampaignAction}
                fields={{ id: campaign.id }}
                label="Elimina la bozza"
                danger
                confirm={{ title: "Eliminare la bozza?", message: `«${campaign.subject}» verrà eliminata.`, confirmLabel: "Elimina" }}
              />
            </section>
          </div>
        </div>
      ) : (
        <section className="panel" aria-labelledby="esito-invio">
          <h2 id="esito-invio">Invio</h2>
          {campaign.status === "SENDING" && canSend && sendingEnabled ? (
            <SendProgress campaignId={campaign.id} total={campaign.recipientCount} initialRemaining={metrics.pending} />
          ) : null}
          <dl className="meta-list">
            <dt>Destinatari</dt>
            <dd>{campaign.recipientCount}</dd>
            <dt>Inviate</dt>
            <dd>{metrics.sent}</dd>
            <dt>In attesa</dt>
            <dd>{metrics.pending}</dd>
            <dt>Non riuscite</dt>
            <dd>{metrics.failed}</dd>
            <dt>Saltate (disiscritti nel frattempo)</dt>
            <dd>{metrics.skipped}</dd>
            <dt>Avviato</dt>
            <dd>{formatStamp(campaign.sendStartedAt)}</dd>
            <dt>Completato</dt>
            <dd>{formatStamp(campaign.sentAt)}</dd>
          </dl>
        </section>
      )}

      <section className="panel" aria-labelledby="anteprima">
        <h2 id="anteprima">Anteprima del testo salvato</h2>
        <div className="preview-box">
          <p>
            <strong>Oggetto:</strong> {campaign.subject}
          </p>
          <Markdown>{campaign.body}</Markdown>
          <p className="hint">In fondo all&apos;email viene aggiunto il link per annullare l&apos;iscrizione.</p>
        </div>
      </section>
    </>
  );
}
