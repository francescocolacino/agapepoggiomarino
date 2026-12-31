# Associazione Agape Poggiomarino: sito ufficiale

Sito pubblico e area di gestione dell'Associazione Agape Poggiomarino:
eventi e calendario, storia, archivio fotografico, newsletter con consenso
esplicito, e un'area amministrativa protetta con ruoli (Amministratore e
Redattore).

> **Stato: pronto per lo staging, non ancora per la pubblicazione.** Mancano
> le decisioni e i contenuti dell'associazione elencati in «Domande aperte».
> Nessuna pubblicazione e nessun invio reale della newsletter senza conferma
> esplicita dell'associazione.

## Indice

- [Funzionalità](#funzionalità)
- [Tecnologie](#tecnologie)
- [Avvio in locale](#avvio-in-locale)
- [Comandi](#comandi)
- [Test](#test)
- [Struttura del progetto](#struttura-del-progetto)
- [Regole sui contenuti](#regole-sui-contenuti)
- [Messa in linea, backup e ripristino](#messa-in-linea-backup-e-ripristino)
- [Ipotesi adottate](#ipotesi-adottate)
- [Domande aperte](#domande-aperte)
- [Documentazione](#documentazione)

## Funzionalità

**Sito pubblico** (`/`, `/notizie`, `/notizie/[slug]`, `/eventi`, `/eventi/[slug]`, `/calendario`, `/storia`,
`/archivio`, `/archivio/[slug]`, `/partecipa`, `/newsletter`, `/privacy`, `/cookie`):
- notizie e comunicati, con filtro per tipo, le ultime tre in homepage;
- «Partecipa»: sondaggi della comunità (un voto per browser, risultati visibili dopo il voto o a sondaggio chiuso) e modulo «Proponi un'iniziativa» con consenso privacy; le proposte non sono pubbliche;
- eventi con stati (bozza, pubblicato, rinviato, annullato, archiviato), date in ora italiana anche per chi naviga da un altro fuso, eventi «data da definire»;
- eventi passati consultabili in `/eventi?periodo=passati`, con il link agli album fotografici collegati;
- «Aggiungi al calendario» (file `.ics`) per ogni evento confermato e feed in abbonamento `/calendario.ics`, che aggiorna da solo annullamenti e rinvii;
- indirizzo dell'evento con il link «Come arrivare» (solo un link, nessuna mappa incorporata);
- calendario mensile accessibile con vista elenco su schermi piccoli;
- archivio fotografico per album, con visualizzatore a schermo intero;
- iscrizione alla newsletter con casella di consenso (non preselezionata) e informativa privacy e cookie apribile nel modulo; attiva subito, anche senza servizio email; «Disiscriviti dalla newsletter» in fondo a ogni email e disiscrizione in un clic;
- link a Instagram, SEO (canonical, Open Graph con anteprime 1200×630 per WhatsApp e social, dati strutturati, sitemap), WCAG 2.2 AA.

**Area amministrativa** (`/admin`):
- eventi: creazione, modifica, anteprima, cambi di stato con conferma; lo slug si blocca alla prima pubblicazione;
- archivio: album, caricamento multiplo con testo alternativo e conferma dei diritti, copertina, ordine, didascalie, pubblicazione, eliminazione con conferma;
- libreria immagini (varianti WebP senza metadati GPS/EXIF), storia, categorie;
- notizie e comunicati (bozza, pubblicazione, slug bloccato alla prima uscita), sondaggi (bozza, apertura, chiusura, risultati; domanda e risposte fisse dopo l'apertura);
- proposte dei cittadini (solo Admin): stato, nota interna, cancellazione automatica dopo 24 mesi;
- newsletter: iscritti con origine e versione del consenso, ricerca, esportazione CSV (solo Admin), bozze, anteprima, invio di prova, conferma prima dell'invio reale, avanzamento e metriche;
- impostazioni del sito e testi legali, utenti e ruoli, registro attività;
- verifica in due passaggi (app di autenticazione e codici di recupero), attivabile da «Il mio account».

Solo gli Amministratori possono inviare la newsletter, esportare gli iscritti,
leggere le proposte dei cittadini, gestire utenti e impostazioni. L'invio reale è comunque bloccato finché
`NEWSLETTER_SENDING_ENABLED` non vale `true`.

## Tecnologie

Next.js 16 (App Router) e TypeScript, PostgreSQL con Prisma 7, Better Auth
(email e password, sessioni nel database), Zod, sharp, nodemailer. Test con
Vitest (unità e integrazione su un database reale) e Playwright con axe-core.

## Avvio in locale

Requisiti: Node.js 22 o successivo, Docker (per PostgreSQL e Mailpit).

```bash
npm install
npm run setup            # crea .env da .env.example con segreti casuali (non sovrascrive)
npm run services:up      # PostgreSQL su 127.0.0.1:5434 e Mailpit su 127.0.0.1:8026
npm run db:migrate       # applica le migrazioni al database di sviluppo
npm run db:seed          # SOLO sviluppo/staging: dati dimostrativi etichettati come tali
npm run dev              # http://localhost:3000
```

Il seed stampa **una sola volta** le credenziali casuali degli account di
prova (`admin@demo.invalid`, `redazione@demo.invalid`). In alternativa si
possono fissare con `SEED_ADMIN_PASSWORD` e `SEED_EDITOR_PASSWORD`. Le immagini
del seed sono riquadri generati con la scritta «IMMAGINE DIMOSTRATIVA».

Le email in sviluppo non escono mai: con `MAIL_DRIVER=log` finiscono in
`storage/outbox/`, con `MAIL_DRIVER=smtp` verso Mailpit sono visibili su
http://127.0.0.1:8026.

Per creare un amministratore senza seed (anche in produzione):

```bash
npm run admin:create -- --name "Nome Cognome" --email indirizzo@dominio.it
```

Sugli hosting senza terminale (es. Railway) bastano le variabili `ADMIN_EMAIL` e
`ADMIN_PASSWORD`: l'account viene creato al primo avvio (vedi [docs/OPERAZIONI.md](docs/OPERAZIONI.md)).

## Comandi

| Comando | Cosa fa |
| --- | --- |
| `npm run dev` | server di sviluppo |
| `npm run build` / `npm run start` | build di produzione e avvio (`start` applica prima le migrazioni e crea l'eventuale `ADMIN_EMAIL`) |
| `npm run lint` / `npm run typecheck` | ESLint e TypeScript |
| `npm run db:migrate` | crea e applica migrazioni (sviluppo) |
| `npm run db:deploy` | applica le migrazioni esistenti (staging e produzione) |
| `npm run db:seed` | dati dimostrativi (rifiutato in produzione) |
| `npm run db:reset` | **cancella tutto** il database di sviluppo e lo ricrea |
| `npm run admin:create` | crea un amministratore e gli invia il link per la password |
| `npm run services:up` / `services:down` | avvia o ferma PostgreSQL e Mailpit locali |

## Test

```bash
npm run test:unit          # funzioni pure (date, regole, validazione, permessi)
npm run test:integration   # servizi su PostgreSQL (database agape_test, svuotato a ogni test)
npm test                   # entrambi
npm run test:e2e           # Playwright + axe: build, avvio su :3100, database agape_e2e
```

- I test di integrazione usano `TEST_DATABASE_URL` e un'uscita email su file: nessun invio reale.
- La suite e2e ricrea il database `agape_e2e` (e solo quello), lo popola con il seed e avvia il sito sulla porta 3100. `E2E_SKIP_BUILD=1` riusa la build esistente. Se il Chromium di Playwright non è installato, `E2E_BROWSER_CHANNEL=chrome` usa il Chrome di sistema. La build sovrascrive `.next`: fermare prima `npm run dev`.

## Struttura del progetto

```
prisma/              schema, migrazioni, seed dimostrativo
scripts/             setup di .env, creazione amministratore
src/app/(public)/    pagine pubbliche
src/app/admin/       login e pannello (layout protetto)
src/app/api/         API pubbliche, upload, esportazione, cron, auth
src/actions/         server action (moduli pubblici e admin)
src/components/      componenti (site, admin, ui)
src/lib/             funzioni pure: date, regole eventi, validazione, permessi
src/server/          accesso ai dati e servizi (solo server): auth, RBAC, email, storage, servizi
src/proxy.ts         CSP con nonce per ogni richiesta
tests/               unit, integration, e2e
docs/                API, architettura, operazioni, specifiche
```

Regola di fondo: i controlli di permesso stanno nei servizi e nelle azioni sul
server (`src/server/authz.ts`). Nascondere un pulsante nell'interfaccia non basta mai.

## Regole sui contenuti

Valgono per chiunque lavori al progetto (dalla specifica):
- nessuna data, contatto, indirizzo, email, carica, numero di iscritti o anno di fondazione inventato;
- non presumere qualifiche giuridiche o fiscali (ETS, ODV, APS…): nel sito non compaiono;
- le immagini illustrative del prototipo non sono foto ufficiali; il logo è quello originale, solo ritagliato;
- i dati dimostrativi esistono solo in sviluppo e staging e sono sempre etichettati come tali;
- niente donazioni, prenotazioni, tesseramenti o pagamenti nel MVP;
- foto pubblicabili solo con la conferma dei diritti e dei consensi (in particolare dei minori);
- nessuna credenziale nel codice; i segreti stanno solo nelle variabili d'ambiente.

## Messa in linea, backup e ripristino

Vedi [docs/OPERAZIONI.md](docs/OPERAZIONI.md): requisiti, variabili di
produzione, reverse proxy (necessario per l'IP reale dei visitatori), cron,
backup del database e dei file, **prova di ripristino trimestrale**, SPF/DKIM/DMARC,
staging e checklist prima della messa in linea. La guida non impone un hosting:
la scelta spetta all'associazione.

## Ipotesi adottate

- Hosting non scelto: il codice funziona su un server virtuale o su una piattaforma gestita con Node.js, con storage locale o S3-compatibile e qualsiasi server SMTP.
- Un solo fuso orario, Europe/Rome; date memorizzate come giorno di calendario più ora «HH:MM».
- Slug stabile: modificabile solo prima della prima pubblicazione (nessun redirect necessario).
- Le iscrizioni alla newsletter si aprono solo quando l'informativa privacy è compilata.
- Nome visualizzato predefinito «Associazione Agape Poggiomarino», modificabile dalle impostazioni; nessuna forma giuridica indicata.
- Verifica in due passaggi disponibile per tutti ma **facoltativa**, come da specifica («consigliata per Admin»): chi è Amministratore e non l'ha attivata vede un promemoria nella Panoramica.

## Domande aperte

Da confermare con l'associazione prima della pubblicazione:

1. **Hosting, dominio, budget e repository**: dove pubblicare il sito, quale dominio, chi ne è titolare.
2. **Provider email** per conferme, recupero password e newsletter, e indirizzo mittente sul dominio dell'associazione.
3. **Contatti ufficiali** (email, telefono, sede) da mostrare, se e quali.
4. **Informativa privacy e cookie**: testi approvati (titolare, finalità, conservazione, base giuridica, provider).
5. **Storia**: testi verificati, eventuali date o anni confermati.
6. **Foto reali** con diritti e consensi, logo in alta risoluzione.
7. **Calendario reale** degli eventi da inserire.
8. **Accessi all'area admin**: chi è Amministratore e chi Redattore.
9. **Altri social** oltre a Instagram, solo dopo verifica degli URL.
10. **Primo invio reale della newsletter**: quando e con quale contenuto (serve approvazione esplicita).

## Documentazione

- [docs/API.md](docs/API.md): endpoint HTTP, server action, limiti anti-abuso.
- [docs/ARCHITETTURA.md](docs/ARCHITETTURA.md): modello dei dati, regole di dominio, sicurezza, scelte.
- [docs/OPERAZIONI.md](docs/OPERAZIONI.md): messa in linea, backup, ripristino, checklist.
- [docs/specifiche.md](docs/specifiche.md): specifica originale del progetto.
