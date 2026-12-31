import type { Metadata } from "next";
import { deleteCategoryAction } from "@/actions/admin/content";
import { ActionButton } from "@/components/admin/ActionButton";
import { AdminTitle } from "@/components/admin/AdminUi";
import { CategoryCreateForm, CategoryRenameForm } from "@/components/admin/ContentForms";
import { requirePageActor } from "@/server/authz";
import { listCategoriesWithUsage } from "@/server/services/settings";

export const metadata: Metadata = { title: "Categorie" };

export default async function CategoriesPage() {
  const actor = await requirePageActor("content:manage");
  const categories = await listCategoriesWithUsage(actor);
  return (
    <>
      <AdminTitle title="Categorie" lead="Usate per filtrare eventi e album sul sito." />
      <section className="panel">
        <CategoryCreateForm />
      </section>
      <section className="panel" aria-labelledby="elenco-categorie">
        <h2 id="elenco-categorie">Categorie esistenti</h2>
        {categories.length ? (
          <ul className="stack" style={{ listStyle: "none", padding: 0 }}>
            {categories.map((c) => {
              const used = c._count.events + c._count.albums;
              return (
                <li key={c.id} className="stack">
                  <CategoryRenameForm id={c.id} name={c.name} />
                  <p className="hint">
                    {c._count.events} eventi · {c._count.albums} album
                  </p>
                  {used === 0 ? (
                    <ActionButton
                      action={deleteCategoryAction}
                      fields={{ id: c.id }}
                      label={`Elimina «${c.name}»`}
                      danger
                      confirm={{ title: "Eliminare la categoria?", message: `«${c.name}» verrà eliminata.`, confirmLabel: "Elimina" }}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="hint">Nessuna categoria.</p>
        )}
      </section>
    </>
  );
}
