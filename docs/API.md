# API e contratti HTTP

**Ultimo controllo sul codice:** 2026-12-28
**Fonti:** `src/app/api/**`, `src/app/media/[id]/[variant]/route.ts`, `src/server/api-views.ts` (forma delle risposte), `src/server/http.ts` (errori e JSON), `src/server/rate-limit.ts`, `src/lib/validation.ts` (schemi Zod), `src/lib/permissions.ts` (RBAC), `src/actions/**`.

Descrive il comportamento del codice. Ciò che non è stato verificato in esecuzione è indicato. Architettura e flussi: `docs/ARCHITETTURA.md`.

---

## 1. Panoramica

| Area | Endpoint | Accesso | Note |
| --- | --- | --- | --- |
| Lettura pubblica | `GET /api/site`, `/api/events`, `/api/events/{slug}`, `/api/albums`, `/api/albums/{slug}`, `/api/story` | chiunque | mai bozze |
| Newsletter pubblica | `POST /api/newsletter/subscribe`, `POST` e `GET /api/newsletter/unsubscribe` | chiunque, con controlli | consenso esplicito, risposte neutre |
| Auth | `GET` e `POST /api/auth/[...all]` | vedi sezione 4 | la UI usa via HTTP solo il link di reimpostazione |
| Upload immagini | `POST /api/admin/media` (multipart) | ADMIN, EDITOR (`content:manage`) | |
| Esportazione iscritti | `POST /api/admin/newsletter/export` (CSV) | solo ADMIN | |
| Invio a lotti | `GET` e `POST /api/cron/newsletter` | Bearer `CRON_SECRET` | facoltativo |
| File | `GET /media/{id}/{variant}` | pubblico se autorizzato; staff con sessione | sezione 8 |
| Calendario (iCalendar) | `GET /eventi/{slug}/calendario.ics`, `GET /calendario.ics` | chiunque | sezione 2.8 |
| Stato del servizio | `GET /api/health` | chiunque | sezione 2.9 |

Le scritture amministrative (eventi, album, storia, notizie, sondaggi, proposte, impostazioni, utenti) e quelle pubbliche di partecipazione (proposte, voti) **non** sono REST: sono Server Action (sezione 9). Le rotte `/api/admin/events|albums|story|settings` della specifica non sono implementate.

### 1.1 Convenzioni

- **Base URL:** `PUBLIC_URL` senza barra finale. Negli esempi: `$PUBLIC_URL`.
- **Formato:** JSON UTF-8. Successi in `data` (API pubbliche, upload) o a livello radice (`{"ok":true}`). Errori: `{"error":"…"}`, con `"fields":{…}` per gli errori di validazione.
- **Limite del corpo JSON:** 16 KB. Oltre, o con JSON non valido: `400`.
- **CSRF:** le POST dei route handler richiedono che `Origin` (o `Referer`) coincida con `PUBLIC_URL`, altrimenti `403 "Origine della richiesta non consentita."`. Fanno eccezione la disiscrizione one-click (token firmato) e il cron (Bearer).

Mappatura degli errori di dominio (`src/server/http.ts`):

| Codice / situazione | HTTP | Note |
| --- | --- | --- |
| `INVALID` | 400 | dati non validi, file non immagine, JSON non valido |
| sessione assente | 401 | `{"error":"Accesso richiesto."}` |
| permesso mancante, origine errata | 403 | |
| `NOT_FOUND` | 404 | |
| `CONFLICT`, `FORBIDDEN_STATE` | 409 | slug già in uso; operazione non ammessa nello stato |
| `RATE_LIMITED` (newsletter) | 429 | con `Retry-After: 3600` |
| limite di upload | 429 | con `Retry-After` (secondi) |
| `NOT_AVAILABLE` | 503 | newsletter chiusa, invio disattivato |
| errore imprevisto | 500 | `{"error":"Errore interno. Riprova più tardi."}`; dettaglio solo nel log |

**Caching:** le risposte pubbliche di successo hanno `Cache-Control: public, max-age=60, stale-while-revalidate=300`. Errori, API admin ed esportazione CSV hanno `no-store`. Il codice non usa `"use cache"` né `generateStaticParams`; che i GET route handler restino dinamici in build va confermato con `next build` (sezione 11).

---

## 2. API pubblica di lettura

Visibilità (`src/server/services/visibility.ts`, `src/lib/event-rules.ts`): gli eventi in elenco sono `PUBBLICATO`, `ANNULLATO`, `RINVIATO`; a link diretto si aggiunge `ARCHIVIATO`; album e storia sono solo `PUBBLICATO`; le `BOZZA` non compaiono mai (`404` a link diretto).

### 2.1 `GET /api/site`

```bash
curl -s "$PUBLIC_URL/api/site"
```

`data`: `name`, `tagline`, `hero` (`title`, `text`, `image`), `social` (`instagram`, `facebook`, `youtube`), `contacts` (`email`, `phone`, `address`), `newsletterOpen`. Contatti e social sono `null` finché l'associazione non li inserisce. `newsletterOpen` è `true` solo se l'informativa privacy non è vuota.

### 2.2 `GET /api/events`

| Parametro | Effetto |
| --- | --- |
| `q` | ricerca nel testo normalizzato (minuscolo, senza accenti), massimo 100 caratteri |
| `categoria` (o `category`) | slug `[a-z0-9-]{1,80}`; se non valido viene ignorato |
| `from`, `to` | `AAAA-MM-GG`; devono esserci entrambi, con `from ≤ to` e al massimo 400 giorni di intervallo |

- **Senza `from`/`to`:** prossimi eventi, ordine per data crescente, massimo 200. Un evento è in elenco fino alla fine del suo ultimo giorno (calendario di Europe/Rome); sono inclusi gli eventi con data da definire, in coda.
- **Con `from` e `to`:** eventi che occupano almeno un giorno dell'intervallo, massimo 500. Gli eventi senza data non compaiono.
- Errori `400`: `Indica from e to nel formato AAAA-MM-GG, con from non successivo a to.`; `L'intervallo massimo è di 400 giorni.`

```bash
curl -s "$PUBLIC_URL/api/events?categoria=tradizioni&from=2027-01-01&to=2027-01-31"
```

Ogni elemento di `data` (`eventJson` in `src/server/api-views.ts`; valori illustrativi):

```json
{
  "slug": "esempio-evento",
  "url": "https://sito.esempio.it/eventi/esempio-evento",
  "title": "Titolo", "summary": "Sommario", "description": "Markdown grezzo, non HTML",
  "status": "PUBBLICATO", "statusLabel": "Pubblicato", "statusNote": null,
  "category": { "slug": "tradizioni", "name": "Tradizioni" },
  "schedule": {
    "scheduleKind": "TIMED", "startDate": "2027-01-06", "startTime": "19:30",
    "endDate": null, "endTime": null, "dateLabel": "Mercoledì 6 gennaio 2027", "timeLabel": "Ore 19:30"
  },
  "location": "Luogo", "locationDetails": null, "address": null,
  "cover": null, "poster": null, "updatedAt": "2026-12-28T10:00:00.000Z"
}
```

- `address`: indirizzo verificato (via, numero, comune) oppure `null`; `locationDetails` resta per indicazioni libere (parcheggio, accessibilità).

- `status` è `PUBBLICATO`, `ANNULLATO` o `RINVIATO` in elenco; nel dettaglio può essere anche `ARCHIVIATO`. `statusNote` spiega annullamenti e rinvii.
- `scheduleKind`: `TIMED`, `ALL_DAY`, `TIME_TBD`, `DATE_TBD` (con `DATE_TBD`, `startDate` è `null`).
- `description` è Markdown: il consumatore deve renderizzarlo in modo sicuro.

### 2.3 `GET /api/events/{slug}`

`200` con lo stesso oggetto, dentro `data`. `404` `{"error":"Evento non trovato."}` per slug inesistente o bozza. **Non esistono redirect dai vecchi slug**: lo slug è bloccato dopo la prima pubblicazione.

### 2.4 `GET /api/albums`

| Parametro | Effetto |
| --- | --- |
| `categoria` | slug di categoria; se non valido viene ignorato |
| `anno` | intero tra 1900 e 2100; fuori intervallo viene ignorato |

Ordinamento: data dell'evento decrescente (senza data in fondo), poi data di pubblicazione decrescente. Massimo 200, senza paginazione. Forma "card": `slug`, `url`, `title`, `description`, `category` (`name`, `slug`), `eventDate`, `photoCount`, `cover` (oggetto immagine, sezione 2.7).

### 2.5 `GET /api/albums/{slug}`

Forma "card" più `event` (`{slug, title, url}` oppure `null`; `null` se l'evento è in bozza) e `photos`: array di `{caption, image}` in ordine di posizione. Nel dettaglio pubblico compaiono solo foto con diritti confermati. `404` `{"error":"Album non trovato."}` se non esiste o non è pubblicato.

### 2.6 `GET /api/story`

`data`: `sections` (tipo `SEZIONE`) e `milestones` (tipo `TAPPA`), ciascuno con `kind`, `title`, `body` (Markdown), `yearLabel`, `image`. Ordinate per `sortOrder`, poi per data di creazione. Solo voci `PUBBLICATO`.

### 2.8 Calendario: `GET /eventi/{slug}/calendario.ics` e `GET /calendario.ics`

File iCalendar (RFC 5545), generati da `src/lib/ical.ts`. Fuori da `/api/` perché sono link per le persone: il primo è il pulsante "Aggiungi al calendario", il secondo è il feed da aggiungere all'app calendario (sulla pagina `/calendario` c'è un link `webcal://`).

| Endpoint | Contenuto | `Content-Disposition` | Errori |
| --- | --- | --- | --- |
| `/eventi/{slug}/calendario.ics` | un evento raggiungibile (anche archiviato) con data | `attachment; filename="<slug>.ics"` | `404` (`text/plain`) per bozze, slug inesistenti ed eventi con data da definire |
| `/calendario.ics` | eventi in elenco (PUBBLICATO, ANNULLATO, RINVIATO) con data, dagli ultimi 90 giorni in poi, massimo 500 | `inline; filename="eventi.ics"` | `500` (`text/plain`) solo per errori imprevisti |

- Intestazioni: `Content-Type: text/calendar; charset=utf-8`, `Cache-Control: public, max-age=300`, `X-Robots-Tag: noindex`.
- Ogni evento: `UID` `<id>@<host>` (stabile, così l'app aggiorna lo stesso appuntamento), `SUMMARY`, `DESCRIPTION` con sommario, nota sullo stato e link alla pagina, `LOCATION` (luogo e indirizzo), `URL`, `STATUS` (`CONFIRMED`, `CANCELLED` per gli annullati, `TENTATIVE` per i rinviati; il titolo inizia con "Annullato:" o "Rinviato:").
- Orari in UTC; eventi giornalieri o con orario da definire come date intere (`VALUE=DATE`, fine esclusiva). Senza orario di fine non c'è `DTEND`.
- Il feed dichiara `X-WR-CALNAME` e un aggiornamento ogni 6 ore (`REFRESH-INTERVAL`, `X-PUBLISHED-TTL`).

```bash
curl -s "$PUBLIC_URL/calendario.ics" | head -20
```

### 2.7 Oggetto immagine

Usato da copertine, locandine, galleria, logo e hero. `src` punta alla variante più grande; `srcset` elenca le varianti.

```json
{
  "alt": "Testo alternativo", "caption": null, "credit": "Autore o null",
  "width": 1600, "height": 1067,
  "src": "https://sito.esempio.it/media/<uuid>/1600",
  "srcset": [{ "width": 480, "src": "https://sito.esempio.it/media/<uuid>/480" }]
}
```

### 2.9 `GET /api/health`

Stato del servizio, per l'hosting e per il controllo dopo un deploy. Sempre `no-store`.

| Risposta | Significato |
| --- | --- |
| `200 {"status":"ok","warnings":[]}` | configurazione valida e database con le tabelle |
| `200` con `warnings` | operativo, ma ad esempio nessun amministratore attivo |
| `503 {"status":"error","problems":["…"]}` | variabili mancanti o non valide (solo i **nomi**, mai i valori), database non raggiungibile o migrazioni non applicate |

---

## 3. Newsletter pubblica

Flusso e motivazioni: `docs/ARCHITETTURA.md`, sezione 8.

### 3.1 `POST /api/newsletter/subscribe`

Corpo JSON, schema `newsletterSubscribeSchema`:

| Campo | Obbligatorio | Regole |
| --- | --- | --- |
| `email` | sì | normalizzata in minuscolo, senza spazi, massimo 254 |
| `consent` | sì | deve essere `true` |
| `website` | no | campo esca per i bot: deve essere vuoto o assente |

Il client non può scegliere `source`: l'API lo imposta a `"api"`.

| HTTP | Significato |
| --- | --- |
| 200 | `{"ok":true,"message":"Iscrizione registrata."}`: l'indirizzo è iscritto subito (`CONFIRMED`), senza email di conferma. Identica se l'indirizzo è già iscritto o se il limite per indirizzo è superato (silenzioso) |
| 400 | dati non validi (`fields`), JSON non valido |
| 403 | origine non consentita |
| 429 | più di 10 richieste all'ora dalla stessa connessione |
| 503 | newsletter chiusa: l'informativa privacy non è ancora pubblicata |

```bash
curl -s -X POST "$PUBLIC_URL/api/newsletter/subscribe" \
  -H "Content-Type: application/json" -H "Origin: $PUBLIC_URL" \
  -d '{"email":"nome@esempio.it","consent":true}'
```

### 3.2 Disiscrizione: `POST` e `GET /api/newsletter/unsubscribe`

Conforme a RFC 8058. Ogni campagna invia:

```
List-Unsubscribe: <https://…/api/newsletter/unsubscribe?token=…>
List-Unsubscribe-Post: List-Unsubscribe=One-Click
```

- **`POST …?token=…`** (client di posta): `200` `{"ok":true}`, idempotente; `400` `{"error":"Link di disiscrizione non valido."}`. Nessun controllo `Origin`: il token firmato è l'autorizzazione.
- **`GET …?token=…`** (browser): non modifica nulla; `303` verso `/newsletter/disiscrizione?token=…`, dove un pulsante conferma.

Il token è `<subscriberId>.<HMAC-SHA256 base64url>` con `NEWSLETTER_TOKEN_SECRET`. Non scade. Cambiare il segreto invalida i link già inviati.

```bash
curl -s -X POST "$PUBLIC_URL/api/newsletter/unsubscribe?token=<token>"
```

---

## 4. Better Auth (`/api/auth/[...all]`)

Il catch-all (`src/app/api/auth/[...all]/route.ts`) espone via HTTP **solo** il link delle email di invito e recupero password e risponde `404` a tutto il resto (ogni `POST` compreso). Configurazione in `src/server/auth.ts`: `basePath /api/auth`, registrazione disattivata (`disableSignUp`), password da 12 a 128 caratteri, sessioni di 3 giorni rinnovate ogni 12 ore. Gli account disattivati non ricevono link di reimpostazione.

**Unico endpoint HTTP:** il link dell'email di reimpostazione password, `GET /api/auth/reset-password/{token}?callbackURL=…`. Better Auth verifica il token e risponde `302`:
- token valido: `callbackURL?token=…` (cioè `/admin/reimposta-password?token=…`);
- token scaduto o inesistente: `callbackURL?error=INVALID_TOKEN`.

Il token dura 12 ore; `callbackURL` deve superare il controllo di origine di Better Auth.

```bash
curl -i "$PUBLIC_URL/api/auth/reset-password/<token>?callbackURL=$PUBLIC_URL/admin/reimposta-password"
```

**Accesso, uscita, recupero e cambio password** passano solo dalle Server Action (`src/actions/admin/auth.ts`), che chiamano `getAuth().api.*` nello stesso processo e applicano i limiti della sezione 10. Le rotte HTTP predefinite di Better Auth (`/sign-in/email`, `/get-session`, `/request-password-reset`…) rispondono `404`: non esiste un secondo ingresso che aggiri quei limiti. La richiesta di recupero password invia l'email dopo la risposta (`after()`), così il tempo di risposta non rivela se l'account esiste.

**Cookie di sessione:** `agape.session_token` (con `__Secure-` in HTTPS), `HttpOnly`, `SameSite=Lax`, `Secure` in HTTPS. Un account `DISABLED` non apre sessioni; disattivazione e cambio ruolo le revocano.

---

## 5. Upload immagini

### 5.1 `POST /api/admin/media`

Richiesta `multipart/form-data`, usata da `MediaUploader.tsx` (un file alla volta).

Controlli, nell'ordine (`src/app/api/admin/media/route.ts`):
1. origine uguale a `PUBLIC_URL` (`403`);
2. sessione (`401`);
3. permesso `content:manage` (`403` per un utente senza permesso);
4. limite di 300 upload all'ora per utente (`429`, `Retry-After`);
5. `Content-Length` presente (`411`) e non oltre `UPLOAD_MAX_MB` + 64 KB (`413`);
6. file non oltre `UPLOAD_MAX_MB` (predefinito 15, intervallo 1–50) (`413`);
7. con `albumId`: l'album deve esistere, verificato **prima** di salvare il file (`404`).

Se l'aggiunta all'album fallisce dopo il salvataggio (album eliminato nel frattempo), la risposta resta `201` con `"warning"`: l'immagine è nella libreria e va aggiunta a mano.

| Campo | Obbligatorio | Regole (`mediaMetaSchema`) |
| --- | --- | --- |
| `file` | sì | JPEG, PNG, WebP o AVIF, verificato con sharp (non dall'estensione) |
| `alt` | sì | da 3 a 300 caratteri |
| `caption` | no | massimo 500 |
| `rightsNote` | no | autore o crediti, massimo 300 |
| `rightsConfirmed` | no | `true` o `on`. Senza conferma l'immagine è caricata ma non è mai pubblica |
| `albumId` | no | se presente, la foto viene aggiunta in coda all'album |

Rifiutati con `400`: SVG, HEIC, PDF, immagini animate, larghezza sotto 16 px, oltre 60 milioni di pixel, file vuoto.

Risposta `201`: `{"data":{"id":"<uuid>","alt":"…","width":1600,"height":1067}}`.

Altri errori: `400` `{"error":"Nessun file ricevuto."}`; `404` `{"error":"Album non trovato."}` se `albumId` non esiste (vedi sezione 11: il file resta salvato).

```bash
curl -s -X POST "$PUBLIC_URL/api/admin/media" \
  -H "Origin: $PUBLIC_URL" \
  -H "Cookie: agape.session_token=<copiato dal browser>" \
  --form-string "alt=Bambini durante la festa di quartiere" \
  --form-string "rightsConfirmed=true" \
  -F "file=@./foto.jpg"
```

Il cookie di sessione è una credenziale: non va incollato in chat, log o repository.

---

## 6. Esportazione iscritti

### 6.1 `POST /api/admin/newsletter/export`

CSV degli iscritti **confermati** (`src/app/api/admin/newsletter/export/route.ts`). Richiede `newsletter:subscribers` (solo ADMIN): l'EDITOR riceve `403`, nessuna sessione `401`. Il pulsante è un form `POST` in `/admin/iscritti`.

- `Content-Type: text/csv; charset=utf-8`, con BOM UTF-8 per Excel.
- `Content-Disposition: attachment; filename="iscritti-newsletter-AAAA-MM-GG.csv"` (data di Roma); `Cache-Control: no-store`.
- Colonne: `email`, `versione_informativa`, `consenso_il`, `confermato_il`, `origine`. Righe in `CRLF`, ordinate per `confermato_il`.
- Celle che iniziano con `=`, `+`, `-`, `@`, tabulazione o ritorno a capo: prefisso `'` (anti CSV injection).
- Ogni esportazione è registrata in `audit_logs` (`newsletter.export`, con il numero di righe).

```bash
curl -s -X POST "$PUBLIC_URL/api/admin/newsletter/export" \
  -H "Origin: $PUBLIC_URL" -H "Cookie: agape.session_token=<copiato dal browser>" \
  -o iscritti-newsletter.csv
```

Il file contiene dati personali: va conservato e cancellato secondo l'informativa approvata.

---

## 7. Cron: invio newsletter e pulizie

### 7.1 `GET` e `POST /api/cron/newsletter`

Facoltativo: con la pagina della campagna aperta l'invio procede già dalla UI (`processBatchAction`, sezione 9).

- Autorizzazione: `Authorization: Bearer <CRON_SECRET>`, confronto in tempo costante.
- `CRON_SECRET` assente o vuoto: `404` (l'endpoint "non esiste"). Valore errato: `401`.
- Con `NEWSLETTER_SENDING_ENABLED=true`: invia fino a 25 consegne. Con `false`: nessun invio.
- Sempre: cancella le richieste di iscrizione mai confermate senza invii da oltre 30 giorni; chi si era disiscritto e non conferma la nuova richiesta torna `UNSUBSCRIBED` (la revoca resta registrata).
- Sempre: cancella le proposte dei cittadini ricevute da oltre 24 mesi (la stessa pulizia avviene anche quando un Admin apre l'elenco delle proposte).
- Sempre: elimina sessioni e token scaduti e i contatori anti-abuso fermi da oltre un giorno.

Risposta `200`: `{"sendingEnabled":true,"processed":25,"remaining":120,"purgedPending":0,"purgedProposals":0,"purgedSecurity":{"rateLimits":3,"sessions":1,"verifications":0}}`. Con invio disattivato: `"sendingEnabled":false`, `"processed":0`, `"remaining":null`. `remaining` conta le consegne di tutte le campagne in corso.

Garanzie dell'invio: ogni consegna è prenotata con `FOR UPDATE SKIP LOCKED` e la prenotazione si rinnova subito prima di ogni messaggio; una consegna ferma da oltre 10 minuti viene ripresa (al massimo 3 tentativi, poi `FAILED`). Un messaggio accettato dal server SMTP non torna mai `PENDING`. Il caso residuo di doppio invio è un processo che cade tra l'invio e il salvataggio dello stato: viene registrato nel log.

La frequenza di pianificazione non è definita nel codice (cinque minuti è un punto di partenza ragionevole). Cron e pagina admin possono lavorare insieme: il claim `FOR UPDATE SKIP LOCKED` evita invii paralleli sulla stessa consegna.

```bash
curl -s -H "Authorization: Bearer $CRON_SECRET" "$PUBLIC_URL/api/cron/newsletter"
```

---

## 8. Distribuzione dei file: `GET /media/{id}/{variant}`

Route handler in `src/app/media/[id]/[variant]/route.ts`. Gli originali (`originals/…`) non vengono mai serviti.

- `{id}`: UUID. Non valido o inesistente: `404` (`text/plain`, `no-store`).
- `{variant}`: `full` (la più grande), una larghezza intera in pixel (si serve la prima variante uguale o più grande, altrimenti la più grande) oppure `og`. Altri valori: `404`.
- `og`: anteprima per i social, JPEG 1200×630 (`image/jpeg`), creata alla prima richiesta dalla variante WebP più grande e poi salvata (`media/<uuid>/og.jpg`). Le immagini verticali restano intere su fondo bianco. È l'immagine `og:image` delle pagine (eventi: copertina, altrimenti locandina).
- Risposta: `image/webp` (o `image/jpeg` per `og`), `Content-Security-Policy: default-src 'none'`.

Accesso:
1. **Pubblico** se `rightsConfirmed = true` **e** il file è collegato a un evento raggiungibile (copertina o locandina), a un album pubblicato (foto o copertina), a una sezione di storia pubblicata, o alle impostazioni (logo o hero). Risposta con `Cache-Control: public, max-age=600, stale-while-revalidate=3600`. Regola in `publicMediaWhere` (`src/server/services/visibility.ts`).
2. Altrimenti, con cookie di sessione valido, lo staff vede il file anche se è in bozza o non collegato, con `private, no-store`.
3. Altrimenti `404`.

```bash
curl -I "$PUBLIC_URL/media/<uuid>/960"
```

---

## 9. Server Action (scritture amministrative)

Non hanno URL REST. Ogni azione verifica `requireActor(permesso)` (`src/server/authz.ts`) e, nei servizi, `assertCan`. Gli errori tornano come `FormState` (`src/server/action-result.ts`).

Legenda permessi: **pubblico**; **sessione** = utente attivo; **CM** = `content:manage` (ADMIN, EDITOR); **ND** = `newsletter:draft` (ADMIN, EDITOR); **NS** = `newsletter:send` (ADMIN); **PM** = `proposals:manage` (ADMIN); **SM** = `settings:manage` (ADMIN); **UM** = `users:manage` (ADMIN).

| Action (file) | Permesso | Effetto |
| --- | --- | --- |
| `subscribeAction` (`newsletter.ts`) | pubblico, rate limit | iscrizione `CONFIRMED` con consenso registrato, nessuna email |
| `unsubscribeAction` | pubblico, token firmato | → `UNSUBSCRIBED` |
| `requestUnsubscribeAction` | pubblico, rate limit | email con link di disiscrizione, risposta neutra |
| `submitProposalAction` (`participation.ts`) | pubblico, rate limit | proposta con consenso registrato (versione e data); chiusa finché l'informativa privacy è vuota; campo esca → risposta neutra senza salvare |
| `votePollAction` (`participation.ts`) | pubblico, rate limit | un voto per browser e sondaggio (vedi sotto); solo a sondaggio aperto e risposta dello stesso sondaggio |
| `loginAction` (`admin/auth.ts`) | pubblico, rate limit | apre la sessione; errore generico |
| `verifyLoginCodeAction` (`admin/auth.ts`) | password già verificata, rate limit | secondo passaggio: codice dell'app o di recupero |
| `twoFactorAction` (`admin/two-factor.ts`) | utente autenticato, password, rate limit | attiva, disattiva, rigenera i codici di recupero |
| `resetTwoFactorAction` (`admin/management.ts`) | `users:manage` | azzera la verifica di un altro utente e ne chiude le sessioni |
| `logoutAction` | nessuno | chiude la sessione se presente |
| `requestPasswordResetAction` | pubblico, rate limit | email con link di 12 ore, risposta neutra |
| `resetPasswordAction` | token | nuova password; revoca le sessioni |
| `changePasswordAction` | sessione | nuova password; revoca le altre sessioni |
| `saveEventAction` (`admin/content.ts`) | CM | crea in `BOZZA` oppure aggiorna |
| `changeEventStatusAction` | CM | cambia stato secondo le transizioni |
| `deleteEventAction` | CM | elimina, solo se `BOZZA` |
| `updateMediaAction` | CM | alt, didascalia, diritti |
| `deleteMediaAction` | CM | elimina immagine e file, solo se non è usata da nulla (album, copertine, locandine, storia, logo, immagine della home) |
| `saveAlbumAction` | CM | crea in `BOZZA` oppure aggiorna (slug bloccato dopo la pubblicazione) |
| `setAlbumStatusAction` | CM | pubblica (almeno una foto, tutte con alt e diritti) o torna in bozza |
| `deleteAlbumAction` | CM | elimina l'album e, nella stessa transazione, le foto non usate altrove (poi i file) |
| `addPhotosAction` | CM | aggiunge foto dalla libreria in coda |
| `albumPhotoCaptionAction` | CM | didascalia della foto nell'album |
| `moveAlbumPhotoAction` | CM | sposta la foto su o giù |
| `setAlbumCoverAction` | CM | copertina: deve essere una foto dell'album |
| `removeAlbumPhotoAction` | CM | toglie la foto; elimina il file se non più usato |
| `saveStoryAction` | CM | crea in `BOZZA` oppure aggiorna (tappa: etichetta obbligatoria) |
| `setStoryStatusAction` | CM | pubblica (immagine controllata) o torna in bozza |
| `moveStoryAction` | CM | ordine tra voci dello stesso tipo |
| `deleteStoryAction` | CM | elimina sezione o tappa |
| `createCategoryAction`, `renameCategoryAction` | CM | crea o rinomina (slug invariato) |
| `deleteCategoryAction` | CM | elimina, solo se non usata |
| `saveNewsAction` | CM | crea notizia o comunicato in `BOZZA` oppure aggiorna (slug bloccato dopo la prima pubblicazione) |
| `setNewsStatusAction` | CM | pubblica (immagine con alt e diritti) o torna in bozza; la data di pubblicazione resta quella della prima uscita |
| `deleteNewsAction` | CM | elimina la notizia |
| `savePollAction` (`admin/participation.ts`) | CM | crea in `BOZZA` oppure aggiorna; dopo l'apertura cambiano solo spiegazione e ultimo giorno |
| `setPollStatusAction` | CM | apre (non con l'ultimo giorno già passato), chiude o riapre |
| `deletePollAction` | CM | elimina il sondaggio e i suoi voti |
| `reviewProposalAction` | PM | stato e nota interna (nel registro solo il cambio di stato) |
| `deleteProposalAction` | PM | elimina la proposta |
| `saveCampaignAction` (`admin/management.ts`) | ND | crea o salva bozza (solo `DRAFT`); se oggetto o testo cambiano, la prova precedente non vale più |
| `deleteCampaignAction` | ND | elimina bozza (solo `DRAFT`) |
| `sendTestAction` | ND | prova solo all'indirizzo di chi la chiede |
| `startSendAction` | NS | avvia l'invio: serve `NEWSLETTER_SENDING_ENABLED=true`, una prova inviata dopo l'ultima modifica, la spunta di conferma e il numero di destinatari visto a schermo; in produzione anche email configurata davvero (SMTP, mittente reale, nessuna deviazione) |
| `processBatchAction(campaignId)` | NS | invia un lotto di 10 consegne e restituisce quante ne mancano per quella campagna (chiamata in ciclo dalla pagina campagna) |
| `saveSettingsAction` | SM | nome, home, social, contatti, immagini |
| `saveLegalAction` | SM | privacy, cookie, versione informativa; una privacy non vuota apre le iscrizioni |
| `inviteUserAction` | UM | crea utente con password casuale e invia il link; se l'email non parte l'utente resta creato e il messaggio lo dice |
| `changeRoleAction` | UM | cambia ruolo; revoca sessioni; deve restare almeno un ADMIN attivo |
| `setUserStateAction` | UM | attiva o disattiva (revoca sessioni); non si disattiva sé stessi |
| `resendSetupLinkAction` | UM | nuovo link per impostare la password |

**Voto ai sondaggi.** Al primo voto il server crea il cookie tecnico `agape_votante`: 16 byte casuali, `HttpOnly`, `SameSite=Lax`, `Secure` con `PUBLIC_URL` in https, `Path=/partecipa`, durata un anno. Nel database finisce solo `HMAC(pollId:identificativo)` (`poll_votes.voterHash`, unico per sondaggio), non l'identificativo né l'IP. I risultati sono mostrati solo a chi ha votato e a sondaggio chiuso. Chi svuota i cookie può rivotare: il limite per IP lo contiene, e il sondaggio è dichiarato indicativo.

---

## 10. Rate limit

Contatori a finestra fissa in PostgreSQL (`auth_rate_limits`, modello `RateLimit`). Chiavi `app:<ambito>:<sha256>`: nessun IP o email in chiaro.

L'IP (`clientIp`, `src/server/security.ts`) è l'elemento di `X-Forwarded-For` a `TRUSTED_PROXY_HOPS` posizioni dalla fine (predefinito 1: l'indirizzo aggiunto dal reverse proxy), oppure il valore dell'intestazione indicata in `CLIENT_IP_HEADER`. Il primo valore di `X-Forwarded-For`, che sceglie il visitatore, non viene mai usato. **In produzione serve un reverse proxy** che aggiunga l'IP reale: senza, il limite per IP si aggira.

| Ambito | Regola | Dove | Superamento |
| --- | --- | --- | --- |
| `newsletter-ip` | 10 / ora per IP | subscribe API, `subscribeAction`, `requestUnsubscribeAction` | `429` nelle API, messaggio nelle Server Action |
| `newsletter-email` | 3 / ora per indirizzo | iscrizione | silenzioso (nessun reinvio) |
| `newsletter-unsub` | 3 / ora per indirizzo | richiesta link di disiscrizione | silenzioso |
| `login-ip` | 20 / 15 min per IP | `loginAction` | messaggio "troppi tentativi" |
| `login-email-ip` | 8 / 15 min per coppia email+IP | `loginAction` | messaggio "troppi tentativi" |
| `login-email` | 50 / ora per email | `loginAction` | messaggio "troppi tentativi" (tetto contro attacchi distribuiti, senza permettere a un estraneo di bloccare un account con pochi tentativi) |
| `login-2fa-ip` | 30 / 15 min per IP | `verifyLoginCodeAction` | messaggio "troppi tentativi" |
| `2fa-settings`, `2fa-confirm` | 10 / 15 min per utente | `twoFactorAction` | messaggio "troppi tentativi" |
| `reset-ip` | 10 / ora per IP | richiesta reset | messaggio "troppe richieste" |
| `reset-email` | 3 / ora per email | richiesta reset | silenzioso |
| `upload` | 300 / ora per utente | `POST /api/admin/media` | `429` con `Retry-After` |
| `proposal-ip` | 5 / ora per IP | `submitProposalAction` | messaggio "riprova più tardi" |
| `poll-vote-ip` | 30 / giorno per coppia sondaggio+IP | `votePollAction` | messaggio "riprova domani" |
| Better Auth (HTTP) | 60 / 60 s | link di reimpostazione (unico endpoint HTTP) | `AUTH_RATE_LIMIT_ENABLED` lo attiva; non tocca i limiti sopra |

Le API di lettura non hanno rate limit applicativo: le protegge solo la cache HTTP.

---

## 11. Limiti noti

- **Diritti revocati dopo la pubblicazione:** l'immagine sparisce da pagine e API pubbliche (copertine, locandine, storia, logo, immagine della home, foto e conteggi degli album) e `/media` risponde `404`; i contenuti restano pubblicati senza immagine.
- **Honeypot:** API e modulo rispondono allo stesso modo (successo apparente, nessuna registrazione).
- **Limite di upload su `Content-Length` dichiarato:** il corpo viene letto da `request.formData()` prima del controllo sulla dimensione reale del file.
- **Nessuna paginazione** nelle API pubbliche: i limiti 200 e 500 sono fissi.
- **Immagini `/media/{id}/{variant}`:** rispondono con `ETag` e `304 Not Modified` se il browser ha già la stessa versione; id non UUID → `404`.
- **Da verificare con un build o una richiesta reale:** il `405` per i metodi non esportati.
