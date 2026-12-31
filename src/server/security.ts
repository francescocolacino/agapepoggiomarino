import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getEnv } from "./env";

/** Token casuale URL-safe (256 bit). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** SHA-256 esadecimale: in DB si salvano solo hash dei token, mai i token. */
export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function hmac(purpose: string, value: string): string {
  return createHmac("sha256", getEnv().NEWSLETTER_TOKEN_SECRET)
    .update(`${purpose}:${value}`, "utf8")
    .digest("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/**
 * Token di disiscrizione senza stato: HMAC dell'id iscritto. Resta valido per
 * sempre (la disiscrizione deve essere sempre disponibile) e non richiede di
 * conservare il token in chiaro. Formato: <subscriberId>.<firma>
 */
/**
 * Impronta del voto a un sondaggio: HMAC di sondaggio e identificativo casuale del
 * browser (cookie tecnico). Diversa per ogni sondaggio, quindi i voti di uno stesso
 * browser a sondaggi diversi non sono collegabili tra loro dal database.
 */
export function pollVoterHash(pollId: string, voterId: string): string {
  return hmac("poll-vote", `${pollId}:${voterId}`);
}

export function unsubscribeToken(subscriberId: string): string {
  return `${subscriberId}.${hmac("unsubscribe", subscriberId)}`;
}

export function verifyUnsubscribeToken(token: string): string | null {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const id = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return safeEqual(signature, hmac("unsubscribe", id)) ? id : null;
}

/**
 * Indirizzo IP del client, per i limiti anti-abuso (mai salvato in chiaro nei log).
 *
 * Il primo valore di X-Forwarded-For lo sceglie il visitatore, quindi non è
 * affidabile. In produzione l'app sta dietro un reverse proxy che aggiunge in
 * coda l'indirizzo da cui riceve la richiesta: si legge l'elemento a
 * TRUSTED_PROXY_HOPS posizioni dalla fine (1 = un solo proxy davanti all'app).
 * In alternativa CLIENT_IP_HEADER indica un'intestazione scritta dal proxy
 * (per esempio x-real-ip), che ha la precedenza.
 */
export function clientIp(headers: Headers): string {
  const env = getEnv();
  if (env.CLIENT_IP_HEADER) {
    return headers.get(env.CLIENT_IP_HEADER)?.split(",")[0].trim() || "unknown";
  }
  const forwarded = headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (!forwarded?.length) return "unknown";
  return forwarded[Math.max(0, forwarded.length - env.TRUSTED_PROXY_HOPS)];
}

/**
 * Protezione CSRF per route handler POST: l'Origin (o il Referer) deve
 * coincidere con l'URL pubblico del sito. Le server action di Next.js hanno
 * già un controllo equivalente.
 */
export function isSameOrigin(request: Request): boolean {
  const expected = new URL(getEnv().PUBLIC_URL).origin;
  const origin = request.headers.get("origin");
  if (origin) return origin === expected;
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).origin === expected;
    } catch {
      return false;
    }
  }
  return false;
}

/** URL assoluto a partire da un percorso del sito. */
export function absoluteUrl(path: string): string {
  return `${getEnv().PUBLIC_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
