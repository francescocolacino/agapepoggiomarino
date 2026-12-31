# Operazioni: messa in linea, backup, ripristino

Guida per chi installa e mantiene il sito. Non presuppone un hosting o un
provider specifico: **la scelta spetta all'associazione** e va confermata prima
della pubblicazione. Gli esempi usano strumenti generici (PostgreSQL, nginx,
cron di sistema) e vanno adattati alla soluzione scelta.

> Prima di pubblicare il sito o di inviare una newsletter reale serve la
> conferma esplicita dell'associazione (vedi «Checklist prima della messa in linea»).

---

## 1. Cosa serve in produzione

| Componente | Requisito | Note |
| --- | --- | --- |
| Runtime | Node.js 22 o successivo | `npm ci`, `npm run build`, `npm run start` |
| Database | PostgreSQL 14 o successivo (sviluppato su 16) | backup giornalieri (sezione 6) |
| Reverse proxy HTTPS | qualsiasi (nginx, Caddy, Traefik, bilanciatore dell'hosting) | **obbligatorio**: certificato TLS e IP reale dei visitatori (sezione 3) |
| File caricati | disco persistente **oppure** storage S3-compatibile | un disco locale vale per una sola istanza |
| Email | server SMTP di un provider con SPF, DKIM e DMARC | in produzione il driver `log` è rifiutato |
| Cron | qualsiasi pianificatore che faccia una richiesta HTTP | facoltativo ma consigliato (sezione 5) |

Due configurazioni tipiche, entrambe possibili senza modifiche al codice:

- **Server virtuale (VPS):** Node.js gestito da systemd o da un container, PostgreSQL sullo stesso server o gestito, nginx/Caddy davanti, disco persistente per `STORAGE_LOCAL_DIR`, cron di sistema.
- **Piattaforma gestita (PaaS) con Node.js:** database PostgreSQL gestito, storage S3-compatibile (`STORAGE_DRIVER=s3`, perché il disco delle istanze di solito non è persistente), cron offerto dalla piattaforma o esterno.

---

## 2. Variabili d'ambiente di produzione

Elenco completo e commentato in `.env.example`. In produzione:

| Variabile | Valore |
| --- | --- |
| `APP_ENV` | `production` (abilita l'indicizzazione e i controlli sull'email) |
| `PUBLIC_URL` | URL pubblico definitivo, `https://…`, senza barra finale |
| `DATABASE_URL` | connessione PostgreSQL con utente dedicato (non superuser) |
| `BETTER_AUTH_SECRET`, `NEWSLETTER_TOKEN_SECRET`, `CRON_SECRET` | generati una volta (`openssl rand -base64 32`) e custoditi in un gestore di password. **`NEWSLETTER_TOKEN_SECRET` non va mai cambiato**: i link di disiscrizione già inviati smetterebbero di funzionare |
| `STORAGE_DRIVER` + `STORAGE_LOCAL_DIR` o `S3_*` | vedi sezione 1 |
| `MAIL_DRIVER` | `smtp` |
| `MAIL_FROM` | indirizzo **reale** su un dominio dell'associazione (il valore `example.invalid` blocca gli invii) |
| `MAIL_REPLY_TO` | solo se l'associazione conferma una casella da usare |
| `SMTP_*` | credenziali del provider |
| `MAIL_REDIRECT_ALL_TO` | **vuoto** (in produzione blocca gli invii) |
| `NEWSLETTER_SENDING_ENABLED` | `false` finché l'associazione non approva il primo invio reale |
| `AUTH_RATE_LIMIT_ENABLED` | `true` |
| `TRUSTED_PROXY_HOPS` / `CLIENT_IP_HEADER` | vedi sezione 3 |

I segreti si impostano nel pannello dell'hosting o in un file `.env` leggibile
solo dall'utente del servizio. Non vanno mai nel repository (`.env*` è in `.gitignore`).

---

## 3. Reverse proxy e IP dei visitatori

I limiti anti-abuso (login, newsletter, recupero password) usano l'IP del
visitatore. L'app legge l'elemento di `X-Forwarded-For` a `TRUSTED_PROXY_HOPS`
posizioni dalla fine, cioè quello aggiunto dal proxy fidato. Se il proxy
scrive l'IP in un'altra intestazione, impostare `CLIENT_IP_HEADER`.

- Un solo proxy davanti all'app (caso più comune): `TRUSTED_PROXY_HOPS=1`.
- CDN + proxy: `TRUSTED_PROXY_HOPS=2`, oppure `CLIENT_IP_HEADER` con l'intestazione della CDN.
- L'app **non** deve essere raggiungibile direttamente dall'esterno (porta 3000 chiusa sul firewall): altrimenti chiunque può falsificare l'IP.

Esempio indicativo per nginx:

```nginx
server {
    listen 443 ssl http2;
    server_name esempio.it;                # dominio da definire
    # ssl_certificate / ssl_certificate_key: dal certificato scelto

    client_max_body_size 20m;              # ≥ UPLOAD_MAX_MB + margine

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

---

## 4. Prima installazione e aggiornamenti

### Prima installazione

```bash
npm ci                         # installa le dipendenze e genera il client Prisma
npm run build
npm run start                  # oppure tramite systemd / container
npm run admin:create -- --name "Nome Cognome" --email indirizzo@dominio.it
```

`npm run start` applica prima le migrazioni (script `prestart`, cioè
`prisma migrate deploy`, mai `db:migrate` in produzione): a ogni avvio, senza
effetti se sono già tutte applicate. Se le migrazioni falliscono il sito non
parte. Chi avvia con `next start` direttamente deve eseguire prima `npm run db:deploy`.

`admin:create` crea il primo amministratore con una password casuale sconosciuta
e invia per email il link per sceglierla (valido 12 ore). In alternativa,
impostando `ADMIN_PASSWORD` solo per quel comando, la password è quella indicata.

**Hosting senza terminale** (es. Railway): impostare tra le variabili
`ADMIN_EMAIL` e `ADMIN_PASSWORD` (almeno 12 caratteri; facoltativo `ADMIN_NAME`).
All'avvio `npm run start` crea l'amministratore se non esiste ancora; se esiste
non lo modifica mai, nemmeno la password. Dopo il primo accesso, rimuovere
`ADMIN_PASSWORD` dalle variabili. Esito e problemi compaiono nel log con il prefisso `[admin:bootstrap]`.

**Informative:** con `APP_ENV=production` il primo avvio pubblica i testi di `content/legal/`
(versione `v1.0`) se i campi sono vuoti e nessuno li ha mai modificati; questo apre anche le iscrizioni
alla newsletter. Dopo, si modificano solo da Impostazioni → Testi legali. Log: `[legal:bootstrap]`.

**Non eseguire il seed in produzione:** carica dati dimostrativi e rifiuta
comunque di partire con `APP_ENV=production` o `NODE_ENV=production`.

Poi, dall'area admin (`/admin`):
1. Impostazioni → nome, testi della home, link social confermati, contatti **solo se forniti dall'associazione**, immagine della home e logo.
2. Impostazioni → testi legali: informativa privacy e cookie **approvate dall'associazione**, con la versione dell'informativa (es. `v1.0`). Finché la privacy è vuota le iscrizioni alla newsletter restano chiuse.
3. Utenti → invito degli altri amministratori e redattori.

### Aggiornamenti

1. Backup del database (sezione 6).
2. `npm ci && npm run build`
3. Riavvio del servizio (`npm run start` applica le nuove migrazioni prima di partire).
4. Controllo rapido: `/api/health` risponde `{"status":"ok",…}`, poi home, un evento, `/admin/login`.

### Esempio: Railway

Configurazione indicativa per un servizio Railway collegato al repository GitHub,
con build e avvio predefiniti (`npm run build`, `npm run start`):

1. Nel progetto Railway aggiungere un database **PostgreSQL**.
2. Nel servizio del sito, scheda *Variables*:

   | Variabile | Valore |
   | --- | --- |
   | `DATABASE_URL` | riferimento al database del progetto: `${{Postgres.DATABASE_URL}}` |
   | `PUBLIC_URL` | indirizzo pubblico del servizio, es. `https://<nome>.up.railway.app` (poi il dominio definitivo) |
   | `APP_ENV` | `production` |
   | `BETTER_AUTH_SECRET`, `NEWSLETTER_TOKEN_SECRET`, `CRON_SECRET` | stringhe casuali di almeno 32 caratteri, generate una volta sola (sezione 2) |
   | `STORAGE_LOCAL_DIR` | `/data/uploads`, con un **volume** montato su `/data`: senza volume le foto caricate si perdono a ogni deploy |
   | `ADMIN_EMAIL`, `ADMIN_PASSWORD` | primo amministratore (sopra); rimuovere `ADMIN_PASSWORD` dopo il primo accesso |

3. Il comando di avvio resta quello predefinito: `npm run start` applica le migrazioni.
4. Verifica: `https://<indirizzo>/api/health`. Con `{"status":"ok"}` il sito è operativo;
   altrimenti la risposta (503) dice quali variabili mancano o se il database non risponde,
   e il log del deploy riporta l'errore completo.

Finché non è configurato un provider SMTP (sezione 8) il sito funziona ma non invia
email (link di reimpostazione password, conferme e campagne newsletter).

Le migrazioni sono additive. Prima di aggiornare, leggere `prisma/migrations/*/migration.sql` della nuova versione.

---

## 5. Attività periodiche (cron)

`GET` o `POST /api/cron/newsletter` con `Authorization: Bearer <CRON_SECRET>`:
- invia un lotto della newsletter in corso (solo con `NEWSLETTER_SENDING_ENABLED=true`);
- elimina le richieste di iscrizione mai confermate e i dati di sessione scaduti.

Ogni 5 minuti è un buon punto di partenza:

```bash
*/5 * * * * curl -fsS -m 60 -H "Authorization: Bearer $CRON_SECRET" https://esempio.it/api/cron/newsletter > /dev/null
```

Senza cron l'invio prosegue comunque finché la pagina della campagna resta aperta.

---

## 6. Backup

Cosa salvare:

| Dato | Come | Frequenza consigliata | Conservazione |
| --- | --- | --- | --- |
| Database | `pg_dump --format=custom` | ogni giorno, e prima di ogni aggiornamento | 30 giorni + 1 copia al mese per 12 mesi |
| File caricati | copia di `STORAGE_LOCAL_DIR` (rsync o snapshot del disco) oppure versioning del bucket S3 | ogni giorno | come il database |
| Segreti (`.env`) | gestore di password dell'associazione | a ogni modifica | sempre |

Le copie vanno tenute **fuori dal server** (altro provider o altro luogo), cifrate,
con accesso limitato: contengono email degli iscritti e dati degli utenti.

Esempio:

```bash
# Database (formato compresso, ripristinabile con pg_restore)
pg_dump --format=custom --no-owner --file="backups/agape-$(date +%F).dump" "$DATABASE_URL"

# File caricati (storage locale)
rsync -a --delete storage/uploads/ /percorso/backup/uploads/
```

Database e file vanno salvati insieme: un'immagine presente nel database ma
assente dai file appare come non trovata, e viceversa restano file orfani (innocui).

---

## 7. Ripristino e prova di ripristino

Un backup mai ripristinato non è un backup. **Una volta ogni tre mesi** e dopo ogni
cambio di hosting, fare una prova completa su un ambiente separato (mai sul database di produzione):

```bash
# 1. Database vuoto di prova
createdb agape_restore_test
pg_restore --no-owner --dbname=agape_restore_test backups/agape-AAAA-MM-GG.dump

# 2. File
rsync -a /percorso/backup/uploads/ /tmp/agape-restore/uploads/

# 3. Avvio dell'app sul database ripristinato (APP_ENV=staging, nessun invio reale)
APP_ENV=staging \
DATABASE_URL=postgresql://…/agape_restore_test \
STORAGE_LOCAL_DIR=/tmp/agape-restore/uploads \
MAIL_DRIVER=log NEWSLETTER_SENDING_ENABLED=false \
npm run start
```

Controlli da annotare (data, chi l'ha fatta, esito):
- la home mostra eventi e foto;
- un album si apre con le immagini;
- si accede all'area admin con un account esistente;
- il numero di iscritti confermati coincide con quello di produzione alla data del backup;
- `npx prisma migrate status` riporta tutte le migrazioni applicate.

Al termine: eliminare il database e i file di prova.

Ripristino reale in caso di guasto: stessi passi sul nuovo database di
produzione, poi `npm run db:deploy` (applica eventuali migrazioni più recenti del backup)
e riavvio. Le sessioni restano valide se `BETTER_AUTH_SECRET` è lo stesso.

---

## 8. Email: consegna e reputazione

Prima del primo invio reale, sul dominio di `MAIL_FROM`:
- **SPF**: record TXT che autorizza il server del provider;
- **DKIM**: firma configurata dal provider (record forniti da lui);
- **DMARC**: record `_dmarc` almeno con `p=none` e un indirizzo per i report, da irrigidire dopo qualche settimana.

Poi: inviare una prova dall'area admin, controllare che arrivi in posta in
arrivo (non nello spam) su almeno due servizi diversi, e verificare il link
«Annulla l'iscrizione». Le campagne includono `List-Unsubscribe` con disiscrizione
in un clic (RFC 8058).

---

## 9. Ambiente di staging

Consigliato prima della messa in linea e per provare gli aggiornamenti:
- `APP_ENV=staging`: il sito non è indicizzato e il seed dimostrativo è consentito;
- `MAIL_REDIRECT_ALL_TO=indirizzo-di-prova`: **tutte** le email vanno solo lì;
- `NEWSLETTER_SENDING_ENABLED=false` (o `true` solo con la deviazione attiva);
- database e storage separati dalla produzione; mai copiare in staging gli iscritti reali.

---

## 10. Sicurezza dell'area amministrativa

- **Verifica in due passaggi (MFA):** ogni persona la attiva da «Il mio account» con un'app di autenticazione e conserva i 10 codici di recupero. È facoltativa ma consigliata: tutti gli Amministratori dovrebbero attivarla prima della messa in linea (la colonna «Due passaggi» in `/admin/utenti` mostra chi l'ha fatto).
- **Telefono perso:** si entra con un codice di recupero. Se mancano anche quelli, un altro Amministratore usa «Azzera verifica in due passaggi» in `/admin/utenti`, dopo aver verificato di persona chi fa la richiesta. Se l'unico Amministratore è rimasto fuori: `npm run admin:reset-mfa -- --email indirizzo@dominio.it` sul server.
- **`BETTER_AUTH_SECRET` deve restare stabile:** cifra anche i segreti della verifica in due passaggi. Se cambia, chi l'ha attivata non supera più il secondo passaggio finché non viene azzerata.
- Password di almeno 12 caratteri; account personali (mai condivisi); disattivare subito chi lascia l'associazione (Utenti → Disattiva: chiude le sessioni).
- Deve restare sempre almeno un Amministratore attivo (il sistema lo impone).
- Il registro attività (`/admin/registro`) traccia pubblicazioni, invii, esportazioni e modifiche agli utenti.
- I log dell'applicazione riportano gli errori con prefissi (`[newsletter]`, `[media]`, `[upload]`, `[auth]`, `[users]`, `[azione]`, `[api]`) e senza indirizzi email: conviene conservarli almeno 30 giorni.

---

## 11. Checklist prima della messa in linea

Da completare **con conferma dell'associazione**:

- [ ] Hosting, dominio e provider email scelti e approvati.
- [ ] `PUBLIC_URL` definitivo, HTTPS attivo, reverse proxy configurato (sezione 3).
- [ ] Backup automatici attivi e **una prova di ripristino riuscita** (sezioni 6–7).
- [ ] Informativa privacy e cookie approvate e pubblicate; versione dell'informativa impostata.
- [ ] Contatti, link social, testi della storia e foto: solo dati ufficiali forniti dall'associazione, con diritti e consensi confermati (in particolare per i minori).
- [ ] Nessun contenuto dimostrativo nel database di produzione.
- [ ] Account amministratori personali creati; verifica in due passaggi attivata da tutti gli Amministratori (sezione 10).
- [ ] SPF, DKIM, DMARC configurati e prova di invio riuscita (sezione 8).
- [ ] `NEWSLETTER_SENDING_ENABLED=true` **solo** dopo l'approvazione del primo invio reale.
