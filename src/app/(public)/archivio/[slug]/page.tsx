import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Gallery } from "@/components/site/Gallery";
import { PageIntro } from "@/components/site/PageIntro";
import { mediaUrl } from "@/components/ui/Picture";
import { formatDateKey } from "@/lib/dates";
import { plural } from "@/lib/text";
import { getPublishedAlbumBySlug } from "@/server/services/albums";
import { pageMetadata } from "@/server/seo";

type Props = { params: Promise<{ slug: string }> };

const loadAlbum = cache((slug: string) => getPublishedAlbumBySlug(slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const album = await loadAlbum(slug);
  if (!album) return { title: "Album non trovato" };
  return pageMetadata({
    title: album.title,
    description: album.description ?? `Fotografie: ${album.title}.`,
    path: `/archivio/${album.slug}`,
    image: album.cover ? { url: mediaUrl(album.cover.id, 1600), alt: album.cover.alt } : null,
  });
}

export default async function AlbumPage({ params }: Props) {
  const { slug } = await params;
  const album = await loadAlbum(slug);
  if (!album) notFound();

  const meta = [album.eventDate ? formatDateKey(album.eventDate, false) : null, album.category?.name, plural(album.photoCount, "foto", "foto")]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <PageIntro title={album.title} lead={album.description} crumbs={[{ href: "/archivio", label: "Archivio" }]}>
        <p className="meta" style={{ marginTop: 12 }}>
          {meta}
        </p>
      </PageIntro>
      <section className="section" aria-label="Fotografie">
        <div className="container stack">
          {album.event ? (
            <p>
              Evento collegato: <Link href={`/eventi/${album.event.slug}`}>{album.event.title}</Link>
            </p>
          ) : null}
          {album.photos.length ? (
            <Gallery photos={album.photos} albumTitle={album.title} />
          ) : (
            <div className="empty-state">
              <p>Le fotografie di questo album saranno disponibili a breve.</p>
            </div>
          )}
          <p>
            <Link className="btn subtle" href="/archivio">
              Torna all&apos;archivio
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
