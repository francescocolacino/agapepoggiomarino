/**
 * Dati DIMOSTRATIVI per sviluppo e staging. Mai in produzione.
 *
 * - rifiuta di partire se APP_ENV non è impostato esplicitamente a development,
 *   staging o test, oppure se NODE_ENV è production;
 * - ogni contenuto è etichettato come dimostrativo; le immagini sono generate
 *   (riquadri con la scritta «IMMAGINE DIMOSTRATIVA»), nessuna foto reale;
 * - nessun contatto, indirizzo, data storica o carica reale dell'associazione;
 * - nessuna password nel codice: SEED_ADMIN_PASSWORD / SEED_EDITOR_PASSWORD
 *   oppure password casuali mostrate una sola volta nel terminale.
 *
 * Esecuzione: `npm run db:seed` (oppure automaticamente dopo `npm run db:reset`).
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { addDaysToKey, todayRomeKey } from "../src/lib/dates";
import { albumInputSchema, eventInputSchema, legalInputSchema, storyInputSchema } from "../src/lib/validation";
import type { Actor } from "../src/server/authz";
import { prisma } from "../src/server/db";
import { createCategory } from "../src/server/services/admin";
import { addPhotosToAlbum, createAlbum, setAlbumCover, setAlbumStatus } from "../src/server/services/albums";
import { changeEventStatus, createEvent } from "../src/server/services/events";
import { uploadImage } from "../src/server/services/media";
import { saveCampaignDraft } from "../src/server/services/newsletter";
import { updateLegalTexts } from "../src/server/services/settings";
import { createStory, setStoryStatus } from "../src/server/services/story";
import { createUserRecord } from "../src/server/services/users";

const ALLOWED_ENVS = ["development", "staging", "test"];

function randomPassword() {
  return randomBytes(18).toString("base64url");
}

async function placeholderImage(label: string, hue: number): Promise<Buffer> {
  const safe = label.replace(/[<>&"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1067" viewBox="0 0 1600 1067">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="hsl(${hue},55%,40%)"/><stop offset="1" stop-color="hsl(${(hue + 35) % 360},60%,24%)"/>
  </linearGradient></defs>
  <rect width="1600" height="1067" fill="url(#g)"/>
  <rect x="60" y="60" width="1480" height="947" fill="none" stroke="#ffffff" stroke-opacity="0.5" stroke-width="6" stroke-dasharray="24 18"/>
  <text x="800" y="480" font-family="Arial, Helvetica, sans-serif" font-size="84" font-weight="700" fill="#ffffff" text-anchor="middle">IMMAGINE DIMOSTRATIVA</text>
  <text x="800" y="590" font-family="Arial, Helvetica, sans-serif" font-size="48" fill="#ffffff" text-anchor="middle">${safe}</text>
</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer();
}

async function main() {
  // APP_ENV va dichiarato esplicitamente: senza, il seed non parte (meglio un errore che dati finti in produzione).
  const appEnv = process.env.APP_ENV;
  if (!appEnv || !ALLOWED_ENVS.includes(appEnv) || process.env.NODE_ENV === "production") {
    console.error(
      `Seed rifiutato: APP_ENV=${appEnv ?? "(non impostato)"}, NODE_ENV=${process.env.NODE_ENV ?? "(non impostato)"}. ` +
        "I dati dimostrativi si caricano solo con APP_ENV=development, staging o test e mai con NODE_ENV=production.",
    );
    process.exit(1);
  }

  const existing = await prisma.event.count() + (await prisma.album.count()) + (await prisma.storySection.count());
  if (existing > 0) {
    console.log("Il database contiene già contenuti: seed saltato. Per ripartire da zero usa `npm run db:reset` (cancella tutto).");
    return;
  }

  // --- Utenti dimostrativi -------------------------------------------------
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "admin@demo.invalid";
  const editorEmail = process.env.SEED_EDITOR_EMAIL ?? "redazione@demo.invalid";
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || randomPassword();
  const editorPassword = process.env.SEED_EDITOR_PASSWORD || randomPassword();
  if (adminPassword.length < 12 || editorPassword.length < 12) {
    throw new Error("Le password del seed devono avere almeno 12 caratteri.");
  }

  let admin: Actor;
  const found = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (found) {
    admin = { id: found.id, name: found.name, email: found.email, role: found.role };
  } else {
    const created = await createUserRecord({ name: "Admin dimostrativo", email: adminEmail, role: "ADMIN", password: adminPassword });
    admin = { id: created.id, name: "Admin dimostrativo", email: created.email, role: "ADMIN" };
  }
  const editorExists = await prisma.user.count({ where: { email: editorEmail } });
  if (!editorExists) {
    await createUserRecord({ name: "Redazione dimostrativa", email: editorEmail, role: "EDITOR", password: editorPassword });
  }

  // --- Categorie -------------------------------------------------------------
  const categories: Record<string, string> = {};
  for (const name of ["Tradizioni", "Cultura", "Sociale"]) {
    const current = await prisma.category.findFirst({ where: { name } });
    categories[name] = current ? current.id : (await createCategory(admin, name)).id;
  }

  // --- Immagini generate ------------------------------------------------------
  const labels = ["Festa di comunità", "Laboratorio", "Incontro", "Album 1 · foto 1", "Album 1 · foto 2", "Album 1 · foto 3", "Album 2 · foto 1", "Album 2 · foto 2"];
  const media = [];
  for (const [i, label] of labels.entries()) {
    media.push(
      await uploadImage(admin, await placeholderImage(label, (i * 47) % 360), {
        alt: `Immagine dimostrativa: ${label}`,
        rightsNote: "Generata automaticamente per la demo",
        rightsConfirmed: true,
      }),
    );
  }

  // --- Eventi (date relative a oggi, chiaramente dimostrative) ----------------
  const today = todayRomeKey();
  const demoNote = "\n\n*Contenuto dimostrativo generato automaticamente: non è un evento reale.*";
  const event = (data: Record<string, unknown>) => eventInputSchema.parse(data);

  const events: { input: ReturnType<typeof event>; status: "BOZZA" | "PUBBLICATO" | "ANNULLATO" | "RINVIATO" | "ARCHIVIATO" }[] = [
    {
      status: "PUBBLICATO",
      input: event({
        title: "Evento dimostrativo – Festa di comunità",
        summary: "Esempio di evento con data, orario e luogo, per provare il sito.",
        description: `Descrizione di esempio con **grassetto** ed elenco:\n\n- musica\n- giochi\n- merenda${demoNote}`,
        categoryId: categories.Tradizioni,
        scheduleKind: "TIMED",
        startDate: addDaysToKey(today, 9),
        startTime: "18:00",
        endTime: "21:30",
        location: "Luogo dimostrativo",
        coverMediaId: media[0].id,
      }),
    },
    {
      status: "PUBBLICATO",
      input: event({
        title: "Evento dimostrativo – Laboratorio di due giorni",
        summary: "Esempio di evento su più giorni, senza orario.",
        description: `Esempio di evento che dura due giorni.${demoNote}`,
        categoryId: categories.Cultura,
        scheduleKind: "ALL_DAY",
        startDate: addDaysToKey(today, 16),
        endDate: addDaysToKey(today, 17),
        location: "Luogo dimostrativo",
        coverMediaId: media[1].id,
      }),
    },
    {
      status: "PUBBLICATO",
      input: event({
        title: "Evento dimostrativo – Orario da definire",
        summary: "Esempio di evento con data confermata e orario ancora da definire.",
        description: demoNote.trim(),
        categoryId: categories.Sociale,
        scheduleKind: "TIME_TBD",
        startDate: addDaysToKey(today, 30),
        coverMediaId: media[2].id,
      }),
    },
    {
      status: "PUBBLICATO",
      input: event({
        title: "Evento dimostrativo – Data da definire",
        summary: "Esempio di evento annunciato senza data.",
        description: demoNote.trim(),
        scheduleKind: "DATE_TBD",
      }),
    },
    {
      status: "RINVIATO",
      input: event({
        title: "Evento dimostrativo rinviato",
        summary: "Esempio di evento rinviato con nota di stato.",
        description: demoNote.trim(),
        scheduleKind: "TIME_TBD",
        startDate: addDaysToKey(today, 45),
        statusNote: "Esempio di nota: la nuova data sarà comunicata a breve.",
      }),
    },
    {
      status: "ANNULLATO",
      input: event({
        title: "Evento dimostrativo annullato",
        summary: "Esempio di evento annullato.",
        description: demoNote.trim(),
        scheduleKind: "ALL_DAY",
        startDate: addDaysToKey(today, 12),
        statusNote: "Esempio di nota: annullato per maltempo.",
      }),
    },
    {
      status: "PUBBLICATO",
      input: event({
        title: "Evento dimostrativo concluso",
        summary: "Esempio di evento già passato.",
        description: demoNote.trim(),
        categoryId: categories.Tradizioni,
        scheduleKind: "TIMED",
        startDate: addDaysToKey(today, -20),
        startTime: "17:00",
        location: "Luogo dimostrativo",
      }),
    },
    {
      status: "BOZZA",
      input: event({
        title: "Bozza dimostrativa (non visibile sul sito)",
        summary: "Esempio di bozza: compare solo nell'area amministrativa.",
        scheduleKind: "DATE_TBD",
      }),
    },
  ];

  const createdEvents = [];
  for (const { input, status } of events) {
    const created = await createEvent(admin, input);
    if (status !== "BOZZA") {
      await changeEventStatus(admin, created.id, "PUBBLICATO");
      if (status !== "PUBBLICATO") await changeEventStatus(admin, created.id, status);
    }
    createdEvents.push(created);
  }

  // --- Album ------------------------------------------------------------------
  const album1 = await createAlbum(
    admin,
    albumInputSchema.parse({
      title: "Album dimostrativo – Festa di comunità",
      description: "Esempio di album con tre foto dimostrative.",
      categoryId: categories.Tradizioni,
      eventId: createdEvents[6].id,
      eventDate: addDaysToKey(today, -20),
    }),
  );
  await addPhotosToAlbum(admin, album1.id, [media[3].id, media[4].id, media[5].id]);
  await setAlbumCover(admin, album1.id, media[4].id);
  await setAlbumStatus(admin, album1.id, "PUBBLICATO");

  const album2 = await createAlbum(
    admin,
    albumInputSchema.parse({ title: "Album dimostrativo – Laboratorio", description: "Secondo album di esempio.", categoryId: categories.Cultura }),
  );
  await addPhotosToAlbum(admin, album2.id, [media[6].id, media[7].id]);
  await setAlbumStatus(admin, album2.id, "PUBBLICATO");

  await createAlbum(admin, albumInputSchema.parse({ title: "Album dimostrativo in bozza" }));

  // --- La nostra storia (nessun anno, carica o numero reale) -----------------
  const story = [
    { kind: "SEZIONE", title: "Chi siamo (testo dimostrativo)", body: "Testo di esempio da sostituire con la presentazione approvata dall'associazione." },
    { kind: "SEZIONE", title: "Cosa facciamo (testo dimostrativo)", body: "Testo di esempio: **eventi**, incontri e iniziative per la comunità." },
    { kind: "TAPPA", title: "Prima tappa dimostrativa", body: "Esempio di tappa della cronologia.", yearLabel: "Tappa 1 (esempio)" },
    { kind: "TAPPA", title: "Seconda tappa dimostrativa", body: "Esempio di tappa della cronologia.", yearLabel: "Tappa 2 (esempio)" },
  ];
  for (const item of story) {
    const created = await createStory(admin, storyInputSchema.parse(item));
    await setStoryStatus(admin, created.id, "PUBBLICATO");
  }

  // --- Testi legali dimostrativi (aprono la newsletter in sviluppo) ----------
  await updateLegalTexts(
    admin,
    legalInputSchema.parse({
      consentVersion: "demo",
      privacyPolicy:
        "**BOZZA DIMOSTRATIVA – NON VALIDA.**\n\nQuesto testo serve solo a provare il sito in sviluppo. L'informativa reale deve essere redatta e approvata dall'associazione prima della pubblicazione.",
      cookiePolicy: "**BOZZA DIMOSTRATIVA – NON VALIDA.**\n\nTesto di prova per l'ambiente di sviluppo.",
    }),
  );

  // --- Newsletter: iscritti fittizi (dominio .invalid) e una bozza -----------
  const now = new Date();
  for (const n of [1, 2, 3]) {
    await prisma.newsletterSubscriber.upsert({
      where: { email: `iscritto-${n}@demo.invalid` },
      create: { email: `iscritto-${n}@demo.invalid`, status: "CONFIRMED", consentVersion: "demo", consentAt: now, confirmedAt: now, source: "pagina-newsletter" },
      update: {},
    });
  }
  await saveCampaignDraft(admin, null, {
    subject: "Newsletter dimostrativa",
    body: "Ciao!\n\nQuesta è una **bozza dimostrativa** per provare anteprima e invio di prova.",
  });

  console.log("\nDati dimostrativi caricati.");
  console.log(`  Amministratore: ${adminEmail}${process.env.SEED_ADMIN_PASSWORD || found ? "" : `  password: ${adminPassword}`}`);
  console.log(`  Redattore:      ${editorEmail}${process.env.SEED_EDITOR_PASSWORD || editorExists ? "" : `  password: ${editorPassword}`}`);
  if (!process.env.SEED_ADMIN_PASSWORD && !found) console.log("  (password generate a caso: annotale ora, non vengono salvate da nessuna parte)");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
