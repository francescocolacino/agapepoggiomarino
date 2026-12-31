import type { MetadataRoute } from "next";
import { getEnv } from "@/server/env";
import { absoluteUrl } from "@/server/security";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  // Sviluppo e staging: nessuna indicizzazione.
  if (getEnv().APP_ENV !== "production") {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }
  return {
    // Le pagine di conferma e revoca della newsletter NON sono bloccate qui: devono poter
    // essere lette per vedere il loro "noindex" (un Disallow le farebbe indicizzare senza contenuto).
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/"] }],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
