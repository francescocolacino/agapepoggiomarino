import type { Metadata } from "next";
import Link from "next/link";
import { NewsletterPanel } from "@/components/site/NewsletterPanel";
import { PageIntro } from "@/components/site/PageIntro";
import { getSiteSettings } from "@/server/services/settings";
import { pageMetadata } from "@/server/seo";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: "Newsletter",
    description: "Iscriviti alla newsletter dell'Associazione Agape Poggiomarino per ricevere notizie su eventi e iniziative.",
    path: "/newsletter",
  });
}

export default async function NewsletterPage() {
  const settings = await getSiteSettings();
  return (
    <>
      <PageIntro title="Newsletter" lead="Ricevi notizie sugli eventi e sulle iniziative di Agape." />
      <section className="section">
        <div className="container">
          {settings.newsletterOpen ? (
            <NewsletterPanel settings={settings} source="pagina-newsletter" idPrefix="nl" headingId="titolo-iscrizione" />
          ) : (
            <div className="form-card stack">
              <h2>Iscrizioni in arrivo</h2>
              <p className="notice">
                Le iscrizioni alla newsletter apriranno non appena saranno pronti il servizio e l&apos;informativa sulla privacy.
              </p>
              {settings.instagramUrl ? (
                <p>
                  Nel frattempo puoi seguirci su{" "}
                  <a href={settings.instagramUrl} rel="noopener noreferrer">
                    Instagram
                  </a>
                  .
                </p>
              ) : null}
            </div>
          )}
          <p className="nl-leave">
            Vuoi annullare l&apos;iscrizione? Usa il link in fondo a ogni email oppure{" "}
            <Link href="/newsletter/disiscrizione">richiedi un nuovo link</Link>.
          </p>
        </div>
      </section>
    </>
  );
}
