import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import nodemailer, { type Transporter } from "nodemailer";
import { getEnv } from "../env";

/**
 * Invio email con adattatore configurabile (MAIL_DRIVER):
 * - log:  nessun invio; ogni messaggio è salvato come JSON in MAIL_LOG_DIR.
 * - smtp: invio tramite SMTP (Mailpit in sviluppo, provider in produzione).
 * MAIL_REDIRECT_ALL_TO (staging) devia ogni messaggio su un unico indirizzo.
 */

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
};

export type MailResult = { messageId: string };

let transporter: Transporter | null = null;

function smtpTransport(): Transporter {
  if (!transporter) {
    const env = getEnv();
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
      // Un server SMTP lento non deve bloccare a lungo una richiesta o un lotto di invio.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transporter;
}

/**
 * In produzione la posta deve essere configurata davvero: niente driver "log"
 * (i messaggi andrebbero persi), niente mittente segnaposto, niente deviazione
 * di staging. Restituisce il motivo del blocco, oppure null.
 */
export function mailConfigurationProblem(): string | null {
  const env = getEnv();
  if (env.APP_ENV !== "production") return null;
  if (env.MAIL_DRIVER !== "smtp") return "in produzione MAIL_DRIVER deve essere smtp";
  if (/example\.invalid/i.test(env.MAIL_FROM)) return "MAIL_FROM è ancora il valore di esempio";
  if (env.MAIL_REDIRECT_ALL_TO) return "MAIL_REDIRECT_ALL_TO è ammesso solo in staging";
  return null;
}

export async function sendMail(message: MailMessage): Promise<MailResult> {
  const env = getEnv();
  const problem = mailConfigurationProblem();
  if (problem) throw new Error(`Email non configurata: ${problem}.`);
  const redirected = env.MAIL_REDIRECT_ALL_TO;
  const to = redirected ?? message.to;
  const subject = redirected ? `[STAGING → ${message.to}] ${message.subject}` : message.subject;

  if (env.MAIL_DRIVER === "log") {
    const id = `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID().slice(0, 8)}`;
    const dir = path.resolve(env.MAIL_LOG_DIR);
    await mkdir(dir, { recursive: true });
    const record = {
      to,
      from: env.MAIL_FROM,
      subject,
      text: message.text,
      html: message.html,
      headers: message.headers ?? {},
      createdAt: new Date().toISOString(),
    };
    await writeFile(path.join(dir, `${id}.json`), JSON.stringify(record, null, 2), "utf8");
    if (env.APP_ENV !== "test") console.info(`[mail:log] messaggio salvato in ${env.MAIL_LOG_DIR}/${id}.json`);
    return { messageId: id };
  }

  const info = await smtpTransport().sendMail({
    from: env.MAIL_FROM,
    replyTo: env.MAIL_REPLY_TO,
    to,
    subject,
    text: message.text,
    html: message.html,
    headers: message.headers,
  });
  return { messageId: String(info.messageId) };
}
