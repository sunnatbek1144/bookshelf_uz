const crypto = require('crypto');
const path = require('path');
const express = require('express');
const C = require('./config');
const { db, save } = require('./db');
const B = require('./bot');

const app = express();
app.use(express.json({ limit: '100kb' }));
app.use('/admin', express.static(path.join(__dirname, '..', 'public', 'admin')));
app.use('/app', express.static(path.join(__dirname, '..', 'public', 'app')));
app.get('/', (_, res) => res.redirect('/app/'));

/* ───── admin ───── */
const tokens = new Set();
app.post('/api/admin/login', (req, res) => {
  const p = String(req.body.password || '');
  if (!C.ADMIN_PASSWORD || p.length !== C.ADMIN_PASSWORD.length || !crypto.timingSafeEqual(Buffer.from(p), Buffer.from(C.ADMIN_PASSWORD))) return res.status(401).json({ error: 'Parol noto\'g\'ri' });
  const t = crypto.randomBytes(24).toString('hex'); tokens.add(t); res.json({ token: t });
});
const auth = (req, res, next) => (tokens.has(req.get('x-token')) ? next() : res.status(401).json({ error: 'auth' }));
const wrap = (fn) => async (req, res) => { try { res.json(await fn(req)); } catch (e) { res.status(500).json({ error: e.message }); } };
const slim = (u) => ({ id: u.id, name: u.name || u.first, username: u.username, phone: u.phone, refCount: u.refCount, weekRefs: u.weekRefs, coins: u.coins, banned: u.banned, regDone: u.regDone, visits: u.visits, joinedAt: u.joinedAt, lastSeen: u.lastSeen });

app.get('/api/admin/stats', auth, wrap(() => {
  const us = Object.values(db.users); const day = new Date().toISOString().slice(0, 10); const start = new Date(day).getTime();
  const cnt = (s) => db.listings.filter((l) => l.status === s).length;
  return {
    users: us.length, registered: us.filter((u) => u.regDone).length, today: us.filter((u) => u.joinedAt >= start).length,
    activeToday: us.filter((u) => u.lastDay === day).length, visits: us.reduce((s, u) => s + (u.visits || 0), 0),
    banned: us.filter((u) => u.banned).length, coins: us.reduce((s, u) => s + u.coins, 0), refs: us.reduce((s, u) => s + u.refCount, 0),
    listings: { pending: cnt('pending'), active: cnt('active'), sold: cnt('sold'), rejected: cnt('rejected') },
    wanted: db.wanted.filter((w) => w.status === 'active').length, contest: db.contest,
    top: us.filter((u) => u.refCount > 0).sort((a, b) => b.refCount - a.refCount).slice(0, 10).map(slim),
    weekTop: us.filter((u) => u.weekRefs > 0).sort((a, b) => b.weekRefs - a.weekRefs).slice(0, 10).map(slim),
    active: us.slice().sort((a, b) => b.visits - a.visits).slice(0, 10).map(slim),
  };
}));
app.get('/api/admin/users', auth, wrap((req) => {
  const q = String(req.query.q || '').toLowerCase();
  return Object.values(db.users).filter((u) => !q || `${u.name} ${u.first} ${u.username} ${u.phone} ${u.id}`.toLowerCase().includes(q)).sort((a, b) => b.joinedAt - a.joinedAt).slice(0, 200).map(slim);
}));
app.post('/api/admin/users/:id/ban', auth, wrap((req) => { const u = db.users[req.params.id]; u.banned = !!req.body.ban; save(); return { ok: true }; }));
app.post('/api/admin/users/:id/coins', auth, wrap((req) => { const u = db.users[req.params.id]; u.coins += Number(req.body.amount) || 0; save(); return { ok: true, coins: u.coins }; }));
app.get('/api/admin/listings', auth, wrap(() => db.listings.slice().reverse().slice(0, 200).map((l) => ({ id: l.id, owner: l.owner, status: l.status, region: l.region, city: l.city, books: l.books.map((b) => ({ title: b.title, price: b.price, photo: b.photo })), createdAt: l.createdAt, check: l.check }))));
app.post('/api/admin/listings/:id/:act', auth, wrap(async (req) => {
  const id = Number(req.params.id); const a = req.params.act;
  const ok = a === 'approve' ? await B.approveListing(id) : a === 'reject' ? await B.rejectListing(id) : a === 'sold' ? await B.markSold(id) : false;
  return { ok };
}));
app.get('/api/admin/photo/:id', async (req, res) => { if (!tokens.has(req.query.t)) return res.sendStatus(401); return sendPhoto(req, res); });
app.post('/api/admin/contest', auth, wrap((req) => { db.contest.title = String(req.body.title || ''); db.contest.author = String(req.body.author || ''); save(); return { ok: true }; }));
app.post('/api/admin/contest/draw', auth, wrap(async () => { const w = await B.drawWinner(); return { winner: w ? w.name : null }; }));
app.post('/api/admin/broadcast', auth, wrap(async (req) => { const t = String(req.body.text || '').trim(); if (!t) throw new Error('Matn bo\'sh'); return B.broadcast(t); }));
app.post('/api/admin/welcome', auth, wrap(async () => { await B.welcomePost(); return { ok: true }; }));

/* ───── mini app ───── */
function checkInit(initData) {
  try {
    const p = new URLSearchParams(initData); const hash = p.get('hash'); p.delete('hash');
    const str = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
    const secret = crypto.createHmac('sha256', 'WebAppData').update(C.BOT_TOKEN).digest();
    if (crypto.createHmac('sha256', secret).update(str).digest('hex') !== hash) return null;
    return JSON.parse(p.get('user'));
  } catch (_) { return null; }
}
app.get('/api/app/listings', wrap((req) => {
  const cat = req.query.cat || 'all'; const q = String(req.query.q || '').toLowerCase();
  return db.listings.filter((l) => ['active', 'sold'].includes(l.status) && (cat === 'all' || l.books.some((b) => b.cat === cat)) && (!q || l.books.some((b) => b.title.toLowerCase().includes(q))))
    .sort((a, b) => (a.status === b.status ? b.id - a.id : a.status === 'active' ? -1 : 1)).slice(0, 60)
    .map((l) => ({ id: l.id, status: l.status, owner: l.owner, region: l.region, city: l.city, books: l.books.map((b) => ({ title: b.title, price: b.price, cond: b.cond, defect: b.defect, cat: b.cat, photo: b.photo })) }));
}));
app.get('/api/app/me', wrap((req) => {
  const tu = checkInit(req.get('x-init-data') || ''); if (!tu) throw new Error('auth');
  const u = db.users[tu.id]; if (!u) throw new Error('Avval botda ro\'yxatdan o\'ting');
  return { name: u.name, coins: u.coins, refCount: u.refCount, weekRefs: u.weekRefs, min: C.MIN_REFS, link: `https://t.me/${C.BOT_USERNAME}?start=ref_${u.id}`, contest: { week: db.contest.week, title: db.contest.title, author: db.contest.author } };
}));
const fileCache = new Map();
async function sendPhoto(req, res) {
  try {
    const id = req.params.id; let url = fileCache.get(id);
    if (!url) { url = (await B.bot.telegram.getFileLink(id)).href; fileCache.set(id, url); }
    const r = await fetch(url); res.set('Content-Type', r.headers.get('content-type') || 'image/jpeg'); res.set('Cache-Control', 'public,max-age=86400');
    res.send(Buffer.from(await r.arrayBuffer()));
  } catch (_) { res.sendStatus(404); }
}
app.get('/api/photo/:id', sendPhoto);

exports.start = () => app.listen(C.PORT, () => console.log('🌐 Server: http://localhost:' + C.PORT + '  (admin: /admin/, mini app: /app/)'));
