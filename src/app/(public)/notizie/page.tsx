import type { Metadata } from "next";
import Link from "next/link";
import { Pagination } from "@/components/admin/AdminUi";
import { NewsCard } from "@/components/site/NewsCard";
import { PageIntro } from "@/components/site/PageIntro";
import { intParam, param, type SearchParams } from "@/lib/search-params";
import { plural } from "@/lib/text";
import type { NewsKind } from "@/lib/validation";
import { listPublishedNews } from "@/server/services/news";
import { pageMetadata } from "@/server/seo";

type Props = { searchParams: Promise<SearchParams> };

const KINDS: Record<string, { kind: NewsKind; one: string; many: string }> = {
  notizie: { kind: "NOTIZIA", one: "notizia pubblicata", many: "notizie pubblicate" },
  comunicati: { kind: "COMUNICATO", one: "comunicato pubblicato", many: "comunicati pubblicati" },
};

function readView(sp: SearchParams) {
  const tipo = param(sp, "tipo", 20);
  return { tipo: tipo in KINDS ? tipo : "", page: intParam(sp, "pagina", 500) ?? 1 };
}

function href(tipo: string, page = 1) {
  const params = new URLSearchParams();
  if (tipo) params.set("tipo", tipo);
  if (page > 1) params.set("pagina", String(page));
  const query = params.toString();
  return query ? `/notizie?${query}` : "/notizie";
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { tipo, page } = readView(await searchParams);
  return pageMetadata({
    title: page > 1 ? `Notizie e comunicati (pagina ${page})` : "Notizie e comunicati",
    description: "Notizie, avvisi e comunicati dell'Associazione Agape Poggiomarino.",
    path: href(tipo, page),
    // I filtri per tipo servono ai visitatori, non come pagine separate nei motori di ricerca.
    noindex: Boolean(tipo),
  });
}

export default async function NewsPage({ searchParams }: Props) {
  const { tipo, page } = readView(await searchParams);
  const filter = KINDS[tipo];
  const result = await listPublishedNews({ kind: filter?.kind, page });
  const count = filter
    ? plural(result.total, filter.one, filter.many)
    : plural(result.total, "contenuto pubblicato", "contenuti pubblicati");
  return (
    <>
      <PageIntro title="Notizie e comunicati" lead="Le novità dell'associazione, gli avvisi e i comunicati per la comunità." />
      <section className="section" aria-label="Elenco delle notizie">
        <div className="container">
          <nav className="view-switch period-switch" aria-label="Tipo di contenuto">
            <Link href="/notizie" aria-current={tipo === "" ? "page" : undefined}>
              Tutto
            </Link>
            <Link href="/notizie?tipo=notizie" aria-current={tipo === "notizie" ? "page" : undefined}>
              Notizie
            </Link>
            <Link href="/notizie?tipo=comunicati" aria-current={tipo === "comunicati" ? "page" : undefined}>
              Comunicati
            </Link>
          </nav>
          <p className="result-count" role="status">
            {count}, dal più recente.
          </p>
          {result.items.length ? (
            <>
              <ul className="grid">
                {result.items.map((news) => (
                  <li key={news.id}>
                    <NewsCard news={news} headingLevel={2} />
                  </li>
                ))}
              </ul>
              <Pagination page={result.page} pageCount={result.pageCount} href={(p) => href(tipo, p)} />
            </>
          ) : (
            <div className="empty-state">
              <h2>Ancora nessuna notizia</h2>
              <p>Qui pubblicheremo novità, avvisi e comunicati dell&apos;associazione.</p>
              <p>
                <Link href="/newsletter">Iscriviti alla newsletter</Link> per riceverli via email.
              </p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
