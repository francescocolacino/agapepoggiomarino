import type { NextRequest } from "next/server";
import { albumCardJson, PUBLIC_CACHE } from "@/server/api-views";
import { apiError, json } from "@/server/http";
import { listPublishedAlbums } from "@/server/services/albums";

/** GET /api/albums — album pubblicati. Parametri: categoria (slug), anno (AAAA). */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const categoryRaw = sp.get("categoria") ?? "";
  const category = /^[a-z0-9-]{1,80}$/.test(categoryRaw) ? categoryRaw : undefined;
  const yearRaw = Number(sp.get("anno"));
  const year = Number.isInteger(yearRaw) && yearRaw >= 1900 && yearRaw <= 2100 ? yearRaw : undefined;
  try {
    const albums = await listPublishedAlbums({ category, year });
    return json({ data: albums.map(albumCardJson) }, { headers: PUBLIC_CACHE });
  } catch (error) {
    return apiError(error);
  }
}
