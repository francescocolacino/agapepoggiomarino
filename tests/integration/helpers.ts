import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { Actor } from "@/server/authz";
import { prisma } from "@/server/db";
import { resetEnvCache } from "@/server/env";
import { eventInputSchema } from "@/lib/validation";
import { createEvent, changeEventStatus } from "@/server/services/events";


export type Role = "ADMIN" | "EDITOR";

let counter = 0;

export async function makeActor(role: Role = "ADMIN", label?: string): Promise<Actor> {
  counter += 1;
  const id = randomUUID();
  const email = `${label ?? role.toLowerCase()}-${counter}@example.test`;
  const user = await prisma.user.create({ data: { id, name: `${label ?? role} ${counter}`, email, role, emailVerified: true } });
  return { id: user.id, name: user.name, email: user.email, role };
}

type EventOverrides = Record<string, unknown>;

export function eventInput(overrides: EventOverrides = {}) {
  return eventInputSchema.parse({
    title: "Evento di prova",
    summary: "Sommario di prova",
    scheduleKind: "ALL_DAY",
    startDate: "2027-01-10",
    ...overrides,
  });
}

export async function createEventWith(actor: Actor, overrides: EventOverrides = {}) {
  return createEvent(actor, eventInput(overrides));
}

export async function createPublishedEvent(actor: Actor, overrides: EventOverrides = {}) {
  const created = await createEventWith(actor, overrides);
  await changeEventStatus(actor, created.id, "PUBBLICATO");
  return created;
}

export type MailRecord = {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
  createdAt: string;
};

export function readMails(): MailRecord[] {
  return readdirSync(process.env.MAIL_LOG_DIR as string)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(process.env.MAIL_LOG_DIR as string, f), "utf8")) as MailRecord);
}

export function setSendingEnabled(enabled: boolean) {
  process.env.NEWSLETTER_SENDING_ENABLED = enabled ? "true" : "false";
  resetEnvCache();
}

/** JPEG di prova con EXIF (copyright, descrizione) e GPS. */
export async function jpegWithExif(width = 1200, height = 800) {
  return sharp({ create: { width, height, channels: 3, background: { r: 200, g: 40, b: 40 } } })
    .withExif({
      IFD0: { Copyright: "segreto-copyright", ImageDescription: "segreto-descrizione" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "40/1 50/1 0/1", GPSLongitudeRef: "E", GPSLongitude: "14/1 30/1 0/1" },
    })
    .jpeg()
    .toBuffer();
}

export function pngBuffer(width = 600, height = 400, color = { r: 10, g: 120, b: 200 }) {
  return sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();
}

/** Estrae il token dal testo dell'email di conferma. */
export function tokenFromMail(text: string): string {
  const m = text.match(/\/newsletter\/conferma\?token=([^\s]+)/);
  if (!m) throw new Error("Link di conferma non trovato nell'email");
  return decodeURIComponent(m[1]);
}
