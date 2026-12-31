import Link from "next/link";
import { logoutAction } from "@/actions/admin/auth";
import { AdminNav, type AdminNavItem } from "@/components/admin/AdminNav";
import { can, ROLE_LABELS, type Permission } from "@/lib/permissions";
import { requirePageActor } from "@/server/authz";
import { getEnv } from "@/server/env";

const NAV: (AdminNavItem & { permission?: Permission })[] = [
  { href: "/admin", label: "Panoramica", permission: "content:manage" },
  { href: "/admin/eventi", label: "Eventi", permission: "content:manage" },
  { href: "/admin/notizie", label: "Notizie e comunicati", permission: "content:manage" },
  { href: "/admin/archivio", label: "Archivio foto", permission: "content:manage" },
  { href: "/admin/media", label: "Immagini", permission: "content:manage" },
  { href: "/admin/storia", label: "La nostra storia", permission: "content:manage" },
  { href: "/admin/categorie", label: "Categorie", permission: "content:manage" },
  { href: "/admin/sondaggi", label: "Sondaggi", permission: "content:manage" },
  { href: "/admin/proposte", label: "Proposte dei cittadini", permission: "proposals:manage" },
  { href: "/admin/newsletter", label: "Newsletter", permission: "newsletter:draft" },
  { href: "/admin/iscritti", label: "Iscritti newsletter", permission: "newsletter:subscribers" },
  { href: "/admin/impostazioni", label: "Impostazioni", permission: "settings:manage" },
  { href: "/admin/utenti", label: "Utenti", permission: "users:manage" },
  { href: "/admin/registro", label: "Registro attività", permission: "audit:read" },
  { href: "/admin/account", label: "Il mio account" },
];

const ENV_NOTICE: Record<string, string> = {
  development: "Ambiente di sviluppo: le email restano nella casella di test locale.",
  staging: "Ambiente di prova (staging): le email sono deviate verso l'indirizzo di test.",
  test: "Ambiente di test automatico.",
};

/**
 * Struttura dell'area riservata. Il controllo di accesso qui serve all'intestazione:
 * ogni pagina, azione e API ripete comunque la verifica dei permessi sul server.
 */
export default async function PanelLayout({ children }: LayoutProps<"/admin">) {
  const actor = await requirePageActor();
  const items = NAV.filter((i) => !i.permission || can(actor.role, i.permission)).map(({ href, label }) => ({ href, label }));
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
      <header className="admin-header">
        <div className="container bar">
          <div className="brand-group">
            <Link href="/admin" className="brand">
              {/* eslint-disable-next-line @next/next/no-img-element -- logo originale, file statico */}
              <img src="/brand/logo-agape.webp" width={694} height={410} alt="Panoramica dell'area amministrativa" />
            </Link>
            <span className="area-name">Area amministrativa</span>
          </div>
          <div className="admin-user">
            <span>
              <strong>{actor.name}</strong> · {ROLE_LABELS[actor.role]}
            </span>
            <Link href="/" prefetch={false}>
              Vedi il sito
            </Link>
            <form action={logoutAction}>
              <button type="submit" className="btn subtle small">
                Esci
              </button>
            </form>
          </div>
        </div>
      </header>
      <div className="container admin-layout">
        <AdminNav items={items} />
        <main id="main" className="admin-main" tabIndex={-1}>
          {children}
        </main>
      </div>
    </>
  );
}
