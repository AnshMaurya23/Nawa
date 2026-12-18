const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('./db');
const seed = require('./seed');
const { parseLink } = require('./links');

const PORT = process.env.PORT || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
// In production set JWT_SECRET. Without it a random secret is used and logins reset on restart.
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
if (IS_PROD && !process.env.JWT_SECRET) console.warn('[warn] JWT_SECRET not set; sessions will reset on restart.');

db.load();
seed(db);
const state = db.get();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '50kb' }));

// ---------- tiny in-memory rate limiter (per IP, per minute) ----------
const hits = new Map();
setInterval(() => hits.clear(), 60_000).unref();
function limit(max) {
  return (req, res, next) => {
    const k = req.ip + req.path;
    const n = (hits.get(k) || 0) + 1;
    hits.set(k, n);
    if (n > max) return res.status(429).json({ error: 'Too many requests, slow down.' });
    next();
  };
}

// ---------- helpers ----------
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const userById = (id) => state.users.find((u) => u.id === id);
const GENRES = ['Indie', 'Lo-fi', 'Hip Hop', 'Chill', 'Rock', 'Pop', 'Electronic', 'Jazz', 'Folk', 'Other'];

function auth(required = true) {
  return (req, res, next) => {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (token) {
      try { req.user = userById(jwt.verify(token, JWT_SECRET).id); } catch { /* ignore */ }
    }
    if (required && !req.user) return res.status(401).json({ error: 'Please log in.' });
    next();
  };
}

function songDTO(s, me) {
  const adder = userById(s.addedBy);
  return {
    id: s.id, title: s.title, artist: s.artist, genre: s.genre,
    provider: s.provider, embedId: s.embedId, url: s.url,
    likes: s.likes.length, liked: !!(me && s.likes.includes(me.id)),
    comments: state.comments.filter((c) => c.songId === s.id).length,
    addedBy: adder ? adder.username : 'unknown', createdAt: s.createdAt,
  };
}

// ---------- auth ----------
app.post('/api/auth/register', limit(10), async (req, res) => {
  const username = clean(req.body.username, 24);
  const password = String(req.body.password || '');
  if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) return res.status(400).json({ error: 'Username: 3-24 letters, numbers or _.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (state.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) return res.status(409).json({ error: 'Username already taken.' });
  const user = { id: db.nextId(), username, passwordHash: await bcrypt.hash(password, 10), createdAt: Date.now() };
  state.users.push(user);
  db.save();
  res.json({ token: jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '14d' }), user: { id: user.id, username } });
});

app.post('/api/auth/login', limit(20), async (req, res) => {
  const user = state.users.find((u) => u.username.toLowerCase() === clean(req.body.username, 24).toLowerCase());
  const ok = user && user.passwordHash !== '!' && (await bcrypt.compare(String(req.body.password || ''), user.passwordHash));
  if (!ok) return res.status(401).json({ error: 'Wrong username or password.' });
  res.json({ token: jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '14d' }), user: { id: user.id, username: user.username } });
});

app.get('/api/me', auth(), (req, res) => res.json({ id: req.user.id, username: req.user.username }));

// ---------- songs: discover + search ----------
app.get('/api/genres', (_req, res) => res.json(GENRES));

app.get('/api/songs', auth(false), (req, res) => {
  const q = clean(req.query.q, 60).toLowerCase();
  const genre = clean(req.query.genre, 20);
  const sort = req.query.sort === 'top' ? 'top' : 'new';
  let list = state.songs.filter((s) =>
    (!genre || s.genre.toLowerCase() === genre.toLowerCase()) &&
    (!q || s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q) || s.genre.toLowerCase().includes(q)));
  list = sort === 'top' ? list.sort((a, b) => b.likes.length - a.likes.length || b.createdAt - a.createdAt)
                        : list.sort((a, b) => b.createdAt - a.createdAt);
  res.json(list.slice(0, 100).map((s) => songDTO(s, req.user)));
});

app.post('/api/songs', auth(), limit(30), (req, res) => {
  const title = clean(req.body.title, 80), artist = clean(req.body.artist, 80);
  const genre = GENRES.includes(req.body.genre) ? req.body.genre : 'Other';
  if (!title || !artist) return res.status(400).json({ error: 'Title and artist are required.' });
  const link = req.body.link ? parseLink(req.body.link) : null;
  if (req.body.link && !link) return res.status(400).json({ error: 'Link must be a YouTube or Spotify URL.' });
  const song = { id: db.nextId(), title, artist, genre, provider: link?.provider || null, embedId: link?.embedId || null,
    url: link?.url || null, addedBy: req.user.id, likes: [], createdAt: Date.now() };
  state.songs.push(song);
  db.save();
  res.status(201).json(songDTO(song, req.user));
});

app.post('/api/songs/:id/like', auth(), (req, res) => {
  const s = state.songs.find((x) => x.id === +req.params.id);
  if (!s) return res.status(404).json({ error: 'Song not found.' });
  const i = s.likes.indexOf(req.user.id);
  i === -1 ? s.likes.push(req.user.id) : s.likes.splice(i, 1);
  db.save();
  res.json(songDTO(s, req.user));
});

// ---------- community: comments ----------
app.get('/api/songs/:id/comments', (req, res) => {
  const list = state.comments.filter((c) => c.songId === +req.params.id).sort((a, b) => a.createdAt - b.createdAt)
    .map((c) => ({ id: c.id, text: c.text, createdAt: c.createdAt, username: userById(c.userId)?.username || 'unknown' }));
  res.json(list);
});

app.post('/api/songs/:id/comments', auth(), limit(30), (req, res) => {
  const s = state.songs.find((x) => x.id === +req.params.id);
  const text = clean(req.body.text, 300);
  if (!s) return res.status(404).json({ error: 'Song not found.' });
  if (!text) return res.status(400).json({ error: 'Comment can\'t be empty.' });
  const c = { id: db.nextId(), songId: s.id, userId: req.user.id, text, createdAt: Date.now() };
  state.comments.push(c);
  db.save();
  res.status(201).json({ id: c.id, text, createdAt: c.createdAt, username: req.user.username });
});

// ---------- collections ----------
const collDTO = (c, me) => ({
  id: c.id, name: c.name, count: c.songIds.length,
  songs: c.songIds.map((id) => state.songs.find((s) => s.id === id)).filter(Boolean).map((s) => songDTO(s, me)),
});

app.get('/api/collections', auth(), (req, res) =>
  res.json(state.collections.filter((c) => c.userId === req.user.id).map((c) => collDTO(c, req.user))));

app.post('/api/collections', auth(), limit(30), (req, res) => {
  const name = clean(req.body.name, 40);
  if (!name) return res.status(400).json({ error: 'Give your collection a name.' });
  const c = { id: db.nextId(), userId: req.user.id, name, songIds: [], createdAt: Date.now() };
  state.collections.push(c);
  db.save();
  res.status(201).json(collDTO(c, req.user));
});

function ownColl(req, res) {
  const c = state.collections.find((x) => x.id === +req.params.id && x.userId === req.user.id);
  if (!c) res.status(404).json({ error: 'Collection not found.' });
  return c;
}

app.post('/api/collections/:id/songs', auth(), (req, res) => {
  const c = ownColl(req, res); if (!c) return;
  const songId = +req.body.songId;
  if (!state.songs.some((s) => s.id === songId)) return res.status(404).json({ error: 'Song not found.' });
  if (!c.songIds.includes(songId)) c.songIds.push(songId);
  db.save();
  res.json(collDTO(c, req.user));
});

app.delete('/api/collections/:id/songs/:songId', auth(), (req, res) => {
  const c = ownColl(req, res); if (!c) return;
  c.songIds = c.songIds.filter((id) => id !== +req.params.songId);
  db.save();
  res.json(collDTO(c, req.user));
});

app.delete('/api/collections/:id', auth(), (req, res) => {
  const c = ownColl(req, res); if (!c) return;
  state.collections = state.collections.filter((x) => x !== c);
  db.save();
  res.json({ ok: true });
});

// ---------- personalised feed ----------
// Score = genre affinity (likes weigh 3, collection saves weigh 2) + log-popularity + recency. Unseen songs only.
app.get('/api/feed', auth(), (req, res) => {
  const me = req.user.id, affinity = {};
  const bump = (s, w) => { affinity[s.genre] = (affinity[s.genre] || 0) + w; };
  state.songs.forEach((s) => s.likes.includes(me) && bump(s, 3));
  state.collections.filter((c) => c.userId === me).forEach((c) =>
    c.songIds.forEach((id) => { const s = state.songs.find((x) => x.id === id); if (s) bump(s, 2); }));
  const total = Object.values(affinity).reduce((a, b) => a + b, 0);
  const now = Date.now();
  const saved = new Set(state.collections.filter((c) => c.userId === me).flatMap((c) => c.songIds));
  const ranked = state.songs
    .filter((s) => !s.likes.includes(me) && !saved.has(s.id) && s.addedBy !== me)
    .map((s) => ({ s, score: (total ? (affinity[s.genre] || 0) / total : 0) * 5 + Math.log1p(s.likes.length)
      + Math.max(0, 1 - (now - s.createdAt) / (14 * 864e5)) }))
    .sort((a, b) => b.score - a.score).slice(0, 30);
  const top = Object.entries(affinity).sort((a, b) => b[1] - a[1]).map(([g]) => g).slice(0, 3);
  res.json({ basedOn: top, songs: ranked.map(({ s }) => songDTO(s, req.user)) });
});

// ---------- ops ----------
app.get('/api/health', (_req, res) => res.json({ ok: true, songs: state.songs.length, uptime: process.uptime() }));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

app.use(express.static(path.join(__dirname, 'public'), { maxAge: IS_PROD ? '1h' : 0 }));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Server error.' }); });

const server = app.listen(PORT, () => console.log(`Nawa running on http://localhost:${PORT}`));
const shutdown = () => { db.flush(); server.close(() => process.exit(0)); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
module.exports = server;
