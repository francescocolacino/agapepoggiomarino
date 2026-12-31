import type { Metadata } from "next";
import Link from "next/link";
import { AdminTitle, Flash, PublishBadge } from "@/components/admin/AdminUi";
import { formatDateKey } from "@/lib/dates";
import { param } from "@/lib/search-params";
import { requirePageActor } from "@/server/authz";
import { adminListAlbums } from "@/server/services/albums";

export const metadata: Metadata = { title: "Archivio foto" };

export default async function AdminAlbumsPage({ searchParams }: PageProps<"/admin/archivio">) {
  const sp = await searchParams;
  const actor = await requirePageActor("content:manage");
  const albums = await adminListAlbums(actor);
  return (
    <>
      <AdminTitle title="Archivio foto" lead="Album dei ricordi: foto, copertina, didascalie e ordine.">
        <Link className="btn" href="/admin/archivio/nuovo">
          Nuovo album
        </Link>
      </AdminTitle>
      <Flash value={param(sp, "esito")} messages={{ eliminato: "Album eliminato. Le foto restano nella libreria immagini." }} />
      {albums.length ? (
        <div className="table-wrap panel">
          <table className="data-table">
            <caption className="visually-hidden">Elenco degli album</caption>
            <thead>
              <tr>
                <th scope="col">Album</th>
                <th scope="col">Data</th>
                <th scope="col">Foto</th>
                <th scope="col">Stato</th>
              </tr>
            </thead>
            <tbody>
              {albums.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link href={`/admin/archivio/${a.id}`}>{a.title}</Link>
                    {a.category ? <span className="sub">{a.category.name}</span> : null}
                  </td>
                  <td>{a.eventDate ? formatDateKey(a.eventDate, false) : "—"}</td>
                  <td>{a.photoCount}</td>
                  <td>
                    <PublishBadge status={a.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <h2>Nessun album</h2>
          <p>Crea il primo album, poi carica o scegli le foto.</p>
        </div>
      )}
    </>
  );
}
