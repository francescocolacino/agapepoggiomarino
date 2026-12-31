"use client";

import { useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon } from "@/components/ui/Icons";
import { mediaUrl, Picture } from "@/components/ui/Picture";
import type { MediaRef } from "@/server/services/media-ref";

type Photo = { media: MediaRef; caption: string | null };

/**
 * Galleria con visualizzatore a schermo intero (<dialog> nativo, focus intrappolato dal browser).
 * Senza JavaScript ogni miniatura è un normale link all'immagine grande.
 */
export function Gallery({ photos, albumTitle }: { photos: Photo[]; albumTitle: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [index, setIndex] = useState(0);
  // Il contenuto del visualizzatore si crea solo alla prima apertura: niente download della foto grande a pagina chiusa.
  const [opened, setOpened] = useState(false);
  const total = photos.length;
  const current = opened ? photos[index] : undefined;

  function open(event: MouseEvent<HTMLAnchorElement>, i: number) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    openerRef.current = event.currentTarget;
    setIndex(i);
    setOpened(true);
    dialogRef.current?.showModal();
  }

  // Clic sullo sfondo scuro (fuori dal riquadro) = chiudi.
  function onDialogClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) dialogRef.current?.close();
  }

  function go(delta: number) {
    setIndex((i) => (i + delta + total) % total);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      go(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(-1);
    }
  }

  return (
    <>
      <ul className="gallery">
        {photos.map((photo, i) => (
          <li key={photo.media.id}>
            <figure>
              <a href={mediaUrl(photo.media.id, "full")} onClick={(e) => open(e, i)}>
                <Picture media={photo.media} sizes="(max-width: 740px) 50vw, 280px" />
                <span className="visually-hidden">
                  {" "}
                  – apri la foto {i + 1} di {total}
                </span>
              </a>
              {photo.caption ? <figcaption>{photo.caption}</figcaption> : null}
            </figure>
          </li>
        ))}
      </ul>

      <dialog
        ref={dialogRef}
        className="lightbox"
        aria-label={`Foto dell'album ${albumTitle}`}
        onKeyDown={onKeyDown}
        onClick={onDialogClick}
        onClose={() => {
          const opener = openerRef.current;
          if (opener?.isConnected) opener.focus();
        }}
      >
        {current ? (
          <div className="lightbox-inner">
            <div className="lightbox-top">
              <p aria-live="polite" aria-atomic="true">
                Foto {index + 1} di {total}
              </p>
              <button type="button" className="btn subtle small" onClick={() => dialogRef.current?.close()} autoFocus>
                <CloseIcon width={18} height={18} /> Chiudi
              </button>
            </div>
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element -- variante già ottimizzata */}
              <img
                key={current.media.id}
                src={mediaUrl(current.media.id, 1600)}
                alt={current.media.alt}
                width={current.media.width}
                height={current.media.height}
              />
              {current.caption || current.media.rightsNote ? (
                <figcaption>{[current.caption, current.media.rightsNote].filter(Boolean).join(" · ")}</figcaption>
              ) : null}
            </figure>
            {total > 1 ? (
              <div className="lightbox-controls">
                <button type="button" className="btn subtle" onClick={() => go(-1)}>
                  <ArrowLeftIcon width={18} height={18} /> Precedente
                </button>
                <button type="button" className="btn subtle" onClick={() => go(1)}>
                  Successiva <ArrowRightIcon width={18} height={18} />
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </dialog>
    </>
  );
}
