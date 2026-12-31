import type { Metadata } from "next";
import { deleteMediaAction } from "@/actions/admin/content";
import { ActionButton } from "@/components/admin/ActionButton";
import { AdminTitle, Flash, formatStamp, Pagination, withQuery } from "@/components/admin/AdminUi";
import { MediaMetaForm } from "@/components/admin/ContentForms";
import { MediaUploader } from "@/components/admin/MediaUploader";
import { Picture } from "@/components/ui/Picture";
import { intParam, param } from "@/lib/search-params";
import { requirePageActor } from "@/server/authz";
import { adminListMedia, maxUploadBytes } from "@/server/services/media";

export const metadata: Metadata = { title: "Immagini" };

export default async function MediaLibraryPage({ searchParams }: PageProps<"/admin/media">) {
  const sp = await searchParams;
  const actor = await requirePageActor("content:manage");
  const result = await adminListMedia(actor, intParam(sp, "pagina"));
  const maxMb = Math.floor(maxUploadBytes() / (1024 * 1024));

  return (
    <>
      <AdminTitle
        title="Immagini"
        lead="Libreria delle foto e delle locandine. Usa solo immagini dell'associazione o di cui hai il permesso di pubblicazione."
      />
      <Flash value={param(sp, "esito")} messages={{ eliminata: "Immagine eliminata." }} />

      <section className="panel" aria-labelledby="carica">
        <h2 id="carica">Carica nuove immagini</h2>
        <MediaUploader maxMb={maxMb} />
      </section>

      <section aria-labelledby="libreria" className="stack">
        <h2 id="libreria">Libreria ({result.total})</h2>
        {result.items.length ? (
          <ul className="media-grid">
            {result.items.map((m) => {
              const c = m._count;
              const usage = Object.values(c).reduce((sum, n) => sum + n, 0);
              return (
                <li key={m.id} className="media-tile">
                  <Picture media={m} sizes="240px" decorative />
                  <strong>{m.alt}</strong>
                  <span className="sub">
                    {m.width}×{m.height} px · caricata il {formatStamp(m.createdAt)}
                  </span>
                  <span className="sub">{usage ? `Usata in ${usage} ${usage === 1 ? "contenuto" : "contenuti"}` : "Non ancora usata"}</span>
                  {m.rightsConfirmed ? null : <span className="status-badge annullato">Diritti da confermare: non pubblicabile</span>}
                  <details>
                    <summary>Modifica testo alternativo e diritti</summary>
                    <MediaMetaForm media={m} />
                  </details>
                  {usage === 0 ? (
                    <ActionButton
                      action={deleteMediaAction}
                      fields={{ id: m.id }}
                      label="Elimina"
                      danger
                      confirm={{
                        title: "Eliminare l'immagine?",
                        message: `«${m.alt}» verrà eliminata definitivamente con tutte le sue versioni.`,
                        confirmLabel: "Elimina definitivamente",
                      }}
                    />
                  ) : (
                    <span className="hint">Per eliminarla, toglila prima dai contenuti che la usano.</span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="empty-state">
            <h3>La libreria è vuota</h3>
            <p>Carica le prime foto con il modulo qui sopra.</p>
          </div>
        )}
        <Pagination page={result.page} pageCount={result.pageCount} href={(p) => withQuery("/admin/media", { pagina: p > 1 ? p : undefined })} />
      </section>
    </>
  );
}
