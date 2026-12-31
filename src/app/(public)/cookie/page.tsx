import type { Metadata } from "next";
import { PageIntro } from "@/components/site/PageIntro";
import { Markdown } from "@/components/ui/Markdown";
import { getSiteSettings } from "@/server/services/settings";
import { pageMetadata } from "@/server/seo";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: "Informativa cookie",
    description: "Come il sito dell'Associazione Agape Poggiomarino usa i cookie.",
    path: "/cookie",
  });
}

export default async function CookiePage() {
  const settings = await getSiteSettings();
  return (
    <>
      <PageIntro title="Informativa cookie" />
      <section className="section">
        <div className="container stack">
          {settings.cookiePolicy.trim() ? (
            <Markdown>{settings.cookiePolicy}</Markdown>
          ) : (
            <div className="empty-state">
              <h2>Informativa in preparazione</h2>
              <p>Il testo dell&apos;informativa sui cookie sarà pubblicato a breve.</p>
            </div>
          )}
          <div className="notice">
            <strong>Nota tecnica sul funzionamento del sito</strong>
            <p>
              Le pagine pubbliche non installano cookie di profilazione né strumenti di statistica di terze parti. L&apos;area
              amministrativa, riservata ai responsabili dell&apos;associazione, usa un cookie tecnico di sessione necessario
              all&apos;accesso.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
