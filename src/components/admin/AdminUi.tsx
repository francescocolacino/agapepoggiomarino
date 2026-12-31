import Link from "next/link";
import type { ReactNode } from "react";

/** Titolo della pagina admin, con link di ritorno e azioni principali. */
export function AdminTitle({
  title,
  lead,
  back,
  children,
}: {
  title: string;
  lead?: ReactNode;
  back?: { href: string; label: string };
  children?: ReactNode;
}) {
  return (
    <div className="admin-title">
      <div>
        {back ? (
          <Link className="back" href={back.href}>
            ← {back.label}
          </Link>
        ) : null}
        <h1>{title}</h1>
        {lead ? <p>{lead}</p> : null}
      </div>
      {children ? <div className="row-actions">{children}</div> : null}
    </div>
  );
}

/** Esito di un'operazione che ha cambiato pagina (es. ?esito=creato dopo un redirect). */
export function Flash({ value, messages }: { value: string; messages: Record<string, string> }) {
  const message = messages[value];
  return (
    <div role="status">
      {message ? (
        <div className="notice success">
          <p>{message}</p>
        </div>
      ) : null}
    </div>
  );
}

export function Pagination({ page, pageCount, href }: { page: number; pageCount: number; href: (page: number) => string }) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pagine">
      <ul className="pagination">
        {page > 1 ? (
          <li>
            <Link className="btn subtle small" href={href(page - 1)}>
              ← Precedente
            </Link>
          </li>
        ) : null}
        <li aria-current="page">
          Pagina {page} di {pageCount}
        </li>
        {page < pageCount ? (
          <li>
            <Link className="btn subtle small" href={href(page + 1)}>
              Successiva →
            </Link>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}

/** Stato di album e sezioni della storia. */
export function PublishBadge({ status }: { status: "BOZZA" | "PUBBLICATO" }) {
  return status === "PUBBLICATO" ? (
    <span className="status-badge pubblicato">Pubblicato</span>
  ) : (
    <span className="status-badge bozza">Bozza</span>
  );
}

/** Data e ora brevi per le tabelle admin, nel fuso dell'associazione. */
export function formatStamp(value: Date | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(value);
}

/** Costruisce un URL con query string, omettendo i valori vuoti. */
export function withQuery(path: string, query: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}
