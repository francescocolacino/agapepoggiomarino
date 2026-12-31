import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginCodeForm } from "@/components/admin/AuthForms";
import { param } from "@/lib/search-params";
import { getCurrentActor } from "@/server/authz";

export const metadata: Metadata = { title: "Verifica in due passaggi" };

/** Si arriva qui solo dopo la password corretta: senza quel passaggio il codice viene rifiutato. */
export default async function LoginCodePage({ searchParams }: PageProps<"/admin/login/verifica">) {
  const sp = await searchParams;
  if (await getCurrentActor()) redirect("/admin");
  const next = param(sp, "next", 200) || "/admin";
  const recovery = param(sp, "metodo") === "recupero";
  const query = `next=${encodeURIComponent(next)}`;
  return (
    <>
      <h1>Verifica in due passaggi</h1>
      <p>{recovery ? "Usa uno dei codici di recupero che hai conservato." : "Apri l'app di autenticazione e inserisci il codice."}</p>
      <LoginCodeForm key={recovery ? "recupero" : "app"} next={next} recovery={recovery} />
      <p className="auth-links">
        {recovery ? (
          <Link href={`/admin/login/verifica?${query}`}>Usa l&apos;app di autenticazione</Link>
        ) : (
          <Link href={`/admin/login/verifica?${query}&metodo=recupero`}>Non hai il telefono? Usa un codice di recupero</Link>
        )}
      </p>
      <p className="auth-links">
        <Link href="/admin/login">Torna all&apos;accesso</Link>
      </p>
    </>
  );
}
