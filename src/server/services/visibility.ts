import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { DETAIL_STATUSES, LISTED_STATUSES } from "@/lib/event-rules";

/**
 * Regole di visibilità pubblica, definite UNA volta e riusate da pagine, API,
 * sitemap, dati Open Graph e distribuzione dei file. Le bozze non escono mai.
 */

/** Eventi in elenco e calendario. */
export const listedEventWhere = {
  status: { in: [...LISTED_STATUSES] },
} satisfies Prisma.EventWhereInput;

/** Eventi raggiungibili da link diretto (inclusi gli archiviati). */
export const reachableEventWhere = {
  status: { in: [...DETAIL_STATUSES] },
} satisfies Prisma.EventWhereInput;

export const publishedAlbumWhere = { status: "PUBBLICATO" } satisfies Prisma.AlbumWhereInput;

export const publishedStoryWhere = { status: "PUBBLICATO" } satisfies Prisma.StorySectionWhereInput;

export const publishedNewsWhere = { status: "PUBBLICATO" } satisfies Prisma.NewsPostWhereInput;

/**
 * Un file è pubblico solo se chi l'ha caricato ha confermato i diritti e se è
 * collegato ad almeno un contenuto pubblico o alle impostazioni del sito.
 */
export const publicMediaWhere = {
  rightsConfirmed: true,
  OR: [
    { eventCovers: { some: reachableEventWhere } },
    { eventPosters: { some: reachableEventWhere } },
    { albumPhotos: { some: { album: publishedAlbumWhere } } },
    { albumCovers: { some: publishedAlbumWhere } },
    { storySections: { some: publishedStoryWhere } },
    { newsCovers: { some: publishedNewsWhere } },
    { settingsLogo: { some: {} } },
    { settingsHero: { some: {} } },
  ],
} satisfies Prisma.MediaWhereInput;
