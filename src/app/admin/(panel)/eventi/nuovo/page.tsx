import type { Metadata } from "next";
import { AdminTitle } from "@/components/admin/AdminUi";
import { EventForm } from "@/components/admin/EventForm";
import { requirePageActor } from "@/server/authz";
import { listCategories } from "@/server/services/events";
import { adminMediaOptions } from "@/server/services/media";

export const metadata: Metadata = { title: "Nuovo evento" };

export default async function NewEventPage() {
  const actor = await requirePageActor("content:manage");
  const [categories, media] = await Promise.all([listCategories(), adminMediaOptions(actor)]);
  return (
    <>
      <AdminTitle
        title="Nuovo evento"
        lead="L'evento viene salvato come bozza: diventa visibile solo quando lo pubblichi."
        back={{ href: "/admin/eventi", label: "Eventi" }}
      />
      <div className="panel">
        <EventForm initial={null} categories={categories} media={media} slugEditable />
      </div>
    </>
  );
}
