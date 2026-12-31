import type { Metadata } from "next";
import Link from "next/link";
import {
  deleteAlbumAction,
  moveAlbumPhotoAction,
  removeAlbumPhotoAction,
  setAlbumCoverAction,
  setAlbumStatusAction,
} from "@/actions/admin/content";
import { ActionButton } from "@/components/admin/ActionButton";
import { AdminTitle, Flash, formatStamp, PublishBadge } from "@/components/admin/AdminUi";
import { AddPhotosForm, AlbumForm, AlbumPhotoCaptionForm } from "@/components/admin/ContentForms";
import { MediaUploader } from "@/components/admin/MediaUploader";
import { Picture } from "@/components/ui/Picture";
import { param } from "@/lib/search-params";
import { loadById } from "@/server/admin-page";
import { requirePageActor } from "@/server/authz";
import { adminGetAlbum } from "@/server/services/albums";
import { adminEventOptions, listCategories } from "@/server/services/events";
import { adminMediaOptions, maxUploadBytes } from "@/server/services/media";

export const metadata: Metadata = { title: "Modifica album" };

export default async function EditAlbumPage({ params, searchParams }: PageProps<"/admin/archivio/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const actor = await requirePageActor("content:manage");
  const album = await loadById(id, (albumId) => adminGetAlbum(actor, albumId));
  const [categories, events, media] = await Promise.all([listCategories(), adminEventOptions(actor), adminMediaOptions(actor)]);
  const inAlbum = new Set(album.photos.map((p) => p.media.id));
  const available = media.filter((m) => !inAlbum.has(m.id));
  const published = album.status === "PUBBLICATO";
  const maxMb = Math.floor(maxUploadBytes() / (1024 * 1024));

  return (
    <>
      <AdminTitle title={album.title} back={{ href: "/admin/archivio", label: "Archivio foto" }}>
        {published ? (
          <Link className="btn subtle" href={`/archivio/${album.slug}`} prefetch={false}>
            Apri sul sito
          </Link>
        ) : null}
      </AdminTitle>
      <Flash value={param(sp, "esito")} messages={{ creato: "Album creato. Ora aggiungi le foto." }} />

      <div className="panel-grid">
        <div className="panel">
          <h2>Dettagli</h2>
          <AlbumForm
            initial={{
              id: album.id,
              title: album.title,
              slug: album.slug,
              description: album.description ?? "",
              categoryId: album.categoryId ?? "",
              eventId: album.eventId ?? "",
              eventDate: album.eventDate ?? "",
            }}
            categories={categories}
            events={events}
            slugEditable={album.publishedAt === null}
          />
        </div>
        <div className="stack-col">
          <section className="panel" aria-labelledby="stato-album">
            <h2 id="stato-album">Stato</h2>
            <p>
              <PublishBadge status={album.status} />
            </p>
            <dl className="meta-list">
              <dt>Foto</dt>
              <dd>{album.photos.length}</dd>
              <dt>Prima pubblicazione</dt>
              <dd>{formatStamp(album.publishedAt)}</dd>
            </dl>
            {published ? (
              <ActionButton
                action={setAlbumStatusAction}
                fields={{ id: album.id, status: "BOZZA" }}
                label="Ritira dal sito"
                confirm={{ title: "Ritirare l'album?", message: "L'album non sarà più visibile nell'archivio pubblico.", confirmLabel: "Ritira" }}
              />
            ) : (
              <ActionButton
                action={setAlbumStatusAction}
                fields={{ id: album.id, status: "PUBBLICATO" }}
                label="Pubblica l'album"
                className="btn small"
                confirm={{
                  title: "Pubblicare l'album?",
                  message: "Saranno visibili solo le foto con diritti confermati e testo alternativo.",
                  confirmLabel: "Pubblica",
                }}
              />
            )}
          </section>
          <section className="panel" aria-labelledby="elimina-album">
            <h2 id="elimina-album">Elimina</h2>
            <p className="hint">Le foto non vengono cancellate: restano nella libreria immagini.</p>
            <ActionButton
              action={deleteAlbumAction}
              fields={{ id: album.id }}
              label="Elimina l'album"
              danger
              confirm={{
                title: "Eliminare l'album?",
                message: `«${album.title}» verrà eliminato definitivamente.`,
                confirmLabel: "Elimina definitivamente",
              }}
            />
          </section>
        </div>
      </div>

      <section className="panel" aria-labelledby="foto-album">
        <h2 id="foto-album">Foto dell&apos;album ({album.photos.length})</h2>
        {album.photos.length ? (
          <ol className="photo-list">
            {album.photos.map((p, index) => {
              const isCover = album.cover?.id === p.media.id;
              return (
                <li key={p.media.id} className="photo-row">
                  <Picture media={p.media} sizes="140px" decorative />
                  <div className="stack">
                    <p>
                      <strong>
                        {index + 1}. {p.media.alt}
                      </strong>
                      {isCover ? <span className="status-badge pubblicato"> Copertina</span> : null}
                    </p>
                    {p.media.rightsConfirmed ? null : (
                      <p className="status-badge annullato">Diritti da confermare: non verrà mostrata sul sito</p>
                    )}
                    <AlbumPhotoCaptionForm albumId={album.id} mediaId={p.media.id} caption={p.caption ?? ""} />
                    <div className="row-actions">
                      {index > 0 ? (
                        <ActionButton action={moveAlbumPhotoAction} fields={{ id: album.id, mediaId: p.media.id, direction: "up" }} label="Sposta su" />
                      ) : null}
                      {index < album.photos.length - 1 ? (
                        <ActionButton action={moveAlbumPhotoAction} fields={{ id: album.id, mediaId: p.media.id, direction: "down" }} label="Sposta giù" />
                      ) : null}
                      {isCover ? null : (
                        <ActionButton action={setAlbumCoverAction} fields={{ id: album.id, mediaId: p.media.id }} label="Usa come copertina" />
                      )}
                      <ActionButton
                        action={removeAlbumPhotoAction}
                        fields={{ id: album.id, mediaId: p.media.id }}
                        label="Togli dall'album"
                        danger
                        confirm={{
                          title: "Togliere la foto dall'album?",
                          message: "La foto resta nella libreria immagini e si può aggiungere di nuovo.",
                          confirmLabel: "Togli",
                        }}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="hint">L&apos;album non ha ancora foto.</p>
        )}
      </section>

      <section className="panel" aria-labelledby="carica-album">
        <h2 id="carica-album">Carica foto in questo album</h2>
        <MediaUploader albumId={album.id} maxMb={maxMb} />
      </section>

      <section className="panel" aria-labelledby="dalla-libreria">
        <h2 id="dalla-libreria">Aggiungi dalla libreria</h2>
        <AddPhotosForm albumId={album.id} options={available} />
      </section>
    </>
  );
}
