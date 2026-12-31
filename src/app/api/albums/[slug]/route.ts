import { albumDetailJson, PUBLIC_CACHE } from "@/server/api-views";
import { apiError, json, jsonError } from "@/server/http";
import { getPublishedAlbumBySlug } from "@/server/services/albums";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const album = await getPublishedAlbumBySlug(slug);
    if (!album) return jsonError(404, "Album non trovato.");
    return json({ data: albumDetailJson(album) }, { headers: PUBLIC_CACHE });
  } catch (error) {
    return apiError(error);
  }
}
