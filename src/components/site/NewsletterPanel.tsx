import type { SiteSettingsView } from "@/server/services/settings";
import { NewsletterEnvelope } from "./NewsletterEnvelope";
import { SubscribeForm } from "./NewsletterForms";
import { NewsletterPolicy } from "./NewsletterPolicy";

const REASONS = ["È gratis", "Solo notizie di Agape", "Ti cancelli quando vuoi"];

/** Invito alla newsletter con il modulo di iscrizione: home e pagina /newsletter. */
export function NewsletterPanel({
  settings,
  source,
  idPrefix,
  headingId,
}: {
  settings: Pick<SiteSettingsView, "privacyPolicy" | "cookiePolicy">;
  source: "home" | "pagina-newsletter";
  idPrefix: string;
  headingId: string;
}) {
  return (
    <div className="nl-panel on-dark">
      <div className="nl-pitch">
        <NewsletterEnvelope />
        <h2 id={headingId}>
          <span>Poggiomarino si muove.</span> <span>Non perderti niente.</span>
        </h2>
        <p>Eventi, novità e iniziative di Agape direttamente nella tua email: così sai sempre cosa succede e quando esserci.</p>
        <ul className="nl-reasons">
          {REASONS.map((reason) => (
            <li key={reason}>
              <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <path d="m3 8.5 3.2 3.2L13 4.8" />
              </svg>
              {reason}
            </li>
          ))}
        </ul>
      </div>
      <SubscribeForm
        source={source}
        idPrefix={idPrefix}
        policy={<NewsletterPolicy privacyPolicy={settings.privacyPolicy} cookiePolicy={settings.cookiePolicy} />}
      />
    </div>
  );
}
