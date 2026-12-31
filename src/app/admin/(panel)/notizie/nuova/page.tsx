import type { Metadata } from "next";
import { AdminTitle } from "@/components/admin/AdminUi";
import { NewsForm } from "@/components/admin/ParticipationForms";
import { requirePageActor } from "@/server/authz";
import { adminMediaOptions } from "@/server/services/media";

export const metadata: Metadata = { title: "Nuova notizia" };

export default async function NewNewsPage() {
  const actor = await requirePageActor("content:manage");
  const media = await adminMediaOptions(actor);
  return (
    <>
      <AdminTitle
        title="Nuova notizia o comunicato"
        lead="Viene salvata come bozza: pubblicala quando il testo è stato verificato."
        back={{ href: "/admin/notizie", label: "Notizie e comunicati" }}
      />
      <div className="panel">
        <NewsForm initial={null} media={media} slugEditable />
      </div>
    </>
  );
}
