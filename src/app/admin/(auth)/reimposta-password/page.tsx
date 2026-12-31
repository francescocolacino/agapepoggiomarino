import type { Metadata } from "next";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/admin/AuthForms";
import { param } from "@/lib/search-params";

export const metadata: Metadata = { title: "Imposta la password", referrer: "no-referrer" };

/**
 * Destinazione del link ricevuto via email (invito o recupero). Better Auth verifica il
 * link e reindirizza qui con ?token=… oppure con ?error=INVALID_TOKEN se è scaduto.
 */
export default async function ResetPasswordPage({ searchParams }: PageProps<"/admin/reimposta-password">) {
  const sp = await searchParams;
  const token = param(sp, "token", 200);
  const invalid = !token || Boolean(param(sp, "error"));
  return (
    <>
      <h1>Imposta la password</h1>
      {invalid ? (
        <>
          <div className="notice error" role="alert">
            <strong>Link non valido o scaduto.</strong>
            <p>I link per la password valgono 12 ore e si possono usare una sola volta.</p>
          </div>
          <p className="auth-links">
            <Link href="/admin/password-dimenticata">Richiedi un nuovo link</Link>
          </p>
        </>
      ) : (
        <>
          <p>Scegli una password personale che non usi per altri servizi.</p>
          <ResetPasswordForm token={token} />
        </>
      )}
    </>
  );
}
