import Link from "next/link";

export default function AdminNotFound() {
  return (
    <div className="empty-state">
      <h1>Contenuto non trovato</h1>
      <p>Il contenuto potrebbe essere stato eliminato oppure l&apos;indirizzo non è corretto.</p>
      <p>
        <Link className="btn" href="/admin">
          Torna alla panoramica
        </Link>
      </p>
    </div>
  );
}
