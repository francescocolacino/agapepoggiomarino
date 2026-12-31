import "server-only";
import { escapeHtml, markdownToEmailHtml } from "../markdown-html";
import type { MailMessage } from "./index";

const SITE_NAME = "Associazione Agape Poggiomarino";

function layout(title: string, bodyHtml: string, footerHtml = ""): string {
  return `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#E8F3FC;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#17213A;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#E8F3FC;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:14px;">
<tr><td style="padding:24px 28px 8px;font-size:15px;font-weight:800;color:#101276;">${SITE_NAME}</td></tr>
<tr><td style="padding:8px 28px 24px;font-size:16px;line-height:1.6;">${bodyHtml}</td></tr>
${footerHtml ? `<tr><td style="padding:16px 28px 24px;border-top:1px solid #DCE4EF;font-size:14px;line-height:1.5;color:#596375;">${footerHtml}</td></tr>` : ""}
</table></td></tr></table></body></html>`;
}

function button(url: string, label: string): string {
  return `<p style="margin:24px 0;"><a href="${escapeHtml(url)}" style="display:inline-block;background:#101276;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:999px;">${escapeHtml(label)}</a></p>
<p style="font-size:14px;color:#596375;">Se il pulsante non funziona, copia questo indirizzo nel browser:<br><span style="word-break:break-all;">${escapeHtml(url)}</span></p>`;
}

export function newsletterConfirmationEmail(p: { to: string; url: string }): MailMessage {
  const subject = "Conferma l'iscrizione alla newsletter";
  const text = `Ciao,\n\nabbiamo ricevuto una richiesta di iscrizione alla newsletter di ${SITE_NAME} per questo indirizzo.\n\nPer confermare apri questo link (valido 48 ore):\n${p.url}\n\nSe non hai chiesto tu l'iscrizione, ignora questo messaggio: senza conferma non riceverai nulla.`;
  const html = layout(
    subject,
    `<p>Ciao,</p><p>abbiamo ricevuto una richiesta di iscrizione alla newsletter di ${SITE_NAME} per questo indirizzo.</p>
${button(p.url, "Conferma l'iscrizione")}
<p>Il link è valido 48 ore. Se non hai chiesto tu l'iscrizione, ignora questo messaggio: senza conferma non riceverai nulla.</p>`,
  );
  return { to: p.to, subject, text, html };
}

export function passwordResetEmail(p: { to: string; name: string; url: string }): MailMessage {
  const subject = "Imposta la password dell'area amministrativa";
  const text = `Ciao ${p.name},\n\nper impostare una nuova password dell'area amministrativa di ${SITE_NAME} apri questo link (valido 12 ore):\n${p.url}\n\nSe non hai chiesto tu questa operazione, ignora il messaggio: la password attuale resta valida.`;
  const html = layout(
    subject,
    `<p>Ciao ${escapeHtml(p.name)},</p><p>per impostare una nuova password dell'area amministrativa di ${SITE_NAME} usa il pulsante qui sotto.</p>
${button(p.url, "Imposta la password")}
<p>Il link è valido 12 ore. Se non hai chiesto tu questa operazione, ignora il messaggio: la password attuale resta valida.</p>`,
  );
  return { to: p.to, subject, text, html };
}

export function unsubscribeRequestEmail(p: { to: string; url: string }): MailMessage {
  const subject = "Disiscrizione dalla newsletter";
  const text = `Ciao,\n\nper annullare l'iscrizione alla newsletter di ${SITE_NAME} apri questo link:\n${p.url}\n\nSe non hai chiesto tu la disiscrizione, ignora questo messaggio.`;
  const html = layout(
    subject,
    `<p>Ciao,</p><p>per annullare l'iscrizione alla newsletter di ${SITE_NAME} usa il pulsante qui sotto.</p>
${button(p.url, "Annulla l'iscrizione")}
<p>Se non hai chiesto tu la disiscrizione, ignora questo messaggio.</p>`,
  );
  return { to: p.to, subject, text, html };
}

/** Email di una campagna newsletter, con link e intestazioni di disiscrizione (RFC 8058). */
export async function campaignEmail(p: {
  to: string;
  subject: string;
  bodyMarkdown: string;
  /** Pagina di disiscrizione (link nel testo). */
  unsubscribeUrl: string;
  /** Endpoint RFC 8058 per la disiscrizione con un clic dai client di posta (POST). */
  oneClickUrl?: string;
  isTest?: boolean;
}): Promise<MailMessage> {
  const bodyHtml = await markdownToEmailHtml(p.bodyMarkdown);
  const subject = p.isTest ? `[PROVA] ${p.subject}` : p.subject;
  const footerHtml = `Ricevi questa email perché hai confermato l'iscrizione alla newsletter di ${SITE_NAME}.<br>
<a href="${escapeHtml(p.unsubscribeUrl)}" style="color:#101276;">Annulla l'iscrizione</a> in qualsiasi momento.`;
  const text = `${p.bodyMarkdown}\n\n--\nRicevi questa email perché hai confermato l'iscrizione alla newsletter di ${SITE_NAME}.\nPer annullare l'iscrizione: ${p.unsubscribeUrl}`;
  return {
    to: p.to,
    subject,
    text,
    html: layout(subject, bodyHtml, footerHtml),
    headers: p.oneClickUrl
      ? {
          "List-Unsubscribe": `<${p.oneClickUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        }
      : undefined,
  };
}
