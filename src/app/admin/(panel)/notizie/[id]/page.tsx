import type { Metadata } from "next";
import Link from "next/link";
import { deleteNewsAction, setNewsStatusAction } from "@/actions/admin/content";
import { ActionButton } from "@/components/admin/ActionButton";
import { AdminTitle, Flash, formatStamp, PublishBadge } from "@/components/admin/AdminUi";
import { NewsForm } from "@/components/admin/ParticipationForms";
import { isSlugEditable } from "@/lib/event-rules";
import { param } from "@/lib/search-params";
import { loadById } from "@/server/admin-page";
import { requirePageActor } from "@/server/authz";
import { adminMediaOptions } from "@/server/services/media";
import { adminGetNews } from "@/server/services/news";

export const metadata: Metadata = { title: "Modifica notizia" };

export default async function EditNewsPage({ params, searchParams }: PageProps<"/admin/notizie/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const actor = await requirePageActor("content:manage");
  const news = await loadById(id, (newsId) => adminGetNews(actor, newsId));
  const media = await adminMediaOptions(actor);
  const published = news.status === "PUBBLICATO";
  return (
    <>
      <AdminTitle title={news.title} back={{ href: "/admin/notizie", label: "Notizie e comunicati" }}>
        {published ? (
          <Link className="btn subtle" href={`/notizie/${news.slug}`} prefetch={false}>
            Apri sul sito
          </Link>
        ) : null}
      </AdminTitle>
      <Flash value={param(sp, "esito")} messages={{ creata: "Notizia creata come bozza." }} />
      <div className="panel-grid">
        <div className="panel">
          <NewsForm
            initial={{
              id: news.id,
              kind: news.kind,
              title: news.title,
              slug: news.slug,
              summary: news.summary,
              body: news.body,
              coverMediaId: news.cover?.id ?? "",
            }}
            media={media}
            slugEditable={isSlugEditable(news.publishedAt)}
          />
        </div>
        <div className="stack-col">
          <section className="panel" aria-labelledby="stato-notizia">
            <h2 id="stato-notizia">Stato</h2>
            <p>
              <PublishBadge status={news.status} />
            </p>
            {news.publishedAt ? <p className="hint">Prima pubblicazione: {formatStamp(news.publishedAt)}</p> : null}
            <p className="hint">Ultima modifica: {formatStamp(news.updatedAt)}</p>
            <ActionButton
              action={setNewsStatusAction}
              fields={{ id: news.id, status: published ? "BOZZA" : "PUBBLICATO" }}
              label={published ? "Ritira dal sito" : "Pubblica"}
              className={published ? "btn subtle small" : "btn small"}
            />
          </section>
          <section className="panel" aria-labelledby="elimina-notizia">
            <h2 id="elimina-notizia">Elimina</h2>
            <p className="hint">Se la notizia è già stata condivisa, ritirarla è spesso meglio che eliminarla.</p>
            <ActionButton
              action={deleteNewsAction}
              fields={{ id: news.id }}
              label="Elimina la notizia"
              danger
              confirm={{
                title: "Eliminare la notizia?",
                message: `«${news.title}» verrà eliminata definitivamente e il suo indirizzo non funzionerà più.`,
                confirmLabel: "Elimina definitivamente",
              }}
            />
          </section>
        </div>
      </div>
    </>
  );
}
