import type { Metadata } from "next";
import { AdminTitle } from "@/components/admin/AdminUi";
import { AlbumForm } from "@/components/admin/ContentForms";
import { requirePageActor } from "@/server/authz";
import { adminEventOptions, listCategories } from "@/server/services/events";

export const metadata: Metadata = { title: "Nuovo album" };

export default async function NewAlbumPage() {
  const actor = await requirePageActor("content:manage");
  const [categories, events] = await Promise.all([listCategories(), adminEventOptions(actor)]);
  return (
    <>
      <AdminTitle
        title="Nuovo album"
        lead="Dopo aver creato l'album potrai caricare le foto, scegliere la copertina e pubblicarlo."
        back={{ href: "/admin/archivio", label: "Archivio foto" }}
      />
      <div className="panel">
        <AlbumForm initial={null} categories={categories} events={events} slugEditable />
      </div>
    </>
  );
}
