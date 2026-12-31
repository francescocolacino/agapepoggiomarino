import { actorFromHeaders } from "@/server/authz";
import { findMediaVariant, readMediaVariantFile } from "@/server/services/media";

type Context = { params: Promise<{ id: string; variant: string }> };

const notFound = () => new Response("Immagine non trovata.", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * Immagini caricate dall'area admin. Al pubblico solo se i diritti sono confermati e
 * l'immagine è usata da contenuti pubblicati; lo staff vede anche bozze e anteprime,
 * senza cache condivisa. Gli originali non sono mai serviti.
 */
export async function GET(request: Request, { params }: Context) {
  const { id, variant } = await params;
  try {
    const hasSession = /(?:^|;\s*)(?:__Secure-)?agape[.-]session_token=/.test(request.headers.get("cookie") ?? "");
    const publicFile = await findMediaVariant(id, variant, null);
    const staff = !publicFile && hasSession ? await actorFromHeaders(request.headers) : null;
    const file = publicFile ?? (staff ? await findMediaVariant(id, variant, staff) : null);
    if (!file) return notFound();

    const headers = {
      "Content-Type": file.contentType,
      ETag: file.etag,
      "Last-Modified": file.updatedAt.toUTCString(),
      // Breve cache pubblica: se un'immagine viene ritirata, sparisce entro pochi minuti.
      "Cache-Control": publicFile ? "public, max-age=600, stale-while-revalidate=3600" : "private, no-store",
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    };
    // Il browser ha già questa versione: niente lettura dallo storage.
    if (request.headers.get("if-none-match") === file.etag) {
      return new Response(null, { status: 304, headers });
    }
    const body = await readMediaVariantFile(file);
    if (!body) {
      console.error(`[media] file mancante nello storage: ${file.key}`);
      return notFound();
    }
    // Vista sullo stesso buffer (niente copia del file in memoria).
    return new Response(new Uint8Array(body.buffer as ArrayBuffer, body.byteOffset, body.byteLength), {
      headers: { ...headers, "Content-Length": String(body.byteLength) },
    });
  } catch (error) {
    console.error(`[media] errore nel servire l'immagine ${id}/${variant}`, error);
    return new Response("Errore nel caricamento dell'immagine.", { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
