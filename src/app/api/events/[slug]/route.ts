import { eventJson, PUBLIC_CACHE } from "@/server/api-views";
import { apiError, json, jsonError } from "@/server/http";
import { getPublicEventBySlug } from "@/server/services/events";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const event = await getPublicEventBySlug(slug);
    if (!event) return jsonError(404, "Evento non trovato.");
    return json({ data: eventJson(event) }, { headers: PUBLIC_CACHE });
  } catch (error) {
    return apiError(error);
  }
}
