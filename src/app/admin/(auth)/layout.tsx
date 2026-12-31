import Link from "next/link";

/** Pagine di accesso: scheda centrata, nessun menu dell'area riservata. */
export default function AuthLayout({ children }: LayoutProps<"/admin">) {
  return (
    <main id="main" className="auth-page">
      <div className="auth-card">
        <Link href="/" className="brand" style={{ display: "block" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- logo originale, file statico */}
          <img src="/brand/logo-agape.webp" width={694} height={410} alt="Associazione Agape Poggiomarino – torna al sito" />
        </Link>
        {children}
      </div>
    </main>
  );
}
