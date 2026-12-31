import type { Metadata } from "next";
import Form from "next/form";
import { AdminTitle, formatStamp, Pagination, withQuery } from "@/components/admin/AdminUi";
import { intParam, param } from "@/lib/search-params";
import { requirePageActor } from "@/server/authz";
import { adminListSubscribers } from "@/server/services/newsletter";

export const metadata: Metadata = { title: "Iscritti newsletter" };

const STATUS = { PENDING: "In attesa di conferma", CONFIRMED: "Confermato", UNSUBSCRIBED: "Disiscritto" } as const;
type Status = keyof typeof STATUS;

const SOURCES: Record<string, string> = { home: "Homepage", "pagina-newsletter": "Pagina newsletter", api: "API" };

export default async function SubscribersPage({ searchParams }: PageProps<"/admin/iscritti">) {
  const sp = await searchParams;
  const actor = await requirePageActor("newsletter:subscribers");
  const rawStatus = param(sp, "stato");
  const status = Object.hasOwn(STATUS, rawStatus) ? (rawStatus as Status) : undefined;
  const q = param(sp, "q", 254);
  const result = await adminListSubscribers(actor, { q, status, page: intParam(sp, "pagina") });

  return (
    <>
      <AdminTitle
        title="Iscritti newsletter"
        lead="Dati personali: consultali solo per gestire la newsletter. Per ogni iscritto sono registrati origine e versione dell'informativa accettata."
        back={{ href: "/admin/newsletter", label: "Newsletter" }}
      />

      <Form action="/admin/iscritti" className="filters" role="search" aria-label="Cerca tra gli iscritti">
        <div className="field">
          <label htmlFor="filtro-q">Email</label>
          <input id="filtro-q" name="q" type="search" className="input" defaultValue={q} />
        </div>
        <div className="field">
          <label htmlFor="filtro-stato">Stato</label>
          <select id="filtro-stato" name="stato" className="input" defaultValue={status ?? ""}>
            <option value="">Tutti</option>
            {Object.entries(STATUS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn subtle">
          Cerca
        </button>
      </Form>

      <p role="status" className="result-count">
        {result.total === 1 ? "1 iscritto" : `${result.total} iscritti`}
      </p>

      {result.items.length ? (
        <div className="table-wrap panel">
          <table className="data-table">
            <caption className="visually-hidden">Iscritti alla newsletter</caption>
            <thead>
              <tr>
                <th scope="col">Email</th>
                <th scope="col">Stato</th>
                <th scope="col">Origine</th>
                <th scope="col">Informativa</th>
                <th scope="col">Consenso</th>
                <th scope="col">Conferma</th>
                <th scope="col">Disiscrizione</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((s) => (
                <tr key={s.id}>
                  <td>{s.email}</td>
                  <td>{STATUS[s.status]}</td>
                  <td>{SOURCES[s.source] ?? s.source}</td>
                  <td>{s.consentVersion}</td>
                  <td>{formatStamp(s.consentAt)}</td>
                  <td>{formatStamp(s.confirmedAt)}</td>
                  <td>{formatStamp(s.unsubscribedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <h2>Nessun iscritto trovato</h2>
        </div>
      )}
      <Pagination
        page={result.page}
        pageCount={result.pageCount}
        href={(p) => withQuery("/admin/iscritti", { q, stato: status, pagina: p > 1 ? p : undefined })}
      />

      <section className="panel" aria-labelledby="esporta">
        <h2 id="esporta">Esporta</h2>
        <p className="hint">
          Scarica un file CSV con gli iscritti confermati. L&apos;esportazione viene registrata nel registro attività: conserva il
          file in modo sicuro e cancellalo quando non serve più.
        </p>
        <form method="post" action="/api/admin/newsletter/export">
          <button type="submit" className="btn subtle">
            Esporta gli iscritti confermati (CSV)
          </button>
        </form>
      </section>
    </>
  );
}
