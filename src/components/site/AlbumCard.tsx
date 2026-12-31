import Link from "next/link";
import { CalendarIcon } from "@/components/ui/Icons";
import { BrandPlaceholder, Picture } from "@/components/ui/Picture";
import { formatDateKey } from "@/lib/dates";
import { plural } from "@/lib/text";
import type { AlbumCard as AlbumCardData } from "@/server/services/albums";

export function AlbumCard({ album, headingLevel = 3 }: { album: AlbumCardData; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <article className="card">
      <div className="card-media">
        {album.cover ? (
          <Picture media={album.cover} decorative sizes="(max-width: 740px) 100vw, (max-width: 1180px) 33vw, 380px" />
        ) : (
          <BrandPlaceholder />
        )}
      </div>
      <div className="card-body">
        {album.category ? <span className="label">{album.category.name}</span> : null}
        <Heading>
          <Link href={`/archivio/${album.slug}`}>{album.title}</Link>
        </Heading>
        <p className="meta">
          {album.eventDate ? (
            <span>
              <CalendarIcon /> {formatDateKey(album.eventDate, false)}
            </span>
          ) : null}
          <span>{plural(album.photoCount, "foto", "foto")}</span>
        </p>
        {album.description ? <p>{album.description}</p> : null}
      </div>
    </article>
  );
}
