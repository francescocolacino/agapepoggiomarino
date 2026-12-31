import { describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { changeUserRole, createUserRecord, inviteUser, resendSetupLink, setUserState } from "@/server/services/users";
import { makeActor, readMails } from "./helpers";

async function addSession(userId: string) {
  await prisma.session.create({
    data: { id: `s-${userId}-${Math.random()}`, token: `t-${userId}-${Math.random()}`, userId, expiresAt: new Date(Date.now() + 86400_000) },
  });
}

describe("utenti: ultimo amministratore", () => {
  it("changeUserRole rifiuta di declassare l'ultimo ADMIN attivo", async () => {
    const admin = await makeActor("ADMIN");
    await expect(changeUserRole(admin, admin.id, "EDITOR")).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).role).toBe("ADMIN");
  });

  it("changeUserRole permette il declassamento se resta un altro ADMIN attivo, ma non se l'altro è disattivato", async () => {
    const a1 = await makeActor("ADMIN");
    const a2 = await makeActor("ADMIN");
    await changeUserRole(a1, a2.id, "EDITOR");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: a2.id } })).role).toBe("EDITOR");

    const a3 = await makeActor("ADMIN");
    await prisma.user.update({ where: { id: a3.id }, data: { state: "DISABLED" } });
    // a1 è l'unico ADMIN attivo
    await expect(changeUserRole(a3, a1.id, "EDITOR")).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
  });

  it("setUserState rifiuta di disattivare l'ultimo ADMIN attivo (da un altro ADMIN disattivo/attivo) e se stessi", async () => {
    const a1 = await makeActor("ADMIN");
    await expect(setUserState(a1, a1.id, "DISABLED")).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });

    const a2 = await makeActor("ADMIN");
    await setUserState(a1, a2.id, "DISABLED");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: a2.id } })).state).toBe("DISABLED");
    // a2 (disattivato) prova a disattivare l'unico ADMIN attivo rimasto
    await expect(setUserState(a2, a1.id, "DISABLED")).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: a1.id } })).state).toBe("ACTIVE");
  });

  it("disattivare un EDITOR è sempre possibile e riattivarlo pure", async () => {
    const admin = await makeActor("ADMIN");
    const editor = await makeActor("EDITOR");
    await setUserState(admin, editor.id, "DISABLED");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: editor.id } })).state).toBe("DISABLED");
    await setUserState(admin, editor.id, "ACTIVE");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: editor.id } })).state).toBe("ACTIVE");
  });

  it("due ADMIN che si declassano a vicenda in parallelo non lasciano il sistema senza ADMIN attivi", async () => {
    for (let i = 0; i < 15; i++) {
      await prisma.user.deleteMany();
      const a1 = await makeActor("ADMIN");
      const a2 = await makeActor("ADMIN");
      await Promise.allSettled([changeUserRole(a1, a2.id, "EDITOR"), changeUserRole(a2, a1.id, "EDITOR")]);
      expect(await prisma.user.count({ where: { role: "ADMIN", state: "ACTIVE" } }), `iterazione ${i}`).toBe(1);
    }
  });

  it("due ADMIN che si disattivano a vicenda in parallelo non lasciano il sistema senza ADMIN attivi", async () => {
    for (let i = 0; i < 15; i++) {
      await prisma.user.deleteMany();
      const a1 = await makeActor("ADMIN");
      const a2 = await makeActor("ADMIN");
      await Promise.allSettled([setUserState(a1, a2.id, "DISABLED"), setUserState(a2, a1.id, "DISABLED")]);
      expect(await prisma.user.count({ where: { role: "ADMIN", state: "ACTIVE" } }), `iterazione ${i}`).toBe(1);
    }
  });

  it("utente inesistente -> NOT_FOUND", async () => {
    const admin = await makeActor("ADMIN");
    const id = "00000000-0000-4000-8000-000000000000";
    await expect(changeUserRole(admin, id, "EDITOR")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(setUserState(admin, id, "DISABLED")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(resendSetupLink(admin, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("utenti: sessioni", () => {
  it("cambiare ruolo elimina le sessioni di quell'utente e solo le sue", async () => {
    const admin = await makeActor("ADMIN");
    const editor = await makeActor("EDITOR");
    await addSession(editor.id);
    await addSession(editor.id);
    await addSession(admin.id);
    await changeUserRole(admin, editor.id, "ADMIN");
    expect(await prisma.session.count({ where: { userId: editor.id } })).toBe(0);
    expect(await prisma.session.count({ where: { userId: admin.id } })).toBe(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: editor.id } })).role).toBe("ADMIN");
    expect(await prisma.auditLog.count({ where: { action: "user.role", entityId: editor.id } })).toBe(1);
  });

  it("assegnare lo stesso ruolo è un no-op e non chiude le sessioni", async () => {
    const admin = await makeActor("ADMIN");
    const editor = await makeActor("EDITOR");
    await addSession(editor.id);
    await changeUserRole(admin, editor.id, "EDITOR");
    expect(await prisma.session.count({ where: { userId: editor.id } })).toBe(1);
  });

  it("disattivare un utente elimina le sue sessioni", async () => {
    const admin = await makeActor("ADMIN");
    const editor = await makeActor("EDITOR");
    await addSession(editor.id);
    await setUserState(admin, editor.id, "DISABLED");
    expect(await prisma.session.count({ where: { userId: editor.id } })).toBe(0);
  });
});

describe("utenti: creazione e inviti", () => {
  it("createUserRecord normalizza l'email, crea l'account a password e rifiuta i duplicati", async () => {
    const u = await createUserRecord({ name: "Mario", email: "  Mario@Example.TEST ", role: "EDITOR", password: "una-password-lunga-123" });
    expect(u.email).toBe("mario@example.test");
    const account = await prisma.account.findFirstOrThrow({ where: { userId: u.id } });
    expect(account.providerId).toBe("credential");
    expect(account.password).toBeTruthy();
    expect(account.password).not.toContain("una-password-lunga-123");
    await expect(createUserRecord({ name: "Altro", email: "MARIO@example.test", role: "ADMIN" })).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("inviteUser crea l'utente, scrive l'audit e invia il link di impostazione password (Better Auth fuori da Next)", async () => {
    const admin = await makeActor("ADMIN");
    const invited = await inviteUser(admin, { name: "Nuova Persona", email: "Nuova@Example.test", role: "EDITOR" });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: invited.id } });
    expect(user).toMatchObject({ email: "nuova@example.test", role: "EDITOR", state: "ACTIVE" });
    expect(await prisma.auditLog.count({ where: { action: "user.invite", entityId: invited.id } })).toBe(1);
    const mails = readMails();
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe("nuova@example.test");
    expect(mails[0].text).toMatch(/http:\/\/localhost:3000\/api\/auth\/reset-password\/[^\s?]+\?callbackURL=/);
    expect(await prisma.verification.count()).toBeGreaterThan(0);
  });

  it("inviteUser con email già esistente -> CONFLICT e nessuna email", async () => {
    const admin = await makeActor("ADMIN");
    await expect(inviteUser(admin, { name: "Dup", email: admin.email.toUpperCase(), role: "EDITOR" })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(readMails()).toHaveLength(0);
  });

  it("resendSetupLink rifiuta utenti disattivati e invia il link agli attivi", async () => {
    const admin = await makeActor("ADMIN");
    const editor = await makeActor("EDITOR");
    await resendSetupLink(admin, editor.id);
    expect(readMails()).toHaveLength(1);
    await setUserState(admin, editor.id, "DISABLED");
    await expect(resendSetupLink(admin, editor.id)).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
  });
});
