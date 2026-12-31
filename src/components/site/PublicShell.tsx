import type { ReactNode } from "react";
import { getEnv } from "@/server/env";
import { getSiteSettings } from "@/server/services/settings";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

const ENV_NOTICE: Record<string, string> = {
  development: "Ambiente di sviluppo locale: i contenuti sono dimostrativi.",
  staging: "Ambiente di prova (staging): contenuti dimostrativi, le email sono deviate verso l'indirizzo di test.",
  test: "Ambiente di test automatico.",
};

/** Struttura delle pagine pubbliche: link per saltare al contenuto, intestazione, main, piè di pagina. */
export async function PublicShell({ children }: { children: ReactNode }) {
  const settings = await getSiteSettings();
  const notice = ENV_NOTICE[getEnv().APP_ENV];
  return (
    <>
      <a className="skip-link" href="#main">
        Vai al contenuto principale
      </a>
      {notice ? (
        <p className="env-banner" role="note">
          {notice}
        </p>
      ) : null}
      <SiteHeader settings={settings} />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <SiteFooter settings={settings} />
    </>
  );
}
