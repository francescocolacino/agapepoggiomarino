"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { CloseIcon, InstagramIcon, MenuIcon } from "@/components/ui/Icons";

export const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/notizie", label: "Notizie" },
  { href: "/eventi", label: "Eventi" },
  { href: "/calendario", label: "Calendario" },
  { href: "/storia", label: "La nostra storia" },
  { href: "/archivio", label: "Archivio" },
  { href: "/partecipa", label: "Partecipa" },
  { href: "/newsletter", label: "Newsletter" },
] as const;

function currentFor(pathname: string, href: string): "page" | "true" | undefined {
  if (href === "/") return pathname === "/" ? "page" : undefined;
  if (pathname === href) return "page";
  return pathname.startsWith(`${href}/`) ? "true" : undefined;
}

/**
 * Navigazione principale. Su schermi stretti diventa un menu a comparsa (pulsante con
 * testo visibile, aria-expanded, chiusura con Esc); senza JavaScript resta sempre visibile
 * (public/noscript.css).
 */
export function MainNav({ instagramUrl }: { instagramUrl: string | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const navId = useId();

  // Chiude il menu quando cambia pagina.
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="nav-toggle"
        aria-expanded={open}
        aria-controls={navId}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <CloseIcon /> : <MenuIcon />}
        {/* Etichetta costante: lo stato aperto/chiuso lo comunica aria-expanded. */}
        Menu
      </button>
      <nav id={navId} className={`main-nav${open ? " open" : ""}`} aria-label="Navigazione principale">
        <ul>
          {NAV_LINKS.map((link) => (
            <li key={link.href}>
              <Link href={link.href} aria-current={currentFor(pathname, link.href)}>
                {link.label}
              </Link>
            </li>
          ))}
          {instagramUrl ? (
            <li>
              <a className="social-link" href={instagramUrl} rel="noopener noreferrer">
                <InstagramIcon />
                <span className="visually-hidden">Instagram (sito esterno)</span>
              </a>
            </li>
          ) : null}
        </ul>
      </nav>
    </>
  );
}
