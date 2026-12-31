import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { legalInputSchema } from "@/lib/validation";
import { prisma } from "@/server/db";
import { getSiteSettings, publishInitialLegalTexts, updateLegalTexts } from "@/server/services/settings";
import { makeActor } from "./helpers";

const read = (name: string) => readFileSync(path.resolve(__dirname, "../../content/legal", name), "utf8");
const initial = () =>
  legalInputSchema.parse({ privacyPolicy: read("privacy.md"), cookiePolicy: read("cookie.md"), consentVersion: "v1.0" });

describe("prima pubblicazione delle informative", () => {
  beforeEach(async () => {
    expect((await getSiteSettings()).newsletterOpen).toBe(false);
  });

  it("pubblica i testi una volta sola, apre la newsletter e lo annota nel registro", async () => {
    expect(await publishInitialLegalTexts(initial())).toBe(true);
    const settings = await getSiteSettings();
    expect(settings).toMatchObject({ newsletterOpen: true, consentVersion: "v1.0" });
    expect(settings.privacyPolicy).toContain("## I tuoi diritti");
    expect(settings.cookiePolicy).toContain("agape_votante");
    expect(await publishInitialLegalTexts(initial())).toBe(false);
    expect(await prisma.auditLog.count({ where: { action: "settings.legal" } })).toBe(1);
  });

  it("non sovrascrive i testi scritti dall'area amministrativa", async () => {
    const admin = await makeActor("ADMIN");
    await updateLegalTexts(admin, legalInputSchema.parse({ privacyPolicy: "Testo approvato", consentVersion: "v2.0" }));
    expect(await publishInitialLegalTexts(initial())).toBe(false);
    expect(await getSiteSettings()).toMatchObject({ privacyPolicy: "Testo approvato", consentVersion: "v2.0" });
  });

  it("non ripubblica i testi svuotati di proposito", async () => {
    await publishInitialLegalTexts(initial());
    const admin = await makeActor("ADMIN");
    await updateLegalTexts(admin, legalInputSchema.parse({ privacyPolicy: "", cookiePolicy: "", consentVersion: "v1.0" }));
    expect(await publishInitialLegalTexts(initial())).toBe(false);
    expect((await getSiteSettings()).newsletterOpen).toBe(false);
  });
});
