import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { EventDetail } from "@/components/site/EventDetail";
import { absoluteUrl } from "@/server/security";
import { listPublishedAlbums } from "@/server/services/albums";
import { getPublicEventBySlug } from "@/server/services/events";
import { getSiteSettings } from "@/server/services/settings";
import { pageMetadata, socialImage } from "@/server/seo";

type Props = { params: Promise<{ slug: string }> };

const loadEvent = cache((slug: string) => getPublicEventBySlug(slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const event = await loadEvent(slug);
  if (!event) return { title: "Evento non trovato" };
  return pageMetadata({
    title: event.status === "ANNULLATO" ? `${event.title} (annullato)` : event.title,
    description: event.summary,
    path: `/eventi/${event.slug}`,
    type: "article",
    // Senza copertina si condivide la locandina, poi il logo.
    image: socialImage(event.cover ?? event.poster),
  });
}

export default async function EventPage({ params }: Props) {
  const { slug } = await params;
  const [event, settings] = await Promise.all([loadEvent(slug), getSiteSettings()]);
  if (!event) notFound();
  const albums = await listPublishedAlbums({ eventId: event.id, limit: 10 });
  return (
    <EventDetail
      event={event}
      url={absoluteUrl(`/eventi/${event.slug}`)}
      siteName={settings.displayName}
      siteUrl={absoluteUrl("/")}
      albums={albums}
    />
  );
}
