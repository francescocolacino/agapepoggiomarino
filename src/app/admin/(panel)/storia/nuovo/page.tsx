import type { Metadata } from "next";
import { AdminTitle } from "@/components/admin/AdminUi";
import { StoryForm } from "@/components/admin/ContentForms";
import { requirePageActor } from "@/server/authz";
import { adminMediaOptions } from "@/server/services/media";

export const metadata: Metadata = { title: "Nuovo contenuto della storia" };

export default async function NewStoryPage() {
  const actor = await requirePageActor("content:manage");
  const media = await adminMediaOptions(actor);
  return (
    <>
      <AdminTitle
        title="Nuovo contenuto della storia"
        lead="Viene salvato come bozza: pubblicalo quando il testo è stato verificato."
        back={{ href: "/admin/storia", label: "La nostra storia" }}
      />
      <div className="panel">
        <StoryForm initial={null} media={media} />
      </div>
    </>
  );
}
