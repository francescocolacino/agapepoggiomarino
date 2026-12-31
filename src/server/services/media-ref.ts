import type { Prisma } from "@/generated/prisma/client";

/** Riferimento a un'immagine, sufficiente per renderla (vedi components/ui/Picture.tsx). */
export type MediaRef = {
  id: string;
  alt: string;
  width: number;
  height: number;
  variants: number[];
  caption: string | null;
  rightsNote: string | null;
};

export const mediaRefSelect = {
  id: true,
  alt: true,
  width: true,
  height: true,
  variants: true,
  caption: true,
  rightsNote: true,
  rightsConfirmed: true,
} satisfies Prisma.MediaSelect;

/**
 * Riferimento per il rendering. Nelle viste pubbliche (publicView) un'immagine
 * senza conferma dei diritti non compare: se i diritti vengono revocati dopo la
 * pubblicazione, l'immagine sparisce da pagine e API invece di risultare rotta.
 */
export function toMediaRef(
  m: Prisma.MediaGetPayload<{ select: typeof mediaRefSelect }> | null | undefined,
  publicView = false,
): MediaRef | null {
  if (!m || (publicView && !m.rightsConfirmed)) return null;
  return {
    id: m.id,
    alt: m.alt,
    width: m.width,
    height: m.height,
    variants: m.variants,
    caption: m.caption,
    rightsNote: m.rightsNote,
  };
}

export type Paginated<T> = { items: T[]; total: number; page: number; pageSize: number; pageCount: number };

export function paginate(page: number | undefined, pageSize = 20) {
  const p = Number.isFinite(page) && (page as number) > 0 ? Math.floor(page as number) : 1;
  return { page: p, pageSize, skip: (p - 1) * pageSize, take: pageSize };
}

export function paginated<T>(items: T[], total: number, page: number, pageSize: number): Paginated<T> {
  return { items, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}
