import type { Metadata } from "next";
import Link from "next/link";
import { changeEventStatusAction, deleteEventAction } from "@/actions/admin/content";
import { ActionButton } from "@/components/admin/ActionButton";
import { AdminTitle, Flash, formatStamp } from "@/components/admin/AdminUi";
import { EventForm, type EventFormData } from "@/components/admin/EventForm";
import { StatusBadge } from "@/components/site/EventCard";
import { ALLOWED_TRANSITIONS, canDelete, isPubliclyReachable, isSlugEditable, TRANSITION_LABELS, type EventStatus } from "@/lib/event-rules";
import { param } from "@/lib/search-params";
import { loadById } from "@/server/admin-page";
import { requirePageActor } from "@/server/authz";
import { adminGetEvent, listCategories, type EventView } from "@/server/services/events";
import { adminMediaOptions } from "@/server/services/media";

export const metadata: Metadata = { title: "Modifica evento" };

const CONFIRM: Record<EventStatus, string> = {
  PUBBLICATO: "L'evento sarà visibile a tutti sul sito, nel calendario e nella homepage.",
  BOZZA: "L'evento sparirà dal sito finché non lo pubblichi di nuovo.",
  ANNULLATO: "L'evento resterà visibile con l'avviso «Annullato». Indica il motivo nella nota di stato.",
  RINVIATO: "L'evento resterà visibile con l'avviso «Rinviato». Aggiorna la data o indica la nota di stato.",
  ARCHIVIATO: "L'evento non comparirà più negli elenchi, ma la sua pagina resterà raggiungibile.",
};

function toFormData(e: EventView): EventFormData {
  return {
    id: e.id,
    title: e.title,
    slug: e.slug,
    summary: e.summary,
    description: e.description,
    categoryId: e.category?.id ?? "",
    scheduleKind: e.schedule.scheduleKind,
    startDate: e.schedule.startDate ?? "",
    startTime: e.schedule.startTime ?? "",
    endDate: e.schedule.endDate ?? "",
    endTime: e.schedule.endTime ?? "",
    location: e.location ?? "",
    locationDetails: e.locationDetails ?? "",
    address: e.address ?? "",
    coverMediaId: e.cover?.id ?? "",
    posterMediaId: e.poster?.id ?? "",
    statusNote: e.statusNote ?? "",
  };
}

export default async function EditEventPage({ params, searchParams }: PageProps<"/admin/eventi/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const actor = await requirePageActor("content:manage");
  const event = await loadById(id, (eventId) => adminGetEvent(actor, eventId));
  const [categories, media] = await Promise.all([listCategories(), adminMediaOptions(actor)]);

  return (
    <>
      <AdminTitle title={event.title} back={{ href: "/admin/eventi", label: "Eventi" }}>
        <Link className="btn subtle" href={`/admin/anteprima/eventi/${event.id}`} prefetch={false}>
          Anteprima
        </Link>
        {isPubliclyReachable(event.status) ? (
          <Link className="btn subtle" href={`/eventi/${event.slug}`} prefetch={false}>
            Apri sul sito
          </Link>
        ) : null}
      </AdminTitle>
      <Flash value={param(sp, "esito")} messages={{ creato: "Bozza creata. Completa i dettagli e pubblicala quando è pronta." }} />

      <div className="panel-grid">
        <div className="panel">
          <h2>Dettagli</h2>
          <EventForm initial={toFormData(event)} categories={categories} media={media} slugEditable={isSlugEditable(event.publishedAt)} />
        </div>
        <div className="stack-col">
          <section className="panel" aria-labelledby="stato-evento">
            <h2 id="stato-evento">Stato</h2>
            <p>
              <StatusBadge status={event.status} publicView={false} />
            </p>
            <dl className="meta-list">
              <dt>Prima pubblicazione</dt>
              <dd>{formatStamp(event.publishedAt)}</dd>
              <dt>Ultima modifica</dt>
              <dd>{formatStamp(event.updatedAt)}</dd>
            </dl>
            <div className="row-actions">
              {ALLOWED_TRANSITIONS[event.status].map((to) => (
                <ActionButton
                  key={to}
                  action={changeEventStatusAction}
                  fields={{ id: event.id, to }}
                  label={TRANSITION_LABELS[to]}
                  className={to === "PUBBLICATO" ? "btn small" : "btn subtle small"}
                  confirm={{ title: `${TRANSITION_LABELS[to]}?`, message: CONFIRM[to], confirmLabel: TRANSITION_LABELS[to] }}
                />
              ))}
            </div>
            <p className="hint">Salva le modifiche ai dettagli prima di cambiare stato.</p>
          </section>
          {canDelete(event.status) ? (
            <section className="panel" aria-labelledby="elimina-evento">
              <h2 id="elimina-evento">Elimina</h2>
              <p className="hint">Solo le bozze si possono eliminare. Un evento già annunciato va archiviato.</p>
              <ActionButton
                action={deleteEventAction}
                fields={{ id: event.id }}
                label="Elimina la bozza"
                danger
                confirm={{
                  title: "Eliminare la bozza?",
                  message: `«${event.title}» verrà eliminata definitivamente.`,
                  confirmLabel: "Elimina definitivamente",
                }}
              />
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
