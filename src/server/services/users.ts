import "server-only";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { normalizeEmail } from "@/lib/text";
import type { Role } from "@/lib/permissions";
import { writeAudit } from "../audit";
import { getAuth } from "../auth";
import { assertCan, type Actor } from "../authz";
import { prisma, type Tx } from "../db";
import { absoluteUrl, randomToken } from "../security";
import { notFound, ServiceError } from "./errors";

/**
 * Utenti dell'area riservata. Nessuno sceglie la password di un altro:
 * l'invito crea l'account con una password casuale sconosciuta e invia un
 * link per impostarne una propria (stesso flusso del recupero password).
 */

export async function adminListUsers(actor: Actor | null) {
  assertCan(actor, "users:manage");
  return prisma.user.findMany({
    orderBy: [{ role: "asc" }, { name: "asc" }],
    select: { id: true, name: true, email: true, role: true, state: true, createdAt: true, twoFactorEnabled: true },
  });
}

/** Crea l'utente e il suo account a password (provider "credential" di Better Auth). */
export async function createUserRecord(params: { name: string; email: string; role: Role; password?: string }) {
  const email = normalizeEmail(params.email);
  if (await prisma.user.count({ where: { email } })) {
    throw new ServiceError("CONFLICT", "Esiste già un utente con questo indirizzo.", { email: "Indirizzo già registrato." });
  }
  const id = randomUUID();
  const passwordHash = await hashPassword(params.password ?? randomToken(32));
  await prisma.$transaction([
    prisma.user.create({ data: { id, name: params.name, email, role: params.role, emailVerified: true } }),
    prisma.account.create({
      data: { id: randomUUID(), userId: id, accountId: id, providerId: "credential", password: passwordHash },
    }),
  ]);
  return { id, email };
}

export async function sendPasswordSetupLink(email: string) {
  await getAuth().api.requestPasswordReset({
    body: { email, redirectTo: absoluteUrl("/admin/reimposta-password") },
  });
}

export async function inviteUser(actor: Actor | null, input: { name: string; email: string; role: Role }) {
  assertCan(actor, "users:manage");
  const user = await createUserRecord(input);
  await writeAudit(prisma, actor, "user.invite", "User", user.id, { role: input.role });
  // L'account esiste comunque: se l'email non parte, l'admin può reinviare il link dall'elenco utenti.
  try {
    await sendPasswordSetupLink(user.email);
    return { ...user, linkSent: true };
  } catch (error) {
    console.error(`[users] link di accesso non inviato all'utente ${user.id}`, error);
    return { ...user, linkSent: false };
  }
}

/**
 * Blocca le righe degli amministratori attivi fino al termine della transazione:
 * due modifiche concorrenti (es. due admin che si declassano a vicenda) vengono
 * serializzate e la seconda rilegge lo stato aggiornato, così non si resta mai senza admin.
 */
async function lockActiveAdmins(tx: Tx) {
  await tx.$queryRaw`SELECT "id" FROM "users" WHERE "role" = 'ADMIN' AND "state" = 'ACTIVE' ORDER BY "id" FOR UPDATE`;
}

async function activeAdminCount(tx: Tx, excludeId?: string) {
  return tx.user.count({ where: { role: "ADMIN", state: "ACTIVE", ...(excludeId ? { id: { not: excludeId } } : {}) } });
}

export async function changeUserRole(actor: Actor | null, userId: string, role: Role) {
  assertCan(actor, "users:manage");
  await prisma.$transaction(async (tx) => {
    await lockActiveAdmins(tx);
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true, state: true } });
    if (!user) throw notFound("Utente");
    if (user.role === role) return;
    if (user.role === "ADMIN" && user.state === "ACTIVE" && (await activeAdminCount(tx, userId)) === 0) {
      throw new ServiceError("FORBIDDEN_STATE", "Deve restare almeno un amministratore attivo.");
    }
    await tx.user.update({ where: { id: userId }, data: { role } });
    // Le sessioni aperte vengono chiuse: il nuovo ruolo vale dal prossimo accesso.
    await tx.session.deleteMany({ where: { userId } });
    await writeAudit(tx, actor, "user.role", "User", userId, { from: user.role, to: role });
  });
}

export async function setUserState(actor: Actor | null, userId: string, state: "ACTIVE" | "DISABLED") {
  assertCan(actor, "users:manage");
  if (userId === actor.id && state === "DISABLED") {
    throw new ServiceError("FORBIDDEN_STATE", "Non puoi disattivare il tuo stesso account.");
  }
  await prisma.$transaction(async (tx) => {
    await lockActiveAdmins(tx);
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true, state: true } });
    if (!user) throw notFound("Utente");
    if (user.state === state) return;
    if (state === "DISABLED" && user.role === "ADMIN" && (await activeAdminCount(tx, userId)) === 0) {
      throw new ServiceError("FORBIDDEN_STATE", "Deve restare almeno un amministratore attivo.");
    }
    await tx.user.update({ where: { id: userId }, data: { state } });
    await tx.session.deleteMany({ where: { userId } });
    await writeAudit(tx, actor, state === "DISABLED" ? "user.disable" : "user.enable", "User", userId);
  });
}

/** Toglie la verifica in due passaggi e chiude le sessioni: al prossimo accesso basta la password. */
export async function clearTwoFactor(tx: Tx, userId: string) {
  await tx.twoFactor.deleteMany({ where: { userId } });
  await tx.user.update({ where: { id: userId }, data: { twoFactorEnabled: false } });
  await tx.session.deleteMany({ where: { userId } });
}

/** Per chi ha perso telefono e codici di recupero. Sul proprio account si passa da «Il mio account», con la password. */
export async function resetUserTwoFactor(actor: Actor | null, userId: string) {
  assertCan(actor, "users:manage");
  if (userId === actor.id) {
    throw new ServiceError("FORBIDDEN_STATE", "Gestisci la tua verifica in due passaggi da «Il mio account».");
  }
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { twoFactorEnabled: true } });
    if (!user) throw notFound("Utente");
    if (!user.twoFactorEnabled) return;
    await clearTwoFactor(tx, userId);
    await writeAudit(tx, actor, "user.mfa-reset", "User", userId);
  });
}

/** Stato della verifica in due passaggi del proprio account, con i codici di recupero ancora utilizzabili. */
export async function ownTwoFactorStatus(actor: Actor): Promise<{ enabled: boolean; recoveryCodesLeft: number }> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: actor.id }, select: { twoFactorEnabled: true } });
  if (!user.twoFactorEnabled) return { enabled: false, recoveryCodesLeft: 0 };
  const { backupCodes } = await getAuth().api.viewBackupCodes({ body: { userId: actor.id } });
  return { enabled: true, recoveryCodesLeft: backupCodes.length };
}

export async function resendSetupLink(actor: Actor | null, userId: string) {
  assertCan(actor, "users:manage");
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, state: true } });
  if (!user) throw notFound("Utente");
  if (user.state !== "ACTIVE") throw new ServiceError("FORBIDDEN_STATE", "L'utente è disattivato.");
  await sendPasswordSetupLink(user.email);
  await writeAudit(prisma, actor, "user.reset-link", "User", userId);
}
