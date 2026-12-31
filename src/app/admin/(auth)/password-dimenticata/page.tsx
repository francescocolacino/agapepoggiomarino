import type { Metadata } from "next";
import Link from "next/link";
import { ForgotPasswordForm } from "@/components/admin/AuthForms";

export const metadata: Metadata = { title: "Password dimenticata" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1>Password dimenticata</h1>
      <p>Inserisci l&apos;email del tuo account: riceverai un link per impostare una nuova password.</p>
      <ForgotPasswordForm />
      <p className="auth-links">
        <Link href="/admin/login">Torna all&apos;accesso</Link>
      </p>
    </>
  );
}
