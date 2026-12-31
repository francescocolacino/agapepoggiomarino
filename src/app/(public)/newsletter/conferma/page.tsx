import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmSubscriptionForm } from "@/components/site/NewsletterForms";
import { PageIntro } from "@/components/site/PageIntro";
import { param, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = {
  title: "Conferma l'iscrizione",
  robots: { index: false, follow: false },
};

/** La pagina non conferma da sola: serve il clic sul pulsante (POST), così le anteprime dei link non attivano l'iscrizione. */
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const token = param(await searchParams, "token", 200);
  return (
    <>
      <PageIntro title="Conferma l'iscrizione" crumbs={[{ href: "/newsletter", label: "Newsletter" }]} />
      <section className="section">
        <div className="container">
          <div className="form-card stack">
            {token ? (
              <ConfirmSubscriptionForm token={token} />
            ) : (
              <div className="notice error">
                <strong>Link incompleto.</strong>
                <p>
                  Apri il link ricevuto via email oppure ripeti l&apos;iscrizione dalla pagina{" "}
                  <Link href="/newsletter">Newsletter</Link>.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
