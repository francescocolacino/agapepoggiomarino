import type { Metadata } from "next";
import Link from "next/link";
import { SubscribeForm } from "@/components/site/NewsletterForms";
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
          <div className="form-card stack">
            {settings.newsletterOpen ? (
              <>
                <h2>Iscriviti</h2>
                <p>
                  Usiamo il tuo indirizzo solo per inviarti la newsletter dell&apos;associazione. Dopo l&apos;iscrizione riceverai
                  un&apos;email per confermarla: finché non confermi non ti scriveremo.
                </p>
                <SubscribeForm source="pagina-newsletter" />
              </>
            ) : (
              <>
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
              </>
            )}
            <p className="hint">
              Vuoi annullare l&apos;iscrizione? Usa il link in fondo a ogni email oppure{" "}
              <Link href="/newsletter/disiscrizione">richiedi un nuovo link</Link>.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
