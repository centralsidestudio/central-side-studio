// CENTRAL SIDE Studio — frontend (nessun framework).
const $ = (s) => document.querySelector(s);
const app = $('#app');
const logoutBtn = $('#logoutBtn');
const PARTS = ['doppia', 'voce', 'strofa', 'ritornello', 'mix', 'altro'];
const SLOT_LABEL = (h) => `${String(h).padStart(2, '0')}:00–${String(h + 2).padStart(2, '0')}:00`;

const store = {
  get artistToken() { return localStorage.getItem('cs_artist_token'); },
  set artistToken(v) { v ? localStorage.setItem('cs_artist_token', v) : localStorage.removeItem('cs_artist_token'); },
  get ownerToken() { return localStorage.getItem('cs_owner_token'); },
  set ownerToken(v) { v ? localStorage.setItem('cs_owner_token', v) : localStorage.removeItem('cs_owner_token'); },
};

async function api(path, opts = {}) {
  let res;
  try {
    res = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  } catch {
    // Nessun contatto col server (rete giù o servizio Render Free che si
    // sta svegliando): status 0, NON è un errore di login e non deve mai
    // far cancellare i token salvati.
    const e = new Error('Connessione al server non riuscita. Riprova tra qualche secondo.');
    e.status = 0;
    throw e;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(data.error || 'Errore di rete.');
    e.status = res.status;
    throw e;
  }
  return data;
}
const artistApi = (p, o = {}) => api(p, { ...o, headers: { 'X-Artist-Token': store.artistToken || '' } });
const ownerApi = (p, o = {}) => api(p, { ...o, headers: { 'X-Owner-Token': store.ownerToken || '' } });

// Solo un 401 vero (sessione scaduta o codice revocato/rigenerato) deve
// buttare fuori l'utente. Errori di rete (status 0) e 5xx — tipici mentre
// Render Free si sveglia dal sonno, soprattutto la mattina — non devono
// mai cancellare i token: altrimenti artisti e titolare devono reinserire
// codice/password a ogni risveglio del server.
const isAuthError = (e) => !!e && e.status === 401;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Riprova una chiamata finché il server non risponde (rete/5xx), coprendo
// il risveglio di Render Free (~50s). Un 401 non si riprova: va gestito
// subito da chi chiama. onWait, se presente, mostra lo stato d'attesa.
async function withWakeRetry(fn, onWait) {
  const delays = [2000, 3000, 5000, 8000, 12000, 15000, 15000]; // ~60s in tutto
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (isAuthError(e) || i >= delays.length) throw e;
      if (onWait) onWait();
      await sleep(delays[i]);
    }
  }
}
const WAKING_MSG = 'Un attimo, il sito si sta svegliando…';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Ordinamento alfabetico italiano (case-insensitive, accenti ignorati):
// cartelle degli artisti e brani dentro le cartelle si trovano per nome,
// non per ordine di creazione. Il server ordina già così; questo è il
// secondo livello di sicurezza lato client.
const byNameIT = (a, b) => String(a).localeCompare(String(b), 'it', { sensitivity: 'base' });
const fmtDate = (d) => { const [y, m, dd] = d.split('-'); return `${dd}/${m}/${y}`; };
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

function showErr(msg) { app.insertAdjacentHTML('afterbegin', `<div class="err">${esc(msg)}</div>`); }
function showOk(msg) { app.insertAdjacentHTML('afterbegin', `<div class="okmsg">${esc(msg)}</div>`); }

// Player Drive pigro: nel DOM iniziale va solo un segnaposto leggero.
// L'iframe (pesante, soprattutto su iPhone con centinaia di tracce) viene
// creato solo aprendo la tendina della traccia e rimosso alla chiusura,
// così in pagina resta al massimo il player che si sta davvero guardando.
function drivePlayerSlot(t) {
  return `<div class="drive-player-slot" data-embed-url="${esc(t.embed_url)}" data-title="${esc(t.title)}"></div>`;
}
function mountDrivePlayers(scope) {
  if (!scope) return;
  scope.querySelectorAll('.drive-player-slot').forEach((slot) => {
    if (slot.querySelector('iframe.drive-player')) return;
    const iframe = document.createElement('iframe');
    iframe.className = 'drive-player';
    iframe.src = slot.dataset.embedUrl;
    iframe.allow = 'autoplay';
    iframe.title = `Ascolta ${slot.dataset.title}`;
    slot.appendChild(iframe);
  });
}
function unmountDrivePlayers(scope) {
  if (!scope) return;
  scope.querySelectorAll('iframe.drive-player').forEach((iframe) => iframe.remove());
}

// ---------------- HOME ----------------
// SITE_MODE arriva dal server (/api/config): 'artist' = solo artisti,
// 'owner' = solo titolare, 'both' = entrambe (default).
let SITE_MODE = 'both';
function viewHome() {
  logoutBtn.style.display = 'none';
  const artistCard = SITE_MODE === 'owner' ? '' : `
    <div class="card">
      <h2>Area artisti</h2>
      <p class="muted">Hai registrato allo studio? Entra con il codice che ti ha dato Alex: lo metti una sola volta, poi resti loggato sul tuo telefono.</p>
      <div class="row"><button class="btn" id="goArtist">Entra con il tuo codice</button></div>
    </div>`;
  const ownerCard = SITE_MODE === 'artist' ? '' : `
    <div class="card">
      <h2>Area titolare</h2>
      <p class="muted">Solo per Alex: crea le cartelle degli artisti, carica le demo, vedi richieste e prenotazioni.</p>
      <div class="row"><button class="btn ghost" id="goOwner">Accedi come titolare</button></div>
    </div>`;
  app.innerHTML = `
    ${artistCard}
    ${ownerCard}
    <div class="card">
      <h2>Come lavoriamo</h2>
      <p class="muted">Tocca una voce per aprirla e scoprire come funziona lo studio, cosa è incluso e come si prenota.</p>
      <div class="acc" id="howAcc">
        <div class="acc-item">
          <button class="acc-btn" aria-expanded="false"><span>Come funziona una sessione</span><span class="acc-chev" aria-hidden="true">+</span></button>
          <div class="acc-panel" hidden>
            <p>Prenoti dal sito uno slot libero, lun–sab dalle 15:00 alle 23:00. Domenica chiuso. Registri in studio, in Piazza Curtatone 147 a Lucca, una traccia alla volta.</p>
          </div>
        </div>
        <div class="acc-item">
          <button class="acc-btn" aria-expanded="false"><span>Cosa è incluso nel prezzo</span><span class="acc-chev" aria-hidden="true">+</span></button>
          <div class="acc-panel" hidden>
            <p><strong>50&nbsp;€ a traccia finita</strong>, registrazione fino a 2 ore. Se chiudi prima, il prezzo non cambia. Dentro c’è un mix veloce per una demo pulita. Il mix definitivo è a parte, non è incluso.</p>
          </div>
        </div>
        <div class="acc-item">
          <button class="acc-btn" aria-expanded="false"><span>Revisioni</span><span class="acc-chev" aria-hidden="true">+</span></button>
          <div class="acc-panel" hidden>
            <p>Hai <strong>1 revisione inclusa, entro 7 giorni</strong> dalla consegna della demo. Serve per sistemare i dettagli. Ogni revisione extra costa <strong>15&nbsp;€</strong>.</p>
          </div>
        </div>
        <div class="acc-item">
          <button class="acc-btn" aria-expanded="false"><span>Ore extra</span><span class="acc-chev" aria-hidden="true">+</span></button>
          <div class="acc-panel" hidden>
            <p>L’ora extra costa <strong>25&nbsp;€</strong>. Se sfori il tempo prenotato, paghi l’ora extra o riprenoti un altro slot. Se arrivi con più di 15 minuti di ritardo, quel tempo è perso: non si recupera.</p>
            <p>L’ora extra si applica esclusivamente al prolungamento della sessione per il completamento della stessa traccia. Alla chiusura del brano — anche qualora avvenga prima della scadenza del tempo previsto — l’eventuale avvio di una nuova traccia viene considerato come una nuova sessione e pertanto tariffato a prezzo pieno, secondo il pacchetto standard.</p>
          </div>
        </div>
        <div class="acc-item">
          <button class="acc-btn" aria-expanded="false"><span>Le tue demo e le modifiche</span><span class="acc-chev" aria-hidden="true">+</span></button>
          <div class="acc-panel" hidden>
            <p>Ogni artista ha una <strong>cartella privata</strong>: si entra col codice personale. Le demo si ascoltano dentro al sito. Sotto ogni traccia scrivi cosa cambiare — doppia, voce, strofa, ritornello, mix o altro — e la richiesta arriva diretta allo studio.</p>
          </div>
        </div>
        <div class="acc-item">
          <button class="acc-btn" aria-expanded="false"><span>Prenotazioni e privacy</span><span class="acc-chev" aria-hidden="true">+</span></button>
          <div class="acc-panel" hidden>
            <p>Prenoti dal sito, solo sugli slot liberi. Quelli occupati si vedono solo come <strong>“Occupato”</strong>, senza nomi. I nomi li vede solo lo studio, per gestire le prenotazioni.</p>
          </div>
        </div>
        <div class="acc-item">
          <button class="acc-btn" aria-expanded="false"><span>Dove siamo e orari</span><span class="acc-chev" aria-hidden="true">+</span></button>
          <div class="acc-panel" hidden>
            <p><strong>CENTRAL SIDE Studio</strong>, Piazza Curtatone 147, Lucca. Aperto lun–sab 15:00–23:00. Domenica chiuso.</p>
          </div>
        </div>
      </div>
    </div>`;
  const goArtist = $('#goArtist');
  if (goArtist) goArtist.onclick = viewArtistLogin;
  const goOwner = $('#goOwner');
  if (goOwner) goOwner.onclick = viewOwnerLogin;
  // Fisarmonica "Come lavoriamo": una voce aperta alla volta.
  document.querySelectorAll('#howAcc .acc-btn').forEach((btn) => {
    btn.onclick = () => {
      const item = btn.closest('.acc-item');
      const panel = item.querySelector('.acc-panel');
      const isOpen = btn.getAttribute('aria-expanded') === 'true';
      document.querySelectorAll('#howAcc .acc-item').forEach((it) => {
        it.querySelector('.acc-btn').setAttribute('aria-expanded', 'false');
        it.querySelector('.acc-panel').hidden = true;
        it.classList.remove('open');
      });
      if (!isOpen) {
        btn.setAttribute('aria-expanded', 'true');
        panel.hidden = false;
        item.classList.add('open');
      }
    };
  });
}

// ---------------- ARTISTA ----------------
function viewArtistLogin() {
  app.innerHTML = `
    <div class="card">
      <h2>Entra con il tuo codice</h2>
      <p class="muted">Il codice te lo ha dato Alex (es. CS-ABC123). Lo inserisci una sola volta: poi resti loggato.</p>
      <label>Codice artista</label>
      <input id="code" placeholder="CS-XXXXXX" autocomplete="off" autocapitalize="characters">
      <div class="row"><button class="btn" id="loginBtn">Entra nella mia cartella</button>
      <button class="btn ghost" id="backBtn">Indietro</button></div>
      <div id="msg"></div>
    </div>`;
  $('#backBtn').onclick = viewHome;
  $('#loginBtn').onclick = async () => {
    const code = $('#code').value;
    try {
      const d = await withWakeRetry(
        () => api('/api/artist/login', { method: 'POST', body: JSON.stringify({ code }) }),
        () => { $('#msg').innerHTML = `<p class="muted">${WAKING_MSG}</p>`; },
      );
      store.artistToken = d.token;
      viewArtist(d.artist.name);
    } catch (e) { $('#msg').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  };
}

let artistName = '';
async function viewArtist(name) {
  artistName = name || artistName;
  logoutBtn.style.display = '';
  logoutBtn.onclick = async () => { try { await artistApi('/api/artist/logout', { method: 'POST' }); } catch {} store.artistToken = null; viewHome(); };
  app.innerHTML = `
    <div class="card"><h2>La tua cartella — ${esc(artistName)}</h2>
    <p class="muted">Vedi solo le tue demo e le tue prenotazioni. Nessun altro artista vede questa pagina.</p>
    <div class="tabs">
      <button data-tab="tracks" class="on">Le mie demo</button>
      <button data-tab="book">Prenota</button>
      <button data-tab="mybookings">Le mie prenotazioni</button>
      <button data-tab="requests">Le mie richieste</button>
    </div><div id="tab"></div></div>`;
  const tabEl = $('#tab');
  app.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => {
    app.querySelectorAll('.tabs button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    renderArtistTab(b.dataset.tab, tabEl);
  });
  renderArtistTab('tracks', tabEl);
}

// Caricamento di un tab artista: se il server si sta svegliando (rete/5xx)
// si aspetta e si riprova da soli, senza buttare fuori l'artista. Solo il
// 401 vero cancella il token (gestito in renderArtistTabOnce).
async function renderArtistTab(tab, el) {
  try {
    await withWakeRetry(() => renderArtistTabOnce(tab, el), () => { el.innerHTML = `<p class="muted">${WAKING_MSG}</p>`; });
  } catch (e) {
    el.innerHTML = `<div class="err">${esc(e.message)}</div><div class="row"><button class="btn small" id="tabRetry">Riprova</button></div>`;
    el.querySelector('#tabRetry').onclick = () => renderArtistTab(tab, el);
  }
}

async function renderArtistTabOnce(tab, el) {
  try {
    if (tab === 'tracks') {
      const { tracks } = await artistApi('/api/artist/tracks');
      tracks.sort((x, y) => byNameIT(x.title, y.title)); // brani in ordine alfabetico
      if (!tracks.length) {
        el.innerHTML = '<p class="muted">Ancora nessuna demo nella tua cartella. Alex le caricherà dopo le sessioni.</p>';
      } else {
        // Ogni traccia è una tendina chiusa di default: da chiusa si vedono
        // solo titolo e stato, così la lista resta corta e si trova subito
        // la traccia. Ogni tendina si apre/chiude da sola, indipendente.
        el.innerHTML = `<div class="acc">${tracks.map((t) => {
          // La traccia si ascolta DENTRO il sito: Drive incorporato (player Google Drive)
          // oppure file caricato. Mai un link che apre un'altra pagina.
          const player = t.source === 'drive' && t.embed_url
            ? `${drivePlayerSlot(t)}<p class="muted">Si ascolta qui dentro, senza uscire dal sito.</p>`
            : t.filename
              ? `<audio controls preload="none" src="/api/artist/tracks/${t.id}/audio"></audio>`
              : '<p class="muted">Audio non ancora caricato.</p>';
          return `<div class="acc-item track-acc">
            <button class="acc-btn" aria-expanded="false"><span class="track-head"><strong>${esc(t.title)}</strong> <span class="badge dim">${esc(t.status)}</span></span><span class="acc-chev" aria-hidden="true">+</span></button>
            <div class="acc-panel" hidden>
              ${player}
              <form class="reqForm" data-track="${t.id}">
                <label>Cosa vuoi cambiare?</label>
                <select name="part">${PARTS.map((p) => `<option>${p}</option>`).join('')}</select>
                <textarea name="note" rows="2" placeholder="Es. qui voglio cambiare la doppia, la voce più alta..."></textarea>
                <button class="btn small" type="submit">Invia richiesta ad Alex</button>
              </form>
              <div class="row" style="margin-top:8px"><button class="btn ghost small" data-remove-track="${t.id}" data-title="${esc(t.title)}">Rimuovi traccia</button></div>
            </div>
          </div>`;
        }).join('')}</div>`;
        el.querySelectorAll('.track-acc .acc-btn').forEach((btn) => {
          btn.onclick = () => {
            const item = btn.closest('.acc-item');
            const panel = item.querySelector('.acc-panel');
            const isOpen = btn.getAttribute('aria-expanded') === 'true';
            btn.setAttribute('aria-expanded', String(!isOpen));
            panel.hidden = isOpen;
            item.classList.toggle('open', !isOpen);
            if (isOpen) unmountDrivePlayers(panel); else mountDrivePlayers(panel);
          };
        });
      }
      el.querySelectorAll('.reqForm').forEach((f) => f.onsubmit = async (e) => {
        e.preventDefault();
        try {
          await artistApi('/api/artist/requests', { method: 'POST', body: JSON.stringify({ trackId: f.dataset.track, part: f.part.value, note: f.note.value }) });
          showOk('Richiesta inviata ad Alex.');
          renderArtistTab('tracks', el);
        } catch (err) { showErr(err.message); }
      });
      // Rimozione di una propria traccia dalla cartella (es. già uscita):
      // conferma prima, come l'eliminazione lato titolare, poi la lista
      // si ricarica da sola in ordine alfabetico.
      el.querySelectorAll('[data-remove-track]').forEach((b) => b.onclick = async () => {
        if (!confirm(`Rimuovere "${b.dataset.title}" dalla tua cartella?`)) return;
        try {
          await artistApi(`/api/artist/tracks/${b.dataset.removeTrack}`, { method: 'DELETE' });
          showOk('Traccia rimossa dalla tua cartella.');
          renderArtistTab('tracks', el);
        } catch (err) { showErr(err.message); }
      });
    }
    if (tab === 'book') {
      el.innerHTML = `
        <label>Giorno</label><input type="date" id="bDate" value="${todayStr()}" min="${todayStr()}">
        <div id="slots"></div><div id="bMsg"></div>`;
      const load = async () => {
        const date = $('#bDate').value;
        const box = $('#slots');
        let d;
        try {
          d = await withWakeRetry(() => api(`/api/public/slots?date=${date}`), () => { box.innerHTML = `<p class="muted">${WAKING_MSG}</p>`; });
        } catch (err) {
          box.innerHTML = `<div class="err">${esc(err.message)}</div><div class="row"><button class="btn small" id="slotsRetry">Riprova</button></div>`;
          box.querySelector('#slotsRetry').onclick = load;
          return;
        }
        if (d.closed) { box.innerHTML = '<p class="muted">La domenica lo studio è chiuso.</p>'; return; }
        box.innerHTML = d.slots.map((s) => `<button class="slot ${s.taken ? 'taken' : ''}" data-h="${s.startHour}" ${s.taken ? 'disabled' : ''}>${s.taken ? 'Occupato · ' : ''}${SLOT_LABEL(s.startHour)}</button>`).join('');
        box.querySelectorAll('.slot:not(.taken)').forEach((b) => b.onclick = async () => {
          try {
            await artistApi('/api/artist/bookings', { method: 'POST', body: JSON.stringify({ date, startHour: Number(b.dataset.h) }) });
            showOk(`Prenotato: ${fmtDate(date)}, ${SLOT_LABEL(Number(b.dataset.h))}.`);
            load();
          } catch (err) { $('#bMsg').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
        });
      };
      $('#bDate').onchange = load;
      load();
    }
    if (tab === 'mybookings') {
      const { bookings } = await artistApi('/api/artist/bookings');
      el.innerHTML = bookings.length ? '' : '<p class="muted">Nessuna prenotazione futura.</p>';
      bookings.forEach((b) => {
        el.insertAdjacentHTML('beforeend', `<div class="card"><strong>${fmtDate(b.date)}</strong> · ${SLOT_LABEL(b.startHour)}
          <div class="row"><button class="btn danger small" data-id="${b.id}">Cancella</button></div></div>`);
      });
      el.querySelectorAll('[data-id]').forEach((btn) => btn.onclick = async () => {
        if (!confirm('Cancellare questa prenotazione?')) return;
        try {
          await artistApi(`/api/artist/bookings/${btn.dataset.id}`, { method: 'DELETE' });
          renderArtistTab('mybookings', el);
        } catch (err) { showErr(err.message); }
      });
    }
    if (tab === 'requests') {
      const { requests } = await artistApi('/api/artist/requests');
      el.innerHTML = requests.length ? '' : '<p class="muted">Nessuna richiesta inviata.</p>';
      requests.forEach((r) => {
        el.insertAdjacentHTML('beforeend', `<div class="card"><strong>${esc(r.track_title)}</strong> — ${esc(r.part)}
          <span class="badge ${r.done ? '' : 'dim'}">${r.done ? 'Fatta' : 'Da fare'}</span>
          <p class="muted">${esc(r.note || '')}</p></div>`);
      });
    }
  } catch (e) {
    // Solo il 401 vero (sessione scaduta o codice revocato/rigenerato)
    // cancella il token e rimanda al login. Rete/5xx risalgono a
    // renderArtistTab, che aspetta il risveglio del server e riprova.
    if (isAuthError(e)) { store.artistToken = null; viewArtistLogin(); return; }
    throw e;
  }
}

// ---------------- TITOLARE ----------------
function viewOwnerLogin() {
  app.innerHTML = `
    <div class="card"><h2>Accesso titolare</h2>
    <label>Password titolare</label>
    <input id="pw" type="password" placeholder="Password">
    <div class="row"><button class="btn" id="loginBtn">Entra</button>
    <button class="btn ghost" id="backBtn">Indietro</button></div>
    <div id="msg"></div>
    <p class="muted">Se hai dimenticato la password, cambiala su Render &gt; Environment &gt; OWNER_PASSWORD.</p></div>`;
  $('#backBtn').onclick = viewHome;
  $('#loginBtn').onclick = async () => {
    const password = $('#pw').value;
    try {
      const d = await withWakeRetry(
        () => api('/api/owner/login', { method: 'POST', body: JSON.stringify({ password }) }),
        () => { $('#msg').innerHTML = `<p class="muted">${WAKING_MSG}</p>`; },
      );
      store.ownerToken = d.token;
      viewOwner();
    } catch (e) { $('#msg').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  };
}

async function viewOwner() {
  logoutBtn.style.display = '';
  logoutBtn.onclick = () => { store.ownerToken = null; viewHome(); };
  app.innerHTML = `
    <div class="card"><h2>Area titolare — CENTRAL SIDE</h2>
    <div class="tabs">
      <button data-tab="artists" class="on">Artisti</button>
      <button data-tab="requests">Richieste <span id="reqBadge"></span></button>
      <button data-tab="bookings">Prenotazioni</button>
      <button data-tab="notif">Notifiche <span id="notifBadge"></span></button>
      <button data-tab="backup">Backup</button>
    </div><div id="tab"></div></div>`;
  const tabEl = $('#tab');
  const refreshBadges = async () => {
    try {
      await withWakeRetry(async () => {
        const { requests } = await ownerApi('/api/owner/requests');
        const open = requests.filter((r) => !r.done).length;
        const reqBadge = $('#reqBadge');
        if (reqBadge) reqBadge.textContent = open ? `(${open})` : '';
        const { unread } = await ownerApi('/api/owner/notifications');
        const notifBadge = $('#notifBadge');
        if (notifBadge) notifBadge.textContent = unread ? `(${unread})` : '';
      });
    } catch {}
  };
  refreshBadges();
  app.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => {
    app.querySelectorAll('.tabs button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    renderOwnerTab(b.dataset.tab, tabEl, refreshBadges);
  });
  renderOwnerTab('artists', tabEl, refreshBadges);
}

// Tendine lato titolare: quali cartelle artista e quali tracce sono aperte.
// Vivono fuori dal render così sopravvivono ai ri-render della lista
// (dopo un'azione l'artista su cui si stava lavorando resta aperto).
const ownerOpenArtists = new Set();
const ownerOpenTracks = new Set();
function toggleOwnerAcc(btn, openSet, id) {
  const item = btn.closest('.acc-item');
  const panel = item.querySelector(':scope > .acc-panel');
  const isOpen = btn.getAttribute('aria-expanded') === 'true';
  btn.setAttribute('aria-expanded', String(!isOpen));
  panel.hidden = isOpen;
  item.classList.toggle('open', !isOpen);
  if (isOpen) openSet.delete(id); else openSet.add(id);
}

// Caricamento di un tab titolare: se il server si sta svegliando (rete/5xx)
// si aspetta e si riprova da soli, senza buttare fuori il titolare. Solo il
// 401 vero cancella il token (gestito in renderOwnerTabOnce).
async function renderOwnerTab(tab, el, refreshBadges) {
  try {
    await withWakeRetry(() => renderOwnerTabOnce(tab, el, refreshBadges), () => { el.innerHTML = `<p class="muted">${WAKING_MSG}</p>`; });
  } catch (e) {
    el.innerHTML = `<div class="err">${esc(e.message)}</div><div class="row"><button class="btn small" id="tabRetry">Riprova</button></div>`;
    el.querySelector('#tabRetry').onclick = () => renderOwnerTab(tab, el, refreshBadges);
  }
}

async function renderOwnerTabOnce(tab, el, refreshBadges) {
  try {
    if (tab === 'artists') {
      const { artists } = await ownerApi('/api/owner/artists');
      artists.sort((x, y) => byNameIT(x.name, y.name)); // cartelle in ordine alfabetico
      el.innerHTML = `
        <form id="newArtist"><label>Nuovo artista (solo il nome, il codice si genera da solo)</label>
        <div class="row"><input id="aName" placeholder="Nome artista" style="flex:1"><button class="btn" type="submit">Crea cartella</button></div></form>
        <div id="list" class="acc"></div>`;
      $('#newArtist').onsubmit = async (e) => {
        e.preventDefault();
        try {
          const d = await ownerApi('/api/owner/artists', { method: 'POST', body: JSON.stringify({ name: $('#aName').value }) });
          showOk(`Cartella creata per ${d.artist.name}. Codice: ${d.artist.code}`);
          renderOwnerTab('artists', el, refreshBadges);
        } catch (err) { showErr(err.message); }
      };
      const list = $('#list');
      if (!artists.length) list.innerHTML = '<p class="muted">Nessun artista ancora. Crea la prima cartella qui sopra.</p>';
      for (const a of artists) {
        const { tracks } = await ownerApi(`/api/owner/artists/${a.id}/tracks`);
        tracks.sort((x, y) => byNameIT(x.title, y.title)); // brani in ordine alfabetico
        // Ogni cartella artista è una tendina chiusa di default: da chiusa si
        // vedono solo nome, numero di tracce e richieste aperte, così con
        // tanti artisti la lista resta corta. Ogni tendina è indipendente.
        const aOpen = ownerOpenArtists.has(a.id);
        list.insertAdjacentHTML('beforeend', `<div class="acc-item artist-acc${aOpen ? ' open' : ''}" data-artist="${a.id}">
          <button class="acc-btn" aria-expanded="${aOpen}"><span class="track-head"><strong>${esc(a.name)}</strong> <span class="muted">· ${a.track_count} tracce · ${a.open_requests} richieste aperte</span>${a.code_active ? '' : ' <span class="badge dim">Codice revocato</span>'}</span><span class="acc-chev" aria-hidden="true">+</span></button>
          <div class="acc-panel"${aOpen ? '' : ' hidden'}>
          Codice: <span class="code">${esc(a.code)}</span>
          <div class="row" style="margin-top:8px">
            <button class="btn ghost small" data-act="copy" data-code="${esc(a.code)}">Copia codice</button>
            <button class="btn ghost small" data-act="regen" data-id="${a.id}">Rigenera codice</button>
            <button class="btn ghost small" data-act="revoke" data-id="${a.id}">${a.code_active ? 'Revoca codice' : 'Riattiva codice'}</button>
            <button class="btn danger small" data-act="del" data-id="${a.id}" data-name="${esc(a.name)}">Elimina cartella</button>
          </div>
          <h3>Demo in cartella</h3>
          ${tracks.length ? `<div class="acc">${tracks.map((t) => {
            // Ogni traccia è una tendina chiusa di default, come lato artista:
            // da chiusa si vedono solo titolo e stato.
            const tOpen = ownerOpenTracks.has(t.id);
            return `<div class="acc-item track-acc${tOpen ? ' open' : ''}" data-track="${t.id}">
            <button class="acc-btn" aria-expanded="${tOpen}"><span class="track-head"><strong>${esc(t.title)}</strong> <span class="badge dim">${esc(t.status)}</span> <span class="badge dim">${t.source === 'drive' ? 'Drive' : 'Caricata'}</span></span><span class="acc-chev" aria-hidden="true">+</span></button>
            <div class="acc-panel"${tOpen ? '' : ' hidden'}>
            ${t.source === 'drive' && t.embed_url ? drivePlayerSlot(t) : t.filename ? `<audio controls preload="none" src="/api/owner/tracks/${t.id}/audio"></audio>` : ''}
            <button class="btn ghost small" data-del-track="${t.id}">Elimina traccia</button></div>
          </div>`; }).join('')}</div>` : '<p class="muted">Nessuna demo caricata.</p>'}
          <form class="upForm" data-id="${a.id}">
            <label>Aggiungi una demo — link Google Drive (consigliato, tracce illimitate)</label>
            <input name="title" placeholder="Titolo traccia" required>
            <input name="driveUrl" placeholder="Incolla qui il link Google Drive della traccia" inputmode="url">
            <p class="muted">Su Drive: carica il file, tasto destro → Condividi → “Chiunque abbia il link può visualizzare”, poi Copia link e incollalo qui. La traccia si ascolta dentro il sito, l'artista non esce mai dal sito.</p>
            <label>oppure carica un file audio (solo file piccoli, max 25 MB)</label>
            <input name="audio" type="file" accept="audio/*">
            <button class="btn small" type="submit">Aggiungi demo</button></form>
          <form class="importForm" data-id="${a.id}">
            <label>Importa da cartella Drive — tutti i pezzi insieme</label>
            <input name="folderUrl" placeholder="Incolla qui il link della cartella Drive" inputmode="url" required>
            <p class="muted">Su Drive: condividi la cartella con “Chiunque abbia il link può visualizzare”, poi Copia link e incollalo qui. Importa tutti i file audio della cartella (mp3, wav, flac, m4a, aac, ogg, opus). I pezzi già presenti non vengono duplicati: puoi importare la stessa cartella più volte senza problemi.</p>
            <button class="btn small" type="submit">Importa tutti i pezzi</button>
            <div class="importMsg muted"></div></form>
          </div>
        </div>`);
      }
      // Tendine artista e traccia: ognuna si apre/chiude da sola, senza
      // chiudere le altre. Lo stato resta nel Set e viene ripristinato al
      // prossimo render (vedi aOpen / tOpen nel template qui sopra).
      // I player Drive esistono solo nelle tracce aperte e visibili: al
      // render iniziale si montano solo quelle già aperte in una cartella
      // artista aperta; chiudendo traccia o cartella vengono rimossi.
      list.querySelectorAll('.artist-acc.open .track-acc.open > .acc-panel').forEach(mountDrivePlayers);
      list.querySelectorAll('.artist-acc > .acc-btn').forEach((btn) => {
        btn.onclick = () => {
          const item = btn.closest('.artist-acc');
          toggleOwnerAcc(btn, ownerOpenArtists, item.dataset.artist);
          if (btn.getAttribute('aria-expanded') === 'true') {
            item.querySelectorAll('.track-acc.open > .acc-panel').forEach(mountDrivePlayers);
          } else {
            unmountDrivePlayers(item);
          }
        };
      });
      list.querySelectorAll('.track-acc > .acc-btn').forEach((btn) => {
        btn.onclick = () => {
          const item = btn.closest('.track-acc');
          const panel = item.querySelector(':scope > .acc-panel');
          toggleOwnerAcc(btn, ownerOpenTracks, item.dataset.track);
          if (btn.getAttribute('aria-expanded') === 'true') mountDrivePlayers(panel);
          else unmountDrivePlayers(panel);
        };
      });
      list.querySelectorAll('[data-act]').forEach((b) => b.onclick = async () => {
        const act = b.dataset.act;
        try {
          if (act === 'copy') { await navigator.clipboard.writeText(b.dataset.code); showOk('Codice copiato.'); return; }
          if (act === 'regen') { const d = await ownerApi(`/api/owner/artists/${b.dataset.id}/regenerate`, { method: 'POST' }); showOk(`Nuovo codice: ${d.code} (il vecchio non funziona più)`); }
          if (act === 'revoke') { await ownerApi(`/api/owner/artists/${b.dataset.id}/revoke`, { method: 'POST' }); showOk('Codice revocato: l’artista non entra più.'); }
          if (act === 'del') { if (!confirm(`Eliminare la cartella di ${b.dataset.name} con tutto il contenuto?`)) return; await ownerApi(`/api/owner/artists/${b.dataset.id}`, { method: 'DELETE' }); ownerOpenArtists.delete(b.dataset.id); showOk('Cartella eliminata.'); }
          renderOwnerTab('artists', el, refreshBadges);
        } catch (e) { showErr(e.message); }
      });
      list.querySelectorAll('[data-del-track]').forEach((b) => b.onclick = async () => {
        if (!confirm('Eliminare questa traccia?')) return;
        try {
          await ownerApi(`/api/owner/tracks/${b.dataset.delTrack}`, { method: 'DELETE' });
          ownerOpenTracks.delete(b.dataset.delTrack);
          renderOwnerTab('artists', el, refreshBadges);
        } catch (err) { showErr(err.message); }
      });
      list.querySelectorAll('.upForm').forEach((f) => f.onsubmit = async (e) => {
        e.preventDefault();
        const file = f.audio.files[0];
        let payload = { title: f.title.value, driveUrl: f.driveUrl.value.trim() };
        if (payload.driveUrl) {
          // Drive è il percorso principale: niente file da caricare.
          try {
            await ownerApi(`/api/owner/artists/${f.dataset.id}/tracks`, { method: 'POST', body: JSON.stringify(payload) });
            showOk('Demo aggiunta (Google Drive, si ascolta dentro il sito).');
            renderOwnerTab('artists', el, refreshBadges);
          } catch (err) { showErr(err.message); }
          return;
        }
        if (file) {
          const buf = await file.arrayBuffer();
          payload.audioBase64 = btoa(String.fromCharCode(...new Uint8Array(buf)));
          payload.audioName = file.name; payload.mime = file.type;
        }
        try {
          await ownerApi(`/api/owner/artists/${f.dataset.id}/tracks`, { method: 'POST', body: JSON.stringify(payload) });
          showOk('Demo caricata.');
          renderOwnerTab('artists', el, refreshBadges);
        } catch (err) { showErr(err.message); }
      });
      list.querySelectorAll('.importForm').forEach((f) => f.onsubmit = async (e) => {
        e.preventDefault();
        const msg = f.querySelector('.importMsg');
        msg.textContent = 'Import in corso…';
        try {
          const d = await ownerApi(`/api/owner/artists/${f.dataset.id}/import-folder`, { method: 'POST', body: JSON.stringify({ folderUrl: f.folderUrl.value.trim() }) });
          showOk(`Importati ${d.imported} pezzi${d.skipped ? ` · ${d.skipped} già presenti, saltati` : ''}${d.truncated ? ' · cartella molto grande: importati solo i primi 200' : ''}.`);
          renderOwnerTab('artists', el, refreshBadges);
        } catch (err) { msg.textContent = ''; showErr(err.message); }
      });
    }
    if (tab === 'requests') {
      const { requests } = await ownerApi('/api/owner/requests');
      el.innerHTML = requests.length ? '' : '<p class="muted">Nessuna richiesta di modifica.</p>';
      requests.forEach((r) => {
        el.insertAdjacentHTML('beforeend', `<div class="card"><strong>${esc(r.artist_name)}</strong> — ${esc(r.track_title)} · ${esc(r.part)}
          <span class="badge ${r.done ? '' : 'dim'}">${r.done ? 'Fatta' : 'Da fare'}</span>
          <p class="muted">${esc(r.note || '')} — ${new Date(r.created_at).toLocaleString('it-IT')}</p>
          <button class="btn small" data-id="${r.id}" data-done="${r.done ? 0 : 1}">${r.done ? 'Segna da fare' : 'Segna fatta'}</button></div>`);
      });
      el.querySelectorAll('[data-id]').forEach((b) => b.onclick = async () => {
        try {
          await ownerApi(`/api/owner/requests/${b.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ done: Number(b.dataset.done) }) });
          renderOwnerTab('requests', el, refreshBadges); refreshBadges();
        } catch (err) { showErr(err.message); }
      });
    }
    if (tab === 'bookings') {
      const from = todayStr(), to = addDays(from, 13);
      const { bookings } = await ownerApi(`/api/owner/bookings?from=${from}&to=${to}`);
      el.innerHTML = `<p class="muted">Prossimi 14 giorni (con i nomi degli artisti — solo tu li vedi).</p>` + (bookings.length ? '' : '<p class="muted">Nessuna prenotazione nei prossimi 14 giorni.</p>');
      bookings.forEach((b) => {
        el.insertAdjacentHTML('beforeend', `<div class="card"><strong>${fmtDate(b.date)}</strong> · ${SLOT_LABEL(b.startHour)} · <strong>${esc(b.artist_name)}</strong>
          <div class="row"><button class="btn small" data-move="${b.id}">Sposta</button>
          <button class="btn danger small" data-id="${b.id}">Cancella</button></div>
          <div class="moveForm" data-moveform="${b.id}" style="display:none; margin-top:8px">
            <label>Nuovo giorno</label><input type="date" value="${b.date}" min="${todayStr()}">
            <label>Nuovo orario</label><select>${[15, 17, 19, 21].map((h) => `<option value="${h}" ${h === b.startHour ? 'selected' : ''}>${SLOT_LABEL(h)}</option>`).join('')}</select>
            <div class="row"><button class="btn small" data-confirm-move="${b.id}">Conferma spostamento</button>
            <button class="btn ghost small" data-cancel-move="${b.id}">Annulla</button></div>
            <div class="moveMsg"></div>
          </div></div>`);
      });
      el.querySelectorAll('[data-id]').forEach((btn) => btn.onclick = async () => {
        if (!confirm('Cancellare questa prenotazione?')) return;
        try {
          await ownerApi(`/api/owner/bookings/${btn.dataset.id}`, { method: 'DELETE' });
          renderOwnerTab('bookings', el, refreshBadges);
        } catch (err) { showErr(err.message); }
      });
      el.querySelectorAll('[data-move]').forEach((btn) => btn.onclick = () => {
        const form = el.querySelector(`[data-moveform="${btn.dataset.move}"]`);
        form.style.display = form.style.display === 'none' ? '' : 'none';
      });
      el.querySelectorAll('[data-cancel-move]').forEach((btn) => btn.onclick = () => {
        el.querySelector(`[data-moveform="${btn.dataset.cancelMove}"]`).style.display = 'none';
      });
      el.querySelectorAll('[data-confirm-move]').forEach((btn) => btn.onclick = async () => {
        const form = el.querySelector(`[data-moveform="${btn.dataset.confirmMove}"]`);
        const date = form.querySelector('input[type="date"]').value;
        const startHour = Number(form.querySelector('select').value);
        const msg = form.querySelector('.moveMsg');
        try {
          const d = await ownerApi(`/api/owner/bookings/${btn.dataset.confirmMove}`, { method: 'PATCH', body: JSON.stringify({ date, startHour }) });
          showOk(`Spostata: ${esc(d.booking.artist_name)} — ${fmtDate(d.booking.date)}, ${SLOT_LABEL(d.booking.startHour)}.`);
          renderOwnerTab('bookings', el, refreshBadges);
        } catch (e) { msg.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
      });
    }
    if (tab === 'notif') {
      const { notifications, unread } = await ownerApi('/api/owner/notifications');
      el.innerHTML = `<p class="muted">${unread} da leggere.</p><div class="row"><button class="btn small" id="markRead">Segna tutte lette</button></div>` +
        (notifications.length ? '' : '<p class="muted">Nessuna notifica.</p>');
      notifications.forEach((n) => {
        el.insertAdjacentHTML('beforeend', `<div class="card" style="${n.is_read ? 'opacity:.6' : ''}">${esc(n.text)}<br><span class="muted">${new Date(n.created_at).toLocaleString('it-IT')}</span></div>`);
      });
      $('#markRead').onclick = async () => {
        try {
          await ownerApi('/api/owner/notifications/read', { method: 'POST' });
          renderOwnerTab('notif', el, refreshBadges); refreshBadges();
        } catch (err) { showErr(err.message); }
      };
    }
    if (tab === 'backup') {
      el.innerHTML = `<p class="muted">Sul piano gratuito di Render i dati si perdono se il servizio si riavvia o si fa un nuovo deploy. Scarica un backup ogni tanto e conservalo: con “Ripristina” lo rimetti dentro.</p>
        <div class="row"><button class="btn" id="dl">Scarica backup (JSON)</button></div>
        <label>Ripristina da un backup</label>
        <input type="file" id="up" accept=".json">
        <div id="bMsg"></div>`;
      $('#dl').onclick = async () => {
        try {
          const d = await ownerApi('/api/owner/backup');
          const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = 'central-side-backup.json'; a.click();
        } catch (err) { showErr(err.message); }
      };
      $('#up').onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        try {
          const dump = JSON.parse(await file.text());
          if (!confirm('Ripristinare questo backup? I dati attuali saranno sostituiti.')) return;
          await ownerApi('/api/owner/restore', { method: 'POST', body: JSON.stringify(dump) });
          $('#bMsg').innerHTML = '<div class="okmsg">Backup ripristinato.</div>';
        } catch (err) { $('#bMsg').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
      };
    }
  } catch (e) {
    // Solo il 401 vero (sessione scaduta) cancella il token e rimanda al
    // login. Rete/5xx risalgono a renderOwnerTab, che aspetta il
    // risveglio del server e riprova.
    if (isAuthError(e)) { store.ownerToken = null; viewOwnerLogin(); return; }
    throw e;
  }
}

// ---------------- avvio ----------------
function showWaking() {
  logoutBtn.style.display = 'none';
  app.innerHTML = `<div class="card"><h2>${WAKING_MSG}</h2><p class="muted">Ci vuole qualche secondo, non chiudere la pagina.</p></div>`;
}
(async () => {
  // Il server dice che sito è questo: artisti, titolare o entrambi.
  // Se si sta svegliando (Render Free) si aspetta e si riprova: mai
  // decidere la home, né buttare fuori l'utente, per un errore di rete.
  try {
    const c = await withWakeRetry(() => api('/api/config'), showWaking);
    if (c.mode) SITE_MODE = c.mode;
  } catch {}
  if (SITE_MODE === 'owner') {
    // Sito privato del titolare: niente area artisti. Se il token non è
    // più valido lo scopre renderOwnerTab (401) e rimanda al login; se il
    // server si sta svegliando, l'area aspetta e riprova senza sloggare.
    if (store.ownerToken) { viewOwner(); return; }
    viewOwnerLogin();
    return;
  }
  if (store.artistToken) {
    try {
      const d = await withWakeRetry(() => artistApi('/api/artist/me'), showWaking);
      viewArtist(d.artist.name);
      return;
    } catch (e) {
      // Solo il 401 vero (sessione scaduta o codice revocato/rigenerato)
      // cancella il token. Se il server non risponde nemmeno dopo i
      // tentativi si mostra la home ma il token resta salvato: alla
      // prossima apertura l'artista entra senza reinserire il codice.
      if (isAuthError(e)) store.artistToken = null;
    }
  }
  if (SITE_MODE !== 'artist' && store.ownerToken) { viewOwner(); return; }
  viewHome();
})();
