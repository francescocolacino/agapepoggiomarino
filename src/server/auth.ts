import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { prisma } from "./db";
import { getEnv } from "./env";
import { sendMail } from "./mail";
import { passwordResetEmail } from "./mail/templates";

/**
 * Better Auth: email + password, sessioni salvate nel database, cookie
 * HttpOnly (Secure quando il sito è in HTTPS, SameSite=Lax).
 * - Registrazione pubblica disattivata: gli account li crea un amministratore
 *   (src/server/services/users.ts) o lo script `npm run admin:create`.
 * - Un utente disattivato non può aprire nuove sessioni.
 * - Verifica in due passaggi (TOTP + codici di recupero): chi l'ha attivata non ottiene
 *   una sessione con la sola password. Segreti e codici sono cifrati con BETTER_AUTH_SECRET.
 * - cookieCache disattivata: un cambio di ruolo vale dalla richiesta successiva.
 */

function createAuth() {
  const env = getEnv();
  return betterAuth({
    appName: "Agape Poggiomarino",
    baseURL: env.PUBLIC_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.PUBLIC_URL],
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      autoSignIn: false,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      // Vale sia per il recupero password sia per gli inviti di nuovi utenti.
      resetPasswordTokenExpiresIn: 60 * 60 * 12,
      sendResetPassword: async ({ user, url }) => {
        // Gli account disattivati non ricevono link: non potrebbero comunque accedere.
        if ((user as { state?: string }).state !== "ACTIVE") return;
        await sendMail(passwordResetEmail({ to: user.email, name: user.name, url }));
      },
    },
    user: {
      additionalFields: {
        role: { type: "string", required: false, input: false, defaultValue: "EDITOR" },
        state: { type: "string", required: false, input: false, defaultValue: "ACTIVE" },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 3,
      updateAge: 60 * 60 * 12,
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: env.AUTH_RATE_LIMIT_ENABLED,
      storage: "database",
      window: 60,
      max: 60,
    },
    advanced: {
      cookiePrefix: "agape",
      useSecureCookies: env.PUBLIC_URL.startsWith("https://"),
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const user = await prisma.user.findUnique({
              where: { id: session.userId },
              select: { state: true },
            });
            if (user?.state !== "ACTIVE") return false;
          },
        },
      },
    },
    // nextCookies deve restare l'ultimo plugin: imposta i cookie dalle server action.
    plugins: [
      twoFactor({
        issuer: "Agape Poggiomarino",
        // Tempo per inserire il codice dopo la password; 5 tentativi per accesso.
        twoFactorCookieMaxAge: 60 * 10,
        // Oltre i tentativi per accesso: 10 codici errati di fila bloccano l'account per 15 minuti.
        accountLockout: { enabled: true, maxFailedAttempts: 10, durationSeconds: 60 * 15 },
      }),
      nextCookies(),
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;
const globalForAuth = globalThis as unknown as { __agapeAuth?: Auth };

export function getAuth(): Auth {
  if (!globalForAuth.__agapeAuth) globalForAuth.__agapeAuth = createAuth();
  return globalForAuth.__agapeAuth;
}
