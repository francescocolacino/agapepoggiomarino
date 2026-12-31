import type { Metadata } from "next";
import Link from "next/link";
import { moveStoryAction, setStoryStatusAction } from "@/actions/admin/content";
import { ActionButton } from "@/components/admin/ActionButton";
import { AdminTitle, Flash, PublishBadge } from "@/components/admin/AdminUi";
import { param } from "@/lib/search-params";
import { requirePageActor } from "@/server/authz";
import { adminListStory, type StoryItem } from "@/server/services/story";

export const metadata: Metadata = { title: "La nostra storia" };

function StoryTable({ caption, items, showYear }: { caption: string; items: StoryItem[]; showYear: boolean }) {
  if (!items.length) return <p className="hint">Nessun elemento.</p>;
  return (
    <div className="table-wrap">
      <table className="data-table">
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Titolo</th>
            {showYear ? <th scope="col">Periodo</th> : null}
            <th scope="col">Stato</th>
            <th scope="col">Azioni</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={item.id}>
              <td>
                <Link href={`/admin/storia/${item.id}`}>{item.title}</Link>
              </td>
              {showYear ? <td>{item.yearLabel ?? "—"}</td> : null}
              <td>
                <PublishBadge status={item.status} />
              </td>
              <td>
                <div className="row-actions">
                  {index > 0 ? <ActionButton action={moveStoryAction} fields={{ id: item.id, direction: "up" }} label="Sposta su" /> : null}
                  {index < items.length - 1 ? (
                    <ActionButton action={moveStoryAction} fields={{ id: item.id, direction: "down" }} label="Sposta giù" />
                  ) : null}
                  <ActionButton
                    action={setStoryStatusAction}
                    fields={{ id: item.id, status: item.status === "PUBBLICATO" ? "BOZZA" : "PUBBLICATO" }}
                    label={item.status === "PUBBLICATO" ? "Ritira" : "Pubblica"}
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function AdminStoryPage({ searchParams }: PageProps<"/admin/storia">) {
  const sp = await searchParams;
  const actor = await requirePageActor("content:manage");
  const items = await adminListStory(actor);
  return (
    <>
      <AdminTitle
        title="La nostra storia"
        lead="Racconta l'associazione con testi verificati: non inserire date, cariche o numeri non confermati."
      >
        <Link className="btn" href="/admin/storia/nuovo">
          Nuovo contenuto
        </Link>
        <Link className="btn subtle" href="/storia" prefetch={false}>
          Apri sul sito
        </Link>
      </AdminTitle>
      <Flash value={param(sp, "esito")} messages={{ eliminato: "Contenuto eliminato." }} />
      <section className="panel" aria-labelledby="sezioni">
        <h2 id="sezioni">Sezioni di testo</h2>
        <StoryTable caption="Sezioni di testo" items={items.filter((i) => i.kind === "SEZIONE")} showYear={false} />
      </section>
      <section className="panel" aria-labelledby="tappe">
        <h2 id="tappe">Tappe della cronologia</h2>
        <StoryTable caption="Tappe della cronologia" items={items.filter((i) => i.kind === "TAPPA")} showYear />
      </section>
    </>
  );
}
