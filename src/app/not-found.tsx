import Link from "next/link";
import { PublicShell } from "@/components/site/PublicShell";

export const metadata = { title: "Pagina non trovata" };

/** 404 per indirizzi inesistenti e contenuti non pubblicati (notFound()). */
export default function NotFound() {
  return (
    <PublicShell>
      <section className="section">
        <div className="container">
          <div className="empty-state">
            <h1>Pagina non trovata</h1>
            <p>La pagina che cerchi non esiste, è stata spostata oppure non è più pubblicata.</p>
            <p className="form-actions" style={{ justifyContent: "center" }}>
              <Link className="btn" href="/">
                Torna alla homepage
              </Link>
              <Link className="btn secondary" href="/eventi">
                Vedi gli eventi
              </Link>
            </p>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
