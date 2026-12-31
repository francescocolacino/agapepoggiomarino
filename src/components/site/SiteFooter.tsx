import Link from "next/link";
import { FacebookIcon, InstagramIcon, MailIcon, PhoneIcon, YoutubeIcon } from "@/components/ui/Icons";
import type { SiteSettingsView } from "@/server/services/settings";

function socialHandle(url: string): string {
  try {
    const path = new URL(url).pathname.replace(/^\/+|\/+$/g, "");
    return path ? `@${path.split("/")[0]}` : url;
  } catch {
    return url;
  }
}

/**
 * Piè di pagina. Contatti, indirizzo e altri social compaiono solo quando sono stati
 * inseriti e verificati dall'associazione nelle impostazioni: nessun dato inventato.
 */
export function SiteFooter({ settings }: { settings: SiteSettingsView }) {
  const year = new Date().getFullYear();
  const hasContacts = Boolean(settings.contactEmail || settings.contactPhone || settings.addressText);
  return (
    <footer className="site-footer on-dark">
      <div className="container inner">
        <Link href="/" className="footer-logo">
          {/* eslint-disable-next-line @next/next/no-img-element -- logo originale, file statico */}
          <img src="/brand/logo-agape.webp" width={694} height={410} alt={`${settings.displayName} – Home`} loading="lazy" />
        </Link>
        <div>
          <h2>{settings.displayName}</h2>
          {settings.tagline ? <p>{settings.tagline}</p> : null}
          {hasContacts ? (
            <address>
              <ul className="footer-links">
                {settings.contactEmail ? (
                  <li>
                    <a href={`mailto:${settings.contactEmail}`}>
                      <MailIcon /> {settings.contactEmail}
                    </a>
                  </li>
                ) : null}
                {settings.contactPhone ? (
                  <li>
                    <a href={`tel:${settings.contactPhone.replace(/[^\d+]/g, "")}`}>
                      <PhoneIcon /> {settings.contactPhone}
                    </a>
                  </li>
                ) : null}
              </ul>
              {settings.addressText ? <p>{settings.addressText}</p> : null}
            </address>
          ) : null}
        </div>
        <nav aria-label="Collegamenti del piè di pagina">
          <ul className="footer-links">
            {settings.instagramUrl ? (
              <li>
                <a href={settings.instagramUrl} rel="noopener noreferrer">
                  <InstagramIcon /> {socialHandle(settings.instagramUrl)}
                  <span className="visually-hidden"> su Instagram</span>
                </a>
              </li>
            ) : null}
            {settings.facebookUrl ? (
              <li>
                <a href={settings.facebookUrl} rel="noopener noreferrer">
                  <FacebookIcon /> Facebook
                </a>
              </li>
            ) : null}
            {settings.youtubeUrl ? (
              <li>
                <a href={settings.youtubeUrl} rel="noopener noreferrer">
                  <YoutubeIcon /> YouTube
                </a>
              </li>
            ) : null}
            <li>
              <Link href="/notizie">Notizie e comunicati</Link>
            </li>
            <li>
              <Link href="/partecipa">Partecipa: proposte e sondaggi</Link>
            </li>
            <li>
              <Link href="/newsletter">Newsletter</Link>
            </li>
          </ul>
        </nav>
      </div>
      <div className="footer-bottom">
        <div className="container inner-row">
          <p>
            © {year} {settings.displayName}
          </p>
          <ul className="footer-links">
            <li>
              <Link href="/privacy">Privacy</Link>
            </li>
            <li>
              <Link href="/cookie">Cookie</Link>
            </li>
            <li>
              <Link href="/admin" prefetch={false}>
                Area amministrativa
              </Link>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
