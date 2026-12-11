// CENTRAL SIDE Studio — server senza dipendenze esterne.
// Node >= 22 (usa node:sqlite, incluso in Node). Nessun npm install necessario.
// Dati in un file SQLite (DATA_DIR o ./data/central.db). Audio in ./public/uploads (in locale)
// oppure in DATA_DIR/uploads su Render (vedi README per i limiti del piano free).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(DATA_DIR, 'uploads');
const PUBLIC_DIR = path.join(__dirname, 'public');
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || 'central-side';
// SITE_MODE: 'artist' = sito pubblico solo artisti, 'owner' = sito privato
// solo titolare, 'both' = tutto insieme (default: in locale non cambia niente).
// I due siti Render usano lo STESSO database Turso, quindi dati condivisi.
const _mode = (process.env.SITE_MODE || '').trim().toLowerCase();
const SITE_MODE = ['artist', 'owner', 'both'].includes(_mode) ? _mode : 'both';
const TZ = 'Europe/Rome';
const MAX_BODY = 30 * 1024 * 1024; // 30 MB (demo audio in base64)

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- Database: Turso (libSQL, hosted) se TURSO_DATABASE_URL è impostata,
// altrimenti SQLite locale (sviluppo / fallback). Con Turso i dati sopravvivono
// a riavvii e redeploy su Render: il file SQLite locale sul piano free è effimero.
// Env vars su Render: TURSO_DATABASE_URL (es. libsql://nome-utente.turso.io)
// e TURSO_AUTH_TOKEN. Nessuna credenziale va mai nel repo.
const TURSO_URL = (process.env.TURSO_DATABASE_URL || '').trim();
const TURSO_TOKEN = (process.env.TURSO_AUTH_TOKEN || '').trim();
let tursoClient = null;
if (TURSO_URL) {
  const { createClient } = await import('@libsql/client');
  tursoClient = createClient({ url: TURSO_URL, authToken: TURSO_TOKEN || undefined });
}
const localDb = tursoClient ? null : new DatabaseSync(path.join(DATA_DIR, 'central.db'));
async function dbGet(sql, ...args) {
  if (tursoClient) { const r = await tursoClient.execute({ sql, args }); return r.rows[0]; }
  return localDb.prepare(sql).get(...args);
}
async function dbAll(sql, ...args) {
  if (tursoClient) { const r = await tursoClient.execute({ sql, args }); return r.rows; }
  return localDb.prepare(sql).all(...args);
}
async function dbRun(sql, ...args) {
  if (tursoClient) { await tursoClient.execute({ sql, args }); return; }
  localDb.prepare(sql).run(...args);
}
async function dbExec(sql) {
  if (tursoClient) { await tursoClient.executeMultiple(sql); return; }
  localDb.exec(sql);
}
// Transazioni: su SQLite locale BEGIN/COMMIT reali; su Turso (HTTP) ogni
// istruzione è già atomica, quindi la transazione è un semplice passaggio.
async function withTxn(fn) {
  if (tursoClient) { await fn(); return; }
  localDb.exec('BEGIN');
  try { await fn(); localDb.exec('COMMIT'); } catch (e) { try { localDb.exec('ROLLBACK'); } catch {} throw e; }
}
await dbExec(`
CREATE TABLE IF NOT EXISTS artists (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT UNIQUE NOT NULL,
  code_active INTEGER NOT NULL DEFAULT 1, notes TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, kind TEXT NOT NULL, artist_id TEXT,
  expires_at INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tracks (
  id TEXT PRIMARY KEY, artist_id TEXT NOT NULL, title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'demo', filename TEXT, mime TEXT,
  size INTEGER DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS change_requests (
  id TEXT PRIMARY KEY, artist_id TEXT NOT NULL, track_id TEXT NOT NULL,
  part TEXT NOT NULL, note TEXT DEFAULT '', done INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY, artist_id TEXT NOT NULL, date TEXT NOT NULL,
  start_hour INTEGER NOT NULL, created_at TEXT NOT NULL,
  UNIQUE(date, start_hour)
);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY, type TEXT NOT NULL, text TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
`);

// Migrazione: tracce da Google Drive (versione definitiva).
// Colonne aggiunte se mancano: source ('upload' | 'drive'), drive_url, drive_id, embed_url.
for (const col of ['source TEXT', 'drive_url TEXT', 'drive_id TEXT', 'embed_url TEXT']) {
  try { await dbExec(`ALTER TABLE tracks ADD COLUMN ${col}`); } catch {}
}

// ---------- utilità ----------
const nowIso = () => new Date().toISOString();
const uid = () => crypto.randomBytes(12).toString('hex');
const token = () => crypto.randomBytes(32).toString('hex');
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
async function newCode() {
  for (let i = 0; i < 20; i++) {
    const c = 'CS-' + Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
    if (!await dbGet('SELECT 1 FROM artists WHERE code = ?', c)) return c;
  }
  return 'CS-' + crypto.randomBytes(4).toString('hex').toUpperCase();
}
async function notify(type, text) {
  await dbRun('INSERT INTO notifications (id, type, text, created_at) VALUES (?, ?, ?, ?)', uid(), type, text, nowIso());
}
function romeToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function weekdayRome(dateStr) { // 0 = domenica ... 6 = sabato
  const [y, m, d] = dateStr.split('-').map(Number);
  // Mezzogiorno UTC è pomeriggio in Italia: il giorno di calendario coincide.
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}
// --- Google Drive: dal link di condivisione all'ID file e al player incorporato ---
// Accetta: https://drive.google.com/file/d/<ID>/view..., .../open?id=<ID>,
// https://drive.google.com/uc?id=<ID>, oppure l'ID da solo.
// Il player incorporato è https://drive.google.com/file/d/<ID>/preview :
// si ascolta DENTRO il sito, l'artista non esce mai dal sito e non apre un altro link.
function parseDriveId(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  let m = s.match(/\/file\/d\/([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  m = s.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  m = s.match(/^([A-Za-z0-9_-]{25,})$/);
  if (m) return m[1];
  return null;
}
function driveEmbedUrl(id) { return id ? `https://drive.google.com/file/d/${id}/preview` : null; }

// --- Google Drive: import di una cartella intera (vista pubblica incorporata) ---
// Nessuna chiave API e nessun accesso nuovo: il server scarica la vista pubblica
// della cartella (https://drive.google.com/embeddedfolderview?id=<ID>) e legge
// nomi + ID dei file. La cartella deve essere condivisa "Chiunque abbia il
// link può visualizzare", altrimenti la vista è vuota o chiede l'accesso.
const AUDIO_EXTS = ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus'];
function parseDriveFolderId(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  let m = s.match(/\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  m = s.match(/embeddedfolderview\?id=([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  m = s.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  m = s.match(/^([A-Za-z0-9_-]{25,})$/);
  if (m) return m[1];
  return null;
}
function decodeHtmlEntities(s) {
  return String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
}
// Legge una vista incorporata di cartella Drive: restituisce i file audio
// direttamente dentro la cartella e gli ID delle sottocartelle. Le
// sottocartelle NON vengono seguite qui: lo fa fetchDriveFolderFiles, che
// entra ricorsivamente (max profondità 3) così l'import trova i pezzi anche
// quando ogni brano è in una sua sottocartella (es. cartella artista →
// cartella "Titolo brano" → progetto .flp + export mp3/wav).
function parseEmbeddedFolderView(html) {
  const files = [];
  const subfolders = [];
  const re = /<div class="flip-entry" id="entry-([A-Za-z0-9_-]+)"[\s\S]*?<a href="([^"]+)"[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g;
  let m;
  while ((m = re.exec(html))) {
    const href = m[2];
    if (/\/drive\/folders\/|embeddedfolderview/.test(href)) {
      // Sottocartella: ne serve solo l'ID, la segue fetchDriveFolderFiles.
      const subId = parseDriveFolderId(href) || m[1];
      if (subId && !subfolders.includes(subId)) subfolders.push(subId);
      continue;
    }
    const idFromHref = (href.match(/\/file\/d\/([A-Za-z0-9_-]{10,})/) || [])[1];
    const name = decodeHtmlEntities(m[3]).trim();
    const ext = name.split('.').pop().toLowerCase();
    if (!AUDIO_EXTS.includes(ext)) continue; // solo file audio
    const title = name.replace(/\.[^.]+$/, '').trim();
    if (!title) continue;
    files.push({ driveId: idFromHref || m[1], name, title });
  }
  return { files, subfolders };
}
// Base della vista incorporata: sovrascrivibile in test con DRIVE_EMBED_BASE.
const DRIVE_EMBED_BASE = (process.env.DRIVE_EMBED_BASE || 'https://drive.google.com').replace(/\/$/, '');
const DRIVE_IMPORT_MAX_DEPTH = 3; // cartella artista → brano → ... (max 3 livelli sotto la radice)
async function fetchDriveFolderFiles(folderId) {
  const visitedFolders = new Set();
  const seenFileIds = new Set();
  const out = [];
  async function fetchOne(id) {
    const url = `${DRIVE_EMBED_BASE}/embeddedfolderview?id=${id}#list`;
    let res;
    try {
      res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36' },
        signal: AbortSignal.timeout(20000), redirect: 'follow',
      });
    } catch (e) {
      throw new Error('Non riesco a raggiungere Google Drive in questo momento. Riprova tra poco.');
    }
    if (!res.ok) throw new Error('Cartella non trovata o non accessibile. Controlla il link e che la cartella sia condivisa con “Chiunque abbia il link può visualizzare”.');
    if (/accounts\.google\.com|ServiceLogin/.test(res.url)) throw new Error('La cartella non è condivisa pubblicamente. Su Drive: tasto destro sulla cartella → Condividi → “Chiunque abbia il link può visualizzare”.');
    const html = await res.text();
    if (/you need access|richiedi accesso|request access|need access/i.test(html)) throw new Error('La cartella non è condivisa pubblicamente. Su Drive: tasto destro sulla cartella → Condividi → “Chiunque abbia il link può visualizzare”.');
    return parseEmbeddedFolderView(html);
  }
  async function walk(id, depth) {
    if (depth > DRIVE_IMPORT_MAX_DEPTH || visitedFolders.has(id)) return;
    visitedFolders.add(id);
    const { files, subfolders } = await fetchOne(id);
    for (const f of files) {
      if (seenFileIds.has(f.driveId)) continue; // stesso file in due cartelle: una sola volta
      seenFileIds.add(f.driveId);
      out.push(f);
    }
    if (depth >= DRIVE_IMPORT_MAX_DEPTH) return;
    for (const sub of subfolders) {
      try { await walk(sub, depth + 1); }
      catch (e) { /* sottocartella non leggibile: si salta, il resto dell'import continua */ }
    }
  }
  await walk(folderId, 0);
  return out;
}

const SLOT_STARTS = [15, 17, 19, 21]; // sessioni da 2 ore, ultima 21:00-23:00
function slotError(dateStr, startHour) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr || '')) return 'Data non valida.';
  if (!SLOT_STARTS.includes(startHour)) return 'Orario non valido. Le sessioni iniziano alle 15, 17, 19 o 21.';
  if (weekdayRome(dateStr) === 0) return 'La domenica lo studio è chiuso.';
  if (dateStr < romeToday()) return 'Non puoi prenotare una data passata.';
  return null;
}
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('Corpo troppo grande (max 30 MB).')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const raw = await readBody(req);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw new Error('JSON non valido.'); }
}
async function artistFromToken(req) {
  const t = req.headers['x-artist-token'];
  if (!t) return null;
  const s = await dbGet("SELECT * FROM sessions WHERE token = ? AND kind = 'artist'", t);
  if (!s || s.expires_at < Date.now()) return null;
  const a = await dbGet('SELECT id, name, code_active FROM artists WHERE id = ?', s.artist_id);
  if (!a || !a.code_active) return null;
  return a;
}
async function ownerAuthed(req) {
  const t = req.headers['x-owner-token'];
  if (!t) return false;
  const s = await dbGet("SELECT * FROM sessions WHERE token = ? AND kind = 'owner'", t);
  return !!s && s.expires_at > Date.now();
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.ico': 'image/x-icon' };

function serveStatic(req, res, urlPath) {
  let p = decodeURIComponent(urlPath);
  if (p === '/') p = '/index.html';
  const file = path.join(PUBLIC_DIR, p);
  if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // File statico mancante (es. /img/slide-6.jpg): 404 vero, così il frontend
    // lo nasconde con onerror. Fallback alla home solo per percorsi senza estensione.
    if (path.extname(p)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Non trovato.'); return; }
    const index = path.join(PUBLIC_DIR, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME['.html'] });
    fs.createReadStream(index).pipe(res);
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}

// ---------- API ----------
async function handleApi(req, res, pathname) {
  const seg = pathname.split('/').filter(Boolean); // ['api', ...]
  const method = req.method;
  try {
    // --- salute ---
    if (method === 'GET' && pathname === '/api/health') return sendJson(res, 200, { ok: true });

    // --- modalità del sito (il frontend la legge all'avvio) ---
    if (method === 'GET' && pathname === '/api/config') return sendJson(res, 200, { mode: SITE_MODE });

    // --- blocco per modalità ---
    // Sito artisti: niente rotte titolare. Sito titolare: niente rotte artista
    // e niente slot pubblici. In 'both' tutto resta come prima.
    if (SITE_MODE === 'artist' && pathname.startsWith('/api/owner/')) return sendJson(res, 404, { error: 'Risorsa non trovata.' });
    if (SITE_MODE === 'owner' && (pathname.startsWith('/api/artist/') || pathname === '/api/public/slots')) return sendJson(res, 404, { error: 'Risorsa non trovata.' });

    // --- occupazione ANONIMA (visibile a tutti, senza nomi) ---
    if (method === 'GET' && pathname === '/api/public/occupancy') {
      const url = new URL(req.url, 'http://x');
      const from = url.searchParams.get('from') || romeToday();
      const to = url.searchParams.get('to') || from;
      const rows = await dbAll('SELECT date, start_hour AS startHour FROM bookings WHERE date >= ? AND date <= ? ORDER BY date, start_hour', from, to);
      return sendJson(res, 200, { occupied: rows.map((r) => ({ date: r.date, startHour: r.startHour, endHour: r.startHour + 2 })) });
    }
    if (method === 'GET' && pathname === '/api/public/slots') {
      const url = new URL(req.url, 'http://x');
      const date = url.searchParams.get('date');
      const err = date ? slotError(date, 15) : 'Serve una data.';
      const taken = new Set((await dbAll('SELECT start_hour FROM bookings WHERE date = ?', date || '')).map((r) => r.start_hour));
      const slots = SLOT_STARTS.map((h) => ({ startHour: h, endHour: h + 2, taken: taken.has(h) }));
      return sendJson(res, 200, { date, closed: err === 'La domenica lo studio è chiuso.', error: err && err !== 'La domenica lo studio è chiuso.' ? err : null, slots });
    }

    // --- login titolare ---
    if (method === 'POST' && pathname === '/api/owner/login') {
      const b = await readJson(req);
      if (b.password !== OWNER_PASSWORD) return sendJson(res, 401, { error: 'Password titolare non corretta.' });
      const t = token();
      await dbRun("INSERT INTO sessions (token, kind, expires_at, created_at) VALUES (?, 'owner', ?, ?)", t, Date.now() + 30 * 864e5, nowIso());
      return sendJson(res, 200, { token: t });
    }
    // --- login artista con codice ---
    if (method === 'POST' && pathname === '/api/artist/login') {
      const b = await readJson(req);
      const code = String(b.code || '').trim().toUpperCase();
      const a = await dbGet('SELECT * FROM artists WHERE code = ? AND code_active = 1', code);
      if (!a) return sendJson(res, 401, { error: 'Codice non valido. Controlla il codice che ti ha dato Alex.' });
      const t = token();
      await dbRun("INSERT INTO sessions (token, kind, artist_id, expires_at, created_at) VALUES (?, 'artist', ?, ?, ?)", t, a.id, Date.now() + 365 * 864e5, nowIso());
      return sendJson(res, 200, { token: t, artist: { id: a.id, name: a.name } });
    }

    // --- rotte artista (token) ---
    if (pathname.startsWith('/api/artist/') && pathname !== '/api/artist/login') {
      const artist = await artistFromToken(req);
      if (!artist) return sendJson(res, 401, { error: 'Sessione scaduta. Inserisci di nuovo il tuo codice.' });
      if (method === 'GET' && pathname === '/api/artist/me') return sendJson(res, 200, { artist });
      if (method === 'POST' && pathname === '/api/artist/logout') {
        await dbRun('DELETE FROM sessions WHERE token = ?', req.headers['x-artist-token']);
        return sendJson(res, 200, { ok: true });
      }
      if (method === 'GET' && pathname === '/api/artist/tracks') {
        const rows = await dbAll("SELECT id, title, status, filename, mime, size, COALESCE(source, 'upload') AS source, drive_url, drive_id, embed_url, created_at FROM tracks WHERE artist_id = ? ORDER BY title COLLATE NOCASE ASC, created_at ASC", artist.id);
        return sendJson(res, 200, { tracks: rows });
      }
      if (method === 'GET' && pathname.startsWith('/api/artist/tracks/') && pathname.endsWith('/audio')) {
        const id = pathname.split('/')[4];
        const tr = await dbGet('SELECT * FROM tracks WHERE id = ? AND artist_id = ?', id, artist.id);
        if (!tr) return sendJson(res, 404, { error: 'Audio non trovato.' });
        if (tr.source === 'drive') return sendJson(res, 400, { error: 'Questa traccia si ascolta con il player Drive incorporato nel sito.' });
        if (!tr.filename) return sendJson(res, 404, { error: 'Audio non trovato.' });
        const file = path.join(UPLOAD_DIR, tr.filename);
        if (!fs.existsSync(file)) return sendJson(res, 404, { error: 'File audio mancante sul server.' });
        res.writeHead(200, { 'Content-Type': tr.mime || 'audio/mpeg', 'Accept-Ranges': 'bytes' });
        fs.createReadStream(file).pipe(res);
        return;
      }
      // L'artista può rimuovere una traccia dalla sua cartella (es. già uscita
      // o non gli interessa più). Solo le proprie: se la traccia è di un altro
      // artista, per lui non esiste. Stessa pulizia dell'eliminazione lato
      // titolare (riga, richieste di modifica, file caricato), più una
      // notifica al titolare come per le cancellazioni di prenotazione.
      if (method === 'DELETE' && pathname.match(/^\/api\/artist\/tracks\/([^/]+)$/)) {
        const id = pathname.split('/')[4];
        const tr = await dbGet('SELECT * FROM tracks WHERE id = ? AND artist_id = ?', id, artist.id);
        if (!tr) return sendJson(res, 404, { error: 'Traccia non trovata.' });
        if (tr.filename) { try { fs.unlinkSync(path.join(UPLOAD_DIR, tr.filename)); } catch {} }
        await dbRun('DELETE FROM tracks WHERE id = ?', tr.id);
        await dbRun('DELETE FROM change_requests WHERE track_id = ?', tr.id);
        await notify('track_removed', `${artist.name} ha rimosso la traccia "${tr.title}" dalla sua cartella.`);
        return sendJson(res, 200, { ok: true });
      }
      if (method === 'GET' && pathname === '/api/artist/requests') {
        const rows = await dbAll(`SELECT cr.*, t.title AS track_title FROM change_requests cr JOIN tracks t ON t.id = cr.track_id WHERE cr.artist_id = ? ORDER BY cr.created_at DESC`, artist.id);
        return sendJson(res, 200, { requests: rows });
      }
      if (method === 'POST' && pathname === '/api/artist/requests') {
        const b = await readJson(req);
        const parts = ['doppia', 'voce', 'strofa', 'ritornello', 'mix', 'altro'];
        if (!parts.includes(b.part)) return sendJson(res, 400, { error: 'Scegli cosa vuoi cambiare: doppia, voce, strofa, ritornello, mix o altro.' });
        const tr = await dbGet('SELECT * FROM tracks WHERE id = ? AND artist_id = ?', b.trackId, artist.id);
        if (!tr) return sendJson(res, 404, { error: 'Traccia non trovata.' });
        const id = uid();
        await dbRun('INSERT INTO change_requests (id, artist_id, track_id, part, note, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, artist.id, tr.id, b.part, String(b.note || '').slice(0, 1000), nowIso());
        await notify('change_request', `${artist.name} chiede una modifica su "${tr.title}": ${b.part}${b.note ? ' — ' + String(b.note).slice(0, 200) : ''}`);
        return sendJson(res, 200, { ok: true, id });
      }
      if (method === 'GET' && pathname === '/api/artist/bookings') {
        const rows = await dbAll('SELECT id, date, start_hour AS startHour FROM bookings WHERE artist_id = ? AND date >= ? ORDER BY date, start_hour', artist.id, romeToday());
        return sendJson(res, 200, { bookings: rows.map((r) => ({ ...r, endHour: r.startHour + 2 })) });
      }
      if (method === 'POST' && pathname === '/api/artist/bookings') {
        const b = await readJson(req);
        const err = slotError(b.date, Number(b.startHour));
        if (err) return sendJson(res, 400, { error: err });
        const exists = await dbGet('SELECT 1 FROM bookings WHERE date = ? AND start_hour = ?', b.date, Number(b.startHour));
        if (exists) return sendJson(res, 409, { error: 'Quello slot è già occupato. Scegline un altro.' });
        const id = uid();
        await dbRun('INSERT INTO bookings (id, artist_id, date, start_hour, created_at) VALUES (?, ?, ?, ?, ?)', id, artist.id, b.date, Number(b.startHour), nowIso());
        await notify('booking', `${artist.name} ha prenotato una sessione: ${b.date}, ${b.startHour}:00–${Number(b.startHour) + 2}:00.`);
        return sendJson(res, 200, { ok: true, id });
      }
      if (method === 'DELETE' && pathname.startsWith('/api/artist/bookings/')) {
        const id = pathname.split('/')[4];
        const bk = await dbGet('SELECT * FROM bookings WHERE id = ? AND artist_id = ?', id, artist.id);
        if (!bk) return sendJson(res, 404, { error: 'Prenotazione non trovata.' });
        await dbRun('DELETE FROM bookings WHERE id = ?', id);
        await notify('booking_cancelled', `${artist.name} ha cancellato la sessione del ${bk.date}, ${bk.start_hour}:00.`);
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 404, { error: 'Risorsa non trovata.' });
    }

    // --- rotte titolare (token) ---
    if (pathname.startsWith('/api/owner/') && pathname !== '/api/owner/login') {
      if (!(await ownerAuthed(req))) return sendJson(res, 401, { error: 'Accesso titolare richiesto.' });
      if (method === 'GET' && pathname === '/api/owner/artists') {
        const rows = await dbAll(`SELECT a.*, (SELECT COUNT(*) FROM tracks t WHERE t.artist_id = a.id) AS track_count, (SELECT COUNT(*) FROM change_requests cr WHERE cr.artist_id = a.id AND cr.done = 0) AS open_requests FROM artists a ORDER BY a.name COLLATE NOCASE ASC, a.created_at ASC`);
        return sendJson(res, 200, { artists: rows });
      }
      if (method === 'POST' && pathname === '/api/owner/artists') {
        const b = await readJson(req);
        const name = String(b.name || '').trim();
        if (!name) return sendJson(res, 400, { error: 'Scrivi il nome dell’artista.' });
        const id = uid();
        const code = await newCode();
        await dbRun('INSERT INTO artists (id, name, code, created_at) VALUES (?, ?, ?, ?)', id, name, code, nowIso());
        return sendJson(res, 200, { artist: { id, name, code, code_active: 1 } });
      }
      const mArtist = pathname.match(/^\/api\/owner\/artists\/([^/]+)(?:\/(regenerate|revoke|unrevoke))?$/);
      if (mArtist) {
        const id = mArtist[1];
        const a = await dbGet('SELECT * FROM artists WHERE id = ?', id);
        if (!a) return sendJson(res, 404, { error: 'Artista non trovato.' });
        if (method === 'PATCH' && !mArtist[2]) {
          const b = await readJson(req);
          await dbRun('UPDATE artists SET name = COALESCE(?, name), notes = COALESCE(?, notes) WHERE id = ?', b.name ? String(b.name).trim() : null, b.notes !== undefined ? String(b.notes) : null, id);
          return sendJson(res, 200, { ok: true });
        }
        if (method === 'POST' && mArtist[2] === 'regenerate') {
          const code = await newCode();
          await dbRun('UPDATE artists SET code = ? WHERE id = ?', code, id);
          await dbRun("DELETE FROM sessions WHERE artist_id = ? AND kind = 'artist'", id);
          return sendJson(res, 200, { code });
        }
        if (method === 'POST' && mArtist[2] === 'revoke') {
          await dbRun('UPDATE artists SET code_active = 0 WHERE id = ?', id);
          await dbRun("DELETE FROM sessions WHERE artist_id = ? AND kind = 'artist'", id);
          return sendJson(res, 200, { ok: true });
        }
        if (method === 'POST' && mArtist[2] === 'unrevoke') {
          await dbRun('UPDATE artists SET code_active = 1 WHERE id = ?', id);
          return sendJson(res, 200, { ok: true });
        }
        if (method === 'DELETE') {
          for (const tr of await dbAll('SELECT filename FROM tracks WHERE artist_id = ?', id)) {
            if (tr.filename) { try { fs.unlinkSync(path.join(UPLOAD_DIR, tr.filename)); } catch {} }
          }
          await dbRun('DELETE FROM tracks WHERE artist_id = ?', id);
          await dbRun('DELETE FROM change_requests WHERE artist_id = ?', id);
          await dbRun('DELETE FROM bookings WHERE artist_id = ?', id);
          await dbRun("DELETE FROM sessions WHERE artist_id = ? AND kind = 'artist'", id);
          await dbRun('DELETE FROM artists WHERE id = ?', id);
          return sendJson(res, 200, { ok: true });
        }
      }
      if (method === 'GET' && pathname.match(/^\/api\/owner\/artists\/[^/]+\/tracks$/)) {
        const id = pathname.split('/')[4];
        const rows = await dbAll("SELECT id, title, status, filename, mime, size, COALESCE(source, 'upload') AS source, drive_url, drive_id, embed_url, created_at FROM tracks WHERE artist_id = ? ORDER BY title COLLATE NOCASE ASC, created_at ASC", id);
        return sendJson(res, 200, { tracks: rows });
      }
      if (method === 'POST' && pathname.match(/^\/api\/owner\/artists\/[^/]+\/tracks$/)) {
        const id = pathname.split('/')[4];
        const a = await dbGet('SELECT * FROM artists WHERE id = ?', id);
        if (!a) return sendJson(res, 404, { error: 'Artista non trovato.' });
        const b = await readJson(req);
        const title = String(b.title || '').trim();
        if (!title) return sendJson(res, 400, { error: 'Scrivi il titolo della traccia.' });
        // Percorso principale: Google Drive incorporato (tracce illimitate, nessun
        // limite di spazio sul sito: il file resta su Drive e si ascolta dentro il sito).
        const driveId = parseDriveId(b.driveUrl || b.driveLink || '');
        let filename = null, mime = null, size = 0, source = 'upload', driveUrl = null, embedUrl = null;
        if (driveId) {
          source = 'drive';
          driveUrl = String(b.driveUrl || b.driveLink).trim();
          embedUrl = driveEmbedUrl(driveId);
        } else if (b.driveUrl || b.driveLink) {
          return sendJson(res, 400, { error: 'Link Google Drive non riconosciuto. Incolla il link di condivisione del file (deve essere “Chiunque abbia il link può visualizzare”).' });
        } else if (b.audioBase64) {
          // Percorso secondario: caricamento diretto, solo file piccoli (max 25 MB).
          const buf = Buffer.from(b.audioBase64, 'base64');
          if (buf.length > 25 * 1024 * 1024) return sendJson(res, 400, { error: 'File audio troppo grande (max 25 MB). Per file grandi usa il link Google Drive.' });
          const ext = String(b.audioName || 'demo.mp3').split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
          filename = `${uid()}.${ext}`;
          fs.writeFileSync(path.join(UPLOAD_DIR, filename), buf);
          mime = b.mime || 'audio/mpeg';
          size = buf.length;
        } else {
          return sendJson(res, 400, { error: 'Incolla il link Google Drive della traccia, oppure carica un file audio (max 25 MB).' });
        }
        const tid = uid();
        await dbRun('INSERT INTO tracks (id, artist_id, title, status, filename, mime, size, source, drive_url, drive_id, embed_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', tid, id, title, 'demo', filename, mime, size, source, driveUrl, driveId, embedUrl, nowIso());
        return sendJson(res, 200, { ok: true, id: tid, source, embed_url: embedUrl });
      }
      // --- import da cartella Drive: tutti i pezzi insieme ---
      // POST /api/owner/artists/:id/import-folder { folderUrl }
      // Elenca i file audio della cartella pubblica (vista incorporata, senza
      // chiavi API) e li aggiunge come tracce Drive. Entra anche nelle
      // sottocartelle (max profondità 3): con la struttura artista → cartella
      // brano → export audio, i pezzi dentro le sottocartelle vengono
      // importati come gli altri. I file già presenti (stesso drive_id per
      // lo stesso artista) vengono saltati, così un secondo import della
      // stessa cartella non duplica niente. Il form del singolo pezzo resta
      // invariato e funzionante.
      if (method === 'POST' && pathname.match(/^\/api\/owner\/artists\/[^/]+\/import-folder$/)) {
        const id = pathname.split('/')[4];
        const a = await dbGet('SELECT * FROM artists WHERE id = ?', id);
        if (!a) return sendJson(res, 404, { error: 'Artista non trovato.' });
        const b = await readJson(req);
        const folderId = parseDriveFolderId(b.folderUrl || b.folderLink || '');
        if (!folderId) return sendJson(res, 400, { error: 'Link cartella non riconosciuto. Incolla il link di condivisione della cartella Drive (deve essere “Chiunque abbia il link può visualizzare”).' });
        let files;
        try { files = await fetchDriveFolderFiles(folderId); } catch (e) { return sendJson(res, 400, { error: e.message }); }
        if (!files.length) return sendJson(res, 400, { error: 'Nella cartella non ci sono file audio da importare. Controlla che la cartella sia condivisa con “Chiunque abbia il link può visualizzare” e che contenga file mp3, wav, flac, m4a, aac, ogg o opus.' });
        const MAX_IMPORT = 200;
        const truncated = files.length > MAX_IMPORT;
        const batch = files.slice(0, MAX_IMPORT);
        const existing = new Set((await dbAll('SELECT drive_id FROM tracks WHERE artist_id = ? AND drive_id IS NOT NULL', id)).map((r) => r.drive_id));
        const imported = [];
        let skipped = 0;
        for (const f of batch) {
          if (existing.has(f.driveId)) { skipped++; continue; }
          const tid = uid();
          const driveUrl = `https://drive.google.com/file/d/${f.driveId}/view`;
          await dbRun('INSERT INTO tracks (id, artist_id, title, status, filename, mime, size, source, drive_url, drive_id, embed_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', tid, id, f.title, 'demo', null, null, 0, 'drive', driveUrl, f.driveId, driveEmbedUrl(f.driveId), nowIso());
          existing.add(f.driveId);
          imported.push({ id: tid, title: f.title, drive_id: f.driveId });
        }
        return sendJson(res, 200, { ok: true, imported: imported.length, skipped, total: files.length, truncated, tracks: imported });
      }
      const mTrack = pathname.match(/^\/api\/owner\/tracks\/([^/]+)$/);
      if (mTrack) {
        const tr = await dbGet('SELECT * FROM tracks WHERE id = ?', mTrack[1]);
        if (!tr) return sendJson(res, 404, { error: 'Traccia non trovata.' });
        if (method === 'DELETE') {
          if (tr.filename) { try { fs.unlinkSync(path.join(UPLOAD_DIR, tr.filename)); } catch {} }
          await dbRun('DELETE FROM tracks WHERE id = ?', tr.id);
          await dbRun('DELETE FROM change_requests WHERE track_id = ?', tr.id);
          return sendJson(res, 200, { ok: true });
        }
        if (method === 'PATCH') {
          const b = await readJson(req);
          const st = ['demo', 'in lavorazione', 'definitiva'].includes(b.status) ? b.status : null;
          if (b.status && !st) return sendJson(res, 400, { error: 'Stato non valido.' });
          if (st) await dbRun('UPDATE tracks SET status = ? WHERE id = ?', st, tr.id);
          if (b.title) await dbRun('UPDATE tracks SET title = ? WHERE id = ?', String(b.title).trim(), tr.id);
          return sendJson(res, 200, { ok: true });
        }
      }
      if (method === 'GET' && pathname.startsWith('/api/owner/tracks/') && pathname.endsWith('/audio')) {
        const id = pathname.split('/')[4];
        const tr = await dbGet('SELECT * FROM tracks WHERE id = ?', id);
        if (!tr) return sendJson(res, 404, { error: 'Audio non trovato.' });
        if (tr.source === 'drive') return sendJson(res, 400, { error: 'Questa traccia si ascolta con il player Drive incorporato nel sito.' });
        if (!tr.filename) return sendJson(res, 404, { error: 'Audio non trovato.' });
        const file = path.join(UPLOAD_DIR, tr.filename);
        if (!fs.existsSync(file)) return sendJson(res, 404, { error: 'File audio mancante sul server.' });
        res.writeHead(200, { 'Content-Type': tr.mime || 'audio/mpeg' });
        fs.createReadStream(file).pipe(res);
        return;
      }
      if (method === 'GET' && pathname === '/api/owner/requests') {
        const rows = await dbAll(`SELECT cr.*, t.title AS track_title, a.name AS artist_name FROM change_requests cr JOIN tracks t ON t.id = cr.track_id JOIN artists a ON a.id = cr.artist_id ORDER BY cr.done ASC, cr.created_at DESC`);
        return sendJson(res, 200, { requests: rows });
      }
      const mReq = pathname.match(/^\/api\/owner\/requests\/([^/]+)$/);
      if (mReq && method === 'PATCH') {
        const b = await readJson(req);
        await dbRun('UPDATE change_requests SET done = ? WHERE id = ?', b.done ? 1 : 0, mReq[1]);
        return sendJson(res, 200, { ok: true });
      }
      if (method === 'GET' && pathname === '/api/owner/notifications') {
        const rows = await dbAll('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100');
        const unread = (await dbGet('SELECT COUNT(*) AS c FROM notifications WHERE is_read = 0')).c;
        return sendJson(res, 200, { notifications: rows, unread });
      }
      if (method === 'POST' && pathname === '/api/owner/notifications/read') {
        await dbRun('UPDATE notifications SET is_read = 1');
        return sendJson(res, 200, { ok: true });
      }
      if (method === 'GET' && pathname === '/api/owner/bookings') {
        const url = new URL(req.url, 'http://x');
        const from = url.searchParams.get('from') || romeToday();
        const to = url.searchParams.get('to') || from;
        const rows = await dbAll(`SELECT bk.id, bk.date, bk.start_hour AS startHour, a.name AS artist_name, a.id AS artist_id FROM bookings bk JOIN artists a ON a.id = bk.artist_id WHERE bk.date >= ? AND bk.date <= ? ORDER BY bk.date, bk.start_hour`, from, to);
        return sendJson(res, 200, { bookings: rows.map((r) => ({ ...r, endHour: r.startHour + 2 })) });
      }
      if (method === 'DELETE' && pathname.startsWith('/api/owner/bookings/')) {
        await dbRun('DELETE FROM bookings WHERE id = ?', pathname.split('/')[4]);
        return sendJson(res, 200, { ok: true });
      }
      // --- spostamento prenotazione da titolare (solo Alex) ---
      // PATCH /api/owner/bookings/:id { date, startHour }
      // Stesse regole degli slot artista: lun-sab 15/17/19/21, domenica chiuso,
      // niente date passate, niente doppi slot. La privacy non cambia:
      // l'occupazione pubblica resta anonima ("Occupato", senza nomi).
      if (method === 'PATCH' && pathname.startsWith('/api/owner/bookings/')) {
        const id = pathname.split('/')[4];
        const bk = await dbGet('SELECT * FROM bookings WHERE id = ?', id);
        if (!bk) return sendJson(res, 404, { error: 'Prenotazione non trovata.' });
        const b = await readJson(req);
        const date = String(b.date || '').trim();
        const startHour = Number(b.startHour);
        const err = slotError(date, startHour);
        if (err) return sendJson(res, 400, { error: err });
        // Stesso slot di partenza: niente da spostare, ma non è un errore.
        if (date === bk.date && startHour === bk.start_hour) {
          const a = await dbGet('SELECT name FROM artists WHERE id = ?', bk.artist_id);
          return sendJson(res, 200, { ok: true, booking: { id: bk.id, date: bk.date, startHour: bk.start_hour, endHour: bk.start_hour + 2, artist_name: a ? a.name : '' } });
        }
        const clash = await dbGet('SELECT 1 FROM bookings WHERE date = ? AND start_hour = ? AND id != ?', date, startHour, id);
        if (clash) return sendJson(res, 409, { error: 'Quello slot è già occupato. Scegline un altro.' });
        await dbRun('UPDATE bookings SET date = ?, start_hour = ? WHERE id = ?', date, startHour, id);
        const a = await dbGet('SELECT name FROM artists WHERE id = ?', bk.artist_id);
        await notify('booking_moved', `${a ? a.name : 'Artista'}: prenotazione spostata dal ${bk.date}, ${bk.start_hour}:00 al ${date}, ${startHour}:00–${startHour + 2}:00.`);
        return sendJson(res, 200, { ok: true, booking: { id, date, startHour, endHour: startHour + 2, artist_name: a ? a.name : '' } });
      }
      if (method === 'GET' && pathname === '/api/owner/backup') {
        const dump = {};
        for (const t of ['artists', 'tracks', 'change_requests', 'bookings', 'notifications']) {
          dump[t] = await dbAll(`SELECT * FROM ${t}`);
        }
        return sendJson(res, 200, { backup: dump, exported_at: nowIso() });
      }
      if (method === 'POST' && pathname === '/api/owner/restore') {
        const b = await readJson(req);
        const dump = b.backup;
        if (!dump || !Array.isArray(dump.artists)) return sendJson(res, 400, { error: 'Backup non valido.' });
        await withTxn(async () => {
          for (const t of ['notifications', 'bookings', 'change_requests', 'tracks', 'sessions', 'artists']) await dbRun(`DELETE FROM ${t}`);
          const cols = { artists: ['id', 'name', 'code', 'code_active', 'notes', 'created_at'], tracks: ['id', 'artist_id', 'title', 'status', 'filename', 'mime', 'size', 'source', 'drive_url', 'drive_id', 'embed_url', 'created_at'], change_requests: ['id', 'artist_id', 'track_id', 'part', 'note', 'done', 'created_at'], bookings: ['id', 'artist_id', 'date', 'start_hour', 'created_at'], notifications: ['id', 'type', 'text', 'is_read', 'created_at'] };
          for (const [t, cs] of Object.entries(cols)) {
            for (const row of dump[t] || []) {
              await dbRun(`INSERT INTO ${t} (${cs.join(',')}) VALUES (${cs.map(() => '?').join(',')})`, ...cs.map((c) => row[c] ?? null));
            }
          }
        });
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 404, { error: 'Risorsa non trovata.' });
    }
    return sendJson(res, 404, { error: 'Risorsa non trovata.' });
  } catch (e) {
    console.error(e);
    return sendJson(res, 500, { error: e.message || 'Errore del server.' });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) return handleApi(req, res, url.pathname);
  serveStatic(req, res, url.pathname);
});
server.listen(PORT, () => console.log(`CENTRAL SIDE Studio online su http://localhost:${PORT}`));
