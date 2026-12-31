import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { GET as authGet, POST as authPost } from "@/app/api/auth/[...all]/route";
import { prisma } from "@/server/db";
import { resetEnvCache } from "@/server/env";
import { purgeExpiredSecurityRecords } from "@/server/maintenance";
import { clientIp } from "@/server/security";
import { ServiceError, toServiceError } from "@/server/services/errors";
import { deleteMedia, uploadImage } from "@/server/services/media";
import { getSiteSettings } from "@/server/services/settings";
import { createEventWith, makeActor, pngBuffer } from "./helpers";

const ENV_KEYS = ["TRUSTED_PROXY_HOPS", "CLIENT_IP_HEADER"] as const;
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  resetEnvCache();
});

function setEnv(values: Partial<Record<(typeof ENV_KEYS)[number], string>>) {
  Object.assign(process.env, values);
  resetEnvCache();
}

const headers = (init: Record<string, string>) => new Headers(init);

describe("clientIp", () => {
  it("con un proxy davanti (predefinito) usa l'ultimo valore di X-Forwarded-For, non quello scelto dal visitatore", () => {
    expect(clientIp(headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.5" }))).toBe("203.0.113.5");
    expect(clientIp(headers({ "x-forwarded-for": "203.0.113.5" }))).toBe("203.0.113.5");
  });

  it("con TRUSTED_PROXY_HOPS=2 salta il proxy più vicino", () => {
    setEnv({ TRUSTED_PROXY_HOPS: "2" });
    expect(clientIp(headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.5, 10.0.0.2" }))).toBe("203.0.113.5");
    // meno valori del previsto: il primo disponibile
    expect(clientIp(headers({ "x-forwarded-for": "203.0.113.5" }))).toBe("203.0.113.5");
  });

  it("CLIENT_IP_HEADER ha la precedenza e senza intestazioni il risultato è 'unknown'", () => {
    setEnv({ CLIENT_IP_HEADER: "X-Real-IP" });
    expect(clientIp(headers({ "x-real-ip": "198.51.100.7", "x-forwarded-for": "6.6.6.6" }))).toBe("198.51.100.7");
    expect(clientIp(headers({}))).toBe("unknown");
    setEnv({ CLIENT_IP_HEADER: "" });
    expect(clientIp(headers({}))).toBe("unknown");
  });
});

describe("toServiceError", () => {
  it("traduce gli errori noti di Prisma e Zod in errori leggibili", () => {
    const prismaError = (code: string) => Object.assign(new Error("dettaglio interno"), { name: "PrismaClientKnownRequestError", code });
    expect(toServiceError(prismaError("P2002"))).toMatchObject({ code: "CONFLICT" });
    expect(toServiceError(prismaError("P2025"))).toMatchObject({ code: "NOT_FOUND" });
    expect(toServiceError(prismaError("P2003"))).toMatchObject({ code: "FORBIDDEN_STATE" });
    const zod = z.object({ role: z.enum(["ADMIN", "EDITOR"]) }).safeParse({ role: "ROOT" });
    expect(zod.success).toBe(false);
    expect(toServiceError(zod.error)).toBeInstanceOf(ServiceError);
  });

  it("lascia invariati gli errori sconosciuti (che restano generici per l'utente)", () => {
    const unknown = new Error("boom");
    expect(toServiceError(unknown)).toBe(unknown);
    expect(toServiceError(Object.assign(new Error("x"), { code: "P2002" }))).not.toBeInstanceOf(ServiceError);
  });

  it("una violazione di unicità reale diventa CONFLICT", async () => {
    const admin = await makeActor("ADMIN");
    const duplicate = prisma.user.create({ data: { id: crypto.randomUUID(), name: "Doppio", email: admin.email } });
    const error = await duplicate.catch((e: unknown) => e);
    expect(toServiceError(error)).toMatchObject({ code: "CONFLICT" });
  });
});

describe("deleteMedia: immagini ancora in uso", () => {
  it("rifiuta se l'immagine è copertina di un evento o immagine della homepage, indicando dove è usata", async () => {
    const editor = await makeActor("EDITOR");
    const cover = await uploadImage(editor, await pngBuffer(), { alt: "Copertina", rightsConfirmed: true });
    await createEventWith(editor, { coverMediaId: cover.id });
    await expect(deleteMedia(editor, cover.id)).rejects.toMatchObject({ code: "FORBIDDEN_STATE", message: expect.stringContaining("copertina di un evento") });

    const hero = await uploadImage(editor, await pngBuffer(), { alt: "Piazza", rightsConfirmed: true });
    await getSiteSettings(); // crea la riga delle impostazioni se manca
    await prisma.siteSettings.update({ where: { id: 1 }, data: { heroMediaId: hero.id } });
    await expect(deleteMedia(editor, hero.id)).rejects.toMatchObject({ code: "FORBIDDEN_STATE", message: expect.stringContaining("homepage") });
    expect(await prisma.media.count()).toBe(2);
  });
});

describe("purgeExpiredSecurityRecords", () => {
  it("elimina sessioni e token scaduti e i contatori fermi da oltre un giorno, lasciando quelli validi", async () => {
    const user = await makeActor("EDITOR");
    const now = new Date();
    const past = new Date(now.getTime() - 60_000);
    const future = new Date(now.getTime() + 3_600_000);
    await prisma.session.createMany({
      data: [
        { id: crypto.randomUUID(), token: "scaduta", userId: user.id, expiresAt: past },
        { id: crypto.randomUUID(), token: "valida", userId: user.id, expiresAt: future },
      ],
    });
    await prisma.verification.createMany({
      data: [
        { id: crypto.randomUUID(), identifier: "reset-password:a", value: user.id, expiresAt: past },
        { id: crypto.randomUUID(), identifier: "reset-password:b", value: user.id, expiresAt: future },
      ],
    });
    await prisma.rateLimit.createMany({
      data: [
        { id: crypto.randomUUID(), key: "app:vecchio", count: 3, lastRequest: BigInt(now.getTime() - 2 * 86_400_000) },
        { id: crypto.randomUUID(), key: "app:recente", count: 1, lastRequest: BigInt(now.getTime()) },
      ],
    });
    expect(await purgeExpiredSecurityRecords(now)).toEqual({ rateLimits: 1, sessions: 1, verifications: 1 });
    expect((await prisma.session.findMany()).map((s) => s.token)).toEqual(["valida"]);
    expect((await prisma.rateLimit.findMany()).map((r) => r.key)).toEqual(["app:recente"]);
  });
});

describe("endpoint HTTP di Better Auth", () => {
  const url = (path: string) => `http://localhost:3000${path}`;

  it("risponde 404 a tutto tranne il link di reimpostazione password", async () => {
    for (const path of ["/api/auth/get-session", "/api/auth/sign-in/email", "/api/auth/ok"]) {
      expect((await authGet(new Request(url(path)))).status).toBe(404);
    }
    const post = await authPost();
    expect(post.status).toBe(404);
  });

  it("il link di reimpostazione con token non valido reindirizza alla pagina di errore", async () => {
    const callback = encodeURIComponent(url("/admin/reimposta-password"));
    const response = await authGet(new Request(url(`/api/auth/reset-password/token-inesistente?callbackURL=${callback}`)));
    expect([301, 302, 303, 307]).toContain(response.status);
    expect(response.headers.get("location")).toContain("error=INVALID_TOKEN");
  });
});
