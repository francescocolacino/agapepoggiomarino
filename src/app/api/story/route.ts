import { PUBLIC_CACHE, storyJson } from "@/server/api-views";
import { apiError, json } from "@/server/http";
import { getPublishedStory } from "@/server/services/story";

/** GET /api/story — sezioni e tappe pubblicate della storia dell'associazione. */
export async function GET() {
  try {
    const { sections, milestones } = await getPublishedStory();
    return json({ data: { sections: sections.map(storyJson), milestones: milestones.map(storyJson) } }, { headers: PUBLIC_CACHE });
  } catch (error) {
    return apiError(error);
  }
}
