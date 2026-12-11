# CENTRAL SIDE Studio — sito web dello studio (versione gratuita)

Sito dello studio di registrazione **CENTRAL SIDE, Piazza Curtatone 147, Lucca**.
Ogni artista ha la sua **cartella privata** con le sue demo, può chiedere modifiche
sulle tracce e prenotare le sessioni in autonomia. Alex (titolare) vede tutto:
artisti, codici, richieste, prenotazioni e notifiche.

**Gratis, senza comprare un dominio**: si mette online sul piano free di Render
e si ottiene un indirizzo tipo `https://central-side-studio.onrender.com`,
da girare agli artisti.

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
   Senza questa variabile la password iniziale è `central-side`: **cambiala
   subito dopo il primo accesso**.
   Il file `render.yaml` in questa cartella contiene già queste impostazioni:
   su Render puoi anche usare **New → Blueprint** e collegare il repository.
5. **Deploy** (parte da solo). Dopo qualche minuto il sito è online su
   `https://central-side-studio.onrender.com` (il nome può cambiare se è già preso:
   Render te lo dice e ne scegli un altro).

> Nota sul piano free: dopo 15 minuti senza visite il servizio si "addormenta"
> e la prima apertura dopo può metterci ~30-60 secondi a svegliarsi. È normale
> ed è gratis. Inoltre il disco del piano free è **effimero**: se Render
> riavvia il servizio o fai un nuovo deploy, i dati (artisti, prenotazioni,
> audio caricati) si azzerano. Per questo c'è il **Backup** nell'area titolare:
> scarica il file JSON ogni tanto e conservalo. Le tracce Drive non si perdono
> comunque: il file resta su Google Drive e nel backup c'è solo il link, quindi
> dopo un ripristino tornano a suonare dentro al sito. Se vuoi dati permanenti senza
> pagare, l'alternativa è il database PostgreSQL gratuito di Render (scade dopo
> 90 giorni) oppure un piano a pagamento con disco persistente.

## Primi passi (dopo il deploy)

1. Apri il sito e vai in **“Accedi come titolare”**, entra con la password
   che hai impostato in `OWNER_PASSWORD`.
2. Scheda **Artisti** → scrivi il nome del primo artista (es. `Matteo`) →
   **Crea cartella**. Il sito mostra il codice, es. `CS-AB12CD`.
3. **Copia il codice** e mandalo all'artista su WhatsApp.
4. Nella sua cartella, **Aggiungi demo**: titolo + link Google Drive della
   traccia (vedi sopra). Se è un file piccolo, puoi anche caricarlo
   direttamente (max 25 MB).
5. L'artista apre il link, mette il codice una volta sola e da quel momento
   entra diretto nella sua cartella: vede la lista delle sue demo, le ascolta
   dentro al sito e scrive le note sotto ogni traccia.

## Per gli artisti: salvare il sito nella Home dell'iPhone

1. Apri il link del sito in **Safari** (non dentro WhatsApp/Instagram).
2. Tocca **Condividi** (il quadrato con la freccia in basso).
3. Tocca **“Aggiungi a Home”** → **Aggiungi**.
4. Ora c'è l'icona CENTRAL SIDE nella Home, come un'app: toccala per entrare
   diretto nella tua cartella (il codice resta salvato, non va rimesso).

## Struttura del progetto

```
server.js            Server Node.js senza dipendenze (usa node:sqlite, Node >= 22)
package.json         Solo script di avvio, nessuna libreria da installare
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

Password titolare iniziale in locale: `central-side` (cambiala con la
variabile d'ambiente `OWNER_PASSWORD`, es. `OWNER_PASSWORD=... node server.js`).

## Limiti del piano free (da sapere)

- Il servizio si addormenta dopo 15 minuti di inattività (prima apertura lenta).
- Disco effimero: i dati si perdono a ogni riavvio/redeploy → usa **Backup**
  nell'area titolare e scarica il JSON regolarmente.
- 750 ore/mese gratis (bastano per un servizio sempre acceso).
- Nessun dominio personalizzato incluso: l'indirizzo è
  `https://central-side-studio.onrender.com`. Il dominio `.it` si può
  collegare in un secondo momento, quando vuoi, senza rifare il sito.
