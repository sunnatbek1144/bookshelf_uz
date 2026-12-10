require('dotenv').config();
const e = process.env;
module.exports = {
  BOT_TOKEN: e.BOT_TOKEN,
  BOT_USERNAME: e.BOT_USERNAME || 'bookshelf_uzbot',
  ADMIN_ID: Number(e.ADMIN_ID || 7977469182),
  ADMIN_PASSWORD: e.ADMIN_PASSWORD || '',
  PORT: Number(e.PORT || 3000),
  WEBAPP_URL: (e.WEBAPP_URL || '').replace(/\/$/, ''),
  MARKET: '@bookshelf_uz_market', // e'lonlar joylanadigan kanal
  CHANNELS: [
    { id: '@bookshelf_uz_market', url: 'https://t.me/bookshelf_uz_market', title: 'Bookshelf UZ | Bozor' },
    { id: '@isroilovs_vlog', url: 'https://t.me/isroilovs_vlog', title: 'Isroilovs Vlog' },
  ],
  PRICE: Number(e.PRICE || 2000),
  CARD: e.CARD || 'Karta raqami .env faylida',
  CARD_OWNER: e.CARD_OWNER || '',
  COIN_PER_REF: 5,
  MIN_REFS: 10, // haftalik konkursda qatnashish uchun minimal do'stlar soni
  TZ: 'Asia/Tashkent',
  SUPPORT: '@sunnatbek8727',
};
