import "server-only";
import { describeSchedule } from "@/lib/dates";
import { STATUS_LABELS } from "@/lib/event-rules";
import { absoluteUrl } from "./security";
import type { AlbumCard, AlbumDetail } from "./services/albums";
import type { EventView } from "./services/events";
import type { MediaRef } from "./services/media-ref";
import type { StoryItem } from "./services/story";

/** Rappresentazioni JSON pubbliche (contratto descritto in docs/API.md): nessun dato interno. */

export function mediaJson(m: MediaRef | null) {
  if (!m) return null;
  return {
    alt: m.alt,
    caption: m.caption,
    credit: m.rightsNote,
    width: m.width,
    height: m.height,
    src: absoluteUrl(`/media/${m.id}/${m.variants[m.variants.length - 1] ?? m.width}`),
    srcset: m.variants.map((w) => ({ width: w, src: absoluteUrl(`/media/${m.id}/${w}`) })),
  };
}

export function eventJson(e: EventView) {
  const { date, time } = describeSchedule(e.schedule);
  return {
    slug: e.slug,
    url: absoluteUrl(`/eventi/${e.slug}`),
    title: e.title,
    summary: e.summary,
    description: e.description,
    status: e.status,
    statusLabel: STATUS_LABELS[e.status],
    statusNote: e.statusNote,
    category: e.category ? { slug: e.category.slug, name: e.category.name } : null,
    schedule: { ...e.schedule, dateLabel: date, timeLabel: time },
    location: e.location,
    locationDetails: e.locationDetails,
    address: e.address,
    cover: mediaJson(e.cover),
    poster: mediaJson(e.poster),
    updatedAt: e.updatedAt.toISOString(),
  };
}

export function albumCardJson(a: AlbumCard) {
  return {
    slug: a.slug,
    url: absoluteUrl(`/archivio/${a.slug}`),
    title: a.title,
    description: a.description,
    category: a.category,
    eventDate: a.eventDate,
    photoCount: a.photoCount,
    cover: mediaJson(a.cover),
  };
}

export function albumDetailJson(a: AlbumDetail) {
  return {
    ...albumCardJson(a),
    event: a.event ? { ...a.event, url: absoluteUrl(`/eventi/${a.event.slug}`) } : null,
    photos: a.photos.map((p) => ({ caption: p.caption, image: mediaJson(p.media) })),
  };
}

export function storyJson(item: StoryItem) {
  return {
    kind: item.kind,
    title: item.title,
    body: item.body,
    yearLabel: item.yearLabel,
    image: mediaJson(item.media),
  };
}

export const PUBLIC_CACHE = { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" };
