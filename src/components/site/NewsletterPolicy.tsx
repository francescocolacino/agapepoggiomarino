import Link from "next/link";
import { Markdown } from "@/components/ui/Markdown";

/**
 * Informativa privacy e cookie completa, mostrata dentro il modulo di iscrizione
 * (si apre con un clic, prima della casella del consenso). I testi sono quelli
 * approvati in Impostazioni → Testi legali, gli stessi delle pagine /privacy e /cookie.
 */
export function NewsletterPolicy({ privacyPolicy, cookiePolicy }: { privacyPolicy: string; cookiePolicy: string }) {
  return (
    <>
      <h3>Informativa privacy</h3>
      <Markdown headingBase={4}>{privacyPolicy}</Markdown>
      {cookiePolicy.trim() ? (
        <>
          <h3>Informativa cookie</h3>
          <Markdown headingBase={4}>{cookiePolicy}</Markdown>
        </>
      ) : null}
      <p className="hint">
        Gli stessi testi sono nelle pagine <Link href="/privacy">Informativa privacy</Link> e{" "}
        <Link href="/cookie">Informativa cookie</Link>.
      </p>
    </>
  );
}
