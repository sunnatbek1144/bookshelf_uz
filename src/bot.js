const { Telegraf, Markup } = require('telegraf');
const cron = require('node-cron');
const C = require('./config');
const { db, save } = require('./db');

const bot = new Telegraf(C.BOT_TOKEN);
let BOT_USERNAME = C.BOT_USERNAME;

/* ───────────── yordamchilar ───────────── */
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (n) => Number(n).toLocaleString('en-US').replace(/,/g, ' ');
const pbar = (i, n, cells = 10) => { const f = Math.max(0, Math.min(cells, Math.round((i / n) * cells))); return '▰'.repeat(f) + '▱'.repeat(cells - f); };
const bold = (s) => [...s].map((c) => {
  const o = c.charCodeAt(0);
  if (o >= 65 && o <= 90) return String.fromCodePoint(0x1d5d4 + o - 65);
  if (o >= 97 && o <= 122) return String.fromCodePoint(0x1d5ee + o - 97);
  if (o >= 48 && o <= 57) return String.fromCodePoint(0x1d7ec + o - 48);
  return c;
}).join('');
const NUM = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];
const REACTIONS = ['🔥', '❤', '👍', '🎉', '🤩', '💯'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date().toISOString().slice(0, 10);
const refLink = (id) => `https://t.me/${BOT_USERNAME}?start=ref_${id}`;

const CATS = [
  { k: 'fan', t: '🔬 Fan' }, { k: 'til', t: '🗣 Til' }, { k: 'badiiy', t: '📖 Badiiy' },
  { k: 'diniy', t: '🕌 Diniy' }, { k: 'bolalar', t: '🧸 Bolalar' }, { k: 'biznes', t: '💼 Biznes' },
  { k: 'darslik', t: '🎓 Darslik' }, { k: 'boshqa', t: '📦 Boshqa' },
];
const catKey = (t) => (CATS.find((c) => c.t === t) || CATS[7]).k;
const REGIONS = ['Toshkent sh.', 'Toshkent v.', 'Samarqand', "Farg'ona", 'Andijon', 'Namangan', 'Buxoro', 'Xorazm',
  'Qashqadaryo', 'Surxondaryo', 'Jizzax', 'Sirdaryo', 'Navoiy', "Qoraqalpog'iston"];

const B = {
  market: '📚 Kitoblar bozori', search: '🔎 Qidirish', sell: "➕ E'lon berish", want: '🙋 Kitob kerak',
  mine: '📖 Kitoblarim', contest: '🏆 100 ta kitob', invite: "👥 Do'st taklif qilish", account: '🪙 Hisobim', help: 'ℹ️ Yordam',
};
const CANCEL = '❌ Bekor qilish';
const BACK = '⬅️ Ortga';

function mainMenu() {
  const rows = [[B.market, B.search], [B.sell, B.want], [B.mine, B.contest], [B.invite, B.account]];
  rows.push(C.WEBAPP_URL ? [Markup.button.webApp('📱 Mini App', C.WEBAPP_URL + '/app/'), B.help] : [B.help]);
  return Markup.keyboard(rows).resize();
}
const react = (chat, id) => bot.telegram.callApi('setMessageReaction', {
  chat_id: chat, message_id: id, reaction: [{ type: 'emoji', emoji: pick(REACTIONS) }],
}).catch(() => {});
const toAdmin = (text, extra = {}) => bot.telegram.sendMessage(C.ADMIN_ID, text, { parse_mode: 'HTML', disable_web_page_preview: true, ...extra }).catch((e) => console.error('admin:', e.message));
const userLine = (u) => `👤 <b>${esc(u.name || u.first)}</b> ${u.username ? '@' + esc(u.username) : ''}\n🆔 <code>${u.id}</code>${u.phone ? '\n📞 ' + esc(u.phone) : ''}`;

async function menu(ctx, text = '🏠 <b>Asosiy menyu</b>\nKerakli bo\'limni tanlang 👇') {
  return ctx.replyWithHTML(text, mainMenu());
}

/* ───────────── obuna tekshiruvi ───────────── */
const subCache = new Map();
let warnedNotAdmin = false;
async function missingChannels(userId, force = false) {
  const c = subCache.get(userId);
  if (!force && c && Date.now() - c.t < 20000) return c.missing;
  const missing = [];
  for (const ch of C.CHANNELS) {
    try {
      const m = await bot.telegram.getChatMember(ch.id, userId);
      if (['left', 'kicked'].includes(m.status)) missing.push(ch);
    } catch (e) {
      if (!warnedNotAdmin) { warnedNotAdmin = true; toAdmin(`⚠️ <b>${esc(ch.id)}</b> kanalida obunani tekshira olmadim: ${esc(e.message)}\nBotni kanalga <b>admin</b> qiling!`); }
    }
  }
  subCache.set(userId, { t: Date.now(), missing });
  return missing;
}
const subKeyboard = (missing) => Markup.inlineKeyboard([
  ...missing.map((c) => [Markup.button.url(`📢 ${c.title}`, c.url)]),
  [Markup.button.callback('✅ Obunani tekshirish', 'check_sub')],
]);

async function askSubscribe(ctx, missing, left) {
  const text = left
    ? `😔 <b>Siz kanaldan chiqib ketdingiz!</b>\n\nKanalga qayta obuna bo'lmaguningizcha botdan foydalana olmaysiz: e'lon berish, konkurs va boshqa imkoniyatlar yopiq.\n\n👇 Qayta obuna bo'ling:`
    : `📚 <b>${bold('BOOKSHELF UZ')}</b>\n<i>Kitoblar yangi egasini topadi.</i>\n\n${pbar(0, 3, 3)} <b>1/3-bosqich</b> • Obuna\n\nBotdan foydalanish uchun quyidagi kanallarga obuna bo'ling 👇`;
  return ctx.replyWithHTML(text, subKeyboard(missing));
}

/* ───────────── foydalanuvchi + himoya middleware ───────────── */
bot.use(async (ctx, next) => {
  if (ctx.chat?.type !== 'private' || !ctx.from) return next();
  const f = ctx.from;
  let u = db.users[f.id];
  if (!u) {
    const m = ctx.message?.text?.match(/^\/start ref_(\d+)/);
    u = db.users[f.id] = {
      id: f.id, first: f.first_name || '', username: f.username || '', name: '', phone: '',
      ref: m && Number(m[1]) !== f.id ? Number(m[1]) : null,
      refCount: 0, weekRefs: 0, coins: 0, banned: false, regDone: f.id === C.ADMIN_ID,
      joinedAt: Date.now(), lastSeen: 0, visits: 0, lastDay: '',
    };
  }
  u.username = f.username || '';
  u.first = f.first_name || '';
  if (Date.now() - u.lastSeen > 30 * 60 * 1000) u.visits++; // 30 daqiqadan keyin yangi "kirish"
  u.lastSeen = Date.now(); u.lastDay = today();
  save();

  if (u.banned) return ctx.reply('🚫 Siz botdan foydalanishdan chetlatilgansiz.');
  if (ctx.message?.message_id) react(ctx.chat.id, ctx.message.message_id);
  if (f.id === C.ADMIN_ID) return next();

  const isCheck = ctx.callbackQuery?.data === 'check_sub';
  const missing = await missingChannels(f.id, isCheck);
  if (missing.length) {
    if (isCheck) return ctx.answerCbQuery("❗ Hali barcha kanallarga obuna bo'lmagansiz", { show_alert: true });
    return askSubscribe(ctx, missing, u.regDone);
  }
  if (isCheck) { await ctx.answerCbQuery('✅ Rahmat!').catch(() => {}); await ctx.deleteMessage().catch(() => {}); }
  if (!u.regDone) return registration(ctx, u);
  return next();
});

/* ───────────── ro'yxatdan o'tish ───────────── */
async function registration(ctx, u) {
  if (!u.name) {
    const t = ctx.message?.text;
    if (u.awaiting === 'name' && t && !t.startsWith('/') && t.trim().length >= 3 && t.length <= 60) {
      u.name = t.trim(); save();
    } else {
      u.awaiting = 'name'; save();
      return ctx.replyWithHTML(`✅ Obuna tasdiqlandi!\n\n${pbar(2, 3, 3)} <b>2/3-bosqich</b> • Ism-familiya\n\n✍️ Ism va familiyangizni yozing:\n<i>Masalan: Sunnatbek Isroilov</i>`, Markup.removeKeyboard());
    }
  }
  if (!u.phone) {
    const c = ctx.message?.contact;
    if (c && c.user_id === u.id) { u.phone = c.phone_number; save(); }
    else {
      return ctx.replyWithHTML(`👍 Rahmat, <b>${esc(u.name)}</b>!\n\n${pbar(3, 3, 3)} <b>3/3-bosqich</b> • Telefon raqam\n\n📞 Pastdagi tugma orqali raqamingizni yuboring:`,
        Markup.keyboard([[Markup.button.contactRequest('📱 Raqamni yuborish')]]).resize().oneTime());
    }
  }
  u.regDone = true; u.awaiting = null; save();
  await ctx.replyWithHTML(`🎉 <b>Tabriklaymiz, ${esc(u.name)}!</b>\n\n${pbar(3, 3, 3)} <b>Ro'yxatdan o'tdingiz!</b>\n\n📚 Endi kitob sotib olishingiz, e'lon berishingiz va haftalik <b>«100 ta kitob»</b> konkursida qatnashishingiz mumkin.`, mainMenu());
  // referal
  const r = u.ref && db.users[u.ref];
  if (r && !u.refCounted) {
    u.refCounted = true; r.refCount++; r.weekRefs++; r.coins += C.COIN_PER_REF; save();
    bot.telegram.sendMessage(r.id, `🎉 <b>Do'stingiz qo'shildi!</b>\n👤 ${esc(u.name)}\n\n🪙 +${C.COIN_PER_REF} coin\n📆 Bu hafta: <b>${r.weekRefs}</b> ta ${r.weekRefs >= C.MIN_REFS ? '— konkursda qatnashyapsiz ✅' : `— konkurs uchun yana <b>${C.MIN_REFS - r.weekRefs}</b> ta kerak`}`, { parse_mode: 'HTML' }).catch(() => {});
  }
  toAdmin(`🆕 <b>Yangi foydalanuvchi</b>\n\n${userLine(u)}\n🔗 Taklif qilgan: ${r ? esc(r.name) + ' (' + r.id + ')' : '—'}\n👥 Jami: ${Object.keys(db.users).length}`,
    Markup.inlineKeyboard([[Markup.button.callback('🚫 Ban', `u_ban:${u.id}`), Markup.button.callback('🪙 +10 coin', `u_coin:${u.id}`)]]));
}

/* ───────────── katalog va e'lon matnlari ───────────── */
function caption(l) {
  const out = [`📚 <b>KITOB E'LONI</b> • #${l.id}`, ''];
  l.books.forEach((b, i) => {
    out.push(`${NUM[i]} <b>${esc(b.title)}</b>`, `   📊 ${esc(b.cond)}`, `   ⚠️ ${esc(b.defect)}`, `   💰 <b>${fmt(b.price)} so'm</b>`, '');
  });
  out.push(`📍 ${esc(l.region)}, ${esc(l.city)}`, `👤 Sotuvchi: ${esc(l.owner)}`, '');
  const tags = ['#sotiladi', ...new Set(l.books.map((b) => '#' + b.cat))];
  out.push(tags.join(' '), `🤖 @${BOT_USERNAME}`);
  return out.join('\n');
}
const statusLabel = (l) => (l.status === 'active' ? '✅ Bor' : '❌ Sotildi');
const listingKb = (l) => Markup.inlineKeyboard([
  [Markup.button.url('📩 Sotuvchiga yozish', `https://t.me/${l.owner.replace('@', '')}`)],
  [Markup.button.url('🛒 Botda ochish', `https://t.me/${BOT_USERNAME}?start=l_${l.id}`)],
]);

async function publishListing(l) {
  const cap = caption(l);
  const fits = cap.length <= 1000;
  if (l.books.length === 1) {
    const m = await bot.telegram.sendPhoto(C.MARKET, l.books[0].photo, { caption: fits ? cap : `📚 E'lon #${l.id}`, parse_mode: 'HTML', ...(fits ? listingKb(l) : {}) });
    l.msgId = m.message_id; react(C.MARKET, m.message_id);
    if (!fits) { const t = await bot.telegram.sendMessage(C.MARKET, cap, { parse_mode: 'HTML', reply_to_message_id: m.message_id, ...listingKb(l) }); l.textMsgId = t.message_id; react(C.MARKET, t.message_id); }
  } else {
    const media = l.books.map((b, i) => ({ type: 'photo', media: b.photo, ...(i === 0 ? { caption: fits ? cap : `📚 E'lon #${l.id}`, parse_mode: 'HTML' } : {}) }));
    const ms = await bot.telegram.sendMediaGroup(C.MARKET, media);
    l.msgId = ms[0].message_id; react(C.MARKET, l.msgId);
    const t = await bot.telegram.sendMessage(C.MARKET, fits ? `👆 E'lon #${l.id} — ${l.books.length} ta kitob` : cap, { parse_mode: 'HTML', reply_to_message_id: l.msgId, ...listingKb(l) });
    l.btnMsgId = t.message_id; if (!fits) l.textMsgId = t.message_id; react(C.MARKET, t.message_id);
  }
}
async function markSoldOnChannel(l) {
  const tag = '❌ <b>#SOTILDI</b>\n\n';
  try {
    if (l.textMsgId) await bot.telegram.editMessageText(C.MARKET, l.textMsgId, undefined, tag + caption(l), { parse_mode: 'HTML' });
    else {
      if (l.msgId) await bot.telegram.editMessageCaption(C.MARKET, l.msgId, undefined, tag + caption(l), { parse_mode: 'HTML' });
      if (l.btnMsgId) await bot.telegram.editMessageText(C.MARKET, l.btnMsgId, undefined, `❌ <b>#SOTILDI</b> • E'lon #${l.id}`, { parse_mode: 'HTML' });
    }
  } catch (e) { console.error('markSold:', e.message); }
}

async function sendListing(chatId, l, viewerId) {
  const cap = `${statusLabel(l)}  •  <b>E'lon #${l.id}</b>\n\n` + caption(l).split('\n').slice(2).join('\n');
  const kb = l.status === 'active'
    ? Markup.inlineKeyboard([[Markup.button.callback('🛒 Sotib olish', `buy:${l.id}`)], [Markup.button.url('📩 Sotuvchiga yozish', `https://t.me/${l.owner.replace('@', '')}`)]])
    : Markup.inlineKeyboard([[Markup.button.callback('❌ Sotilgan', 'noop')]]);
  if (l.books.length === 1 && cap.length < 1000) return bot.telegram.sendPhoto(chatId, l.books[0].photo, { caption: cap, parse_mode: 'HTML', ...kb });
  await bot.telegram.sendMediaGroup(chatId, l.books.map((b) => ({ type: 'photo', media: b.photo })));
  return bot.telegram.sendMessage(chatId, cap, { parse_mode: 'HTML', ...kb });
}
async function showListing(ctx, id) {
  const l = db.listings.find((x) => x.id === id && x.status !== 'pending' && x.status !== 'rejected');
  if (!l) return ctx.reply("😕 Bunday e'lon topilmadi.");
  return sendListing(ctx.chat.id, l);
}

/* ───────────── forma (ketma-ket savol-javob) mexanizmi ───────────── */
const flows = new Map();
function kbFor(step, f) {
  const rows = [];
  if (step.options) for (let i = 0; i < step.options.length; i += 2) rows.push(step.options.slice(i, i + 2));
  const extra = typeof step.extra === 'function' ? step.extra(f) : step.extra;
  if (extra) rows.push(extra);
  rows.push([BACK, CANCEL]);
  return Markup.keyboard(rows).resize();
}
async function ask(ctx) {
  const f = flows.get(ctx.from.id); const s = f.steps[f.i];
  const head = `${pbar(f.i + 1, f.steps.length)}  <b>${f.i + 1}/${f.steps.length}</b>\n\n`;
  return ctx.replyWithHTML(head + (typeof s.q === 'function' ? s.q(f) : s.q), kbFor(s, f));
}
function startFlow(ctx, type, steps, done, data = {}) {
  flows.set(ctx.from.id, { type, steps, i: 0, data: { _username: ctx.from.username ? '@' + ctx.from.username : '', ...data }, done });
  return ask(ctx);
}
bot.use(async (ctx, next) => {
  if (ctx.chat?.type !== 'private' || !ctx.message) return next();
  const f = flows.get(ctx.from.id);
  if (!f) return next();
  const t = ctx.message.text;
  if (t && t.startsWith('/')) { flows.delete(ctx.from.id); return next(); }
  if (t === CANCEL) { flows.delete(ctx.from.id); return menu(ctx, '✖️ Bekor qilindi.'); }
  if (t === BACK) { if (f.i > 0) f.i--; return ask(ctx); }
  const s = f.steps[f.i]; let val;
  if (s.kind === 'photo') {
    if (!ctx.message.photo) return ctx.reply('📸 Iltimos, rasm (surat) yuboring.');
    val = ctx.message.photo[ctx.message.photo.length - 1].file_id;
  } else {
    if (!t) return ctx.reply('✍️ Iltimos, matn yuboring.');
    val = t.trim();
    if (s.options && !s.options.includes(val)) return ctx.reply('👇 Pastdagi tugmalardan birini tanlang.');
    if (s.re && !s.re.test(val)) return ctx.reply(s.err || "❗ Noto'g'ri format.");
    if (s.kind === 'number') {
      const n = parseInt(val.replace(/\s/g, ''), 10);
      if (!(n >= 1000 && n <= 100000000)) return ctx.reply("💰 Narxni so'mda, raqam bilan yozing (masalan: 25000).");
      val = n;
    }
    if (val.length > 200) return ctx.reply("❗ Juda uzun, qisqaroq yozing.");
  }
  f.data[s.key] = val;
  if (s.after) s.after(f, val);
  f.i++;
  if (f.i >= f.steps.length) { flows.delete(ctx.from.id); return f.done(ctx, f.data); }
  return ask(ctx);
});

/* ---- e'lon berish ---- */
const COND = ['🆕 Yangidek', '👍 Yaxshi', "👌 O'rtacha", '⚠️ Eskirgan'];
function bookSteps(k, n) {
  const tag = n > 1 ? `📕 <b>${k}-kitob</b> (${n} tadan)\n\n` : '';
  return [
    { key: `p${k}`, kind: 'photo', q: `${tag}📸 Kitobning <b>aniq va yaqindan</b> olingan rasmini yuboring.` },
    { key: `t${k}`, q: `${tag}📖 Kitob <b>nomi va muallifini</b> yozing:\n<i>Masalan: «O'tkan kunlar» — Abdulla Qodiriy</i>` },
    { key: `c${k}`, options: CATS.map((c) => c.t), q: `${tag}🏷 Kitob <b>turkumini</b> tanlang:` },
    { key: `s${k}`, options: COND, q: `${tag}📊 Kitobning <b>holati</b> qanday?` },
    { key: `d${k}`, q: `${tag}⚠️ <b>Kamchilik yoki aybi</b> bo'lsa albatta yozing (yirtilgan, yozuv bor...).\nBo'lmasa: <code>Kamchiligi yo'q</code>` },
    { key: `m${k}`, kind: 'number', q: `${tag}💰 Kitob <b>narxi</b> (so'mda):\n<i>Masalan: 25000</i>` },
  ];
}
const sellTail = () => [
  { key: 'region', options: REGIONS, q: '📍 Qaysi <b>viloyatdasiz</b>?' },
  { key: 'city', q: '🏙 <b>Shahar yoki tuman</b> nomini yozing:' },
  { key: 'owner', re: /^@[A-Za-z0-9_]{4,32}$/, err: "❗ Username @ bilan boshlanishi kerak. Masalan: @sunnatbek8727", extra: (f) => (f.data._username ? [f.data._username] : null),
    q: '👤 Xaridorlar bog\'lanishi uchun <b>Telegram username</b>ingizni yozing:\n<i>Masalan: @sunnatbek8727</i>' },
  { key: 'check', kind: 'photo', q: (f) => `💳 <b>To'lov</b>\n\n📚 Kitoblar: <b>${f.data.count} ta</b>\n💰 Summa: <b>${fmt(C.PRICE * f.data.count)} so'm</b> (${fmt(C.PRICE)} so'm × ${f.data.count})\n\n💳 Karta: <code>${esc(C.CARD)}</code>\n${C.CARD_OWNER ? '👤 ' + esc(C.CARD_OWNER) + '\n' : ''}\nTo'lovni amalga oshirib, <b>chek (skrinshot)</b>ni yuboring 📸\n<i>Admin tekshirib, e'loningizni kanalga joylaydi.</i>` },
];
async function startSell(ctx) {
  const first = {
    key: 'count', options: ['1', '2', '3', '4', '5'],
    q: `➕ <b>E'lon berish</b>\n\n💰 Narx: <b>1 ta kitob = ${fmt(C.PRICE)} so'm</b>\n📌 Bitta e'londa <b>5 tagacha</b> kitob joylash mumkin.\n\n📚 Nechta kitob joylamoqchisiz?`,
    after: (f, v) => { const n = Number(v); const bs = []; for (let k = 1; k <= n; k++) bs.push(...bookSteps(k, n)); f.steps = [f.steps[0], ...bs, ...sellTail()]; },
  };
  return startFlow(ctx, 'sell', [first, ...sellTail()], finishSell);
}
async function finishSell(ctx, d) {
  const n = Number(d.count); const books = [];
  for (let k = 1; k <= n; k++) books.push({ photo: d[`p${k}`], title: d[`t${k}`], cat: catKey(d[`c${k}`]), cond: d[`s${k}`], defect: d[`d${k}`], price: d[`m${k}`] });
  const l = { id: ++db.seq.listing, ownerId: ctx.from.id, owner: d.owner, books, region: d.region, city: d.city, status: 'pending', check: d.check, createdAt: Date.now() };
  db.listings.push(l); save();
  await ctx.replyWithHTML(`✅ <b>E'loningiz qabul qilindi!</b>\n\n🧾 Raqam: <b>#${l.id}</b>\n⏳ Admin chekni tekshirmoqda. Tasdiqlangach e'lon kanalga joylanadi va sizga xabar beramiz.`, mainMenu());
  const u = db.users[ctx.from.id];
  await bot.telegram.sendPhoto(C.ADMIN_ID, l.check, {
    caption: `🧾 <b>Yangi e'lon #${l.id}</b> — chek\n\n${userLine(u)}\n📚 ${n} ta kitob • 💰 ${fmt(C.PRICE * n)} so'm`, parse_mode: 'HTML',
    ...Markup.inlineKeyboard([[Markup.button.callback('✅ Tasdiqlash', `ls_ok:${l.id}`), Markup.button.callback('❌ Rad etish', `ls_no:${l.id}`)]]),
  }).catch(() => {});
  sendListing(C.ADMIN_ID, { ...l, status: 'active' }).catch(() => {});
}
async function approveListing(id) {
  const l = db.listings.find((x) => x.id === id);
  if (!l || l.status !== 'pending') return false;
  await publishListing(l); l.status = 'active'; l.approvedAt = Date.now(); save();
  bot.telegram.sendMessage(l.ownerId, `🎉 <b>E'loningiz #${l.id} tasdiqlandi</b> va kanalga joylandi!\n📢 ${C.MARKET}\n\nKitob sotilgach «${B.mine}» bo'limidan <b>«Sotildi»</b> tugmasini bosing.`, { parse_mode: 'HTML' }).catch(() => {});
  return true;
}
async function rejectListing(id) {
  const l = db.listings.find((x) => x.id === id);
  if (!l || l.status !== 'pending') return false;
  l.status = 'rejected'; save();
  bot.telegram.sendMessage(l.ownerId, `😔 <b>E'lon #${l.id} tasdiqlanmadi.</b>\nSabab: chek topilmadi yoki ma'lumot noto'g'ri. Savol bo'lsa ${C.SUPPORT} ga yozing.`, { parse_mode: 'HTML' }).catch(() => {});
  return true;
}
async function markSold(id, byUser) {
  const l = db.listings.find((x) => x.id === id);
  if (!l || l.status !== 'active') return false;
  if (byUser && l.ownerId !== byUser) return false;
  l.status = 'sold'; l.soldAt = Date.now(); save(); await markSoldOnChannel(l); return true;
}

/* ---- kitob kerak ---- */
async function startWant(ctx) {
  const steps = [
    { key: 'title', q: '🙋 <b>Qaysi kitob kerak?</b>\nNomi va muallifini yozing:' },
    { key: 'cat', options: CATS.map((c) => c.t), q: '🏷 Kitob <b>turkumini</b> tanlang:' },
    { key: 'cond', options: ['🆕 Faqat yangi', '♻️ Ishlatilgan ham bo\'ladi', '🤷 Farqi yo\'q'], q: '📊 Qanday <b>holatda</b> bo\'lsa bo\'ladi?' },
    { key: 'budget', q: '💰 Qancha <b>narxgacha</b> olasiz? (so\'mda, masalan: 30000)' },
    ...sellTail().slice(0, 3),
  ];
  return startFlow(ctx, 'want', steps, async (c, d) => {
    const w = { id: ++db.seq.wanted, userId: c.from.id, title: d.title, cat: catKey(d.cat), cond: d.cond, budget: d.budget, region: d.region, city: d.city, owner: d.owner, status: 'pending', createdAt: Date.now() };
    db.wanted.push(w); save();
    await c.replyWithHTML(`✅ <b>So'rovingiz yuborildi!</b>\nAdmin tasdiqlagach kanalga joylanadi.`, mainMenu());
    toAdmin(`🙋 <b>Yangi «Kitob kerak» #${w.id}</b>\n\n${userLine(db.users[c.from.id])}\n\n${wantedText(w)}`,
      Markup.inlineKeyboard([[Markup.button.callback('✅ Tasdiqlash', `w_ok:${w.id}`), Markup.button.callback('❌ Rad etish', `w_no:${w.id}`)]]));
  });
}
const wantedText = (w) => `🙋 <b>KITOB KERAK</b> • #${w.id}\n\n📖 <b>${esc(w.title)}</b>\n📊 ${esc(w.cond)}\n💰 Byudjet: ${esc(w.budget)}\n📍 ${esc(w.region)}, ${esc(w.city)}\n👤 ${esc(w.owner)}\n\n#kerak #${w.cat}\n🤖 @${BOT_USERNAME}`;
async function approveWanted(id) {
  const w = db.wanted.find((x) => x.id === id);
  if (!w || w.status !== 'pending') return false;
  const m = await bot.telegram.sendMessage(C.MARKET, wantedText(w), { parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.url('📩 Menda bor — yozish', `https://t.me/${w.owner.replace('@', '')}`)]]) });
  w.msgId = m.message_id; w.status = 'active'; save(); react(C.MARKET, m.message_id);
  bot.telegram.sendMessage(w.userId, `🎉 So'rovingiz #${w.id} kanalga joylandi: ${C.MARKET}`).catch(() => {});
  return true;
}

/* ───────────── admin tugmalari ───────────── */
const isAdmin = (ctx) => ctx.from?.id === C.ADMIN_ID;
const doneMark = async (ctx, t) => { try { const isP = !!ctx.callbackQuery.message.photo; const old = ctx.callbackQuery.message.caption || ctx.callbackQuery.message.text || ''; await (isP ? ctx.editMessageCaption(old + '\n\n' + t, { parse_mode: undefined }) : ctx.editMessageText(old + '\n\n' + t)); } catch (_) {} };
bot.action(/^ls_(ok|no):(\d+)$/, async (ctx) => {
  if (!isAdmin(ctx)) return ctx.answerCbQuery('⛔');
  const id = Number(ctx.match[2]);
  try {
    const ok = ctx.match[1] === 'ok' ? await approveListing(id) : await rejectListing(id);
    await ctx.answerCbQuery(ok ? 'Bajarildi' : 'Allaqachon ko\'rib chiqilgan');
    if (ok) doneMark(ctx, ctx.match[1] === 'ok' ? '✅ TASDIQLANDI' : '❌ RAD ETILDI');
  } catch (e) { ctx.answerCbQuery('Xato: ' + e.message, { show_alert: true }); }
});
bot.action(/^w_(ok|no):(\d+)$/, async (ctx) => {
  if (!isAdmin(ctx)) return ctx.answerCbQuery('⛔');
  const w = db.wanted.find((x) => x.id === Number(ctx.match[2]));
  if (!w || w.status !== 'pending') return ctx.answerCbQuery('Allaqachon ko\'rib chiqilgan');
  if (ctx.match[1] === 'ok') await approveWanted(w.id).catch((e) => ctx.reply(e.message)); else { w.status = 'rejected'; save(); }
  ctx.answerCbQuery('Bajarildi'); doneMark(ctx, ctx.match[1] === 'ok' ? '✅ TASDIQLANDI' : '❌ RAD ETILDI');
});
bot.action(/^u_ban:(\d+)$/, async (ctx) => {
  if (!isAdmin(ctx)) return ctx.answerCbQuery('⛔');
  const u = db.users[ctx.match[1]]; if (!u) return ctx.answerCbQuery('Topilmadi');
  u.banned = !u.banned; save(); ctx.answerCbQuery(u.banned ? '🚫 Ban qilindi' : '✅ Ban olindi');
});
bot.action(/^u_coin:(\d+)$/, async (ctx) => {
  if (!isAdmin(ctx)) return ctx.answerCbQuery('⛔');
  const u = db.users[ctx.match[1]]; if (!u) return ctx.answerCbQuery('Topilmadi');
  u.coins += 10; save(); ctx.answerCbQuery('🪙 +10 coin berildi');
  bot.telegram.sendMessage(u.id, '🎁 Admin sizga <b>+10 coin</b> sovg\'a qildi!', { parse_mode: 'HTML' }).catch(() => {});
});
bot.action('check_sub', (ctx) => menu(ctx, '✅ <b>Obuna tasdiqlandi!</b> Botdan qayta foydalanishingiz mumkin.'));
bot.action('noop', (ctx) => ctx.answerCbQuery('❌ Bu kitob sotilgan'));

bot.command('admin', (ctx) => {
  if (!isAdmin(ctx)) return;
  const us = Object.values(db.users);
  return ctx.replyWithHTML(`🛠 <b>Admin</b>\n\n👥 Foydalanuvchilar: <b>${us.length}</b>\n📚 E'lonlar: <b>${db.listings.length}</b> (kutilmoqda: ${db.listings.filter((l) => l.status === 'pending').length})\n🏆 Hafta: <b>${db.contest.week}</b> • «${esc(db.contest.title || 'belgilanmagan')}»\n\n${C.WEBAPP_URL ? '🖥 Panel: ' + C.WEBAPP_URL + '/admin/\n' : ''}\n<b>Buyruqlar:</b>\n/kitob Nomi | Muallif — haftalik sovrin\n/salom_post — kanalga tanishtiruv posti\n/yutuq — konkursni hozir o'tkazish`);
});
bot.command('kitob', (ctx) => {
  if (!isAdmin(ctx)) return;
  const [t, a] = ctx.message.text.replace(/^\/kitob\s*/, '').split('|').map((s) => s.trim());
  if (!t) return ctx.reply('Format: /kitob Kitob nomi | Muallif');
  db.contest.title = t; db.contest.author = a || ''; save();
  ctx.reply(`✅ Bu haftalik sovrin: «${t}» — ${a || '—'}`);
});
bot.command('salom_post', async (ctx) => { if (isAdmin(ctx)) { await welcomePost().catch((e) => ctx.reply(e.message)); ctx.reply('✅ Kanalga joylandi'); } });
bot.command('yutuq', async (ctx) => { if (isAdmin(ctx)) drawWinner(); });

/* ───────────── asosiy menyu ───────────── */
bot.start(async (ctx) => {
  const p = ctx.startPayload;
  if (p?.startsWith('l_')) return showListing(ctx, Number(p.slice(2)));
  const u = db.users[ctx.from.id];
  return menu(ctx, `👋 <b>Assalomu alaykum, ${esc(u.name || u.first)}!</b>\n\n📚 <b>${bold('BOOKSHELF UZ')}</b> — kitoblar yangi egasini topadigan joy.\n\n🛒 Arzon kitob toping • ➕ E'lon bering • 🏆 Haftalik konkursda kitob yuting`);
});

bot.hears(B.help, (ctx) => ctx.replyWithHTML(`ℹ️ <b>Yordam</b>\n\n📚 <b>Bozor</b> — kitoblarni turkum bo'yicha ko'ring\n🔎 <b>Qidirish</b> — nom yoki muallif bo'yicha\n➕ <b>E'lon</b> — 1 kitob = ${fmt(C.PRICE)} so'm (5 tagacha)\n🙋 <b>Kitob kerak</b> — topolmagan kitobingiz uchun so'rov\n🏆 <b>100 ta kitob</b> — haftalik konkurs\n\n📢 Kanal: ${C.MARKET}\n👨‍💻 Admin: ${C.SUPPORT}`));

/* ---- bozor ---- */
const PAGE = 6;
function activeBy(cat) { return db.listings.filter((l) => l.status === 'active' && (cat === 'all' || l.books.some((b) => b.cat === cat))).sort((a, b) => b.id - a.id); }
function pageView(cat, page) {
  const all = activeBy(cat); const pages = Math.max(1, Math.ceil(all.length / PAGE));
  page = Math.min(Math.max(0, page), pages - 1);
  const items = all.slice(page * PAGE, page * PAGE + PAGE);
  const title = cat === 'all' ? '🌐 Hammasi' : (CATS.find((c) => c.k === cat) || {}).t;
  const rows = items.map((l) => [Markup.button.callback(`✅ #${l.id} • ${l.books[0].title.slice(0, 28)}${l.books.length > 1 ? ` +${l.books.length - 1}` : ''} • ${fmt(l.books[0].price)}`, `view:${l.id}`)]);
  const nav = []; if (page > 0) nav.push(Markup.button.callback('⬅️', `cat:${cat}:${page - 1}`)); nav.push(Markup.button.callback(`${page + 1}/${pages}`, 'noop2')); if (page < pages - 1) nav.push(Markup.button.callback('➡️', `cat:${cat}:${page + 1}`));
  rows.push(nav, [Markup.button.callback('🔙 Turkumlar', 'cats')]);
  return { text: `${title}\n\n${all.length ? `Sotuvda: <b>${all.length}</b> ta e'lon 👇` : "😕 Hozircha bu turkumda e'lon yo'q."}`, kb: Markup.inlineKeyboard(rows) };
}
const catsKb = () => Markup.inlineKeyboard([
  ...Array.from({ length: 4 }, (_, i) => CATS.slice(i * 2, i * 2 + 2).map((c) => Markup.button.callback(`${c.t} #${c.k}`, `cat:${c.k}:0`))),
  [Markup.button.callback('🌐 Hammasi', 'cat:all:0')],
]);
bot.hears(B.market, (ctx) => ctx.replyWithHTML(`📚 <b>Kitoblar bozori</b>\n\nTurkumni tanlang 👇`, catsKb()));
bot.action('cats', (ctx) => { ctx.answerCbQuery(); return ctx.editMessageText('📚 <b>Kitoblar bozori</b>\n\nTurkumni tanlang 👇', { parse_mode: 'HTML', ...catsKb() }).catch(() => {}); });
bot.action(/^cat:(\w+):(\d+)$/, (ctx) => { ctx.answerCbQuery(); const v = pageView(ctx.match[1], Number(ctx.match[2])); return ctx.editMessageText(v.text, { parse_mode: 'HTML', ...v.kb }).catch(() => {}); });
bot.action('noop2', (ctx) => ctx.answerCbQuery());
bot.action(/^view:(\d+)$/, async (ctx) => { ctx.answerCbQuery(); return showListing(ctx, Number(ctx.match[1])); });
bot.action(/^buy:(\d+)$/, async (ctx) => {
  const l = db.listings.find((x) => x.id === Number(ctx.match[1]));
  if (!l || l.status !== 'active') return ctx.answerCbQuery('❌ Afsus, bu kitob sotilgan', { show_alert: true });
  const b = db.users[ctx.from.id]; await ctx.answerCbQuery('✅ Sotuvchiga xabar yuborildi');
  await ctx.replyWithHTML(`🛒 <b>So'rovingiz yuborildi!</b>\n\nSotuvchi: ${esc(l.owner)}\n📍 ${esc(l.region)}, ${esc(l.city)}\n\nSotuvchi siz bilan bog'lanadi yoki o'zingiz yozing 👆`);
  const msg = `🛒 <b>E'loningiz #${l.id} bo'yicha xaridor!</b>\n\n${userLine(b)}`;
  bot.telegram.sendMessage(l.ownerId, msg, { parse_mode: 'HTML' }).catch(() => {});
  toAdmin(msg + `\n\n📚 ${esc(l.books[0].title)}`);
});

/* ---- qidirish ---- */
bot.hears(B.search, (ctx) => startFlow(ctx, 'search', [{ key: 'q', q: '🔎 <b>Qidirish</b>\n\nKitob nomi yoki muallifini yozing:' }], async (c, d) => {
  const q = d.q.toLowerCase();
  const res = db.listings.filter((l) => ['active', 'sold'].includes(l.status) && l.books.some((b) => b.title.toLowerCase().includes(q))).sort((a, b) => b.id - a.id).slice(0, 10);
  if (!res.length) return c.replyWithHTML(`😕 «<b>${esc(d.q)}</b>» bo'yicha hech narsa topilmadi.\n\n🙋 Kitob kerak bo'lsa, «${B.want}» orqali so'rov qoldiring — kanalda e'lon qilamiz!`, mainMenu());
  await c.replyWithHTML(`🔎 «<b>${esc(d.q)}</b>» — topildi: <b>${res.length}</b>`, mainMenu());
  return c.reply('👇 Natijalar:', Markup.inlineKeyboard(res.map((l) => [Markup.button.callback(`${l.status === 'active' ? '✅ Bor' : '❌ Sotildi'} • #${l.id} • ${l.books[0].title.slice(0, 26)}`, `view:${l.id}`)])));
}));

/* ---- e'lon / kerak ---- */
bot.hears(B.sell, startSell);
bot.hears(B.want, (ctx) => ctx.replyWithHTML('🙋 <b>Kitob kerakmi?</b>\n\nTopolmagan kitobingiz uchun so\'rov qoldiring — u kanalga chiqadi va sotuvchilar sizga yozadi.',
  Markup.inlineKeyboard([[Markup.button.callback("➕ So'rov qoldirish", 'want_new')], [Markup.button.callback("📋 So'rovlar ro'yxati", 'want_list')]])));
bot.action('want_new', (ctx) => { ctx.answerCbQuery(); return startWant(ctx); });
bot.action('want_list', (ctx) => {
  ctx.answerCbQuery(); const ws = db.wanted.filter((w) => w.status === 'active').slice(-10).reverse();
  if (!ws.length) return ctx.reply("Hozircha so'rovlar yo'q.");
  return ctx.replyWithHTML(ws.map((w) => `🙋 <b>${esc(w.title)}</b>\n   💰 ${esc(w.budget)} • 📍 ${esc(w.city)} • ${esc(w.owner)}`).join('\n\n'));
});

/* ---- mening kitoblarim ---- */
bot.hears(B.mine, (ctx) => {
  const ls = db.listings.filter((l) => l.ownerId === ctx.from.id).slice(-10).reverse();
  const ws = db.wanted.filter((w) => w.userId === ctx.from.id && w.status === 'active');
  if (!ls.length && !ws.length) return ctx.replyWithHTML(`📖 <b>Mening kitoblarim</b> #ozimniki\n\nHali e'lon bermagansiz.\n${B.sell} tugmasi orqali boshlang!`);
  const st = { pending: '⏳ Kutilmoqda', active: '✅ Sotuvda', sold: '❌ Sotildi', rejected: '🚫 Rad etilgan' };
  const rows = ls.filter((l) => l.status === 'active').map((l) => [Markup.button.callback(`✅ Sotildi deb belgilash #${l.id}`, `sold:${l.id}`)]);
  ws.forEach((w) => rows.push([Markup.button.callback(`🎉 Topdim: ${w.title.slice(0, 22)}`, `found:${w.id}`)]));
  return ctx.replyWithHTML(`📖 <b>Mening kitoblarim</b> #ozimniki\n\n` + ls.map((l) => `#${l.id} • ${st[l.status]}\n   ${l.books.map((b) => esc(b.title)).join(', ')}`).join('\n\n'), Markup.inlineKeyboard(rows));
});
bot.action(/^sold:(\d+)$/, async (ctx) => { const ok = await markSold(Number(ctx.match[1]), ctx.from.id); ctx.answerCbQuery(ok ? '🎉 Sotildi deb belgilandi!' : 'Xatolik', { show_alert: true }); if (ok) ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch(() => {}); });
bot.action(/^found:(\d+)$/, async (ctx) => {
  const w = db.wanted.find((x) => x.id === Number(ctx.match[1]) && x.userId === ctx.from.id); if (!w) return ctx.answerCbQuery();
  w.status = 'found'; save();
  if (w.msgId) bot.telegram.editMessageText(C.MARKET, w.msgId, undefined, '✅ <b>#topildi</b>\n\n' + wantedText(w), { parse_mode: 'HTML' }).catch(() => {});
  ctx.answerCbQuery('🎉 Zo\'r!');
});

/* ---- referal, hisob ---- */
bot.hears(B.invite, (ctx) => {
  const u = db.users[ctx.from.id]; const link = refLink(u.id);
  return ctx.replyWithHTML(`👥 <b>Do'stlarni taklif qiling</b>\n\n🔗 Sizning havolangiz:\n<code>${link}</code>\n\n🎁 Har bir do'st uchun: <b>+${C.COIN_PER_REF} coin</b>\n🏆 Konkursda qatnashish uchun haftasiga kamida <b>${C.MIN_REFS} ta</b> odam yuboring. Qancha ko'p yuborsangiz — yutish imkoniyatingiz shuncha oshadi!\n\n📆 Bu hafta: <b>${u.weekRefs}</b> • Jami: <b>${u.refCount}</b>`,
    Markup.inlineKeyboard([[Markup.button.url('📤 Do\'stlarga yuborish', `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("📚 Kitoblar yangi egasini topadi! Bookshelf UZ ga qo'shiling va kitob yuting 🎁")}`)]]));
});
bot.hears(B.account, (ctx) => {
  const u = db.users[ctx.from.id]; const my = db.listings.filter((l) => l.ownerId === u.id);
  return ctx.replyWithHTML(`🪙 <b>Hisobim</b>\n\n${userLine(u)}\n\n🪙 Coin: <b>${u.coins}</b>\n👥 Taklif qilganlar: <b>${u.refCount}</b> (bu hafta ${u.weekRefs})\n📚 E'lonlar: <b>${my.length}</b> • sotilgan: <b>${my.filter((l) => l.status === 'sold').length}</b>`);
});

/* ---- 100 ta kitob konkursi ---- */
bot.hears(B.contest, (ctx) => {
  const u = db.users[ctx.from.id]; const c = db.contest; const n = u.weekRefs;
  const ok = n >= C.MIN_REFS;
  const top = Object.values(db.users).filter((x) => x.weekRefs > 0).sort((a, b) => b.weekRefs - a.weekRefs).slice(0, 5);
  const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
  return ctx.replyWithHTML(`🏆 <b>${bold('100 TA KITOB')}</b> • ${c.week}-hafta\n\n🎁 <b>Bu haftaning sovrini:</b>\n${c.title ? `📖 «${esc(c.title)}»\n✍️ ${esc(c.author || '—')}` : '📖 Tez orada e\'lon qilinadi'}\n\n⏰ <b>Sovg'a topshirish:</b> juma kuni soat <b>15:00</b> da — <i>kitob o'z egasini topadi!</i> 🎉\n\n${pbar(Math.min(n, C.MIN_REFS), C.MIN_REFS)} <b>${n}/${C.MIN_REFS}</b>\n${ok ? `✅ <b>Siz qatnashyapsiz!</b> Yutish imkoniyatini oshirish uchun ko'proq odam qo'shing — har bir do'st imkoniyatingizni oshiradi.` : `⏳ Qatnashish uchun yana <b>${C.MIN_REFS - n} ta</b> odam qo'shing.`}\n\n📊 <b>Bu hafta peshqadamlar:</b>\n${top.length ? top.map((x, i) => `${medals[i]} ${esc(x.name || x.first)} — <b>${x.weekRefs}</b>`).join('\n') : "Hali hech kim yo'q — birinchi bo'ling!"}\n\n🔗 Havolangiz:\n<code>${refLink(u.id)}</code>`,
    Markup.inlineKeyboard([[Markup.button.url("📤 Do'stlarga yuborish", `https://t.me/share/url?url=${encodeURIComponent(refLink(u.id))}&text=${encodeURIComponent("📚 Bookshelf UZ — kitoblar yangi egasini topadi! Qo'shiling 🎁")}`)]]));
});

async function drawWinner() {
  const c = db.contest;
  const pool = Object.values(db.users).filter((u) => u.weekRefs >= C.MIN_REFS && !u.banned);
  let winner = null;
  if (pool.length) { // do'st soni qancha ko'p bo'lsa, imkoniyat shuncha yuqori
    const total = pool.reduce((s, u) => s + u.weekRefs, 0); let r = Math.random() * total;
    for (const u of pool) { r -= u.weekRefs; if (r <= 0) { winner = u; break; } }
    winner = winner || pool[0];
  }
  const prize = c.title ? `«${esc(c.title)}»${c.author ? ' — ' + esc(c.author) : ''}` : 'haftalik kitob';
  const text = winner
    ? `🏆 <b>100 TA KITOB • ${c.week}-hafta natijalari</b>\n\n🎁 Sovrin: <b>${prize}</b>\n👥 Qatnashchilar: <b>${pool.length}</b>\n\n🎉 G'olib: <b>${esc(winner.name)}</b> ${winner.username ? '@' + esc(winner.username) : ''}\n📊 Taklif qilgan do'stlari: <b>${winner.weekRefs}</b>\n\nKitob o'z egasini topdi! 📚\nKeyingi hafta ham qatnashing: @${BOT_USERNAME}\n\n#100takitob`
    : `🏆 <b>100 TA KITOB • ${c.week}-hafta</b>\n\nBu hafta shartni bajargan qatnashchi bo'lmadi. Kitob keyingi haftaga qoldi! Do'stlarni taklif qiling 👉 @${BOT_USERNAME}`;
  try { const m = await bot.telegram.sendMessage(C.MARKET, text, { parse_mode: 'HTML' }); react(C.MARKET, m.message_id); } catch (e) { toAdmin('Kanalga yuborib bo\'lmadi: ' + e.message); }
  if (winner) {
    bot.telegram.sendMessage(winner.id, `🎉 <b>Tabriklaymiz!</b> Siz «100 ta kitob» konkursida g'olib bo'ldingiz!\n🎁 ${prize}\nAdmin siz bilan bog'lanadi.`, { parse_mode: 'HTML' }).catch(() => {});
    toAdmin(`🏆 <b>G'olib</b>\n\n${userLine(winner)}\n🎁 ${prize}`);
    c.history.push({ week: c.week, title: c.title, author: c.author, winner: winner.id, name: winner.name, at: Date.now() });
    c.week++; c.title = ''; c.author = '';
  }
  Object.values(db.users).forEach((u) => { u.weekRefs = 0; });
  save();
  toAdmin(`🗓 Yangi hafta boshlandi (${c.week}). Sovrinni belgilang:\n<code>/kitob Kitob nomi | Muallif</code>`);
  return winner;
}
cron.schedule('0 15 * * 5', () => drawWinner().catch(console.error), { timezone: C.TZ });
cron.schedule('0 12 * * 4', async () => { // payshanba — eslatma
  const c = db.contest; const text = `⏰ <b>Ertaga soat 15:00</b> da «100 ta kitob» konkursi yakunlanadi!\n${c.title ? `🎁 Sovrin: «${esc(c.title)}»\n` : ''}Do'stlaringizni taklif qiling: @${BOT_USERNAME}`;
  bot.telegram.sendMessage(C.MARKET, text, { parse_mode: 'HTML' }).then((m) => react(C.MARKET, m.message_id)).catch(() => {});
}, { timezone: C.TZ });

/* ───────────── kanal ───────────── */
async function welcomePost() {
  const m = await bot.telegram.sendMessage(C.MARKET, `📚 <b>${bold('BOOKSHELF UZ')}</b>\n<i>Kitoblar yangi egasini topadi.</i>\n\nSalom! Bu kanal — kitob olish-sotish bozori 🛒\n\n🤖 Bot orqali:\n📖 Kitobingizni sotuvga qo'ying (1 ta = ${fmt(C.PRICE)} so'm)\n🔎 Kerakli kitobni qidiring\n🙋 Topolmagan kitobingiz uchun so'rov qoldiring\n🏆 Har juma <b>«100 ta kitob»</b> konkursida bepul kitob yuting!\n\n👇 Boshlash uchun botga kiring`, {
    parse_mode: 'HTML', ...Markup.inlineKeyboard([[Markup.button.url('🤖 Botni ochish', `https://t.me/${BOT_USERNAME}`)]]),
  });
  react(C.MARKET, m.message_id);
  bot.telegram.pinChatMessage(C.MARKET, m.message_id).catch(() => {});
}
bot.on('channel_post', (ctx) => react(ctx.chat.id, ctx.channelPost.message_id));

bot.on('message', (ctx, next) => (ctx.chat.type === 'private' ? menu(ctx, '🤔 Tushunmadim. Menyudan tanlang 👇') : next()));
bot.catch((e, ctx) => { console.error('Bot xatosi:', e); ctx.reply?.('⚠️ Xatolik yuz berdi, qayta urinib ko\'ring.').catch(() => {}); });

async function broadcast(text, onlyRegistered = true) {
  let ok = 0, fail = 0;
  for (const u of Object.values(db.users)) {
    if (u.banned || (onlyRegistered && !u.regDone)) continue;
    try { await bot.telegram.sendMessage(u.id, text, { parse_mode: 'HTML' }); ok++; } catch (_) { fail++; }
    await sleep(60);
  }
  return { ok, fail };
}
async function init() {
  const me = await bot.telegram.getMe(); BOT_USERNAME = me.username;
  bot.launch({ allowedUpdates: ['message', 'callback_query', 'channel_post'] });
  console.log('🤖 Bot ishga tushdi: @' + BOT_USERNAME);
  toAdmin('✅ Bot ishga tushdi. /admin');
}
module.exports = { bot, init, approveListing, rejectListing, markSold, drawWinner, broadcast, welcomePost, approveWanted, esc };
