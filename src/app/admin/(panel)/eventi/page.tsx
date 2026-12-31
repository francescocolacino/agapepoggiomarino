import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { AdminTitle, Flash, formatStamp, Pagination, withQuery } from "@/components/admin/AdminUi";
import { StatusBadge } from "@/components/site/EventCard";
import { describeSchedule } from "@/lib/dates";
import { EVENT_STATUSES, STATUS_LABELS, type EventStatus } from "@/lib/event-rules";
import { intParam, param } from "@/lib/search-params";
import { requirePageActor } from "@/server/authz";
import { adminListEvents } from "@/server/services/events";

export const metadata: Metadata = { title: "Eventi" };

export default async function AdminEventsPage({ searchParams }: PageProps<"/admin/eventi">) {
  const sp = await searchParams;
  const actor = await requirePageActor("content:manage");
  const rawStatus = param(sp, "stato");
  const status = (EVENT_STATUSES as readonly string[]).includes(rawStatus) ? (rawStatus as EventStatus) : undefined;
  const q = param(sp, "q");
  const result = await adminListEvents(actor, { status, q, page: intParam(sp, "pagina") });

  return (
    <>
      <AdminTitle title="Eventi" lead="Bozze, eventi pubblicati, annullati, rinviati e archiviati.">
        <Link className="btn" href="/admin/eventi/nuovo">
          Nuovo evento
        </Link>
      </AdminTitle>
      <Flash value={param(sp, "esito")} messages={{ eliminato: "Bozza eliminata." }} />

      <Form action="/admin/eventi" className="filters" role="search" aria-label="Filtra gli eventi">
        <div className="field">
          <label htmlFor="filtro-q">Cerca</label>
          <input id="filtro-q" name="q" type="search" className="input" defaultValue={q} />
        </div>
        <div className="field">
          <label htmlFor="filtro-stato">Stato</label>
          <select id="filtro-stato" name="stato" className="input" defaultValue={status ?? ""}>
            <option value="">Tutti</option>
            {EVENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn subtle">
          Filtra
        </button>
      </Form>

      <p role="status" className="result-count">
        {result.total === 1 ? "1 evento" : `${result.total} eventi`}
      </p>

      {result.items.length ? (
        <div className="table-wrap panel">
          <table className="data-table">
            <caption className="visually-hidden">Elenco degli eventi</caption>
            <thead>
              <tr>
                <th scope="col">Evento</th>
                <th scope="col">Data</th>
                <th scope="col">Stato</th>
                <th scope="col">Ultima modifica</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((e) => {
                const { date, time } = describeSchedule(e.schedule);
                return (
                  <tr key={e.id}>
                    <td>
                      <Link href={`/admin/eventi/${e.id}`}>{e.title}</Link>
                      {e.category ? <span className="sub">{e.category.name}</span> : null}
                    </td>
                    <td>
                      {date}
                      {time ? <span className="sub">{time}</span> : null}
                    </td>
                    <td>
                      <StatusBadge status={e.status} publicView={false} />
                    </td>
                    <td>{formatStamp(e.updatedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <h2>Nessun evento trovato</h2>
          <p>{q || status ? "Prova a cambiare i filtri." : "Crea il primo evento con il pulsante «Nuovo evento»."}</p>
        </div>
      )}
      <Pagination
        page={result.page}
        pageCount={result.pageCount}
        href={(p) => withQuery("/admin/eventi", { q, stato: status, pagina: p > 1 ? p : undefined })}
      />
    </>
  );
}
