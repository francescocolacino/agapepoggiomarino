import type { MediaRef } from "@/server/services/media-ref";

export function mediaUrl(id: string, width: number | "full") {
  return `/media/${id}/${width}`;
}

type PictureProps = {
  media: MediaRef;
  /** Attributo sizes per la scelta della variante (480/960/1600 px). */
  sizes: string;
  /** Immagine decorativa (il contenuto è già descritto dal testo vicino): alt vuoto. */
  decorative?: boolean;
  /** Immagine principale sopra la piega: caricamento immediato. */
  priority?: boolean;
  className?: string;
};

/**
 * Immagine responsiva servita da /media/[id]/[larghezza]: varianti WebP senza metadata,
 * generate al caricamento (src/server/services/media.ts). Non si usa next/image perché
 * le varianti sono già pronte e la visibilità pubblica è verificata dalla route /media.
 */
export function Picture({ media, sizes, decorative = false, priority = false, className }: PictureProps) {
  const widths = media.variants.length ? media.variants : [media.width];
  const fallback = widths.find((w) => w >= 960) ?? widths[widths.length - 1];
  return (
    // eslint-disable-next-line @next/next/no-img-element -- varianti già ottimizzate dal servizio media
    <img
      src={mediaUrl(media.id, fallback)}
      srcSet={widths.map((w) => `${mediaUrl(media.id, w)} ${w}w`).join(", ")}
      sizes={sizes}
      width={media.width}
      height={media.height}
      alt={decorative ? "" : media.alt}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={className}
    />
  );
}

/** Segnaposto senza fotografia: l'emblema originale dell'associazione, decorativo. */
export function BrandPlaceholder({ className = "placeholder-mark" }: { className?: string }) {
  return (
    <div className={className}>
      {/* eslint-disable-next-line @next/next/no-img-element -- file statico locale */}
      <img src="/brand/emblema.png" width={256} height={256} alt="" loading="lazy" decoding="async" />
    </div>
  );
}
