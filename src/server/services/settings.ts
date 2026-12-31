import "server-only";
import { cache } from "react";
import type { z } from "zod";
import type { legalInputSchema, settingsInputSchema } from "@/lib/validation";
import { writeAudit } from "../audit";
import { assertCan, type Actor } from "../authz";
import { prisma } from "../db";
import { ServiceError } from "./errors";
import { mediaRefSelect, toMediaRef, type MediaRef } from "./media-ref";

/**
 * Impostazioni del sito (riga singola). I valori iniziali sono solo quelli
 * verificati: nome dell'associazione, testi della proposta approvata e il
 * profilo Instagram indicato nelle specifiche. Contatti e testi legali restano
 * vuoti finché l'associazione non li fornisce.
 */
export const DEFAULT_SETTINGS = {
  id: 1,
  displayName: "Associazione Agape Poggiomarino",
  tagline: "Insieme, per la nostra comunità.",
  heroTitle: "Insieme, per Poggiomarino.",
  heroText: "Un'associazione che unisce persone, generazioni e idee per la nostra comunità.",
  instagramUrl: "https://www.instagram.com/agapepoggiomarino/",
  consentVersion: "da-definire",
} as const;

export type SiteSettingsView = {
  displayName: string;
  tagline: string | null;
  heroTitle: string;
  heroText: string;
  heroMedia: MediaRef | null;
  logoMedia: MediaRef | null;
  heroMediaId: string | null;
  logoMediaId: string | null;
  instagramUrl: string | null;
  facebookUrl: string | null;
  youtubeUrl: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  addressText: string | null;
  privacyPolicy: string;
  cookiePolicy: string;
  consentVersion: string;
  /** La newsletter accetta iscrizioni solo se l'informativa privacy è stata pubblicata. */
  newsletterOpen: boolean;
  updatedAt: Date;
};

export const getSiteSettings = cache(async (): Promise<SiteSettingsView> => {
  const include = { heroMedia: { select: mediaRefSelect }, logoMedia: { select: mediaRefSelect } } as const;
  // Lettura semplice; la riga predefinita si crea solo la prima volta (niente scritture a ogni richiesta).
  const row =
    (await prisma.siteSettings.findUnique({ where: { id: 1 }, include })) ??
    (await prisma.siteSettings.upsert({ where: { id: 1 }, create: DEFAULT_SETTINGS, update: {}, include }));
  return {
    displayName: row.displayName,
    tagline: row.tagline,
    heroTitle: row.heroTitle,
    heroText: row.heroText,
    heroMedia: toMediaRef(row.heroMedia, true),
    logoMedia: toMediaRef(row.logoMedia, true),
    heroMediaId: row.heroMediaId,
    logoMediaId: row.logoMediaId,
    instagramUrl: row.instagramUrl,
    facebookUrl: row.facebookUrl,
    youtubeUrl: row.youtubeUrl,
    contactEmail: row.contactEmail,
    contactPhone: row.contactPhone,
    addressText: row.addressText,
    privacyPolicy: row.privacyPolicy,
    cookiePolicy: row.cookiePolicy,
    consentVersion: row.consentVersion,
    newsletterOpen: row.privacyPolicy.trim().length > 0,
    updatedAt: row.updatedAt,
  };
});

async function assertMediaReady(ids: (string | undefined)[]) {
  const wanted = ids.filter((id): id is string => Boolean(id));
  if (!wanted.length) return;
  const media = await prisma.media.findMany({ where: { id: { in: wanted } }, select: { alt: true, rightsConfirmed: true } });
  if (media.length !== wanted.length || media.some((m) => !m.rightsConfirmed || m.alt.trim().length < 3)) {
    throw new ServiceError("INVALID", "Le immagini scelte devono avere testo alternativo e diritti confermati.");
  }
}

export async function updateSettings(actor: Actor | null, input: z.output<typeof settingsInputSchema>) {
  assertCan(actor, "settings:manage");
  await assertMediaReady([input.heroMediaId, input.logoMediaId]);
  await prisma.$transaction(async (tx) => {
    const data = {
      displayName: input.displayName,
      tagline: input.tagline ?? null,
      heroTitle: input.heroTitle,
      heroText: input.heroText,
      instagramUrl: input.instagramUrl ?? null,
      facebookUrl: input.facebookUrl ?? null,
      youtubeUrl: input.youtubeUrl ?? null,
      contactEmail: input.contactEmail ?? null,
      contactPhone: input.contactPhone ?? null,
      addressText: input.addressText ?? null,
      heroMediaId: input.heroMediaId ?? null,
      logoMediaId: input.logoMediaId ?? null,
    };
    await tx.siteSettings.upsert({ where: { id: 1 }, create: { ...DEFAULT_SETTINGS, ...data }, update: data });
    await writeAudit(tx, actor, "settings.update", "SiteSettings", "1");
  });
}

export async function updateLegalTexts(actor: Actor | null, input: z.output<typeof legalInputSchema>) {
  assertCan(actor, "settings:manage");
  await prisma.$transaction(async (tx) => {
    const data = {
      privacyPolicy: input.privacyPolicy ?? "",
      cookiePolicy: input.cookiePolicy ?? "",
      consentVersion: input.consentVersion,
    };
    await tx.siteSettings.upsert({ where: { id: 1 }, create: { ...DEFAULT_SETTINGS, ...data }, update: data });
    await writeAudit(tx, actor, "settings.legal", "SiteSettings", "1", { consentVersion: input.consentVersion });
  });
}

/**
 * Prima pubblicazione delle informative (scripts/bootstrap-legal.ts). Non sovrascrive mai
 * testi presenti né una scelta già fatta dall'area amministrativa, compreso lo svuotamento.
 */
export async function publishInitialLegalTexts(input: z.output<typeof legalInputSchema>): Promise<boolean> {
  const { privacyPolicy = "", cookiePolicy = "", consentVersion } = input;
  return prisma.$transaction(async (tx) => {
    if (await tx.auditLog.count({ where: { action: "settings.legal" } })) return false;
    await tx.siteSettings.upsert({ where: { id: 1 }, create: DEFAULT_SETTINGS, update: {} });
    const { count } = await tx.siteSettings.updateMany({
      where: { id: 1, privacyPolicy: "", cookiePolicy: "" },
      data: { privacyPolicy, cookiePolicy, consentVersion },
    });
    if (count === 0) return false;
    await writeAudit(tx, null, "settings.legal", "SiteSettings", "1", { consentVersion, source: "bootstrap" });
    return true;
  });
}

export async function listCategoriesWithUsage(actor: Actor | null) {
  assertCan(actor, "content:manage");
  return prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { events: true, albums: true } } },
  });
}
