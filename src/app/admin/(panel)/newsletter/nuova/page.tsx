import type { Metadata } from "next";
import { AdminTitle } from "@/components/admin/AdminUi";
import { CampaignForm } from "@/components/admin/ManagementForms";
import { requirePageActor } from "@/server/authz";

export const metadata: Metadata = { title: "Nuova newsletter" };

export default async function NewCampaignPage() {
  await requirePageActor("newsletter:draft");
  return (
    <>
      <AdminTitle
        title="Nuova newsletter"
        lead="Viene salvata come bozza. Prima dell'invio potrai vederne l'anteprima e mandarti una prova."
        back={{ href: "/admin/newsletter", label: "Newsletter" }}
      />
      <div className="panel">
        <CampaignForm initial={null} />
      </div>
    </>
  );
}
