"use client";

import "./globals.css";
import { fontVariables } from "./fonts";

/** Ultima rete di sicurezza: errore nel layout principale (es. database non raggiungibile). */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="it" className={fontVariables}>
      <body>
        <main id="main" className="auth-page">
          <div className="auth-card" role="alert">
            <h1>Sito momentaneamente non disponibile</h1>
            <p>Stiamo lavorando per risolvere il problema. Riprova tra qualche minuto.</p>
            <p className="form-actions" style={{ justifyContent: "center" }}>
              <button type="button" className="btn" onClick={() => retry()}>
                Riprova
              </button>
            </p>
          </div>
        </main>
      </body>
    </html>
  );
}
