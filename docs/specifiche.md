# Associazione Agape Poggiomarino — Specifiche di progetto

**Versione:** 1.0, proposta approvata: moderna e istituzionale.  
**Obiettivo:** realizzare un sito web ufficiale, facilmente consultabile da tutte le fasce di età e gestito autonomamente da chi amministra l'associazione.  
**Stato:** progettazione; nessuna pubblicazione o integrazione reale è stata effettuata.

## 1. Materiali di riferimento

- `Agape_Prototipo.html`: prototipo grafico responsive e navigabile, autonomo, da aprire in un browser; mostra sia il sito pubblico sia l'area amministrativa dimostrativa.
- `Agape_01_Moderno.png`: mockup visivo approvato (bianco, blu, professionale), da usare come riferimento estetico, non come pagina raster.
- Logo originale fornito dall'associazione. Nel prototipo è incorporato il file reale. Usare il logo originale come immagine, con un ritaglio visivo dello spazio bianco non necessario; non ridisegnarlo, né sostituirlo con una scritta generata.
- Instagram: https://www.instagram.com/agapepoggiomarino/ . Non è stato possibile visualizzare i post senza accesso: chiedere materiale autorizzato per il sito reale.

**Contenuti di esempio:** le immagini della bozza sono generate e non rappresentano fotografie documentali di Poggiomarino o dell'associazione. Eventi, date e orari del prototipo sono esempi e non devono essere pubblicati come programma ufficiale. Recuperare loghi, foto, storia, contatti, date e luogo reali prima del go-live. Non presumere qualifica ETS, ODV, APS o status fiscale, indirizzi, cariche, numero di iscritti o anno di fondazione.

## 2. Identità e design system

- Stile: moderno, istituzionale, pulito e accessibile, senza elementi grafici superflui.
- Colore primario `#101276` (blu scuro coerente con la proposta), bianco `#FFFFFF`, sfondo azzurro chiaro `#E8F3FC`, testo `#17213A`, testo secondario `#596375`, bordi `#DCE4EF`.
- Carattere: sans-serif leggibile, system font oppure Inter con fallback; titoli compatti e corposi (800–850), testo 16 px o superiore. Niente testo piccolissimo nelle interfacce operative.
- Griglia: contenitore desktop max-width 1180px, margini mobili 18px, gutter desktop 20–28px, raggi 12–16px, ombre leggere. Pulsanti primari blu con testo bianco; secondari bianchi con bordo blu.
- Header desktop: logo, Home, Eventi, Calendario, La nostra storia, Archivio, Newsletter, icona Instagram. Mobile: logo e menu espandibile. Indicare il menu attivo.
- Footer: nome dell'associazione, social verificati, contatti ufficiali se confermati, Privacy/Cookie quando pertinenti, area amministrativa. Nessuna email o sede inventata.
- Fotografie autentiche e autorizzate. Preferire immagini ottimizzate WebP/AVIF, crop rispettoso, descrizioni alternative significative, lazy-loading sotto la piega. Non utilizzare il raster del mockup come asset del sito reale.
- Accessibilità: progettare secondo WCAG 2.2 AA come obiettivo, navigazione coerente da tastiera, focus visibile, contrasto verificato, label per i form, testi alternativi, messaggi di stato, target di interazione di almeno 44 px ove possibile. Agenda in formato lista su smartphone quando la griglia del calendario non è adeguatamente leggibile.
- Breakpoint indicativi: desktop da 1024 px, tablet 741–1023 px, mobile fino a 740 px. Testare a 360/390/768/1024/1440 px, zoom 200%, tastiera e lettori di schermo.

## 3. Mappa del sito e requisiti funzionali

| ID | Route | Contenuto e comportamento | Priorità |
| --- | --- | --- | --- |
| PUB-01 | `/` | Hero, CTA eventi, prossimi tre eventi pubblicati in ordine cronologico, link al calendario, presentazione dell'associazione, anteprima archivio, newsletter, footer. | MVP |
| PUB-02 | `/eventi` | Elenco eventi futuri pubblicati, ricerca testuale, filtri per categoria, stato vuoto informativo, link al calendario. | MVP |
| PUB-03 | `/eventi/[slug]` | Titolo, immagine, descrizione, categoria, data e orario, luogo e indicazioni se verificati; condivisione tramite URL. Gestione annullato/rinviato, eventuale link a una locandina. | MVP |
| PUB-04 | `/calendario` | Calendario mensile con mese precedente/successivo; selezione evento e rimando a dettaglio. Agenda mensile leggibile su mobile. | MVP |
| PUB-05 | `/storia` | Testo e fotografie verificate; cronologia degli eventi storici, tappe, fondatori solo su conferma. | MVP |
| PUB-06 | `/archivio` | Album per evento/periodo, filtro categoria e/o anno, copertina, titolo, data e numero foto. | MVP |
| PUB-07 | `/archivio/[slug]` | Griglia foto con apertura ingrandita e navigazione accessibile; caption, testo alternativo, eventuale diritto di attribuzione. | MVP |
| PUB-08 | `/newsletter` | Modulo email, informativa e consenso: validazione, iscrizione confermata solo dopo procedura effettiva; disiscrizione sempre disponibile. | MVP |
| PUB-09 | Link social | Link Instagram indicato, eventuali altri social solo dopo verifica degli URL. | MVP |
| PUB-10 | `/privacy` e `/cookie` | Pagine con testi approvati dal titolare e gestione consensi quando richiesta in funzione dei servizi attivi. | MVP |

**Nessun account pubblico necessario.** Il visitatore deve poter consultare gli eventi senza registrarsi; newsletter separata e opzionale. Non introdurre donazioni, prenotazioni, tesseramenti o pagamenti nel MVP senza una successiva richiesta esplicita.

### 3.1 Regole eventi

- Categorie iniziali proposte: Tradizioni, Cultura, Sociale; amministrabili se utile.
- Stati: BOZZA, PUBBLICATO, ANNULLATO, RINVIATO, ARCHIVIATO. Bozze assenti da API e pagine pubbliche. Un evento futuro annullato o rinviato deve conservare l'informazione esplicita; non farlo apparire come appuntamento confermato.
- Date memorizzate con corretta semantica temporale; visualizzazione in Europe/Rome. Supportare evento giornaliero senza orario e data/orario facoltativo quando ufficialmente non definito.
- Elenco e calendario hanno un'unica fonte dati. Alla pubblicazione/aggiornamento invalidare cache e aggiornare coerentemente homepage, lista e calendario. Ordinamento data crescente; se non ci sono appuntamenti futuri, mostrare stato vuoto, non inventare eventi.
- Link univoco a ogni evento; slug stabile o redirect in caso di modifica. Data/orario e luogo pubblici solo quando confermati.

## 4. Area riservata di amministrazione

Fornire un'area autenticata `/admin` con dashboard desktop e mobile, sidebar (navigazione compatta su smartphone), feedback di salvataggio, conferme per azioni distruttive e messaggi d'errore leggibili.

| Modulo | Funzionalità |
| --- | --- |
| Accesso | `/admin/login`, sessione sicura, logout; recupero accesso e gestione ruoli per amministratori autorizzati. Non usare credenziali hardcoded né esporre dati admin. |
| Panoramica | Conteggi reali degli eventi pubblicati, album e iscrizioni confermate; scorciatoie per nuovo evento/modifica. |
| Eventi | Creazione, modifica, anteprima, gestione stato, pubblicazione/sospensione/archiviazione; immagini, alt text, data, orario, luogo, categoria, descrizione. Proteggere le eliminazioni accidentali. |
| Archivio | Crea/modifica album, carica più foto, imposta copertina, caption, testo alternativo e ordine, pubblica/ritira, elimina con conferma; autorizzazioni foto. |
| Storia | Modifica sezioni di testo, tappe della cronologia e immagini reali, anteprima e pubblicazione. |
| Newsletter | Iscritti con stato e origine del consenso, ricerca ed eventuale esportazione autorizzata, composizione bozza, anteprima, invio di test, conferma prima di inviare agli iscritti confermati, metriche essenziali. |
| Impostazioni | Nome, logo, contatti verificati, link social; gestione ruoli riservata all'amministratore. |

**Ruoli proposti:** Admin (gestisce tutto e gli utenti); Editor (eventi, storia, archivio, bozze newsletter, senza utenti/credenziali); l'invio effettivo della newsletter è riservato ad Admin. Confermare i ruoli con l'associazione. In assenza di più redattori, partire con un solo Admin e mantenere il modello estensibile.

## 5. Architettura tecnica proposta (da confermare con il proprietario)

Progetto full-stack unico, semplice da mantenere: Next.js + TypeScript, PostgreSQL, ORM Prisma, CSS/Tailwind o componenti accessibili, storage oggetti per immagini e servizio invio email con API. Alternativa valida: mantenere un backend NestJS separato se richiesto. Evitare complessità non necessaria. Non imporre piattaforme di hosting o provider a pagamento prima della scelta.

- **Rendering:** contenuti pubblici renderizzati lato server o statici con revalidazione, vantaggiosi per SEO. Admin dinamico autenticato. Separare componenti di presentazione da servizi/dati.
- **Autenticazione:** adottare una soluzione mantenuta e documentata; session cookie HttpOnly, Secure e SameSite appropriato; hash password con algoritmo idoneo se si gestiscono credenziali proprie. MFA consigliata per Admin. RBAC enforced lato server su tutte le route, API, upload e invii; mai soltanto nascondendo i pulsanti.
- **Dati:** migrazioni, vincoli e indici; transazioni nelle operazioni multi-tabella; backup periodici, test di ripristino e audit per modifiche amministrative rilevanti.
- **File:** upload con limiti di dimensione e tipo verificati lato server; nomi non prevedibili, metadata rimossi se non necessari, scansione/validazione; pubblicazione di soli file autorizzati; evitare caricamenti eseguibili. Conservare object key, metadata, foto di origine e alt.
- **Newsletter:** provider configurabile, double opt-in, token monouso/hash, revoca e lista soppressione, invii autenticati, prevenzione duplicati e rate limit. Prima dell'attivazione definire titolare, finalità, informativa, conservazione, base giuridica e dati del provider con referenti competenti.
- **Configurazione:** variabili d'ambiente per DB, storage, email, URL pubblici; secrets esclusi dal repo. Ambienti dev/staging/prod, seed chiaramente demo escluso dalla produzione. Logging non contenente credenziali o dati non necessari.
- **Sicurezza:** input validation server-side; output encoding e sanitizzazione HTML di rich text; query parametrizzate; limiti anti-spam; protezione CSRF dove applicabile; gestione errori; autorizzazione per oggetto; HTTPS; backup. Non caricare fotografie senza diritti/consensi appropriati.

### 5.1 Schema dati indicativo

| Entità | Campi essenziali |
| --- | --- |
| User | id, email unique, displayName, role, state, createdAt, updatedAt |
| Event | id, slug unique, title, summary, description, categoryId, startAt nullable, endAt nullable, location, status, coverMediaId, publishedAt, createdBy, updatedAt |
| Category | id, name, slug |
| Media | id, objectKey, contentType, sizeBytes, width, height, alt, caption, rightsNote, createdAt |
| Album | id, slug, title, description, categoryId, eventId optional, eventDate optional, coverMediaId, status, publishedAt |
| AlbumPhoto | albumId, mediaId, position, caption |
| StorySection | id, title, body, sortOrder, mediaId optional, yearLabel optional, status |
| NewsletterSubscriber | id, email normalizzata unique, status (pending/confirmed/unsubscribed), consentVersion, consentAt, confirmedAt, unsubscribedAt, source |
| NewsletterCampaign | id, subject, body, status, createdBy, createdAt, sentAt, providerRef optional |
| NewsletterDelivery | campaignId, subscriberId, state, providerRef optional, updatedAt |
| SiteSettings | id singleton, displayName, instagramUrl, altri link e contatti approvati, logoMediaId |
| AuditLog | id, actorId, action, entityType, entityId, occurredAt, metadata minima |

Non memorizzare password in chiaro; identità, token e sessioni sono gestiti dalla soluzione auth scelta. Considerare i vincoli `startAt <= endAt`, slug univoci e indici per status/data. Modellare consensi e cronologia in base alla politica privacy approvata; non trattare lo schema come consulenza legale.

## 6. Interfacce API indicative

- `GET /api/events?status=upcoming&category=&q=&from=&to=` — solo pubblici autorizzati.
- `GET /api/events/[slug]`, `GET /api/albums`, `GET /api/albums/[slug]`, `GET /api/story`, `GET /api/site`.
- `POST /api/newsletter/subscribe`, `GET/POST /api/newsletter/confirm` e `POST /api/newsletter/unsubscribe`; token sicuri e risposte coerenti senza divulgare liste.
- `/api/admin/events`, `/api/admin/albums`, `/api/admin/media`, `/api/admin/story`, `/api/admin/newsletter`, `/api/admin/settings` — autenticazione, autorizzazione, validazione, pagination, audit. Implementazione via route handlers o server actions secondo architettura scelta; documentare il contratto.

## 7. SEO, prestazioni e contenuti

URL leggibili, title e description per pagina, Open Graph per condivisione degli eventi, sitemap delle pagine pubblicate, robots che non indicizzino admin e bozze, errori 404 autentici, canonical. Structured data Event solo con dati ufficiali e conformi ai requisiti del motore di ricerca. Ottimizzare immagini e bundle, testare Core Web Vitals su rete mobile; non usare un feed Instagram invasivo o embed di terze parti senza valutare i consensi.

## 8. Criteri di accettazione minimi

- [ ] Tutte le pagine pubbliche previste sono raggiungibili dal menu; non ci sono pulsanti finti e link rotti.
- [ ] Il sito rispetta la proposta moderna e istituzionale: palette blu/bianco, immagini reali, logo originale, responsive e accessibile.
- [ ] Un evento creato in bozza non compare pubblicamente; la pubblicazione lo rende visibile contemporaneamente in homepage, lista e calendario.
- [ ] Filtro e ricerca corrispondono ai dati reali; lista vuota gestita; accesso corretto alle pagine evento e album.
- [ ] Il cambio mese e l'agenda mobile mostrano gli stessi eventi; gestione fuso orario e cambi di ora testata.
- [ ] Admin può gestire eventi, immagini, album, storia, newsletter e impostazioni senza modificare il codice sorgente.
- [ ] Utente non autenticato o ruolo non autorizzato non può leggere/modificare dati riservati, né chiamare API/upload/invio diretti.
- [ ] Iscrizione newsletter con conferma, revoca e protezioni antiabuso testate su provider di staging; nessun invio reale durante sviluppo senza approvazione.
- [ ] Form con validazione e feedback, errori server e rete gestiti; keyboard navigation, focus, contrasto e responsive verificati.
- [ ] Suite test unit/integration/e2e, lint, typecheck e build passano; installazione, migrazioni, backup e deployment documentati.
- [ ] Solo contenuti autorizzati e verificati in produzione; approvazione di storia, foto, contatti, privacy, eventuale cookie policy e newsletter prima della pubblicazione.

## 9. Piano suggerito per Claude Code

1. Ispeziona il prototipo e il mockup approvato, configura repository e stack concordato. Genera layout pubblico, design tokens, componenti riutilizzabili e route; usa contenuti seed chiaramente dimostrativi solo in dev/staging.
2. Implementa DB e modello eventi; homepage, elenco, dettaglio, calendario; implementa auth e area admin sicura prima di consentire scritture.
3. Implementa archivio/media e storia con strumenti editoriali, form e validazioni.
4. Integra newsletter e impostazioni; pilot su email di test, gestione consenso e disiscrizione; non inviare comunicazioni reali senza autorizzazione.
5. Esegui QA e revisione finale con il responsabile; sostituisci i placeholder, pubblica solo dopo conferma.

## 10. Decisioni ancora da confermare

- Dominio, hosting, budget ed eventuale repository Git.
- Dati ufficiali dell'associazione, contatti, storia, anno di nascita, foto e documenti autorizzati.
- Calendario reale e tipologie di eventi.
- Chi avrà accesso all'amministrazione, provider newsletter e impostazioni privacy.
- Eventuali altri social, numero di redattori, requisiti ulteriori.

## Prompt da consegnare a Claude Code

> Realizza il sito ufficiale dell'Associazione Agape Poggiomarino seguendo questo documento e `Agape_Prototipo.html`. Mantieni l'identità grafica moderna e istituzionale approvata, con il logo originale fornito. Crea un progetto full-stack responsive, accessibile, SEO-friendly, con DB, autenticazione e area admin protetta. Implementa le route e le funzionalità MVP e verifica ogni criterio di accettazione. Il prototipo è soltanto un riferimento: non riutilizzare le immagini illustrative come immagini ufficiali, non pubblicare date/contatti inventati e non trasformare la gestione simulata in un pannello pubblico senza sicurezza. Riporta le assunzioni, usa seed solo in dev/staging, documenta env, migrazioni, test, build e deployment. Chiedi conferma per provider/hosting e prima della pubblicazione o dell'invio di newsletter reali. Consegna un repository funzionante e un README completo.
