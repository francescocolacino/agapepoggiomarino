import type { Metadata } from "next";
import { AdminTitle } from "@/components/admin/AdminUi";
import { PollForm } from "@/components/admin/ParticipationForms";
import { requirePageActor } from "@/server/authz";

export const metadata: Metadata = { title: "Nuovo sondaggio" };

export default async function NewPollPage() {
  await requirePageActor("content:manage");
  return (
    <>
      <AdminTitle
        title="Nuovo sondaggio"
        lead="Viene salvato come bozza: controllalo e poi aprilo. Dopo l'apertura domanda e risposte non si possono più cambiare."
        back={{ href: "/admin/sondaggi", label: "Sondaggi" }}
      />
      <div className="panel">
        <PollForm initial={null} locked={false} />
      </div>
    </>
  );
}
