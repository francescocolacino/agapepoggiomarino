import type { Metadata } from "next";
import { deleteStoryAction, setStoryStatusAction } from "@/actions/admin/content";
import { ActionButton } from "@/components/admin/ActionButton";
import { AdminTitle, Flash, formatStamp, PublishBadge } from "@/components/admin/AdminUi";
import { StoryForm } from "@/components/admin/ContentForms";
import { param } from "@/lib/search-params";
import { loadById } from "@/server/admin-page";
import { requirePageActor } from "@/server/authz";
import { adminMediaOptions } from "@/server/services/media";
import { adminGetStory } from "@/server/services/story";

export const metadata: Metadata = { title: "Modifica contenuto della storia" };

export default async function EditStoryPage({ params, searchParams }: PageProps<"/admin/storia/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const actor = await requirePageActor("content:manage");
  const item = await loadById(id, (storyId) => adminGetStory(actor, storyId));
  const media = await adminMediaOptions(actor);
  const published = item.status === "PUBBLICATO";

  return (
    <>
      <AdminTitle title={item.title} back={{ href: "/admin/storia", label: "La nostra storia" }} />
      <Flash value={param(sp, "esito")} messages={{ creato: "Contenuto creato come bozza." }} />
      <div className="panel-grid">
        <div className="panel">
          <StoryForm
            initial={{
              id: item.id,
              kind: item.kind,
              title: item.title,
              body: item.body,
              yearLabel: item.yearLabel ?? "",
              mediaId: item.media?.id ?? "",
            }}
            media={media}
          />
        </div>
        <div className="stack-col">
          <section className="panel" aria-labelledby="stato-storia">
            <h2 id="stato-storia">Stato</h2>
            <p>
              <PublishBadge status={item.status} />
            </p>
            <p className="hint">Ultima modifica: {formatStamp(item.updatedAt)}</p>
            <ActionButton
              action={setStoryStatusAction}
              fields={{ id: item.id, status: published ? "BOZZA" : "PUBBLICATO" }}
              label={published ? "Ritira dal sito" : "Pubblica"}
              className={published ? "btn subtle small" : "btn small"}
            />
          </section>
          <section className="panel" aria-labelledby="elimina-storia">
            <h2 id="elimina-storia">Elimina</h2>
            <ActionButton
              action={deleteStoryAction}
              fields={{ id: item.id }}
              label="Elimina il contenuto"
              danger
              confirm={{
                title: "Eliminare il contenuto?",
                message: `«${item.title}» verrà eliminato definitivamente.`,
                confirmLabel: "Elimina definitivamente",
              }}
            />
          </section>
        </div>
      </div>
    </>
  );
}
