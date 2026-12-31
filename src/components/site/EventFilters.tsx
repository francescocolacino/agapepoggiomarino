import Form from "next/form";
import Link from "next/link";

type Category = { slug: string; name: string };

/** Ricerca e filtro per categoria in GET: i risultati hanno un URL condivisibile e funzionano senza JavaScript. */
export function EventFilters({
  action,
  categories,
  q,
  category,
  hidden = {},
}: {
  action: "/eventi" | "/calendario";
  categories: Category[];
  q: string;
  category: string;
  hidden?: Record<string, string>;
}) {
  const filtered = Boolean(q || category);
  // "Azzera filtri" mantiene la vista corrente (mese del calendario, eventi passati).
  const kept = new URLSearchParams(hidden).toString();
  return (
    <Form action={action} className="filters" role="search" aria-label="Filtra gli eventi">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="field">
        <label htmlFor="filtro-q">Cerca</label>
        <input id="filtro-q" className="input" type="search" name="q" defaultValue={q} maxLength={100} placeholder="Titolo, luogo…" />
      </div>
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
      <div className="form-actions">
        <button type="submit" className="btn">
          Filtra
        </button>
        {filtered ? (
          <Link className="btn subtle" href={kept ? `${action}?${kept}` : action}>
            Azzera filtri
          </Link>
        ) : null}
      </div>
    </Form>
  );
}

export function ViewSwitch({ current }: { current: "elenco" | "calendario" }) {
  return (
    <nav className="view-switch" aria-label="Modalità di visualizzazione">
      <Link href="/eventi" aria-current={current === "elenco" ? "page" : undefined}>
        Elenco
      </Link>
      <Link href="/calendario" aria-current={current === "calendario" ? "page" : undefined}>
        Calendario
      </Link>
    </nav>
  );
}
