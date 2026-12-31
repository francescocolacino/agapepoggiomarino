import { mediaJson, PUBLIC_CACHE } from "@/server/api-views";
import { apiError, json } from "@/server/http";
import { getSiteSettings } from "@/server/services/settings";

/** GET /api/site — informazioni pubbliche del sito. Contatti presenti solo se inseriti dall'associazione. */
export async function GET() {
  try {
    const s = await getSiteSettings();
    return json(
      {
        data: {
          name: s.displayName,
          tagline: s.tagline,
          hero: { title: s.heroTitle, text: s.heroText, image: mediaJson(s.heroMedia) },
          social: { instagram: s.instagramUrl, facebook: s.facebookUrl, youtube: s.youtubeUrl },
          contacts: { email: s.contactEmail, phone: s.contactPhone, address: s.addressText },
          newsletterOpen: s.newsletterOpen,
        },
      },
      { headers: PUBLIC_CACHE },
    );
  } catch (error) {
    return apiError(error);
  }
}
