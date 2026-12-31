import { describe, expect, it } from "vitest";
import { AuthError, type Actor } from "@/server/authz";
import {
  albumInputSchema, campaignInputSchema, legalInputSchema, newsInputSchema, pollInputSchema, settingsInputSchema, storyInputSchema,
} from "@/lib/validation";
import { listAuditLog, createCategory, dashboardCounts } from "@/server/services/admin";
import { addPhotosToAlbum, adminListAlbums, createAlbum, setAlbumStatus } from "@/server/services/albums";
import {
  adminCountEvents, adminGetEvent, adminListEvents, changeEventStatus, createEvent, deleteEvent, updateEvent,
} from "@/server/services/events";
import { adminListMedia, adminMediaOptions, deleteMedia, updateMediaMeta, uploadImage } from "@/server/services/media";
import {
  adminGetCampaign, adminListCampaigns, adminListSubscribers, deleteCampaignDraft, exportConfirmedSubscribersCsv,
  saveCampaignDraft, sendCampaignTest, startCampaignSend, subscriberStats,
} from "@/server/services/newsletter";
import { adminListNews, createNews, deleteNews, setNewsStatus, updateNews } from "@/server/services/news";
import { adminListPolls, createPoll, deletePoll, setPollStatus, updatePoll } from "@/server/services/polls";
import {
  adminGetProposal, adminListProposals, countNewProposals, deleteProposal, reviewProposal,
} from "@/server/services/proposals";
import { updateLegalTexts, updateSettings } from "@/server/services/settings";
import { adminListStory, createStory } from "@/server/services/story";
import { changeUserRole, adminListUsers, inviteUser, resendSetupLink, setUserState } from "@/server/services/users";
import { eventInput, makeActor, pngBuffer, setSendingEnabled } from "./helpers";

const UUID = "00000000-0000-4000-8000-000000000000";
const settingsInput = () =>
  settingsInputSchema.parse({ displayName: "Agape Test", heroTitle: "Titolo hero", heroText: "Testo hero introduttivo" });
const legalInput = () => legalInputSchema.parse({ privacyPolicy: "Informativa", consentVersion: "v1.0" });
const newsInput = () => newsInputSchema.parse({ kind: "NOTIZIA", title: "Notizia", summary: "Sommario della notizia", body: "Testo" });
const pollInput = () => pollInputSchema.parse({ question: "Domanda di prova?", options: "Sì\nNo" });

type Case = { name: string; call: (actor: Actor | null) => Promise<unknown> };

/** Servizi riservati agli Admin: l'Editor riceve 403. */
const adminOnly: Case[] = [
  { name: "updateSettings", call: (a) => updateSettings(a, settingsInput()) },
  { name: "updateLegalTexts", call: (a) => updateLegalTexts(a, legalInput()) },
  { name: "inviteUser", call: (a) => inviteUser(a, { name: "Nuovo", email: "nuovo@example.test", role: "EDITOR" }) },
  { name: "changeUserRole", call: (a) => changeUserRole(a, UUID, "ADMIN") },
  { name: "setUserState", call: (a) => setUserState(a, UUID, "DISABLED") },
  { name: "resendSetupLink", call: (a) => resendSetupLink(a, UUID) },
  { name: "adminListSubscribers", call: (a) => adminListSubscribers(a) },
  { name: "exportConfirmedSubscribersCsv", call: (a) => exportConfirmedSubscribersCsv(a) },
  { name: "startCampaignSend", call: (a) => startCampaignSend(a, UUID, 1) },
  { name: "listAuditLog", call: (a) => listAuditLog(a) },
  { name: "adminListUsers", call: (a) => adminListUsers(a) },
  { name: "adminListProposals", call: (a) => adminListProposals(a) },
  { name: "adminGetProposal", call: (a) => adminGetProposal(a, UUID) },
  { name: "countNewProposals", call: (a) => countNewProposals(a) },
  { name: "reviewProposal", call: (a) => reviewProposal(a, UUID, { status: "ACCOLTA", internalNote: null }) },
  { name: "deleteProposal", call: (a) => deleteProposal(a, UUID) },
];

/** Servizi aperti a Editor e Admin: senza utente 401. */
const staffCases: Case[] = [
  { name: "dashboardCounts", call: (a) => dashboardCounts(a) },
  { name: "createCategory", call: (a) => createCategory(a, "Categoria") },
  { name: "adminListEvents", call: (a) => adminListEvents(a) },
  { name: "adminGetEvent", call: (a) => adminGetEvent(a, UUID) },
  { name: "adminCountEvents", call: async (a) => adminCountEvents(a) },
  { name: "createEvent", call: (a) => createEvent(a, eventInput()) },
  { name: "updateEvent", call: (a) => updateEvent(a, UUID, eventInput()) },
  { name: "changeEventStatus", call: (a) => changeEventStatus(a, UUID, "PUBBLICATO") },
  { name: "deleteEvent", call: (a) => deleteEvent(a, UUID) },
  { name: "adminListAlbums", call: (a) => adminListAlbums(a) },
  { name: "createAlbum", call: (a) => createAlbum(a, albumInputSchema.parse({ title: "Album" })) },
  { name: "addPhotosToAlbum", call: (a) => addPhotosToAlbum(a, UUID, [UUID]) },
  { name: "setAlbumStatus", call: (a) => setAlbumStatus(a, UUID, "PUBBLICATO") },
  { name: "uploadImage", call: async (a) => uploadImage(a, await pngBuffer(), { alt: "descrizione", rightsConfirmed: true }) },
  { name: "updateMediaMeta", call: (a) => updateMediaMeta(a, UUID, { alt: "descrizione", rightsConfirmed: true }) },
  { name: "adminListMedia", call: (a) => adminListMedia(a) },
  { name: "adminMediaOptions", call: (a) => adminMediaOptions(a) },
  { name: "deleteMedia", call: (a) => deleteMedia(a, UUID) },
  { name: "adminListStory", call: (a) => adminListStory(a) },
  { name: "createStory", call: (a) => createStory(a, storyInputSchema.parse({ kind: "SEZIONE", title: "Titolo", body: "Testo" })) },
  { name: "subscriberStats", call: (a) => subscriberStats(a) },
  { name: "adminListCampaigns", call: (a) => adminListCampaigns(a) },
  { name: "adminGetCampaign", call: (a) => adminGetCampaign(a, UUID) },
  { name: "saveCampaignDraft", call: (a) => saveCampaignDraft(a, null, campaignInputSchema.parse({ subject: "Oggetto", body: "Messaggio di prova" })) },
  { name: "deleteCampaignDraft", call: (a) => deleteCampaignDraft(a, UUID) },
  { name: "sendCampaignTest", call: (a) => sendCampaignTest(a, UUID) },
  { name: "adminListNews", call: (a) => adminListNews(a) },
  { name: "createNews", call: (a) => createNews(a, newsInput()) },
  { name: "updateNews", call: (a) => updateNews(a, UUID, newsInput()) },
  { name: "setNewsStatus", call: (a) => setNewsStatus(a, UUID, "PUBBLICATO") },
  { name: "deleteNews", call: (a) => deleteNews(a, UUID) },
  { name: "adminListPolls", call: (a) => adminListPolls(a) },
  { name: "createPoll", call: (a) => createPoll(a, pollInput()) },
  { name: "updatePoll", call: (a) => updatePoll(a, UUID, pollInput()) },
  { name: "setPollStatus", call: (a) => setPollStatus(a, UUID, "APERTO") },
  { name: "deletePoll", call: (a) => deletePoll(a, UUID) },
];

describe("RBAC: utente non autenticato", () => {
  it.each([...adminOnly, ...staffCases].map((c) => [c.name, c] as const))("%s -> AuthError 401", async (_name, c) => {
    const err = await c.call(null).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).status).toBe(401);
  });
});

describe("RBAC: Editor", () => {
  it.each(adminOnly.map((c) => [c.name, c] as const))("%s -> AuthError 403", async (_name, c) => {
    const editor = await makeActor("EDITOR");
    const err = await c.call(editor).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).status).toBe(403);
  });

  it("l'Editor può creare eventi, salvare bozze di campagna e inviare la prova a se stesso", async () => {
    const editor = await makeActor("EDITOR");
    const ev = await createEvent(editor, eventInput({ title: "Evento dell'editor" }));
    expect(ev.slug).toBe("evento-delleditor");
    const draft = await saveCampaignDraft(editor, null, campaignInputSchema.parse({ subject: "Oggetto", body: "Messaggio di prova" }));
    await expect(sendCampaignTest(editor, draft.id)).resolves.toBeUndefined();
    await expect(adminListEvents(editor)).resolves.toMatchObject({ total: 1 });
  });

  it("l'Editor non può avviare l'invio agli iscritti neppure con l'invio abilitato", async () => {
    setSendingEnabled(true);
    const editor = await makeActor("EDITOR");
    await expect(startCampaignSend(editor, UUID, 0)).rejects.toMatchObject({ status: 403 });
  });
});

describe("RBAC: Admin", () => {
  it("l'Admin può usare i servizi riservati", async () => {
    const admin = await makeActor("ADMIN");
    await expect(updateSettings(admin, settingsInput())).resolves.toBeUndefined();
    await expect(updateLegalTexts(admin, legalInput())).resolves.toBeUndefined();
    await expect(adminListUsers(admin)).resolves.toHaveLength(1);
    await expect(adminListSubscribers(admin)).resolves.toMatchObject({ total: 0 });
    await expect(exportConfirmedSubscribersCsv(admin)).resolves.toContain("email");
    const log = await listAuditLog(admin);
    expect(log.items.map((i) => i.action)).toEqual(expect.arrayContaining(["settings.update", "settings.legal", "newsletter.export"]));
  });
});
