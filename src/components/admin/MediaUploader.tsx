"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";

type Item = {
  key: string;
  file: File;
  preview: string;
  alt: string;
  caption: string;
  /** rejected = scartata in partenza (troppo grande): non viene inviata. */
  status: "ready" | "uploading" | "done" | "error" | "rejected";
  message?: string;
};

const altMissing = (item: Item) => item.alt.trim().length < 3;

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif";

/**
 * Caricamento multiplo: per ogni foto si inserisce il testo alternativo (obbligatorio) e una
 * didascalia facoltativa; la conferma dei diritti vale per tutte le foto selezionate.
 * I file vengono inviati uno alla volta a /api/admin/media, con esito per ciascuno.
 */
export function MediaUploader({ albumId, maxMb }: { albumId?: string; maxMb: number }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [rightsNote, setRightsNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState("");
  const [formError, setFormError] = useState("");
  const [showAltErrors, setShowAltErrors] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nextKey = useRef(0);
  const itemsRef = useRef(items);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  // Alla chiusura della pagina libera le anteprime locali.
  useEffect(() => () => itemsRef.current.forEach((i) => URL.revokeObjectURL(i.preview)), []);

  function onFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    const next: Item[] = files.map((file) => {
      const tooLarge = file.size > maxMb * 1024 * 1024;
      return {
        key: `foto-${nextKey.current++}`,
        file,
        preview: URL.createObjectURL(file),
        alt: "",
        caption: "",
        status: tooLarge ? "rejected" : "ready",
        message: tooLarge ? `Supera il limite di ${maxMb} MB: non verrà caricata.` : undefined,
      };
    });
    setItems((prev) => {
      // Le foto già caricate escono dall'elenco: si libera anche la loro anteprima.
      prev.filter((i) => i.status === "done").forEach((i) => URL.revokeObjectURL(i.preview));
      return [...prev.filter((i) => i.status !== "done"), ...next];
    });
    setSummary("");
    setShowAltErrors(false);
    event.target.value = "";
  }

  function update(key: string, patch: Partial<Item>) {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  }

  function remove(key: string) {
    setItems((prev) => {
      const item = prev.find((i) => i.key === key);
      if (item) URL.revokeObjectURL(item.preview);
      return prev.filter((i) => i.key !== key);
    });
    // Il pulsante premuto sparisce: il focus torna al campo di scelta dei file.
    fileInputRef.current?.focus();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const pending = items.filter((i) => i.status === "ready" || i.status === "error");
    if (!pending.length) {
      setFormError("Seleziona almeno una foto da caricare.");
      errorRef.current?.focus();
      return;
    }
    const firstMissing = pending.find(altMissing);
    if (firstMissing) {
      setShowAltErrors(true);
      setFormError("Ogni foto deve avere un testo alternativo di almeno 3 caratteri: descrivi cosa mostra.");
      document.getElementById(`alt-${firstMissing.key}`)?.focus();
      return;
    }
    setShowAltErrors(false);
    setFormError("");
    setBusy(true);
    let ok = 0;
    let failed = 0;
    for (const item of pending) {
      update(item.key, { status: "uploading", message: "Caricamento…" });
      const body = new FormData();
      body.set("file", item.file);
      body.set("alt", item.alt.trim());
      body.set("caption", item.caption.trim());
      body.set("rightsNote", rightsNote.trim());
      body.set("rightsConfirmed", rightsConfirmed ? "true" : "false");
      if (albumId) body.set("albumId", albumId);
      try {
        const response = await fetch("/api/admin/media", { method: "POST", body });
        const data = (await response.json().catch(() => ({}))) as { error?: string; warning?: string };
        if (!response.ok) throw new Error(data.error ?? `Errore ${response.status}`);
        update(item.key, { status: "done", message: data.warning ?? "Caricata." });
        ok++;
      } catch (error) {
        update(item.key, { status: "error", message: error instanceof Error ? error.message : "Caricamento non riuscito." });
        failed++;
      }
    }
    setBusy(false);
    setSummary(
      failed
        ? `${ok} foto caricate, ${failed} non caricate: controlla i messaggi accanto alle foto.`
        : `${ok} ${ok === 1 ? "foto caricata" : "foto caricate"}.`,
    );
    router.refresh();
  }

  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      <div className="field">
        <label htmlFor="upload-files">Foto da caricare</label>
        <span className="hint" id="upload-files-hint">
          JPEG, PNG, WebP o AVIF, massimo {maxMb} MB ciascuna. I dati di posizione (GPS) e gli altri metadati vengono rimossi.
        </span>
        <input
          ref={fileInputRef}
          id="upload-files"
          className="input"
          type="file"
          accept={ACCEPT}
          multiple
          onChange={onFiles}
          aria-describedby="upload-files-hint"
          disabled={busy}
        />
      </div>

      {items.length ? (
        <ul className="photo-list" aria-label="Foto selezionate">
          {items.map((item, index) => (
            <li key={item.key} className="photo-row">
              {/* eslint-disable-next-line @next/next/no-img-element -- anteprima locale prima del caricamento */}
              <img src={item.preview} alt="" />
              <div className="stack">
                <p>
                  <strong>
                    Foto {index + 1}: {item.file.name}
                  </strong>
                  {item.message ? (
                    <span className={item.status === "error" || item.status === "rejected" ? "error" : "hint"}>
                      {" "}
                      – {item.message}
                    </span>
                  ) : null}
                </p>
                {item.status === "rejected" ? (
                  <button type="button" className="btn subtle small" onClick={() => remove(item.key)} disabled={busy}>
                    Togli dalla selezione
                  </button>
                ) : item.status !== "done" ? (
                  <>
                    <div className="field">
                      <label htmlFor={`alt-${item.key}`}>Testo alternativo (obbligatorio)</label>
                      <span className="hint" id={`alt-hint-${item.key}`}>
                        Descrivi cosa mostra la foto per chi non può vederla, es. «Bambini in costume sul palco della piazza».
                      </span>
                      {showAltErrors && altMissing(item) ? (
                        <span className="error" id={`alt-error-${item.key}`}>
                          Scrivi almeno 3 caratteri.
                        </span>
                      ) : null}
                      <input
                        id={`alt-${item.key}`}
                        className="input"
                        value={item.alt}
                        maxLength={300}
                        onChange={(e) => update(item.key, { alt: e.target.value })}
                        aria-describedby={
                          showAltErrors && altMissing(item) ? `alt-error-${item.key} alt-hint-${item.key}` : `alt-hint-${item.key}`
                        }
                        aria-invalid={showAltErrors && altMissing(item) ? true : undefined}
                        disabled={busy}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={`caption-${item.key}`}>Didascalia (facoltativa)</label>
                      <input
                        id={`caption-${item.key}`}
                        className="input"
                        value={item.caption}
                        maxLength={500}
                        onChange={(e) => update(item.key, { caption: e.target.value })}
                        disabled={busy}
                      />
                    </div>
                    <button type="button" className="btn subtle small" onClick={() => remove(item.key)} disabled={busy}>
                      Togli dalla selezione
                    </button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <fieldset className="field">
        <legend>Diritti e consenso</legend>
        <div className="choice">
          <input
            id="upload-rights"
            type="checkbox"
            checked={rightsConfirmed}
            onChange={(e) => setRightsConfirmed(e.target.checked)}
            disabled={busy}
          />
          <label htmlFor="upload-rights">
            Confermo che l&apos;associazione può pubblicare queste foto (autore d&apos;accordo e consenso delle persone
            riconoscibili, in particolare dei minori).
          </label>
        </div>
        <span className="hint">Senza conferma le foto restano nella libreria ma non possono essere pubblicate.</span>
        <div className="field">
          <label htmlFor="upload-rights-note">Autore o credito fotografico (facoltativo)</label>
          <input
            id="upload-rights-note"
            className="input"
            value={rightsNote}
            maxLength={300}
            onChange={(e) => setRightsNote(e.target.value)}
            disabled={busy}
          />
        </div>
      </fieldset>

      <p ref={errorRef} tabIndex={-1} className={formError ? "notice error" : "visually-hidden"} role="alert">
        {formError}
      </p>
      <p role="status" className={summary ? "notice success" : "visually-hidden"}>
        {summary}
      </p>
      <div className="form-actions">
        <button type="submit" className="btn" aria-disabled={busy || undefined}>
          {busy ? "Caricamento in corso…" : "Carica le foto"}
        </button>
      </div>
    </form>
  );
}
