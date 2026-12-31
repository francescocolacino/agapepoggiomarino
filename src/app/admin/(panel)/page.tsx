import type { Metadata } from "next";
import Link from "next/link";
import { AdminTitle } from "@/components/admin/AdminUi";
import { can } from "@/lib/permissions";
import { describeSchedule } from "@/lib/dates";
import { param } from "@/lib/search-params";
import { requirePageActor } from "@/server/authz";
import { dashboardCounts } from "@/server/services/admin";
import { listUpcomingEvents } from "@/server/services/events";
import { isSendingEnabled } from "@/server/services/newsletter";
import { countOpenPolls } from "@/server/services/polls";
import { countNewProposals } from "@/server/services/proposals";
import { getSiteSettings } from "@/server/services/settings";
import { ownTwoFactorStatus } from "@/server/services/users";

export const metadata: Metadata = { title: "Panoramica" };

export default async function DashboardPage({ searchParams }: PageProps<"/admin">) {
  const sp = await searchParams;
  const actor = await requirePageActor("content:manage");
  const canReadProposals = can(actor.role, "proposals:manage");
  const [counts, settings, upcoming, twoFactor, openPolls, newProposals] = await Promise.all([
    dashboardCounts(actor),
    getSiteSettings(),
    listUpcomingEvents({ limit: 5 }),
    ownTwoFactorStatus(actor),
    countOpenPolls(),
    canReadProposals ? countNewProposals(actor) : Promise.resolve(0),
  ]);
  const isAdmin = can(actor.role, "settings:manage");

  // Cose da completare prima di aprire il sito al pubblico: nessun dato viene inventato.
  const todo: { text: string; href?: string }[] = [];
  if (newProposals > 0) {
    todo.push({
      text: newProposals === 1 ? "C'è 1 nuova proposta dei cittadini da leggere." : `Ci sono ${newProposals} nuove proposte dei cittadini da leggere.`,
      href: "/admin/proposte?stato=NUOVA",
    });
  }
  if (isAdmin && !twoFactor.enabled) todo.push({ text: "Proteggi il tuo account con la verifica in due passaggi.", href: "/admin/account#verifica" });
  if (!settings.newsletterOpen) todo.push({ text: "Pubblica l'informativa privacy: finché manca, le iscrizioni alla newsletter e le proposte dei cittadini restano chiuse.", href: "/admin/impostazioni#testi-legali" });
  if (!settings.cookiePolicy.trim()) todo.push({ text: "Pubblica l'informativa cookie.", href: "/admin/impostazioni#testi-legali" });
  if (!settings.contactEmail && !settings.contactPhone && !settings.addressText) todo.push({ text: "Aggiungi almeno un contatto ufficiale verificato (email, telefono o sede).", href: "/admin/impostazioni" });
  if (!settings.heroMedia) todo.push({ text: "Scegli una fotografia autentica per la homepage (ora è mostrato il logo).", href: "/admin/impostazioni" });

  return (
    <>
      <AdminTitle title={`Ciao, ${actor.name}`} lead="Panoramica dei contenuti del sito.">
        <Link className="btn" href="/admin/eventi/nuovo">
          Nuovo evento
        </Link>
        <Link className="btn subtle" href="/admin/archivio/nuovo">
          Nuovo album
        </Link>
      </AdminTitle>
      {param(sp, "avviso") === "permessi" ? (
        <div className="notice warning" role="alert">
          <strong>Sezione non disponibile per il tuo ruolo.</strong>
          <p>Chiedi a un Amministratore se ti serve l&apos;accesso.</p>
        </div>
      ) : null}

      <section aria-labelledby="conteggi">
        <h2 id="conteggi" className="visually-hidden">
          Conteggi
        </h2>
        <ul className="stat-grid">
          <li className="stat">
            <span>Eventi pubblicati</span>
            <strong>{counts.publishedEvents}</strong>
          </li>
          <li className="stat">
            <span>Eventi in bozza</span>
            <strong>{counts.draftEvents}</strong>
          </li>
          <li className="stat">
            <span>Album pubblicati</span>
            <strong>{counts.publishedAlbums}</strong>
          </li>
          <li className="stat">
            <span>Iscritti alla newsletter</span>
            <strong>{counts.confirmedSubscribers}</strong>
          </li>
          <li className="stat">
            <span>Sondaggi aperti</span>
            <strong>{openPolls}</strong>
          </li>
        </ul>
      </section>

      <div className="panel-grid">
        <section className="panel" aria-labelledby="prossimi">
          <h2 id="prossimi">Prossimi eventi sul sito</h2>
          {upcoming.length ? (
            <ul className="stack" style={{ listStyle: "none", padding: 0 }}>
              {upcoming.map((e) => {
                const { date, time } = describeSchedule(e.schedule);
                return (
                  <li key={e.id}>
                    <Link href={`/admin/eventi/${e.id}`}>{e.title}</Link>
                    <span className="hint" style={{ display: "block" }}>
                      {date}
                      {time ? ` · ${time}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="hint">Nessun evento in programma pubblicato.</p>
          )}
        </section>
        <section className="panel" aria-labelledby="da-fare">
          <h2 id="da-fare">Da completare</h2>
          {todo.length ? (
            <ul className="stack">
              {todo.map((t) => (
                <li key={t.text}>{t.href && isAdmin ? <Link href={t.href}>{t.text}</Link> : t.text}</li>
              ))}
            </ul>
          ) : (
            <p className="hint">Le informazioni essenziali del sito sono complete.</p>
          )}
          <p className="hint">
            Invio reale della newsletter: <strong>{isSendingEnabled() ? "attivo" : "disattivato in questo ambiente"}</strong>.
          </p>
        </section>
      </div>
    </>
  );
}
