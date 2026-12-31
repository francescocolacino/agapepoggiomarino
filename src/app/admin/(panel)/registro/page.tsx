import type { Metadata } from "next";
import { AdminTitle, formatStamp, Pagination, withQuery } from "@/components/admin/AdminUi";
import { intParam } from "@/lib/search-params";
import { requirePageActor } from "@/server/authz";
import { listAuditLog } from "@/server/services/admin";

export const metadata: Metadata = { title: "Registro attività" };

const ACTIONS: Record<string, string> = {
  "event.create": "Evento creato",
  "event.update": "Evento modificato",
  "event.status": "Stato evento cambiato",
  "event.delete": "Evento eliminato",
  "media.upload": "Immagine caricata",
  "media.update": "Immagine modificata",
  "media.delete": "Immagine eliminata",
  "album.create": "Album creato",
  "album.update": "Album modificato",
  "album.publish": "Album pubblicato",
  "album.unpublish": "Album ritirato",
  "album.delete": "Album eliminato",
  "album.cover": "Copertina album cambiata",
  "album.photos.add": "Foto aggiunte all'album",
  "album.photos.remove": "Foto tolta dall'album",
  "story.create": "Storia: contenuto creato",
  "story.update": "Storia: contenuto modificato",
  "story.publish": "Storia: contenuto pubblicato",
  "story.unpublish": "Storia: contenuto ritirato",
  "story.delete": "Storia: contenuto eliminato",
  "category.create": "Categoria creata",
  "category.rename": "Categoria rinominata",
  "category.delete": "Categoria eliminata",
  "campaign.create": "Newsletter creata",
  "campaign.update": "Newsletter modificata",
  "campaign.delete": "Newsletter eliminata",
  "campaign.test": "Prova newsletter inviata",
  "campaign.send.start": "Invio newsletter avviato",
  "newsletter.export": "Iscritti esportati",
  "settings.update": "Impostazioni modificate",
  "settings.legal": "Testi legali modificati",
  "user.invite": "Utente invitato",
  "user.role": "Ruolo cambiato",
  "user.disable": "Utente disattivato",
  "user.enable": "Utente riattivato",
  "user.mfa-enable": "Verifica in due passaggi attivata",
  "user.mfa-disable": "Verifica in due passaggi disattivata",
  "user.mfa-codes": "Codici di recupero rigenerati",
  "user.mfa-reset": "Verifica in due passaggi azzerata",
};

export default async function AuditLogPage({ searchParams }: PageProps<"/admin/registro">) {
  const sp = await searchParams;
  const actor = await requirePageActor("audit:read");
  const result = await listAuditLog(actor, intParam(sp, "pagina"));
  return (
    <>
      <AdminTitle title="Registro attività" lead="Operazioni importanti svolte nell'area amministrativa, dalla più recente." />
      {result.items.length ? (
        <div className="table-wrap panel">
          <table className="data-table">
            <caption className="visually-hidden">Registro attività</caption>
            <thead>
              <tr>
                <th scope="col">Quando</th>
                <th scope="col">Chi</th>
                <th scope="col">Operazione</th>
                <th scope="col">Oggetto</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((entry) => (
                <tr key={entry.id}>
                  <td>{formatStamp(entry.occurredAt)}</td>
                  <td>{entry.actor?.name ?? "Sistema"}</td>
                  <td>{ACTIONS[entry.action] ?? entry.action}</td>
                  <td>
                    {entry.entityType}
                    {entry.entityId ? <span className="sub">{entry.entityId}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <h2>Nessuna attività registrata</h2>
        </div>
      )}
      <Pagination page={result.page} pageCount={result.pageCount} href={(p) => withQuery("/admin/registro", { pagina: p > 1 ? p : undefined })} />
    </>
  );
}
