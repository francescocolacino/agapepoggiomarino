"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

export default function PublicError({ error, retry }: { error: unknown; retry: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    console.error(error);
    headingRef.current?.focus();
  }, [error]);

  return (
    <section className="section">
      <div className="container">
        <div className="empty-state" role="alert">
          <h1 ref={headingRef} tabIndex={-1}>
            Si è verificato un problema
          </h1>
          <p>Non è stato possibile caricare la pagina. Riprova tra qualche istante.</p>
          <p className="form-actions" style={{ justifyContent: "center" }}>
            <button type="button" className="btn" onClick={() => retry()}>
              Riprova
            </button>
            <Link className="btn secondary" href="/">
              Torna alla homepage
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
