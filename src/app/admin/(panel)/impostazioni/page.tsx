import type { Metadata } from "next";
import { AdminTitle } from "@/components/admin/AdminUi";
import { LegalForm, SettingsForm } from "@/components/admin/ManagementForms";
import { requirePageActor } from "@/server/authz";
import { adminMediaOptions } from "@/server/services/media";
import { getSiteSettings } from "@/server/services/settings";

export const metadata: Metadata = { title: "Impostazioni" };

export default async function SettingsPage() {
  const actor = await requirePageActor("settings:manage");
  const [settings, media] = await Promise.all([getSiteSettings(), adminMediaOptions(actor)]);
  return (
    <>
      <AdminTitle title="Impostazioni" lead="Nome, testi della homepage, social, contatti ufficiali e testi legali." />
      <SettingsForm
        initial={{
          displayName: settings.displayName,
          tagline: settings.tagline ?? "",
          heroTitle: settings.heroTitle,
          heroText: settings.heroText,
          instagramUrl: settings.instagramUrl ?? "",
          facebookUrl: settings.facebookUrl ?? "",
          youtubeUrl: settings.youtubeUrl ?? "",
          contactEmail: settings.contactEmail ?? "",
          contactPhone: settings.contactPhone ?? "",
          addressText: settings.addressText ?? "",
          heroMediaId: settings.heroMediaId ?? "",
          logoMediaId: settings.logoMediaId ?? "",
        }}
        media={media}
      />
      <section className="panel" aria-labelledby="testi-legali-titolo" id="testi-legali">
        <h2 id="testi-legali-titolo">Testi legali</h2>
        <LegalForm
          initial={{ privacyPolicy: settings.privacyPolicy, cookiePolicy: settings.cookiePolicy, consentVersion: settings.consentVersion }}
        />
      </section>
    </>
  );
}
