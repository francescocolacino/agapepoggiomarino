import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/AuthForms";
import { param } from "@/lib/search-params";
import { getCurrentActor } from "@/server/authz";

export const metadata: Metadata = { title: "Accesso" };

const NOTICES: Record<string, string> = {
  uscita: "Sei uscito dall'area amministrativa.",
  password: "Password aggiornata: accedi con la nuova password.",
};

export default async function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  const sp = await searchParams;
  if (await getCurrentActor()) redirect("/admin");
  const notice = param(sp, "uscita") ? NOTICES.uscita : param(sp, "password") === "aggiornata" ? NOTICES.password : "";
  return (
    <>
      <h1>Area amministrativa</h1>
      <p>Accesso riservato alla redazione dell&apos;associazione.</p>
      <div role="status">
        {notice ? (
          <div className="notice success">
            <p>{notice}</p>
          </div>
        ) : null}
      </div>
      <LoginForm next={param(sp, "next", 200) || "/admin"} />
      <p className="auth-links">
        <Link href="/admin/password-dimenticata">Password dimenticata?</Link>
      </p>
    </>
  );
}
