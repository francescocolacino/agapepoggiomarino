import type { Metadata } from "next";
import { UnsubscribeForm, UnsubscribeRequestForm } from "@/components/site/NewsletterForms";
import { PageIntro } from "@/components/site/PageIntro";
import { param, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = {
  title: "Annulla l'iscrizione",
  robots: { index: false, follow: false },
};

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const token = param(await searchParams, "token", 200);
  return (
    <>
      <PageIntro title="Annulla l'iscrizione" crumbs={[{ href: "/newsletter", label: "Newsletter" }]} />
      <section className="section">
        <div className="container stack">
          {token ? (
            <div className="form-card stack">
              <h2>Non ricevere più la newsletter</h2>
              <UnsubscribeForm token={token} />
            </div>
          ) : null}
          <div className="form-card stack">
            <h2>{token ? "Il link non funziona?" : "Richiedi il link per annullare l'iscrizione"}</h2>
            <p>Inserisci l&apos;indirizzo con cui ti sei iscritto: ti invieremo un link personale per annullare l&apos;iscrizione.</p>
            <UnsubscribeRequestForm />
          </div>
        </div>
      </section>
    </>
  );
}
