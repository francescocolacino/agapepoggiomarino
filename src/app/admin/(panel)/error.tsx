"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

export default function AdminError({ error, retry }: { error: unknown; retry: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    console.error(error);
    headingRef.current?.focus();
  }, [error]);

  return (
    <div className="empty-state" role="alert">
      <h1 ref={headingRef} tabIndex={-1}>
        Si è verificato un problema
      </h1>
      <p>L&apos;operazione non è riuscita. Riprova; se il problema continua, avvisa chi gestisce il sito.</p>
      <p className="form-actions" style={{ justifyContent: "center" }}>
        <button type="button" className="btn" onClick={() => retry()}>
          Riprova
        </button>
        <Link className="btn subtle" href="/admin">
          Torna alla panoramica
        </Link>
      </p>
    </div>
  );
}
