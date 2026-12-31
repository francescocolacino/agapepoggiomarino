import type { Metadata } from "next";
import Link from "next/link";
import { EventCard } from "@/components/site/EventCard";
import { EventFilters, ViewSwitch } from "@/components/site/EventFilters";
import { PageIntro } from "@/components/site/PageIntro";
import { param, slugParam, type SearchParams } from "@/lib/search-params";
import { plural } from "@/lib/text";
import { listCategories, listUpcomingEvents } from "@/server/services/events";
import { pageMetadata } from "@/server/seo";

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }): Promise<Metadata> {
  const sp = await searchParams;
  return pageMetadata({
    title: "Eventi",
    description: "Gli appuntamenti in programma dell'Associazione Agape Poggiomarino.",
    path: "/eventi",
    // Ricerche e filtri: utili ai visitatori, non come pagine separate nei motori di ricerca.
    noindex: Boolean(param(sp, "q") || slugParam(sp, "categoria")),
  });
}

export default async function EventsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const q = param(sp, "q");
  const category = slugParam(sp, "categoria");
  const [events, categories] = await Promise.all([
    listUpcomingEvents({ q: q || undefined, category: category || undefined }),
    listCategories(),
  ]);
  const filtered = Boolean(q || category);

  return (
    <>
      <PageIntro title="Eventi" lead="Tutti gli appuntamenti in programma dell'associazione." />
      <section className="section" aria-label="Elenco degli eventi">
        <div className="container">
          <div className="toolbar">
            <EventFilters action="/eventi" categories={categories} q={q} category={category} />
            <ViewSwitch current="elenco" />
          </div>
          <p className="result-count" role="status">
            {filtered
              ? `${plural(events.length, "evento trovato", "eventi trovati")} con i filtri scelti.`
              : `${plural(events.length, "evento in programma", "eventi in programma")}.`}
          </p>
          {events.length ? (
            <ul className="grid">
              {events.map((event) => (
                <li key={event.id}>
                  <EventCard event={event} headingLevel={2} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              {filtered ? (
                <>
                  <h2>Nessun evento corrisponde alla ricerca</h2>
                  <p>Prova con parole diverse o scegli un&apos;altra categoria.</p>
                  <p>
                    <Link className="btn subtle" href="/eventi">
                      Mostra tutti gli eventi
                    </Link>
                  </p>
                </>
              ) : (
                <>
                  <h2>Nessun evento in programma</h2>
                  <p>I prossimi appuntamenti verranno pubblicati qui non appena saranno confermati.</p>
                  <p>
                    <Link href="/newsletter">Iscriviti alla newsletter</Link> per ricevere gli aggiornamenti.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
