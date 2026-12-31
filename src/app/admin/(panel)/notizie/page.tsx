import type { Metadata } from "next";
import Link from "next/link";
import { setNewsStatusAction } from "@/actions/admin/content";
import { ActionButton } from "@/components/admin/ActionButton";
import { AdminTitle, Flash, formatStamp, PublishBadge } from "@/components/admin/AdminUi";
import { param } from "@/lib/search-params";
import { NEWS_KIND_LABELS } from "@/lib/validation";
import { requirePageActor } from "@/server/authz";
import { adminListNews } from "@/server/services/news";

export const metadata: Metadata = { title: "Notizie e comunicati" };

export default async function AdminNewsPage({ searchParams }: PageProps<"/admin/notizie">) {
  const sp = await searchParams;
  const actor = await requirePageActor("content:manage");
  const items = await adminListNews(actor);
  return (
    <>
      <AdminTitle
        title="Notizie e comunicati"
        lead="Novità, avvisi e comunicati per i cittadini. Pubblica solo informazioni verificate."
      >
        <Link className="btn" href="/admin/notizie/nuova">
          Nuova notizia
        </Link>
        <Link className="btn subtle" href="/notizie" prefetch={false}>
          Apri sul sito
        </Link>
      </AdminTitle>
      <Flash value={param(sp, "esito")} messages={{ eliminata: "Notizia eliminata." }} />
      {items.length ? (
        <div className="table-wrap panel">
          <table className="data-table">
            <caption className="visually-hidden">Elenco di notizie e comunicati</caption>
            <thead>
              <tr>
                <th scope="col">Titolo</th>
                <th scope="col">Tipo</th>
                <th scope="col">Stato</th>
                <th scope="col">Pubblicata il</th>
                <th scope="col">Azioni</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link href={`/admin/notizie/${item.id}`}>{item.title}</Link>
                  </td>
                  <td>{NEWS_KIND_LABELS[item.kind]}</td>
                  <td>
                    <PublishBadge status={item.status} />
                  </td>
                  <td>{item.publishedAt ? formatStamp(item.publishedAt) : "—"}</td>
                  <td>
                    <ActionButton
                      action={setNewsStatusAction}
                      fields={{ id: item.id, status: item.status === "PUBBLICATO" ? "BOZZA" : "PUBBLICATO" }}
                      label={item.status === "PUBBLICATO" ? "Ritira" : "Pubblica"}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="panel empty-state">
          <h2>Nessuna notizia</h2>
          <p>Scrivi la prima: viene salvata come bozza e la pubblichi quando è pronta.</p>
        </div>
      )}
    </>
  );
}
