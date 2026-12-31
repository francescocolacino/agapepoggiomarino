"use client";

import { useState, useSyncExternalStore } from "react";
import { ShareIcon } from "@/components/ui/Icons";

const noopSubscribe = () => () => {};

/**
 * Condivisione: usa il menu di condivisione del dispositivo se disponibile,
 * altrimenti copia il link. Compare solo con JavaScript attivo (senza, non funzionerebbe).
 */
export function ShareButton({ title, url }: { title: string; url: string }) {
  // true solo nel browser dopo l'idratazione, false nel render del server.
  const ready = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [message, setMessage] = useState("");

  async function share() {
    setMessage("");
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setMessage("Link copiato negli appunti.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage(`Non è stato possibile condividere automaticamente. Copia questo indirizzo: ${url}`);
    }
  }

  return (
    <div>
      {ready ? (
        <button type="button" className="btn secondary" onClick={share}>
          <ShareIcon width={20} height={20} /> Condividi
        </button>
      ) : null}
      <p role="status" className="hint">
        {message}
      </p>
    </div>
  );
}
