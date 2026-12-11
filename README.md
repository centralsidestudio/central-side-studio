# CENTRAL SIDE Studio — sito web dello studio (versione gratuita)

Sito dello studio di registrazione **CENTRAL SIDE, Piazza Curtatone 147, Lucca**.
Ogni artista ha la sua **cartella privata** con le sue demo, può chiedere modifiche
sulle tracce e prenotare le sessioni in autonomia. Alex (titolare) vede tutto:
artisti, codici, richieste, prenotazioni e notifiche.

**Gratis, senza comprare un dominio**: si mette online sul piano free di Render.
Ci sono **due siti** con lo stesso codice e lo stesso database (vedi
“Due siti: artisti e titolare”): il sito **privato di Alex** su
`https://central-side-studio.onrender.com` (solo area titolare) e il sito
**per gli artisti** (nuovo servizio Render, indirizzo da comunicare dopo
la creazione). Il link privato di Alex **non va girato agli artisti**.

## Cosa fa

- **Titolare (Alex)** — crea una cartella artista scrivendo solo il nome: il sito
  genera da solo un codice univoco (es. `CS-AB12CD`). Può vedere il codice,
  copiarlo, rigenerarlo o revocarlo. Aggiunge le demo nelle cartelle **incollando
  il link Google Drive della traccia** (percorso principale, tracce illimitate)
  oppure caricando un file audio piccolo (max 25 MB, percorso secondario).
  Riceve le notifiche per ogni richiesta di modifica e prenotazione, segna le
  richieste come fatte/da fare e vede il calendario delle prenotazioni **con i nomi**.
- **Artista** — inserisce il codice **una sola volta** e resta loggato sul telefono
  (sessione salvata, valida 1 anno). Vede **solo la sua cartella e il suo nome**:
  nessun elenco di altri artisti, nessuna cartella altrui, nessun nome altrui.
  Vede la lista delle sue demo, clicca una traccia e **la ascolta dentro il sito**
  con il player incorporato (mai un link che apre un'altra pagina). Sotto quella
  traccia scrive la nota con le modifiche, scegliendo la parte
  (doppia, voce, strofa, ritornello, mix, altro) con una nota libera. Alex vede
  subito in inbox il nome della traccia, quale traccia è e cosa cambiare.
  L'artista prenota una sessione e può cancellare le sue prenotazioni.
- **Prenotazioni** — lun–sab, sessioni da 2 ore con inizio alle **15:00, 17:00,
  19:00 o 21:00** (ultima fine alle 23:00). **Domenica chiuso.** Nel calendario
  gli slot occupati si vedono come **“Occupato · 15:00–17:00” senza nomi**.
- **Design** — bianco/nero da studio, banner con la foto 6 del carosello
  Instagram “Studio Tour #1” (la madonna della chitarra), logo = foto profilo
  di @centralside_studio, striscia foto con le foto 1, 2 e 4 dello stesso
  carosello. Le foto 3 e 5 non sono usate. Nessuna scritta sotto le foto.

## Tracce: dentro al sito, senza limiti

Le tracce si ascoltano **dentro al sito**, con il player incorporato: l'artista
clicca la traccia nella sua lista, la ascolta lì, e sotto quella traccia scrive
la nota con le modifiche. Non apre mai un altro link, non esce mai dal sito.

Come funziona, in pratica:

1. Carichi l'audio su **Google Drive** (come fai già per i file).
2. Tasto destro sul file → **Condividi** → **“Chiunque abbia il link può
   visualizzare”** → **Copia link**.
3. Nel sito, nella cartella dell'artista, scrivi il titolo e **incolli il link
   Drive**. Fatto: la traccia compare nella sua lista e si ascolta dentro al sito.

**Perché così non ci sono limiti di tracce:** il file audio resta su Drive,
nel sito c'è solo il link. Puoi aggiungere quante tracce vuoi, non c'è un
numero massimo e lo spazio del sito non si riempie. Il caricamento diretto
sul sito resta solo come seconda scelta, per file piccoli (max 25 MB), perché
sul piano gratis di Render lo spazio è piccolo e si azzera ai riavvii.

**Quanto costa:** il sito in sé resta gratis (Render piano free). Google Drive
è gratis fino a **15 GB**. Se un giorno ti servisse più spazio, Google One
da **100 GB costa circa 20 € l'anno**. L'unica altra spesa possibile, se lo
vuoi, è il dominio `.it` (es. `centralsidestudio.it`), circa **12 € l'anno**.
Niente abbonamenti mensili, niente costi per traccia.

## Come metterlo online gratis (Render, piano free)

1. **Metti il progetto su GitHub.**
   Crea un repository (es. `central-side-studio`), carica tutta questa cartella
   (o usa Git da terminale: `git init`, `git add .`, `git commit`, `git push`).
2. **Crea un account gratis su [render.com](https://render.com)** (basta un'email,
   oppure accedi con GitHub).
3. **New → Web Service** → collega il repository GitHub.
   - Name: `central-side-studio`
   - Environment: `Node`
   - Build Command: `npm install`
   - Start Command: `node server.js`
   - Plan: **Free**
4. **Imposta la password del titolare**: in Environment aggiungi la variabile
   `OWNER_PASSWORD` con una password che scegli tu (es. una frase lunga).
   Impostala prima di girare il link del sito: senza questa variabile il
   sito usa una password iniziale nota, da cambiare subito.
   Il file `render.yaml` in questa cartella contiene già queste impostazioni:
   su Render puoi anche usare **New → Blueprint** e collegare il repository.
5. **Deploy** (parte da solo). Dopo qualche minuto il sito è online su
   `https://central-side-studio.onrender.com`: questo è il **sito privato
   di Alex** (vedi “Due siti” qui sotto). Per questo servizio imposta in
   Environment anche `SITE_MODE=owner`.

## Due siti: artisti e titolare

Stesso codice, stesso repository GitHub, **stesso database Turso**:
i due siti sono due servizi Render diversi che leggono e scrivono
sullo stesso database, quindi **artisti, prenotazioni, richieste e
notifiche sono condivisi e non si duplicano**. Quello che Alex crea
sul sito titolare lo vedono gli artisti sul loro sito, e viceversa.

- **Sito titolare — privato, solo Alex**: `https://central-side-studio.onrender.com/`
  con `SITE_MODE=owner`. Mostra solo l'area titolare, si entra con la
  password titolare (`OWNER_PASSWORD`). **Link privato: non girarlo
  agli artisti.** Le rotte artista sono bloccate (404) su questo sito.
- **Sito artisti — pubblico**: nuovo servizio Render con `SITE_MODE=artist`,
  indirizzo da comunicare dopo la creazione. Mostra solo l'area artisti
  e “Come lavoriamo”. I clienti entrano **solo con il codice** che Alex
  fornisce loro. Le rotte titolare sono bloccate (404) su questo sito.

Per creare il sito artisti (dopo il primo deploy):

1. Su Render → **New → Web Service** → collega lo **stesso repository**
   GitHub (`central-side-studio`).
2. Name a scelta (es. `central-side-artisti`), Environment `Node`,
   Build Command `npm install`, Start Command `node server.js`, Plan **Free**.
3. In Environment imposta le **stesse variabili** del sito titolare:
   `OWNER_PASSWORD` (la stessa password), `TURSO_DATABASE_URL` e
   `TURSO_AUTH_TOKEN` (lo stesso database), più `SITE_MODE=artist`.
4. Deploy: l'indirizzo nuovo è quello da girare agli artisti.

`SITE_MODE` accetta `artist`, `owner` o `both` (default `both` se non
impostata: in locale non cambia niente e si vedono entrambe le aree).
Il frontend legge la modalità da `GET /api/config` all'avvio.

> Nota sul piano free: dopo 15 minuti senza visite il servizio si "addormenta"
> e la prima apertura dopo può metterci ~30-60 secondi a svegliarsi. È normale
> ed è gratis.

## Database permanente: i dati non si perdono più (Turso, gratis)

Da dicembre 2026 il sito usa **Turso** (database libSQL ospitato, piano free)
invece del file SQLite locale. Con Turso artisti, codici, tracce, richieste,
prenotazioni e notifiche **sopravvivono a riavvii e redeploy** su Render:
il disco effimero del piano free non li tocca più.

**Il pulsante Backup resta comunque utile** come copia di sicurezza extra,
ma non è più l'unica cosa che salva i dati.

### Come attivarlo (una sola volta)

1. Crea un account gratis su [turso.tech](https://turso.tech) (basta un'email
   o GitHub) e crea un database, es. `central-side-studio`.
2. Nella dashboard Turso copia due valori: **Database URL**
   (es. `libsql://central-side-xxx.turso.io`) e **Auth Token**
   (crealo con `turso db tokens create <nome-db>` o dal pannello).
3. Su Render → servizio `central-side-studio` → **Environment** → aggiungi:
   - `TURSO_DATABASE_URL` = l'URL copiato
   - `TURSO_AUTH_TOKEN` = il token copiato
   Le stesse due variabili vanno messe **anche sul secondo servizio**
   (sito artisti), così entrambi usano lo stesso database.
4. **Manual Deploy → Deploy latest commit** (o aspetta il deploy automatico).
   Da quel momento il sito scrive su Turso.

**Senza queste due variabili** il sito funziona lo stesso, ma torna a usare
il file SQLite locale (in `DATA_DIR`): in locale va bene per provare, su
Render free i dati si perderebbero di nuovo ai riavvii. Per questo le due
variabili vanno impostate sul servizio live.

**Cosa resta effimero:** solo i piccoli file audio caricati direttamente
sul sito (max 25 MB, percorso secondario) — quelli stanno sul disco di
Render e si perdono ai riavvii. Le tracce su Google Drive (percorso
principale) non si perdono mai come file, perché restano su Drive.

## Primi passi (dopo il deploy)

1. Apri il tuo sito privato `https://central-side-studio.onrender.com/`
   (salvalo nei preferiti e **non girarlo agli artisti**) e entra con la
   password che hai impostato in `OWNER_PASSWORD`. Si apre direttamente
   l'accesso titolare: su questo sito c'è solo l'area titolare.
2. Scheda **Artisti** → scrivi il nome del primo artista (es. `Matteo`) →
   **Crea cartella**. Il sito mostra il codice, es. `CS-AB12CD`.
3. **Copia il codice** e mandalo all'artista su WhatsApp.
4. Nella sua cartella, **Aggiungi demo**: titolo + link Google Drive della
   traccia (vedi sopra). Se è un file piccolo, puoi anche caricarlo
   direttamente (max 25 MB).
5. L'artista apre il link del **sito artisti** (quello nuovo, non il tuo
   sito privato), mette il codice una volta sola e da quel momento
   entra diretto nella sua cartella: vede la lista delle sue demo, le ascolta
   dentro al sito e scrive le note sotto ogni traccia.

## Per gli artisti: salvare il sito nella Home dell'iPhone

1. Apri il link del sito artisti in **Safari** (non dentro WhatsApp/Instagram).
2. Tocca **Condividi** (il quadrato con la freccia in basso).
3. Tocca **“Aggiungi a Home”** → **Aggiungi**.
4. Ora c'è l'icona CENTRAL SIDE nella Home, come un'app: toccala per entrare
   diretto nella tua cartella (il codice resta salvato, non va rimesso).

## Struttura del progetto

```
server.js            Server Node.js (Node >= 22): database Turso (libSQL) se
                     TURSO_DATABASE_URL è impostata, altrimenti SQLite locale
package.json         Script di avvio + dipendenza @libsql/client (per Turso)
render.yaml          Configurazione deploy Render (piano free)
public/
  index.html         Pagina unica del sito
  app.js             Tutta la logica (artista + titolare)
  style.css          Grafica bianco/nero
  manifest.webmanifest  Per "Aggiungi a Home" su iPhone/Android
  img/               Foto Instagram locali (logo.jpg, slide-1.jpg, ...)
scripts/
  fetch-instagram-images.sh   Controllo foto mancanti + istruzioni
data/                Database SQLite (creato al primo avvio, vuoto)
```

## Foto Instagram

Le foto 1 e il logo sono già salvate in `public/img/` (scaricate dal post
https://www.instagram.com/p/DU235kgiGZk/). Le foto **2, 4 e 6** non si possono
scaricare in automatico perché Instagram non espone gli URL diretti delle
singole foto di un carosello: per aggiungerle, apri il post nel browser,
scorri il carosello, clic destro sull'immagine > “Salva immagine con nome”
e salvala in `public/img/` come `slide-2.jpg`, `slide-4.jpg`, `slide-6.jpg`.
Vedi `public/img/README-IMMAGINI.md` e `scripts/fetch-instagram-images.sh`.
Se un file manca, il sito lo nasconde da solo (il banner resta nero con
logo e titolo).

## Avvio in locale (per provare)

```bash
node server.js
# poi apri http://localhost:3000
```

Password titolare in locale: impostala con la variabile d'ambiente
`OWNER_PASSWORD`, es. `OWNER_PASSWORD=... node server.js`.

## Limiti del piano free (da sapere)

- Il servizio si addormenta dopo 15 minuti di inattività (prima apertura lenta).
- Con Turso impostato (vedi sopra) i dati NON si perdono a riavvii/redeploy.
  Senza Turso, il file SQLite locale si azzera ai riavvii → usa **Backup**
  nell'area titolare e scarica il JSON regolarmente.
- 750 ore/mese gratis (bastano per un servizio sempre acceso).
- Nessun dominio personalizzato incluso: il sito titolare è
  `https://central-side-studio.onrender.com`, il sito artisti ha un altro
  indirizzo (da comunicare dopo la creazione del secondo servizio).
  Il dominio `.it` si può collegare in un secondo momento, quando vuoi,
  senza rifare il sito.
