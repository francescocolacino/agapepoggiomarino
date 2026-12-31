import { describe, expect, it } from "vitest";
import { settingsInputSchema, storyInputSchema } from "@/lib/validation";
import { prisma } from "@/server/db";
import { createCategory, deleteCategory, listAuditLog, renameCategory } from "@/server/services/admin";
import { getSiteSettings, updateSettings } from "@/server/services/settings";
import { createStory, getPublishedStory, setStoryStatus } from "@/server/services/story";
import { createEventWith, makeActor } from "./helpers";

describe("categorie", () => {
  it("crea con slug univoco, rifiuta duplicati, rinomina senza cambiare lo slug, vieta l'eliminazione se in uso", async () => {
    const admin = await makeActor("ADMIN");
    const cat = await createCategory(admin, "Cultura e Società");
    expect(cat.slug).toBe("cultura-e-societa");
    await expect(createCategory(admin, "Cultura e Società")).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(createCategory(admin, "!")).rejects.toMatchObject({ code: "INVALID" });
    await renameCategory(admin, cat.id, "Cultura");
    expect((await prisma.category.findUniqueOrThrow({ where: { id: cat.id } })).slug).toBe("cultura-e-societa");

    await createEventWith(admin, { categoryId: cat.id });
    await expect(deleteCategory(admin, cat.id)).rejects.toMatchObject({ code: "FORBIDDEN_STATE" });
    const other = await createCategory(admin, "Vuota");
    await deleteCategory(admin, other.id);
    expect(await prisma.category.count()).toBe(1);
  });
});

describe("impostazioni", () => {
  it("getSiteSettings crea i valori predefiniti e updateSettings li modifica, con audit", async () => {
    const admin = await makeActor("ADMIN");
    expect((await getSiteSettings()).displayName).toBe("Associazione Agape Poggiomarino");
    await updateSettings(
      admin,
      settingsInputSchema.parse({
        displayName: "Agape Test", heroTitle: "Titolo", heroText: "Testo introduttivo", contactEmail: "info@example.test", facebookUrl: "https://facebook.com/agape",
      }),
    );
    const s = await getSiteSettings();
    expect(s).toMatchObject({ displayName: "Agape Test", contactEmail: "info@example.test", instagramUrl: null });
    expect((await listAuditLog(admin)).items.map((i) => i.action)).toContain("settings.update");
    expect(await prisma.siteSettings.count()).toBe(1);
  });

  it("rifiuta immagini senza diritti confermati", async () => {
    const admin = await makeActor("ADMIN");
    const media = await prisma.media.create({
      data: { objectKey: "media/y", contentType: "image/webp", sizeBytes: 1, width: 10, height: 10, variants: [10], alt: "alt valido", rightsConfirmed: false },
    });
    await expect(
      updateSettings(admin, settingsInputSchema.parse({ displayName: "Agape Test", heroTitle: "Titolo", heroText: "Testo introduttivo", heroMediaId: media.id })),
    ).rejects.toMatchObject({ code: "INVALID" });
  });
});

describe("storia", () => {
  it("una sezione in bozza non è pubblica finché non viene pubblicata", async () => {
    const editor = await makeActor("EDITOR");
    const created = await createStory(editor, storyInputSchema.parse({ kind: "SEZIONE", title: "Chi siamo", body: "Testo" }));
    expect((await getPublishedStory()).sections).toHaveLength(0);
    await setStoryStatus(editor, created.id, "PUBBLICATO");
    expect((await getPublishedStory()).sections.map((s) => s.title)).toEqual(["Chi siamo"]);
    await setStoryStatus(editor, created.id, "BOZZA");
    expect((await getPublishedStory()).sections).toHaveLength(0);
  });
});
