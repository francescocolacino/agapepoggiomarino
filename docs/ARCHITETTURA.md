# Architettura

**Ultimo controllo sul codice:** 2026-12-28
**Pubblico:** chi manutiene e rilascia il sito.
**Stato:** sostituisce la bozza scritta prima dell'implementazione. Ogni affermazione è verificata sul codice; ciò che resta da decidere o da verificare è segnalato. Contratti HTTP: `docs/API.md`.

---

## 1. Stack

Versioni da `package.json` e `node_modules`.

| Componente | Versione | Ruolo e note |
| --- | --- | --- |
| Node.js | `>=22` | `engines` |
| Next.js | 16.5.3 | App Router; `src/proxy.ts` sostituisce `middleware.ts`; Cache Components disattivati |
| React | 19.3.1 | Server Components per le pagine, Client Components dove serve |
| TypeScript | ^5 | `npm run typecheck` |
| PostgreSQL | 16 | `postgres:16-alpine` in `docker-compose.yml` (sviluppo) |
| Prisma | ^7.10.1 | generatore `prisma-client` in `src/generated/prisma` (non versionato); adattatore `@prisma/adapter-pg` |
| Better Auth | 1.7.32 | email e password; registrazione pubblica disattivata |
| Zod | ^4.6.7 | schemi in `src/lib/validation.ts`, riusati da action, route e test |
| sharp | ^0.35.6 | verifica del formato e varianti WebP |
| nodemailer | ^11.4.1 | adattatore SMTP |
| @aws-sdk/client-s3 | ^3.1197.0 | adattatore storage S3 (compatibile con MinIO) |
| react-markdown, remark-gfm | ^10.1.0 | Markdown nelle pagine, HTML grezzo disattivato |
| unified, rehype-sanitize | ^11, ^6 | Markdown nelle email, con allowlist |
| Vitest | ^5.1.2 | unit e integration, due progetti |
| Playwright, axe | ^1.66.1, ^4.14.1 | e2e e accessibilità: config presente, suite in scrittura (sezione 15) |

---

## 2. Layer e struttura

```mermaid
flowchart TD
  PAG["src/app: pagine (Server Components) e route handler"]
  ACT["src/actions: Server Action"]
  AUTHZ["src/server/authz.ts + src/lib/permissions.ts"]
  SVC["src/server/services: dominio"]
  INFRA["src/server: db, auth, storage, mail, rate-limit, audit"]
  LIB["src/lib: funzioni pure"]
  CMP["src/components: presentazione"]
  DB[("PostgreSQL via Prisma")]

  PAG --> CMP
  PAG --> SVC
  PAG --> AUTHZ
  ACT --> AUTHZ
  ACT --> SVC
  SVC --> INFRA
  SVC --> LIB
  INFRA --> DB
  CMP --> LIB
```

| Percorso | Regole verificate |
| --- | --- |
| `src/app` | pagine pubbliche in `(public)`, area riservata in `admin/(auth)` (login, reset) e `admin/(panel)`; le pagine chiamano i servizi, non Prisma |
| `src/actions` | `"use server"`: `newsletter.ts` pubblica; `admin/auth.ts`, `admin/content.ts`, `admin/management.ts` riservate. Ogni azione chiama `requireActor(permesso)` per prima cosa |
| `src/server/services` | `events`, `albums`, `story`, `media`, `newsletter`, `settings`, `users`, `admin`, `visibility`. Le scritture ricevono l'`actor` e chiamano `assertCan`. `errors.ts` e `media-ref.ts` non sono `server-only` ma non toccano il database |
| `src/server` | infrastruttura: `auth.ts`, `authz.ts`, `db.ts`, `env.ts` (letto in modo pigro, così `next build` non richiede segreti), `http.ts`, `rate-limit.ts`, `security.ts`, `audit.ts`, `mail/`, `storage/`, `markdown-html.ts`, `api-views.ts`, `action-result.ts` |
| `src/lib` | pure: `dates.ts`, `event-rules.ts`, `permissions.ts`, `text.ts`, `validation.ts`, `search-params.ts`, `form-state.ts`. Verificato: nessun import da `next`, `@/server` o Prisma |
| `src/components` | nessun accesso a Prisma; i tipi dei servizi sono `import type`. Eccezione: `components/site/PublicShell.tsx` chiama `getEnv()` e `getSiteSettings()` a runtime |
| `prisma/`, `scripts/`, `tests/` | schema, migrazioni, `seed.ts` (rifiuta fuori da dev, staging, test); script di amministrazione; unit, integration, e2e |

Regola: nessuna scrittura bypassa i servizi, e ogni servizio di scrittura (dove possibile) registra `AuditLog` nella stessa transazione.

**Flussi.**
- *Pagina pubblica:* `proxy.ts` (nonce CSP) → layout radice `force-dynamic` → pagina → servizio di lettura con regole di visibilità.
- *Pagina admin:* `admin/layout.tsx` (noindex) → `(panel)/layout.tsx` con `requirePageActor()` (senza sessione: login) → pagina con `requirePageActor(permesso)` (senza permesso: `/admin?avviso=permessi`).
- *Server Action:* `requireActor(permesso)` → Zod `safeParse` → servizio (transazione, audit) → `revalidatePath` → `FormState` via `actionError()`, che rilancia i `redirect`.
- *Route handler POST:* `isSameOrigin` → `actorFromHeaders` → `assertCan` → `enforceRateLimit` (dove previsto) → servizio → `json()` o `apiError()`.

---

## 3. Modello dati

Schema: `prisma/schema.prisma`; migrazione iniziale `20261228152051_init`, poi `20261228183926_review_indexes` (indici) `20261231161205_event_address` (`Event.address`) e `20261231200837_notizie_partecipazione` (notizie, proposte, sondaggi).

| Gruppo | Modelli (tabelle) | Note |
| --- | --- | --- |
| Auth | `User`, `Session`, `Account`, `Verification` (`users`, `sessions`, …) | tabelle di Better Auth; `User` ha `role` e `state` |
| Auth | `TwoFactor` (`two_factors`), `User.twoFactorEnabled` | verifica in due passaggi (sezione 10); segreto e codici di recupero cifrati |
| Limiti | `RateLimit` (`auth_rate_limits`) | tabella unica per i contatori applicativi e di Better Auth |
| Contenuti | `Event`, `Category`, `Album`, `AlbumPhoto`, `StorySection`, `Media`, `SiteSettings` | vedi sezioni 5–8 |
| Newsletter | `NewsletterSubscriber`, `NewsletterCampaign`, `NewsletterDelivery` | consegna unica per `(campaignId, subscriberId)` |
| Notizie | `NewsPost` (`news_posts`) | tipo NOTIZIA o COMUNICATO, copertina facoltativa (`SET NULL`) |
| Partecipazione | `Proposal` (`proposals`), `Poll`, `PollOption`, `PollVote` (`polls`, `poll_options`, `poll_votes`) | voto unico per `(pollId, voterHash)`; opzioni e voti cancellati con il sondaggio |
| Sistema | `AuditLog` (`audit_logs`) | `metadata` JSON minimo, senza password né token |

Enum: `UserRole` (ADMIN, EDITOR), `UserState` (ACTIVE, DISABLED), `EventStatus` (BOZZA, PUBBLICATO, ANNULLATO, RINVIATO, ARCHIVIATO), `ScheduleKind` (TIMED, ALL_DAY, TIME_TBD, DATE_TBD), `ContentStatus` (BOZZA, PUBBLICATO: album, storia e notizie), `StoryKind` (SEZIONE, TAPPA), `NewsKind` (NOTIZIA, COMUNICATO), `ProposalStatus` (NUOVA, IN_VALUTAZIONE, ACCOLTA, NON_ACCOLTA, ARCHIVIATA), `PollStatus` (BOZZA, APERTO, CHIUSO), `SubscriberStatus` (PENDING, CONFIRMED, UNSUBSCRIBED), `CampaignStatus` (DRAFT, SENDING, SENT), `DeliveryState` (PENDING, SENDING, SENT, FAILED, SKIPPED).

**Vincoli nella migrazione** (non gestiti da Prisma): coerenza tra `scheduleKind` e date/ore (`events_schedule_chk`); fine non precedente all'inizio (`events_dates_chk`, `events_endtime_chk`); formato `HH:MM` (`events_time_fmt_chk`); stato diverso da BOZZA richiede `publishedAt` (`*_published_chk`); slug in formato `[a-z0-9]+(-[a-z0-9]+)*` (`events`, `albums`, `categories`); dimensioni media positive; singleton `site_settings.id = 1`; email normalizzata; `confirmedAt`/`unsubscribedAt` coerenti con lo stato. La bozza prevedeva `CHECK (startAt <= endAt)` con `timestamptz`: non è più il modello.

**Cancellazione:** gli utenti si disattivano e non si eliminano (`Event.createdById` non ha FK). `AuditLog.actorId` diventa `NULL` alla cancellazione. Copertine e locandine: `SET NULL`. Foto degli album: `RESTRICT` (si tolgono solo esplicitamente).

---

## 4. Date e orari (Europe/Rome)

- **Data:** `DATE` (`startDate`, `endDate`, `Album.eventDate`). **Ora:** `VARCHAR(5)` `HH:MM`. Nessun istante UTC per la programmazione.
- **Istanti** (`timestamptz(3)`): `createdAt`, `updatedAt`, `publishedAt`, `AuditLog.occurredAt`, scadenze di Better Auth e newsletter.

Motivo: un evento del 6 gennaio resta il 6 gennaio, qualunque sia il fuso di server o visitatore, e il cambio d'ora non sposta l'orario scritto dalla redazione.

`src/lib/dates.ts`:
- `todayRomeKey`, `romeDateKey`: giorno di calendario di Roma, usato per i "prossimi eventi".
- `isNonexistentRomeTime`: rifiuta gli orari del salto d'ora di fine marzo (in `eventInputSchema`).
- `romeLocalToUtc`, `toRomeIsoString`: istante UTC e ISO 8601 con offset, **solo** per i dati strutturati schema.org (`EventDetail.tsx`). Per l'ora ripetuta di fine ottobre vince la prima occorrenza.
- `buildMonthGrid`, `eventDayKeys`: griglia mensile e giorni occupati da un evento.
- `describeSchedule`: testo come "Dalle 20:00 alle 22:00", "Tutto il giorno", "Orario da definire".

Limiti: calendario tra 2000 e 2100 (`parseYearMonth`); API con `from`/`to` al massimo 400 giorni.

---

## 5. Eventi

### 5.1 Stati e transizioni

```mermaid
stateDiagram-v2
  [*] --> BOZZA: creazione
  BOZZA --> PUBBLICATO: pubblica
  PUBBLICATO --> BOZZA: sospendi
  PUBBLICATO --> ANNULLATO
  PUBBLICATO --> RINVIATO
  PUBBLICATO --> ARCHIVIATO
  ANNULLATO --> PUBBLICATO
  ANNULLATO --> ARCHIVIATO
  ANNULLATO --> BOZZA
  RINVIATO --> PUBBLICATO
  RINVIATO --> ANNULLATO
  RINVIATO --> ARCHIVIATO
  RINVIATO --> BOZZA
  ARCHIVIATO --> PUBBLICATO
  ARCHIVIATO --> BOZZA
  BOZZA --> [*]: eliminazione (solo bozze)
```

Regole (`src/lib/event-rules.ts`, `src/server/services/events.ts`):
- Un evento nasce in `BOZZA`. Dalla bozza si può solo pubblicare: una bozza non diventa mai annullata o rinviata.
- Il cambio di stato è condizionato allo stato letto (`updateMany`): modifiche concorrenti danno `CONFLICT`.
- `publishedAt` si imposta alla prima uscita dalla bozza e poi non cambia.
- Passando a uno stato pubblico (inclusi ARCHIVIATO), copertina e locandina devono avere alt di almeno 3 caratteri e diritti confermati (`assertMediaPublishable`). Il controllo vale anche in `updateEvent` su eventi già pubblici.
- Si elimina solo una bozza. `statusNote` (motivo di annullamento o rinvio) è mostrato al pubblico.

### 5.2 Visibilità per superficie

Regole centralizzate in `src/server/services/visibility.ts` (`listedEventWhere`, `reachableEventWhere`) e `event-rules.ts`.

| Superficie | Stati | Criterio di data | Note |
| --- | --- | --- | --- |
| Homepage, "prossimi tre" | PUBBLICATO, RINVIATO | prossimi, oggi incluso | gli annullati non compaiono tra gli appuntamenti |
| `/eventi`, `GET /api/events` | PUBBLICATO, ANNULLATO, RINVIATO | prossimi, o intervallo con `from`/`to` | ricerca e categoria |
| `/eventi?periodo=passati` | PUBBLICATO, ARCHIVIATO | ultimo giorno prima di oggi, dal più recente | ricerca, categoria, 12 per pagina (`pagina`); annullati e rinviati esclusi (non sono avvenuti) |
| `/calendario`, `GET /api/events?from&to` | PUBBLICATO, ANNULLATO, RINVIATO | eventi che occupano almeno un giorno | senza data esclusi; un avviso ne conta il numero |
| `/calendario.ics` (feed in abbonamento) | PUBBLICATO, ANNULLATO, RINVIATO | dagli ultimi 90 giorni in poi, massimo 500 | senza data esclusi; `ANNULLATO` → `STATUS:CANCELLED`, `RINVIATO` → `TENTATIVE` |
| `/eventi/[slug]`, `GET /api/events/{slug}` | + ARCHIVIATO | nessuno | bozze: 404 |
| `/eventi/[slug]/calendario.ics` | come il dettaglio | serve una data (non `DATE_TBD`) | il pulsante "Aggiungi al calendario" compare solo per eventi PUBBLICATO non ancora conclusi |
| Sitemap | come a link diretto | | |
| JSON-LD | come il dettaglio | | solo con luogo e data (non `DATE_TBD`); `address` dal campo Indirizzo, se compilato; immagine: copertina, altrimenti locandina; `ANNULLATO` → `EventCancelled`, `RINVIATO` → `EventPostponed` |

**File iCalendar** (`src/lib/ical.ts`, funzioni pure, RFC 5545): orari in UTC, quindi niente `VTIMEZONE`; eventi giornalieri o con orario da definire come date intere, con fine esclusiva; senza orario di fine non si scrive `DTEND` (nessuna durata inventata); UID `<id evento>@<host>`, così un evento aggiornato sostituisce quello già salvato; righe ripiegate a 75 byte senza spezzare le lettere accentate. Risposte con `Cache-Control: public, max-age=300` e `X-Robots-Tag: noindex`.

**Indirizzo** (`Event.address`, facoltativo, migrazione `20261231161205_event_address`): via, numero e comune verificati. Nella pagina dell'evento compare sotto il luogo, con il link "Come arrivare" a Google Maps (`maps/search/?api=1&query=`): solo un link, nessuna mappa incorporata, quindi nessun dato verso terzi finché la persona non lo apre. Va anche nella ricerca e nel feed `.ics`. Il campo "Indicazioni sul luogo" resta per parcheggio, accessibilità e simili.

**Album dell'evento:** la pagina dell'evento elenca gli album pubblicati collegati (`listPublishedAlbums({ eventId })`), così il collegamento esiste nei due sensi.

"Prossimo" = data di fine (o di inizio, senza fine) oggi o successiva, più gli eventi senza data. Il confronto è **per giorno**: un evento di oggi resta in elenco tutto il giorno. La bozza parlava di fine non ancora trascorsa all'ora esatta: nel codice non è così.

### 5.3 Slug

- Unico, formato `[a-z0-9]+(-[a-z0-9]+)*`, da 2 a 80 caratteri. Se manca, si genera dal titolo con `slugify`, con suffisso `-2`, `-3`, … per le collisioni.
- Modificabile solo finché `publishedAt` è vuoto. Dopo la prima pubblicazione è bloccato, anche se l'evento torna in bozza.
- **Nessun redirect dai vecchi slug.** Il modello `EventSlugRedirect` della bozza non esiste: un link vecchio dà 404.

---

## 6. Album, storia, impostazioni, categorie

- **Album:** per pubblicare servono almeno una foto, e tutte devono avere alt di almeno 3 caratteri e diritti confermati. Lo slug segue le regole degli eventi. Eliminare un album elimina anche le foto non usate altrove; togliere una foto la elimina se non è usata altrove.
- **Storia:** `StorySection` di tipo SEZIONE o TAPPA. Una TAPPA richiede `yearLabel`. Nasce in bozza; la pubblicazione controlla l'immagine collegata. `sortOrder` è separato per tipo.
- **Impostazioni** (`SiteSettings`, singleton): `DEFAULT_SETTINGS` contiene solo nome, testi della proposta e Instagram indicato nelle specifiche. Contatti, indirizzo e testi legali restano vuoti finché non sono confermati. `consentVersion` vale `"da-definire"` finché non viene impostata.
- **Newsletter aperta:** `newsletterOpen` è `true` solo se il testo dell'informativa privacy non è vuoto.
- **Categorie:** lo slug resta invariato al rinomina, così i filtri condivisi funzionano. Si elimina solo se non usata.
- **Notizie e comunicati** (`src/server/services/news.ts`): come album e storia, bozza → pubblicata; la copertina deve avere alt e diritti confermati; lo slug si blocca alla prima pubblicazione e `publishedAt` resta quello della prima uscita anche dopo un ritiro. La copertina di una notizia pubblicata è servita al pubblico (`publicMediaWhere`).

### 6.1 Partecipazione: proposte e sondaggi

- **Proposte** (`src/server/services/proposals.ts`): il modulo pubblico è aperto solo con un'informativa privacy pubblicata, come la newsletter. Si salvano titolo, descrizione, nome ed email facoltativi, versione e data del consenso. Non sono mai pubbliche e le legge solo l'Admin (`proposals:manage`), perché possono contenere dati personali. Conservazione: 24 mesi dall'invio, poi cancellazione automatica (cron e apertura dell'elenco admin). Nel registro attività solo i cambi di stato.
- **Sondaggi** (`src/server/services/polls.ts`): bozza → aperto → chiuso, con riapertura. Dopo l'apertura domanda e risposte non cambiano (i voti si riferiscono a quelle); restano modificabili spiegazione e ultimo giorno per votare, che chiude il voto da solo il giorno dopo (ora italiana).
- **Un voto per browser**, senza registrazione e senza dati personali: il cookie tecnico `agape_votante` (casuale, `HttpOnly`, solo su `/partecipa`, un anno) è creato al primo voto; nel database c'è solo `HMAC(pollId:identificativo)` con vincolo unico per sondaggio, quindi i voti di sondaggi diversi non sono collegabili tra loro. Chi cancella i cookie può rivotare: lo frena il limite `poll-vote-ip` (30 al giorno per sondaggio e IP, con chiave hash). Per questo il sondaggio è presentato come indicativo, non come votazione ufficiale.
- **Risultati:** visibili solo a chi ha già votato o a sondaggio chiuso, così i primi risultati non orientano il voto. L'area admin li vede sempre.

---

## 7. Immagini

```mermaid
flowchart LR
  U["Upload (POST /api/admin/media)"] --> O{"Origin = PUBLIC_URL?"}
  O -- no --> E1["403"]
  O -- sì --> A{"content:manage e limite 300/h?"}
  A -- no --> E2["401 / 403 / 429"]
  A -- sì --> S{"sharp: formato, pagine, pixel"}
  S -- non valido --> E3["400"]
  S -- valido --> OR["originals/ (privato, byte originali)"]
  OR --> V["media/UUID/w.webp: 480, 960, 1600 senza metadata"]
  V --> DB[("Media: variants, alt, rightsConfirmed")]
  DB --> P{"publicMediaWhere?"}
  P -- sì --> PUB["GET /media/id/w: public, 600 s"]
  P -- no --> STF["solo staff con sessione: private, no-store"]
```

- **Accettazione:** JPEG, PNG, WebP, AVIF, verificati con sharp. SVG, HEIC, PDF e animate sono rifiutati. Dimensione `UPLOAD_MAX_MB` (predefinito 15, da 1 a 50); massimo 60 milioni di pixel; larghezza minima 16 px. Alt obbligatorio (3–300 caratteri). `rightsConfirmed` è facoltativo al caricamento: senza conferma il file non è mai pubblico.
- **Elaborazione:** orientamento EXIF corretto (`rotate()`); varianti WebP qualità 80, senza ingrandire, a 480, 960 e 1600 px più la larghezza dell'originale se è sotto 1600 (un originale di 800 px dà 480 e 800). Le varianti non hanno metadata. Le larghezze sono in `Media.variants`.
- **Originale:** salvato **byte per byte** in `originals/<uuid>.<ext>`, privato. Può contenere EXIF e coordinate GPS: da decidere (sezione 17).
- **Errori:** chiavi UUID casuali. Se una scrittura fallisce, i file già scritti vengono eliminati e il record non viene creato.
- **Visibilità** (`publicMediaWhere`): pubblico solo se `rightsConfirmed = true` **e** collegato a un evento raggiungibile (copertina o locandina), a un album pubblicato (foto o copertina), a una storia pubblicata, o alle impostazioni (logo o hero). Lo staff con sessione vede tutto, con `private, no-store`.
- **Storage:** `STORAGE_DRIVER=local` (predefinito, `STORAGE_LOCAL_DIR`, una sola istanza) oppure `s3` (`S3_*`, path-style di default). Le chiavi sono validate; per il locale il percorso non può uscire dalla radice. Un file non è mai servito direttamente: passa da `/media` (`docs/API.md`, sezione 8).
- **Anteprima per i social** (`/media/<id>/og`): JPEG 1200×630, il formato letto da WhatsApp, Facebook e Telegram, con dimensioni dichiarate in `og:image:width`/`height` (`socialImage` in `src/server/seo.ts`). Si genera alla prima richiesta dalla variante WebP più grande (mai dall'originale, che ha i metadata) e si salva in `media/<uuid>/og.jpg`, quindi vale anche per le immagini già caricate. Le foto orizzontali riempiono il riquadro centrando il soggetto (`sharp.strategy.attention`); quelle verticali, come le locandine, restano intere su fondo bianco. Stesse regole di visibilità delle altre varianti. Eventi: copertina, altrimenti locandina, altrimenti logo.
- **Eliminazione:** solo se l'immagine non è più usata; rimuove varianti, anteprima social e originale.

---

## 8. Newsletter

```mermaid
sequenceDiagram
  participant V as Visitatore
  participant S as Sito (action o API)
  participant DB as PostgreSQL
  participant M as Posta
  V->>S: email e casella del consenso (informativa apribile nel modulo)
  S->>DB: CONFIRMED con consentVersion, consentAt e source
  S-->>V: risposta neutra, uguale in ogni caso
  Note over S,DB: campagna DRAFT → SENDING, con conferma del numero di destinatari
  S->>DB: una riga PENDING per ogni iscritto confermato
  loop lotti (pagina campagna 10, cron 25)
    S->>DB: claim FOR UPDATE SKIP LOCKED → SENDING
    S->>M: email con List-Unsubscribe e One-Click
    S->>DB: SENT, oppure PENDING (nuovo tentativo) o FAILED
  end
  V->>S: disiscrizione (link firmato o POST one-click)
  S->>DB: UNSUBSCRIBED; la riga resta come soppressione
```

- **Iscrizione con consenso esplicito (single opt-in):** `CONFIRMED` → `UNSUBSCRIBED`. La casella del consenso non è preselezionata e l'informativa privacy e cookie completa si apre nel modulo, prima della casella. Come prova del consenso si registrano `consentVersion`, `consentAt` e `source`. Nessuna email di conferma: le iscrizioni funzionano anche senza servizio email. È una scelta dell'associazione che si discosta dal "double opt-in" della specifica (§ Newsletter); il rischio è che qualcuno iscriva un indirizzo altrui, mitigato dal limite per indirizzo e per connessione e dal link «Disiscriviti dalla newsletter» in fondo a ogni email. Le colonne `confirmToken*` e `lastConfirmationSentAt` restano solo per le vecchie righe `PENDING`.
- **Risposte neutre:** la risposta non rivela se un indirizzo è iscritto. Il superamento del limite per indirizzo è silenzioso.
- **Riiscrizione:** un indirizzo `UNSUBSCRIBED` che si iscrive di nuovo dà un nuovo consenso: torna `CONFIRMED` con nuova data e versione. Finché non si riiscrive, la riga resta come lista di soppressione.
- **Pulizia:** il cron elimina le vecchie richieste `PENDING` (del periodo con conferma via email) senza invii da oltre 30 giorni. Chi si era disiscritto e non aveva confermato una nuova richiesta torna `UNSUBSCRIBED` alla scadenza del link: la revoca resta registrata.
- **Errori di invio dell'email con il link di revoca:** registrati nel log, risposta al visitatore sempre neutra. Due iscrizioni simultanee per lo stesso indirizzo non producono errori (vincolo di unicità gestito).
- **Disiscrizione:** token HMAC `<subscriberId>.<firma>` con `NEWSLETTER_TOKEN_SECRET`. Non scade, è idempotente, non richiede dati in database. Cambiare il segreto invalida i link. Le campagne inviano `List-Unsubscribe` e `List-Unsubscribe-Post` (RFC 8058).
- **Campagne:** modificabili ed eliminabili solo se `DRAFT`. La prova (`sendTestAction`) va **solo** a chi la chiede, con prefisso `[PROVA]`. Se oggetto o testo cambiano dopo la prova, `testSentAt` si azzera e serve una nuova prova.
- **Avvio** (`startCampaignSend`, solo ADMIN): richiede `NEWSLETTER_SENDING_ENABLED=true`, una prova dopo l'ultima modifica, in produzione un'email configurata davvero (`mailConfigurationProblem`: SMTP, mittente reale, nessuna deviazione), la spunta di conferma e il numero di destinatari visto a schermo, che se cambiato rifiuta l'invio. `DRAFT` → `SENDING` è condizionato, quindi un doppio clic non duplica nulla. Le righe `NewsletterDelivery` si creano con `ON CONFLICT DO NOTHING`.
- **Lotti:** la pagina campagna chiama `processBatchAction` in ciclo (10 alla volta, pausa di 3 secondi quando non c'è nulla da fare; errori di rete ritentati, poi pulsante «Riprendi l'invio»). Il cron (`/api/cron/newsletter`, 25 alla volta) è facoltativo. Il claim evita invii paralleli sulla stessa consegna. SMTP con timeout (connessione 10 s, socket 20 s).
- **Consegne:** `PENDING` → `SENDING` (claim, `attempts + 1`) → `SENT`. La prenotazione si rinnova subito prima di ogni messaggio. Errore di invio: `PENDING` se `attempts < 3`, altrimenti `FAILED`, con il motivo in `lastError` e nel log. Un errore su una consegna non ferma il lotto. Iscritto non più `CONFIRMED` al momento dell'invio: `SKIPPED`. Claim fermo da oltre 10 minuti: torna `PENDING` (o `FAILED` dopo 3 tentativi). Senza consegne `PENDING` o `SENDING`, la campagna diventa `SENT`.
- **Gate:** `NEWSLETTER_SENDING_ENABLED` (predefinito `false`) è controllato dal servizio, quindi vale anche per cron e azioni.
- **Email:** `MAIL_DRIVER=log` scrive un JSON per messaggio in `MAIL_LOG_DIR` (con gli indirizzi: solo sviluppo); `smtp` usa nodemailer. Il corpo delle campagne è Markdown convertito con allowlist (`rehype-sanitize`).
- **`MAIL_REDIRECT_ALL_TO`:** devia **tutte** le email (conferme, reset, campagne) a un indirizzo, con l'originale nell'oggetto. È per lo staging: in produzione `sendMail` rifiuta di inviare se è impostato, se `MAIL_DRIVER` non è `smtp` o se `MAIL_FROM` è ancora il segnaposto `example.invalid`.
- **Limite noto:** un messaggio accettato dal server SMTP non torna mai `PENDING`. Resta un caso di doppio invio: il processo cade tra l'invio e il salvataggio dello stato `SENT` (evento registrato nel log). Il provider non ha chiavi di idempotenza.

---

## 9. Ruoli e permessi (RBAC)

Matrice unica in `src/lib/permissions.ts`, usata dai controlli server (`src/server/authz.ts`) e dall'interfaccia per comodità.

| Permesso | ADMIN | EDITOR | Applicato in |
| --- | --- | --- | --- |
| `content:manage`: eventi, album, storia, notizie, sondaggi, immagini, categorie | sì | sì | azioni, route upload, servizi |
| `proposals:manage`: proposte dei cittadini | sì | no | `proposals.ts`, pagine `/admin/proposte` |
| `newsletter:draft`: bozze, prova, conteggi | sì | sì | azioni, `subscriberStats` |
| `newsletter:send`: invio agli iscritti | sì | no | `startSendAction`, `processBatchAction` |
| `newsletter:subscribers`: elenco ed esportazione | sì | no | `adminListSubscribers`, export CSV |
| `settings:manage`: impostazioni e testi legali | sì | no | azioni impostazioni |
| `users:manage`: utenti e ruoli | sì | no | azioni utenti, `users.ts` |
| `audit:read`: registro attività | sì | no | `listAuditLog` |

- Ogni pagina, azione e route riservata verifica il permesso sul server; il menu nasconde solo per comodità.
- Gli utenti sono gestiti solo da ADMIN. Nessuno disattiva sé stesso. Deve restare almeno un ADMIN attivo: le modifiche concorrenti sono serializzate con `FOR UPDATE`.
- Cambio di ruolo o disattivazione revocano le sessioni. Il ruolo è letto dal database a ogni richiesta (cache dei cookie di sessione disattivata).
- L'invito crea un account con password casuale e invia il link per impostarne una. Non esiste registrazione pubblica.

---

## 10. Autenticazione (Better Auth)

Configurazione in `src/server/auth.ts`, istanza unica per processo.

- Email e password; `disableSignUp: true`; password da 12 a 128 caratteri; hash scrypt (predefinito di Better Auth, verificato).
- Sessioni nel database, 3 giorni, rinnovo ogni 12 ore. Cookie `agape.session_token` (`__Secure-` in HTTPS), `HttpOnly`, `SameSite=Lax`.
- Un account `DISABLED` non apre sessioni (hook `session.create.before`).
- Reset e invito usano lo stesso link, valido 12 ore; il reset revoca le sessioni.
- Login con messaggio unico per credenziali errate e account non attivo.
- `loginAction` applica limiti propri per IP, per coppia email+IP e un tetto per email. Le rotte HTTP di Better Auth sono chiuse (404) tranne il link di reimpostazione: accesso e recupero passano solo dalle Server Action (`docs/API.md` sezione 4).
- La richiesta di recupero password invia l'email dopo la risposta (`after()`): il tempo di risposta non rivela se l'account esiste. Gli account disattivati non ricevono link.
- Cron: elimina sessioni e token scaduti e i contatori anti-abuso vecchi (`src/server/maintenance.ts`).
- Plugin `nextCookies()` come ultimo elemento, per impostare i cookie dalle Server Action.
- **Verifica in due passaggi:** plugin `twoFactor` (TOTP, 6 cifre ogni 30 secondi, 10 codici di recupero monouso), facoltativa. Con la verifica attiva `signInEmail` non crea la sessione ma una richiesta di 10 minuti (cookie firmato); `/admin/login/verifica` la completa. Limiti: 5 codici errati per accesso, 10 di fila sospendono l'account 15 minuti, più un limite per IP. Attivazione, nuovi codici e disattivazione richiedono la password (`src/actions/admin/two-factor.ts`). Nessuna opzione «dispositivo attendibile».
- **Sessione sostituita dentro una server action** (cambio password, attivazione della verifica): `getCurrentActor` legge i cookie da `cookies()`, non da `headers()`, che conserva quelli della richiesta originale; altrimenti la pagina ridisegnata rimanderebbe al login.

---

## 11. Sicurezza

**CSP con nonce** (`src/proxy.ts`), un nonce per ogni risposta HTML:
- `default-src 'self'`; `script-src 'self' 'nonce-…' 'strict-dynamic'` (in sviluppo anche `'unsafe-eval'`);
- `style-src 'self' 'unsafe-inline'`: necessario per gli attributi `style` di React. Il nonce non va in `style-src`, o i browser ignorano `'unsafe-inline'`;
- `img-src 'self' data: blob:`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`; `upgrade-insecure-requests` se `PUBLIC_URL` è HTTPS.
- Il matcher esclude `api`, `_next/static`, `_next/image`, `media/`, `brand/`, icone, robots e sitemap.

**Conseguenza:** un nonce per richiesta impedisce il prerendering. Quindi Cache Components e PPR sono disattivati (`next.config.ts`), il layout radice, `robots.ts` e `sitemap.ts` hanno `force-dynamic`, e ogni pagina è renderizzata a ogni richiesta.

**Header** (`next.config.ts`): su tutte le pagine `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy` (camera, microfono, geolocalizzazione, pagamenti e USB disattivati), `Cross-Origin-Opener-Policy: same-origin`, `Strict-Transport-Security` (un anno; il browser lo ignora in HTTP). `/api/*`: `default-src 'none'`. `/admin/*`: `X-Robots-Tag: noindex, nofollow`. `robots.ts` blocca tutto fuori da produzione.

**CSRF:** Server Action (verifica origine di Next); route POST (`isSameOrigin`, `src/server/security.ts`); Better Auth (controllo origine contro `trustedOrigins`, verificato).

**Iniezione e XSS:** Prisma con parametri; `$queryRaw` solo come template; `escapeLike` per la ricerca. Markdown delle pagine con `skipHtml` e allowlist; Markdown delle email con `rehype-sanitize`. CSV con celle `=`, `+`, `-`, `@` neutralizzate.

**Segreti:** `src/server/env.ts` valida con Zod. `BETTER_AUTH_SECRET` e `NEWSLETTER_TOKEN_SECRET` almeno 32 caratteri; `CRON_SECRET` almeno 16. `npm run setup` genera i segreti in `.env`, ignorato da git.

**Dati personali:** le chiavi del rate limit sono hash; `AuditLog.metadata` è minimo; i log degli errori citano gli id, non gli indirizzi email.

**IP dei visitatori** (`clientIp`): l'elemento di `X-Forwarded-For` a `TRUSTED_PROXY_HOPS` posizioni dalla fine, oppure `CLIENT_IP_HEADER`. Il primo valore, scelto dal visitatore, non è mai usato. In produzione serve un reverse proxy che aggiunga l'IP reale (`docs/OPERAZIONI.md`).

**Errori:** gli errori attesi di Prisma (unicità, collegamenti, righe sparite) e di Zod diventano messaggi leggibili (`toServiceError`); gli altri restano generici per l'utente e completi nel log.

---

## 12. Registro attività (audit)

`writeAudit(db, actor, action, entityType, entityId, metadata?)` (`src/server/audit.ts`). Nella maggior parte dei servizi è nella stessa transazione della modifica. Alcune operazioni lo scrivono dopo, senza transazione (per esempio `setAlbumCover` e la bozza di campagna): lì una modifica riuscita può restare senza traccia se la scrittura del registro fallisce.

Azioni: `event.create|update|status|delete`; `album.create|update|photos.add|photos.remove|cover|publish|unpublish|delete`; `story.create|update|publish|unpublish|delete`; `media.upload|update|delete`; `category.create|rename|delete`; `settings.update|legal`; `user.invite|role|disable|enable|reset-link`; `campaign.create|update|delete|test|send.start`; `newsletter.export`; `news.create|update|publish|unpublish|delete`; `poll.create|update|open|close|delete`; `proposal.review|delete`.

Non registrati: iscrizioni e disiscrizioni pubbliche, proposte inviate e voti, accessi e uscite. Il registro è leggibile solo da ADMIN in `/admin/registro` (50 per pagina). `actorId` diventa `NULL` alla cancellazione dell'utente.

---

## 13. Caching e rendering

- Pagine, sitemap e robots sono dinamici (sezione 11). Il codice non usa `"use cache"`.
- Le Server Action di contenuti e impostazioni chiamano `revalidatePath("/", "layout")`; quelle di utenti `revalidatePath("/admin/utenti")`; quelle della newsletter nulla. Con pagine dinamiche è superfluo ma innocuo.
- API pubbliche: `max-age=60`, quindi una modifica arriva alle cache intermedie entro un minuto. Un'immagine ritirata può restare in cache per dieci minuti, e fino a circa 70 se il browser usa la copia scaduta mentre la ricontrolla (`/media`: `max-age=600, stale-while-revalidate=3600`). Se serve un ritiro più rapido, ridurre o togliere `stale-while-revalidate`.
- File calendario (`.ics`): `max-age=300`.

---

## 14. Configurazione, migrazioni, seed

Riferimento: `.env.example`.

| Gruppo | Variabili | Note |
| --- | --- | --- |
| Ambiente | `APP_ENV` (`development`, `staging`, `production`, `test`), `PUBLIC_URL` | `noindex` fuori da produzione |
| Database | `DATABASE_URL`, `TEST_DATABASE_URL` | il test rifiuta un database il cui nome non contiene "test" |
| Segreti | `BETTER_AUTH_SECRET`, `NEWSLETTER_TOKEN_SECRET`, `CRON_SECRET` | non cambiare `NEWSLETTER_TOKEN_SECRET` dopo l'invio dei link |
| Storage | `STORAGE_DRIVER`, `STORAGE_LOCAL_DIR`, `S3_*`, `UPLOAD_MAX_MB` | |
| Email | `MAIL_DRIVER`, `MAIL_FROM`, `MAIL_REPLY_TO`, `SMTP_*`, `MAIL_LOG_DIR`, `MAIL_REDIRECT_ALL_TO` | sezione 8 |
| Newsletter, auth | `NEWSLETTER_SENDING_ENABLED` (predefinito `false`), `AUTH_RATE_LIMIT_ENABLED` (predefinito `true`) | |

Comandi: `npm run setup`, `npm run services:up`, `npm run db:migrate` (sviluppo), `npm run db:deploy` (produzione), `npm run db:seed`, `npm run admin:create -- --name … --email …`.

I vincoli aggiunti a mano (sezione 3) sono nella migrazione iniziale: una modifica futura a quelle colonne deve mantenerli. Il seed rifiuta fuori da `development`, `staging` e `test`; crea dati dimostrativi con immagini generate e nessun contatto o data storica reale.

---

## 15. Test

| Livello | Dove | Copertura | Note |
| --- | --- | --- | --- |
| Unit | `tests/unit/` (6 file, 130 test) | date, regole evento, permessi, testo, validazione, iCalendar | senza database |
| Integration | `tests/integration/` (10 file, 180 test) | servizi su database reale: eventi (anche passati, indirizzo, feed `.ics`), album, media (anche anteprime social), newsletter, campagne, utenti, RBAC, admin, sicurezza | `setup.ts` svuota le tabelle; `fileParallelism: false` |
| E2E | `tests/e2e/` (8 spec, 63 test), `playwright.config.ts` | accessibilità axe (WCAG 2.2 AA), login admin, pubblicazione evento, upload, navigazione e menu mobile, newsletter, fuso orario | `server.mjs` prepara il database `agape_e2e`, compila e avvia su `:3100` con `MAIL_DRIVER=log`. Su questo PC il Chromium di Playwright non è installato: usare `E2E_BROWSER_CHANNEL=chrome` (Chrome di sistema) |

Comandi: `npm test`, `npm run test:unit`, `npm run test:integration`, `npm run test:e2e`, `npm run lint`, `npm run typecheck`, `npm run build`.

Ultima esecuzione completa (31 dicembre 2026): typecheck e lint senza errori; vitest 16 file, **310 test superati** (unit 6 file e 130 test, integration 10 file e 180 test); build di produzione riuscita; end-to-end **62 su 62** con `E2E_SKIP_BUILD=1 E2E_BROWSER_CHANNEL=chrome`. La suite end-to-end era passata 62 su 62 anche il 28 dicembre, in due esecuzioni consecutive.

---

## 16. Decisioni e alternative scartate

- **Better Auth** invece di una soluzione propria o di Auth.js: hash e sessioni già a posto.
- **Prisma 7 con adattatore `pg`**: schema leggibile, migrazioni versionate; i vincoli non gestiti da Prisma sono nella migrazione.
- **Date locali** (`DATE` + `HH:MM`) invece di `timestamptz`: nessuno spostamento di giorno o ora. Scartato: salvare tutto in UTC e convertire in lettura, perché la redazione ragiona in ora locale.
- **Niente redirect degli slug:** scartato `EventSlugRedirect`. Lo slug si blocca alla prima pubblicazione.
- **Server Action per le scritture admin**; route handler per upload (le Server Action hanno un limite di 1 MB), export, cron, API pubbliche e file. Le rotte REST della specifica non sono state implementate.
- **Rendering dinamico** invece del prerendering, perché la CSP con nonce lo impone. Scartato un nonce fisso o un hash, più deboli.
- **Rate limit in PostgreSQL**, una tabella, invece di Redis: basta per la scala del sito e condiviso tra più istanze.
- **Storage e email senza provider imposti**: locale o S3; `log` o SMTP.
- **Consenso esplicito senza email di conferma**, su richiesta dell'associazione: le iscrizioni funzionano anche senza servizio email. Scartato il doppio opt-in della specifica.
- **Token di disiscrizione HMAC senza scadenza:** la disiscrizione resta sempre possibile e non serve salvare nulla.
- **Markdown senza HTML grezzo**, con due renderer (pagine ed email). Scartati l'HTML libero e le librerie `marked` e `sanitize-html` della bozza.
- **Cache dei cookie di sessione disattivata:** un cambio di ruolo vale subito, con una lettura in più per richiesta.
- **Nessun account pubblico:** come da specifica. La newsletter è separata e facoltativa.
- **Utenti disattivati, non cancellati:** il registro resta leggibile.

---

## 17. Limiti noti e punti aperti

- La verifica in due passaggi non è obbligatoria per gli ADMIN (sezione 10). Un codice TOTP già usato resta valido fino alla sua scadenza (circa un minuto): Better Auth non ne impedisce il riuso, ma serve comunque la password.
- Originali con EXIF e GPS ancora presenti nell'area privata (sezione 7): decidere se rimuoverli prima di salvare l'originale.
- Diritti revocati dopo la pubblicazione: l'immagine sparisce dalle viste pubbliche, i contenuti restano pubblicati senza immagine.
- Invio newsletter: possibile doppio invio solo se il processo cade tra invio e salvataggio (sezione 8).
- Storage locale: una sola istanza. Backup e ripristino: `docs/OPERAZIONI.md`.
- `MAIL_FROM` e `consentVersion` hanno valori segnaposto da sostituire prima dell'apertura.
- Il contenuto dell'informativa (titolare, finalità, conservazione, base giuridica, provider) va approvato dall'associazione. Questo documento non è un parere legale.
