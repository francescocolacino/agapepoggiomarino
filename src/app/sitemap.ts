import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/server/security";
import { listPublicAlbumSlugs } from "@/server/services/albums";
import { listPublicEventSlugs } from "@/server/services/events";

/** Generata a ogni richiesta: include subito eventi e album appena pubblicati. */
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [events, albums] = await Promise.all([listPublicEventSlugs(), listPublicAlbumSlugs()]);
  const pages = ["/", "/eventi", "/calendario", "/storia", "/archivio", "/newsletter", "/privacy", "/cookie"];
  return [
    ...pages.map((path) => ({ url: absoluteUrl(path) })),
    ...events.map((e) => ({ url: absoluteUrl(`/eventi/${e.slug}`), lastModified: e.updatedAt })),
    ...albums.map((a) => ({ url: absoluteUrl(`/archivio/${a.slug}`), lastModified: a.updatedAt })),
  ];
}
