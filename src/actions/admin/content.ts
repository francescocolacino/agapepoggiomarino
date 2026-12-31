"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { EVENT_STATUSES, STATUS_LABELS } from "@/lib/event-rules";
import { formValues, type FormState } from "@/lib/form-state";
import {
  albumInputSchema,
  categoryInputSchema,
  eventInputSchema,
  fieldErrors,
  mediaMetaSchema,
  newsInputSchema,
  storyInputSchema,
} from "@/lib/validation";
import { actionError } from "@/server/action-result";
import { requireActor } from "@/server/authz";
import {
  addPhotosToAlbum,
  createAlbum,
  deleteAlbum,
  moveAlbumPhoto,
  removeAlbumPhoto,
  setAlbumCover,
  setAlbumStatus,
  updateAlbum,
  updateAlbumPhotoCaption,
} from "@/server/services/albums";
import { createCategory, deleteCategory, renameCategory } from "@/server/services/admin";
import { changeEventStatus, createEvent, deleteEvent, updateEvent } from "@/server/services/events";
import { deleteMedia, updateMediaMeta } from "@/server/services/media";
import { createNews, deleteNews, setNewsStatus, updateNews } from "@/server/services/news";
import { createStory, deleteStory, moveStory, setStoryStatus, updateStory } from "@/server/services/story";

/**
 * Server action dell'area riservata (contenuti). Ogni azione verifica il permesso
 * sul server (requireActor + controlli nei servizi) e, dopo una modifica,
 * invalida le pagine pubbliche così le modifiche sono subito visibili.
 */

const id = (fd: FormData, name = "id") => String(fd.get(name) ?? "");
const direction = (fd: FormData) => (fd.get("direction") === "up" ? "up" : "down");
const publishState = z.enum(["BOZZA", "PUBBLICATO"]);

function refreshSite() {
  revalidatePath("/", "layout");
}

function ok(message: string, extra: Partial<FormState> = {}): FormState {
  return { status: "success", message, ...extra };
}

// ---------------------------------------------------------------------------
// Eventi
// ---------------------------------------------------------------------------

export async function saveEventAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("content:manage");
    const parsed = eventInputSchema.safeParse(values);
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    const eventId = id(fd);
    if (eventId) {
      await updateEvent(actor, eventId, parsed.data);
      refreshSite();
      return ok("Modifiche salvate.", { values });
    }
    const created = await createEvent(actor, parsed.data);
    refreshSite();
    redirect(`/admin/eventi/${created.id}?esito=creato`);
  } catch (error) {
    return actionError(error, values);
  }
}

export async function changeEventStatusAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    const to = z.enum(EVENT_STATUSES).parse(fd.get("to"));
    await changeEventStatus(actor, id(fd), to);
    refreshSite();
    return ok(`Stato aggiornato: ${STATUS_LABELS[to]}.`);
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteEventAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    await deleteEvent(actor, id(fd));
    refreshSite();
  } catch (error) {
    return actionError(error);
  }
  redirect("/admin/eventi?esito=eliminato");
}

// ---------------------------------------------------------------------------
// Immagini
// ---------------------------------------------------------------------------

export async function updateMediaAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("content:manage");
    const parsed = mediaMetaSchema.safeParse({ ...values, rightsConfirmed: fd.get("rightsConfirmed") ?? "" });
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    await updateMediaMeta(actor, id(fd), {
      alt: parsed.data.alt,
      caption: parsed.data.caption,
      rightsNote: parsed.data.rightsNote,
      rightsConfirmed: parsed.data.rightsConfirmed,
    });
    refreshSite();
    return ok("Dati dell'immagine salvati.", { values });
  } catch (error) {
    return actionError(error, values);
  }
}

export async function deleteMediaAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    await deleteMedia(actor, id(fd));
    refreshSite();
  } catch (error) {
    return actionError(error);
  }
  redirect("/admin/media?esito=eliminata");
}

// ---------------------------------------------------------------------------
// Album
// ---------------------------------------------------------------------------

export async function saveAlbumAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("content:manage");
    const parsed = albumInputSchema.safeParse(values);
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    const albumId = id(fd);
    if (albumId) {
      await updateAlbum(actor, albumId, parsed.data);
      refreshSite();
      return ok("Modifiche salvate.", { values });
    }
    const created = await createAlbum(actor, parsed.data);
    refreshSite();
    redirect(`/admin/archivio/${created.id}?esito=creato`);
  } catch (error) {
    return actionError(error, values);
  }
}

export async function setAlbumStatusAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    const status = publishState.parse(fd.get("status"));
    await setAlbumStatus(actor, id(fd), status);
    refreshSite();
    return ok(status === "PUBBLICATO" ? "Album pubblicato." : "Album tornato in bozza: non è più visibile al pubblico.");
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteAlbumAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    await deleteAlbum(actor, id(fd));
    refreshSite();
  } catch (error) {
    return actionError(error);
  }
  redirect("/admin/archivio?esito=eliminato");
}

export async function addPhotosAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    const mediaIds = fd.getAll("mediaId").map(String).filter(Boolean);
    if (!mediaIds.length) return { status: "error", message: "Seleziona almeno una foto dalla libreria." };
    await addPhotosToAlbum(actor, id(fd), mediaIds);
    refreshSite();
    return ok(mediaIds.length === 1 ? "Foto aggiunta all'album." : `${mediaIds.length} foto aggiunte all'album.`);
  } catch (error) {
    return actionError(error);
  }
}

export async function albumPhotoCaptionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    const caption = String(fd.get("caption") ?? "").trim().slice(0, 500);
    await updateAlbumPhotoCaption(actor, id(fd), id(fd, "mediaId"), caption || null);
    refreshSite();
    return ok("Didascalia salvata.");
  } catch (error) {
    return actionError(error, { caption: String(fd.get("caption") ?? "") });
  }
}

export async function moveAlbumPhotoAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    await moveAlbumPhoto(actor, id(fd), id(fd, "mediaId"), direction(fd));
    refreshSite();
    return ok(direction(fd) === "up" ? "Foto spostata prima." : "Foto spostata dopo.");
  } catch (error) {
    return actionError(error);
  }
}

export async function setAlbumCoverAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    await setAlbumCover(actor, id(fd), id(fd, "mediaId"));
    refreshSite();
    return ok("Copertina impostata.");
  } catch (error) {
    return actionError(error);
  }
}

export async function removeAlbumPhotoAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    await removeAlbumPhoto(actor, id(fd), id(fd, "mediaId"));
    refreshSite();
    return ok("Foto tolta dall'album.");
  } catch (error) {
    return actionError(error);
  }
}

// ---------------------------------------------------------------------------
// Storia
// ---------------------------------------------------------------------------

export async function saveStoryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("content:manage");
    const parsed = storyInputSchema.safeParse(values);
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    const storyId = id(fd);
    if (storyId) {
      await updateStory(actor, storyId, parsed.data);
      refreshSite();
      return ok("Modifiche salvate.", { values });
    }
    const created = await createStory(actor, parsed.data);
    refreshSite();
    redirect(`/admin/storia/${created.id}?esito=creato`);
  } catch (error) {
    return actionError(error, values);
  }
}

export async function setStoryStatusAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    const status = publishState.parse(fd.get("status"));
    await setStoryStatus(actor, id(fd), status);
    refreshSite();
    return ok(status === "PUBBLICATO" ? "Contenuto pubblicato." : "Contenuto tornato in bozza.");
  } catch (error) {
    return actionError(error);
  }
}

export async function moveStoryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    await moveStory(actor, id(fd), direction(fd));
    refreshSite();
    return ok("Ordine aggiornato.");
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteStoryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    await deleteStory(actor, id(fd));
    refreshSite();
  } catch (error) {
    return actionError(error);
  }
  redirect("/admin/storia?esito=eliminato");
}

// ---------------------------------------------------------------------------
// Notizie e comunicati
// ---------------------------------------------------------------------------

export async function saveNewsAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("content:manage");
    const parsed = newsInputSchema.safeParse(values);
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    const newsId = id(fd);
    if (newsId) {
      const saved = await updateNews(actor, newsId, parsed.data);
      refreshSite();
      return ok("Modifiche salvate.", { values: { ...values, slug: saved.slug } });
    }
    const created = await createNews(actor, parsed.data);
    refreshSite();
    redirect(`/admin/notizie/${created.id}?esito=creata`);
  } catch (error) {
    return actionError(error, values);
  }
}

export async function setNewsStatusAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    const status = publishState.parse(fd.get("status"));
    await setNewsStatus(actor, id(fd), status);
    refreshSite();
    return ok(status === "PUBBLICATO" ? "Notizia pubblicata." : "Notizia tornata in bozza: non è più visibile sul sito.");
  } catch (error) {
    return actionError(error);
  }
}

export async function deleteNewsAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    await deleteNews(actor, id(fd));
    refreshSite();
  } catch (error) {
    return actionError(error);
  }
  redirect("/admin/notizie?esito=eliminata");
}

// ---------------------------------------------------------------------------
// Categorie
// ---------------------------------------------------------------------------

export async function createCategoryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("content:manage");
    const parsed = categoryInputSchema.safeParse(values);
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    await createCategory(actor, parsed.data.name);
    refreshSite();
    return ok(`Categoria «${parsed.data.name}» creata.`);
  } catch (error) {
    return actionError(error, values);
  }
}

export async function renameCategoryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = formValues(fd);
  try {
    const actor = await requireActor("content:manage");
    const parsed = categoryInputSchema.safeParse(values);
    if (!parsed.success) return { status: "error", errors: fieldErrors(parsed.error), values };
    await renameCategory(actor, id(fd), parsed.data.name);
    refreshSite();
    return ok("Categoria rinominata.", { values });
  } catch (error) {
    return actionError(error, values);
  }
}

export async function deleteCategoryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireActor("content:manage");
    await deleteCategory(actor, id(fd));
    refreshSite();
    return ok("Categoria eliminata.");
  } catch (error) {
    return actionError(error);
  }
}
