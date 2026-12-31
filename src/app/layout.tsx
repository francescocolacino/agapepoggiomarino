import type { Metadata, Viewport } from "next";
import "./globals.css";
import { fontVariables } from "./fonts";
import { getEnv } from "@/server/env";
import { getSiteSettings } from "@/server/services/settings";

/**
 * Tutte le pagine sono renderizzate a ogni richiesta: serve per il nonce della CSP
 * (src/proxy.ts) e per mostrare subito le modifiche fatte dall'area amministrativa.
 */
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings();
  const env = getEnv();
  return {
    metadataBase: new URL(env.PUBLIC_URL),
    title: { default: settings.displayName, template: `%s · ${settings.displayName}` },
    description: settings.heroText,
    applicationName: settings.displayName,
    openGraph: {
      type: "website",
      locale: "it_IT",
      siteName: settings.displayName,
      images: [{ url: "/brand/logo-agape.png", alt: `Logo ${settings.displayName}` }],
    },
    // Sviluppo e staging non devono finire nei motori di ricerca.
    robots: env.APP_ENV === "production" ? undefined : { index: false, follow: false },
    formatDetection: { telephone: false, email: false, address: false },
  };
}

export const viewport: Viewport = {
  themeColor: "#101276",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="it" className={fontVariables}>
      <head>
        <noscript>
          {/* eslint-disable-next-line @next/next/no-css-tags -- solo senza JavaScript: menu sempre visibile, nessuno script inline */}
          <link rel="stylesheet" href="/noscript.css" />
        </noscript>
      </head>
      <body>{children}</body>
    </html>
  );
}
