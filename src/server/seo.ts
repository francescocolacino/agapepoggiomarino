import "server-only";
import type { Metadata } from "next";
import { markdownToPlainText, truncate } from "@/lib/text";
import { getSiteSettings } from "./services/settings";

type PageMeta = {
  /** Titolo della pagina (il layout aggiunge « · nome del sito»). Assente = titolo predefinito del sito. */
  title?: string;
  /** Testo semplice o Markdown: viene ripulito e accorciato a ~155 caratteri. */
  description?: string | null;
  /** Percorso canonico, es. "/eventi/festa-di-primavera". */
  path: string;
  /** Immagine di anteprima per i social (vedi socialImage); in mancanza si usa il logo. */
  image?: SocialImage | null;
  type?: "website" | "article";
  /** Pagine filtrate o di servizio: fuori dall'indice, link comunque seguiti. */
  noindex?: boolean;
};

const DESCRIPTION_MAX = 155;

type SocialImage = { url: string; alt: string; width?: number; height?: number };

/**
 * Anteprima per WhatsApp, Facebook e simili: JPEG 1200×630 (/media/<id>/og),
 * il formato letto da tutte le piattaforme, con dimensioni dichiarate.
 */
export function socialImage(media: { id: string; alt: string } | null | undefined): SocialImage | null {
  return media ? { url: `/media/${media.id}/og`, alt: media.alt, width: 1200, height: 630 } : null;
}

/**
 * Metadati completi e coerenti per le pagine pubbliche: canonical, Open Graph
 * (sito, lingua, URL, immagine) e scheda Twitter/X. Next.js non unisce in
 * profondità openGraph tra layout e pagina, per questo ogni pagina li riceve interi.
 */
export async function pageMetadata(meta: PageMeta): Promise<Metadata> {
  const settings = await getSiteSettings();
  const description = meta.description ? truncate(markdownToPlainText(meta.description), DESCRIPTION_MAX) : undefined;
  const title = meta.title ?? settings.displayName;
  const image = meta.image ?? { url: "/brand/logo-agape.png", alt: `Logo ${settings.displayName}` };
  return {
    ...(meta.title ? { title: meta.title } : {}),
    ...(description ? { description } : {}),
    alternates: { canonical: meta.path },
    openGraph: {
      type: meta.type ?? "website",
      locale: "it_IT",
      siteName: settings.displayName,
      url: meta.path,
      title,
      ...(description ? { description } : {}),
      images: [image],
    },
    twitter: {
      card: meta.image ? "summary_large_image" : "summary",
      title,
      ...(description ? { description } : {}),
      images: [image.url],
    },
    ...(meta.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}
