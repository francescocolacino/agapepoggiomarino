import { revalidatePath } from "next/cache";
import { actorFromHeaders, assertCan } from "@/server/authz";
import { apiError, json, jsonError } from "@/server/http";
import { enforceRateLimit, RULES } from "@/server/rate-limit";
import { isSameOrigin } from "@/server/security";
import { addPhotosToAlbum, albumExists } from "@/server/services/albums";
import { maxUploadBytes, uploadImage } from "@/server/services/media";

/**
 * Caricamento di un'immagine (multipart: file, alt, caption, rightsNote, rightsConfirmed, albumId facoltativo).
 * Route handler e non server action: le server action hanno un limite di 1 MB per richiesta.
 * Controlli: stessa origine, sessione con permesso content:manage, limite di frequenza e di dimensione.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "Origine della richiesta non consentita.");
  try {
    const actor = await actorFromHeaders(request.headers);
    assertCan(actor, "content:manage");
    await enforceRateLimit("upload", actor.id, RULES.upload);

    const declared = Number(request.headers.get("content-length") ?? "");
    if (!Number.isFinite(declared) || declared <= 0) return jsonError(411, "Dimensione della richiesta mancante.");
    if (declared > maxUploadBytes() + 64 * 1024) return jsonError(413, "Il file supera la dimensione massima consentita.");

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError(400, "Nessun file ricevuto.");
    if (file.size > maxUploadBytes()) return jsonError(413, "Il file supera la dimensione massima consentita.");

    const text = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" ? value : "";
    };
    // L'album si verifica prima di salvare il file, per non lasciare immagini orfane.
    const albumId = text("albumId");
    if (albumId && !(await albumExists(albumId))) return jsonError(404, "Album non trovato.");

    const media = await uploadImage(actor, Buffer.from(await file.arrayBuffer()), {
      alt: text("alt").trim(),
      caption: text("caption").trim() || undefined,
      rightsNote: text("rightsNote").trim() || undefined,
      rightsConfirmed: text("rightsConfirmed") === "true" || text("rightsConfirmed") === "on",
    });

    let warning: string | undefined;
    if (albumId) {
      try {
        await addPhotosToAlbum(actor, albumId, [media.id]);
      } catch (error) {
        // L'immagine è salvata nella libreria: si segnala invece di farla sembrare persa.
        console.error(`[upload] immagine ${media.id} non aggiunta all'album ${albumId}`, error);
        warning = "Caricata nella libreria, ma non aggiunta all'album: aggiungila dalla pagina dell'album.";
      }
    }
    revalidatePath("/", "layout");

    return json(
      { data: { id: media.id, alt: media.alt, width: media.width, height: media.height }, ...(warning ? { warning } : {}) },
      { status: 201 },
    );
  } catch (error) {
    return apiError(error);
  }
}
