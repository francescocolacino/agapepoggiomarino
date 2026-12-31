import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/server/security";
import { listPublicAlbumSlugs } from "@/server/services/albums";
import { listPublicEventSlugs } from "@/server/services/events";
import { listPublicNewsSlugs } from "@/server/services/news";

/** Generata a ogni richiesta: include subito eventi, notizie e album appena pubblicati. */
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [events, albums, news] = await Promise.all([listPublicEventSlugs(), listPublicAlbumSlugs(), listPublicNewsSlugs()]);
  const pages = ["/", "/notizie", "/eventi", "/calendario", "/storia", "/archivio", "/partecipa", "/newsletter", "/privacy", "/cookie"];
  return [
    ...pages.map((path) => ({ url: absoluteUrl(path) })),
    ...news.map((n) => ({ url: absoluteUrl(`/notizie/${n.slug}`), lastModified: n.updatedAt })),
    ...events.map((e) => ({ url: absoluteUrl(`/eventi/${e.slug}`), lastModified: e.updatedAt })),
    ...albums.map((a) => ({ url: absoluteUrl(`/archivio/${a.slug}`), lastModified: a.updatedAt })),
  ];
}
