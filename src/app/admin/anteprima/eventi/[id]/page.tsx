import type { Metadata } from "next";
import Link from "next/link";
import { EventDetail } from "@/components/site/EventDetail";
import { PublicShell } from "@/components/site/PublicShell";
import { STATUS_LABELS } from "@/lib/event-rules";
import { loadById } from "@/server/admin-page";
import { requirePageActor } from "@/server/authz";
import { getEnv } from "@/server/env";
import { absoluteUrl } from "@/server/security";
import { adminGetEvent } from "@/server/services/events";
import { getSiteSettings } from "@/server/services/settings";

export const metadata: Metadata = { title: "Anteprima evento" };

/** Anteprima riservata: mostra l'evento come apparirebbe sul sito, anche se è una bozza. */
export default async function EventPreviewPage({ params }: PageProps<"/admin/anteprima/eventi/[id]">) {
  const { id } = await params;
  const actor = await requirePageActor("content:manage");
  const event = await loadById(id, (eventId) => adminGetEvent(actor, eventId));
  const settings = await getSiteSettings();
  return (
    <>
      <p className="preview-banner" role="note">
        Anteprima riservata · stato: {STATUS_LABELS[event.status]} ·{" "}
        <Link href={`/admin/eventi/${event.id}`}>torna alla modifica</Link>
      </p>
      <PublicShell>
        <EventDetail
          event={event}
          url={absoluteUrl(`/eventi/${event.slug}`)}
          siteName={settings.displayName}
          siteUrl={getEnv().PUBLIC_URL}
          structuredData={false}
        />
      </PublicShell>
    </>
  );
}
