import type { Metadata } from "next";
import Link from "next/link";
import { AdminTitle, Flash, formatStamp } from "@/components/admin/AdminUi";
import { CampaignBadge } from "@/components/admin/CampaignBadge";
import { can } from "@/lib/permissions";
import { param } from "@/lib/search-params";
import { requirePageActor } from "@/server/authz";
import { adminListCampaigns, isSendingEnabled, subscriberStats } from "@/server/services/newsletter";
import { getSiteSettings } from "@/server/services/settings";

export const metadata: Metadata = { title: "Newsletter" };

export default async function NewsletterPage({ searchParams }: PageProps<"/admin/newsletter">) {
  const sp = await searchParams;
  const actor = await requirePageActor("newsletter:draft");
  const [stats, campaigns, settings] = await Promise.all([subscriberStats(actor), adminListCampaigns(actor), getSiteSettings()]);

  return (
    <>
      <AdminTitle title="Newsletter" lead="Prepara le comunicazioni per gli iscritti. Solo un Amministratore può inviarle.">
        <Link className="btn" href="/admin/newsletter/nuova">
          Nuova newsletter
        </Link>
        {can(actor.role, "newsletter:subscribers") ? (
          <Link className="btn subtle" href="/admin/iscritti">
            Iscritti
          </Link>
        ) : null}
      </AdminTitle>
      <Flash value={param(sp, "esito")} messages={{ eliminata: "Bozza eliminata." }} />

      {!settings.newsletterOpen ? (
        <div className="notice warning">
          <strong>Iscrizioni chiuse.</strong>
          <p>Il modulo di iscrizione resta chiuso finché non viene pubblicata l&apos;informativa privacy (Impostazioni → Testi legali).</p>
        </div>
      ) : null}
      {!isSendingEnabled() ? (
        <div className="notice warning">
          <strong>Invio reale disattivato in questo ambiente.</strong>
          <p>
            Puoi preparare le bozze e inviare prove al tuo indirizzo. L&apos;invio agli iscritti si attiva solo in produzione, dopo
            aver configurato il provider email (NEWSLETTER_SENDING_ENABLED=true).
          </p>
        </div>
      ) : null}

      <ul className="stat-grid">
        <li className="stat">
          <span>Iscritti confermati</span>
          <strong>{stats.confirmed}</strong>
        </li>
        <li className="stat">
          <span>In attesa di conferma</span>
          <strong>{stats.pending}</strong>
        </li>
        <li className="stat">
          <span>Disiscritti</span>
          <strong>{stats.unsubscribed}</strong>
        </li>
      </ul>

      {campaigns.length ? (
        <div className="table-wrap panel">
          <table className="data-table">
            <caption className="visually-hidden">Newsletter</caption>
            <thead>
              <tr>
                <th scope="col">Oggetto</th>
                <th scope="col">Stato</th>
                <th scope="col">Creata</th>
                <th scope="col">Inviata</th>
                <th scope="col">Destinatari</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/admin/newsletter/${c.id}`}>{c.subject}</Link>
                  </td>
                  <td>
                    <CampaignBadge status={c.status} />
                  </td>
                  <td>{formatStamp(c.createdAt)}</td>
                  <td>{formatStamp(c.sentAt)}</td>
                  <td>{c.status === "DRAFT" ? "—" : c.recipientCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <h2>Nessuna newsletter</h2>
          <p>Crea la prima bozza con il pulsante «Nuova newsletter».</p>
        </div>
      )}
    </>
  );
}
