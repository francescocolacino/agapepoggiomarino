import Link from "next/link";
import type { ReactNode } from "react";
import { absoluteUrl } from "@/server/security";
import { JsonLd } from "./JsonLd";

type Crumb = { href: string; label: string };

/** Intestazione delle pagine interne: percorso (breadcrumb), titolo h1 e testo introduttivo. */
export function PageIntro({
  title,
  lead,
  crumbs = [],
  children,
}: {
  title: string;
  lead?: string | null;
  crumbs?: Crumb[];
  children?: ReactNode;
}) {
  // Stesso percorso anche come dati strutturati (BreadcrumbList) per i motori di ricerca.
  const trail = [{ href: "/", label: "Home" }, ...crumbs];
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      ...trail.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.label, item: absoluteUrl(c.href) })),
      { "@type": "ListItem", position: trail.length + 1, name: title },
    ],
  };
  return (
    <div className="page-intro">
      <JsonLd data={breadcrumbData} />
      <div className="container">
        <nav aria-label="Percorso" className="breadcrumb">
          <ol>
            <li>
              <Link href="/">Home</Link>
            </li>
            {crumbs.map((c) => (
              <li key={c.href}>
                <Link href={c.href}>{c.label}</Link>
              </li>
            ))}
            <li aria-current="page">{title}</li>
          </ol>
        </nav>
        <h1>{title}</h1>
        {lead ? <p className="lead">{lead}</p> : null}
        {children}
      </div>
    </div>
  );
}
