import { describe, expect, it } from "vitest";
import { getAuth } from "@/server/auth";
import { prisma } from "@/server/db";
import { createUserRecord, ownTwoFactorStatus, resetUserTwoFactor } from "@/server/services/users";
import { totp } from "../support/totp";
import { makeActor } from "./helpers";

const PASSWORD = "una-password-lunga-123";
const wrongCode = (right: string) => String((Number(right) + 1) % 1_000_000).padStart(6, "0");

/** Cookie impostati da una risposta, da rimandare nella richiesta successiva. */
function cookieHeaders(response: Headers): Headers {
  const cookies = response
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .filter((c) => !c.endsWith("="));
  return new Headers({ cookie: cookies.join("; ") });
}

async function signIn(email: string) {
  const { headers, response } = await getAuth().api.signInEmail({ body: { email, password: PASSWORD }, returnHeaders: true });
  return { headers: cookieHeaders(headers), response };
}

async function enrolledUser() {
  const user = await createUserRecord({ name: "Mario", email: "mario@example.test", role: "ADMIN", password: PASSWORD });
  const { headers } = await signIn(user.email);
  const enabled = await getAuth().api.enableTwoFactor({ body: { password: PASSWORD, method: "totp" }, headers });
  if (enabled.method !== "totp") throw new Error("metodo inatteso");
  const key = new URL(enabled.totpURI).searchParams.get("secret")!;
  await getAuth().api.verifyTOTP({ body: { code: totp(key) }, headers });
  await prisma.session.deleteMany();
  return { ...user, key, backupCodes: enabled.backupCodes };
}

describe("verifica in due passaggi", () => {
  it("si attiva solo dopo un codice corretto e salva segreto e codici cifrati", async () => {
    const user = await createUserRecord({ name: "Mario", email: "mario@example.test", role: "ADMIN", password: PASSWORD });
    const { headers } = await signIn(user.email);
    await expect(getAuth().api.enableTwoFactor({ body: { password: "sbagliata-123456", method: "totp" }, headers })).rejects.toMatchObject({
      body: { code: "INVALID_PASSWORD" },
    });
    const enabled = await getAuth().api.enableTwoFactor({ body: { password: PASSWORD, method: "totp" }, headers });
    if (enabled.method !== "totp") throw new Error("metodo inatteso");
    const key = new URL(enabled.totpURI).searchParams.get("secret")!;
    await expect(getAuth().api.verifyTOTP({ body: { code: wrongCode(totp(key)) }, headers })).rejects.toMatchObject({
      body: { code: "INVALID_CODE" },
    });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).twoFactorEnabled).toBe(false);
    // Configurazione lasciata a metà: si accede ancora con la sola password.
    expect("twoFactorRedirect" in (await signIn(user.email)).response).toBe(false);

    await getAuth().api.verifyTOTP({ body: { code: totp(key) }, headers });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).twoFactorEnabled).toBe(true);
    const row = await prisma.twoFactor.findFirstOrThrow({ where: { userId: user.id } });
    expect(row.secret).not.toContain(key);
    expect(row.backupCodes).not.toContain(enabled.backupCodes[0]);
  });

  it("con la sola password non nasce nessuna sessione; con il codice sì", async () => {
    const user = await enrolledUser();
    const first = await signIn(user.email);
    expect(first.response).toMatchObject({ twoFactorRedirect: true });
    expect(await prisma.session.count()).toBe(0);
    expect(await getAuth().api.getSession({ headers: first.headers })).toBeNull();

    await expect(getAuth().api.verifyTOTP({ body: { code: wrongCode(totp(user.key)) }, headers: first.headers })).rejects.toMatchObject({
      body: { code: "INVALID_CODE" },
    });
    const { headers } = await getAuth().api.verifyTOTP({ body: { code: totp(user.key) }, headers: first.headers, returnHeaders: true });
    expect((await getAuth().api.getSession({ headers: cookieHeaders(headers) }))?.user.id).toBe(user.id);
  });

  it("un codice senza il passaggio della password è rifiutato", async () => {
    const user = await enrolledUser();
    await expect(getAuth().api.verifyTOTP({ body: { code: totp(user.key) }, headers: new Headers() })).rejects.toMatchObject({
      body: { code: "INVALID_TWO_FACTOR_COOKIE" },
    });
    expect(await prisma.session.count()).toBe(0);
  });

  it("dopo 5 codici errati bisogna ripartire dalla password, anche con il codice giusto", async () => {
    const user = await enrolledUser();
    const { headers } = await signIn(user.email);
    for (let i = 0; i < 5; i++) {
      await expect(getAuth().api.verifyTOTP({ body: { code: wrongCode(totp(user.key)) }, headers })).rejects.toBeTruthy();
    }
    await expect(getAuth().api.verifyTOTP({ body: { code: totp(user.key) }, headers })).rejects.toMatchObject({
      body: { code: "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE" },
    });
    expect(await prisma.session.count()).toBe(0);
  });

  it("dopo 10 codici errati di fila l'account è sospeso anche con un nuovo accesso", async () => {
    const user = await enrolledUser();
    for (let round = 0; round < 2; round++) {
      const { headers } = await signIn(user.email);
      for (let i = 0; i < 5; i++) {
        await expect(getAuth().api.verifyTOTP({ body: { code: wrongCode(totp(user.key)) }, headers })).rejects.toBeTruthy();
      }
    }
    const { headers } = await signIn(user.email);
    await expect(getAuth().api.verifyTOTP({ body: { code: totp(user.key) }, headers })).rejects.toMatchObject({
      body: { code: "ACCOUNT_TEMPORARILY_LOCKED" },
    });
  });

  it("un codice di recupero vale una volta sola", async () => {
    const user = await enrolledUser();
    const actor = { id: user.id, name: "Mario", email: user.email, role: "ADMIN" as const };
    expect(await ownTwoFactorStatus(actor)).toEqual({ enabled: true, recoveryCodesLeft: 10 });
    const code = user.backupCodes[0];
    await getAuth().api.verifyBackupCode({ body: { code }, headers: (await signIn(user.email)).headers });
    expect(await prisma.session.count()).toBe(1);
    expect(await ownTwoFactorStatus(actor)).toEqual({ enabled: true, recoveryCodesLeft: 9 });
    await expect(
      getAuth().api.verifyBackupCode({ body: { code }, headers: (await signIn(user.email)).headers }),
    ).rejects.toMatchObject({ body: { code: "INVALID_BACKUP_CODE" } });
  });

  it("un account disattivato non entra nemmeno con il codice", async () => {
    const user = await enrolledUser();
    const { headers } = await signIn(user.email);
    await prisma.user.update({ where: { id: user.id }, data: { state: "DISABLED" } });
    await expect(getAuth().api.verifyTOTP({ body: { code: totp(user.key) }, headers })).rejects.toBeTruthy();
    expect(await prisma.session.count()).toBe(0);
  });

  it("azzeramento: solo un altro ADMIN, chiude le sessioni e lascia traccia nel registro", async () => {
    const user = await enrolledUser();
    await getAuth().api.verifyTOTP({ body: { code: totp(user.key) }, headers: (await signIn(user.email)).headers });
    const self = { id: user.id, name: "Mario", email: user.email, role: "ADMIN" as const };
    await expect(resetUserTwoFactor(self, user.id)).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
    await expect(resetUserTwoFactor(await makeActor("EDITOR"), user.id)).rejects.toMatchObject({ status: 403 });
    expect(await prisma.session.count()).toBe(1);

    await resetUserTwoFactor(await makeActor("ADMIN"), user.id);
    expect(await prisma.session.count()).toBe(0);
    expect(await prisma.twoFactor.count()).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "user.mfa-reset", entityId: user.id } })).toBe(1);
    expect("twoFactorRedirect" in (await signIn(user.email)).response).toBe(false);
  });
});
