import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { AlbumCard } from "@/components/site/AlbumCard";
import { PageIntro } from "@/components/site/PageIntro";
import { intParam, slugParam, type SearchParams } from "@/lib/search-params";
import { plural } from "@/lib/text";
import { listAlbumYears, listPublishedAlbums } from "@/server/services/albums";
import { listCategories } from "@/server/services/events";
import { pageMetadata } from "@/server/seo";

export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }): Promise<Metadata> {
  const sp = await searchParams;
  return pageMetadata({
    title: "Archivio",
    description: "Le fotografie degli eventi dell'Associazione Agape Poggiomarino.",
    path: "/archivio",
    // Le combinazioni di filtri non vanno indicizzate una per una.
    noindex: Boolean(intParam(sp, "anno") || slugParam(sp, "categoria")),
  });
}

export default async function ArchivePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const category = slugParam(sp, "categoria");
  const yearParam = intParam(sp, "anno");
  const [years, categories] = await Promise.all([listAlbumYears(), listCategories()]);
  const year = yearParam && years.includes(yearParam) ? yearParam : undefined;
  const albums = await listPublishedAlbums({ category: category || undefined, year });
  const filtered = Boolean(category || year);

  return (
    <>
      <PageIntro title="Archivio" lead="I momenti che raccontano la comunità, raccolti per evento." />
      <section className="section" aria-label="Album fotografici">
        <div className="container">
          {years.length || categories.length ? (
            <div className="toolbar">
              <Form action="/archivio" className="filters" role="search" aria-label="Filtra gli album">
                {categories.length ? (
                  <div className="field">
                    <label htmlFor="filtro-categoria">Categoria</label>
                    <select id="filtro-categoria" className="input" name="categoria" defaultValue={category}>
                      <option value="">Tutte le categorie</option>
                      {categories.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                {years.length ? (
                  <div className="field">
                    <label htmlFor="filtro-anno">Anno</label>
                    <select id="filtro-anno" className="input" name="anno" defaultValue={year ? String(year) : ""}>
                      <option value="">Tutti gli anni</option>
                      {years.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                <div className="form-actions">
                  <button type="submit" className="btn">
                    Filtra
                  </button>
                  {filtered ? (
                    <Link className="btn subtle" href="/archivio">
                      Azzera filtri
                    </Link>
                  ) : null}
                </div>
              </Form>
            </div>
          ) : null}

          <p className="result-count" role="status">
            {plural(albums.length, "album", "album")}
            {filtered ? " con i filtri scelti." : " pubblicati."}
          </p>

          {albums.length ? (
            <ul className="grid">
              {albums.map((album) => (
                <li key={album.id}>
                  <AlbumCard album={album} headingLevel={2} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <h2>{filtered ? "Nessun album corrisponde ai filtri" : "L'archivio è in preparazione"}</h2>
              <p>
                {filtered
                  ? "Prova a scegliere un altro anno o un'altra categoria."
                  : "Le fotografie degli eventi verranno pubblicate qui dai responsabili dell'associazione."}
              </p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
