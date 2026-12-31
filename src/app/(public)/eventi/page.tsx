import type { Metadata } from "next";
import Link from "next/link";
import { Pagination } from "@/components/admin/AdminUi";
import { EventCard } from "@/components/site/EventCard";
import { EventFilters, ViewSwitch } from "@/components/site/EventFilters";
import { PageIntro } from "@/components/site/PageIntro";
import { intParam, param, slugParam, type SearchParams } from "@/lib/search-params";
import { plural } from "@/lib/text";
import { listCategories, listPastEvents, listUpcomingEvents } from "@/server/services/events";
import { pageMetadata } from "@/server/seo";

type Props = { searchParams: Promise<SearchParams> };

/** Parametri della vista "Eventi passati": ?periodo=passati, con filtri e pagina facoltativi. */
function pastHref(q: string, category: string, page = 1) {
  const params = new URLSearchParams({ periodo: "passati" });
  if (q) params.set("q", q);
  if (category) params.set("categoria", category);
  if (page > 1) params.set("pagina", String(page));
  return `/eventi?${params}`;
}

function readView(sp: SearchParams) {
  return {
    past: param(sp, "periodo", 10) === "passati",
    q: param(sp, "q"),
    category: slugParam(sp, "categoria"),
    page: intParam(sp, "pagina", 500) ?? 1,
  };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { past, q, category, page } = readView(await searchParams);
  // Ricerche e filtri: utili ai visitatori, non come pagine separate nei motori di ricerca.
  const noindex = Boolean(q || category);
  return past
    ? pageMetadata({
        title: page > 1 ? `Eventi passati (pagina ${page})` : "Eventi passati",
        description: "Gli eventi già svolti dell'Associazione Agape Poggiomarino, dal più recente.",
        path: pastHref("", "", page),
        noindex,
      })
    : pageMetadata({
        title: "Eventi",
        description: "Gli appuntamenti in programma dell'Associazione Agape Poggiomarino.",
        path: "/eventi",
        noindex,
      });
}

function PeriodSwitch({ past }: { past: boolean }) {
  return (
    <nav className="view-switch period-switch" aria-label="Periodo">
      <Link href="/eventi" aria-current={past ? undefined : "page"}>
        In programma
      </Link>
      <Link href="/eventi?periodo=passati" aria-current={past ? "page" : undefined}>
        Eventi passati
      </Link>
    </nav>
  );
}

export default async function EventsPage({ searchParams }: Props) {
  const { past, q, category, page } = readView(await searchParams);
  const filters = { q: q || undefined, category: category || undefined };
  const [result, categories] = await Promise.all([
    past ? listPastEvents({ ...filters, page }) : listUpcomingEvents(filters).then((items) => ({ items, total: items.length, page: 1, pageCount: 1 })),
    listCategories(),
  ]);
  const events = result.items;
  const filtered = Boolean(q || category);

  const count = past
    ? filtered
      ? `${plural(result.total, "evento passato trovato", "eventi passati trovati")} con i filtri scelti.`
      : `${plural(result.total, "evento passato", "eventi passati")}, dal più recente.`
    : filtered
      ? `${plural(result.total, "evento trovato", "eventi trovati")} con i filtri scelti.`
      : `${plural(result.total, "evento in programma", "eventi in programma")}.`;

  return (
    <>
      <PageIntro
        title={past ? "Eventi passati" : "Eventi"}
        lead={past ? "Gli appuntamenti che abbiamo già vissuto insieme." : "Tutti gli appuntamenti in programma dell'associazione."}
        crumbs={past ? [{ href: "/eventi", label: "Eventi" }] : undefined}
      />
      <section className="section" aria-label={past ? "Elenco degli eventi passati" : "Elenco degli eventi"}>
        <div className="container">
          <div className="toolbar">
            <EventFilters
              action="/eventi"
              categories={categories}
              q={q}
              category={category}
              hidden={past ? { periodo: "passati" } : {}}
            />
            <ViewSwitch current="elenco" />
          </div>
          <PeriodSwitch past={past} />
          <p className="result-count" role="status">
            {count}
          </p>
          {events.length ? (
            <>
              <ul className="grid">
                {events.map((event) => (
                  <li key={event.id}>
                    <EventCard event={event} headingLevel={2} />
                  </li>
                ))}
              </ul>
              {past ? (
                <Pagination page={result.page} pageCount={result.pageCount} href={(p) => pastHref(q, category, p)} />
              ) : null}
            </>
          ) : (
            <div className="empty-state">
              {filtered ? (
                <>
                  <h2>Nessun evento corrisponde alla ricerca</h2>
                  <p>Prova con parole diverse o scegli un&apos;altra categoria.</p>
                  <p>
                    <Link className="btn subtle" href={past ? "/eventi?periodo=passati" : "/eventi"}>
                      Mostra tutti gli eventi
                    </Link>
                  </p>
                </>
              ) : past ? (
                <>
                  <h2>Nessun evento passato</h2>
                  <p>Qui troverai gli appuntamenti già svolti.</p>
                  <p>
                    <Link href="/eventi">Guarda gli eventi in programma</Link>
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
