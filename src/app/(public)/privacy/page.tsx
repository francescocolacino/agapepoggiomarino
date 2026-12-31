import type { Metadata } from "next";
import { PageIntro } from "@/components/site/PageIntro";
import { Markdown } from "@/components/ui/Markdown";
import { getSiteSettings } from "@/server/services/settings";
import { pageMetadata } from "@/server/seo";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    title: "Informativa privacy",
    description: "Come l'Associazione Agape Poggiomarino tratta i dati personali raccolti dal sito e dalla newsletter.",
    path: "/privacy",
  });
}

/** Il testo è fornito e approvato dall'associazione (Impostazioni → Testi legali): nessun contenuto legale predefinito. */
export default async function PrivacyPage() {
  const settings = await getSiteSettings();
  return (
    <>
      <PageIntro title="Informativa privacy" />
      <section className="section">
        <div className="container">
          {settings.privacyPolicy.trim() ? (
            <Markdown>{settings.privacyPolicy}</Markdown>
          ) : (
            <div className="empty-state">
              <h2>Informativa in preparazione</h2>
              <p>Il testo dell&apos;informativa sul trattamento dei dati personali sarà pubblicato a breve.</p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
