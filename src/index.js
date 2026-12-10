const C = require('./config');
if (!C.BOT_TOKEN) { console.error('❌ .env faylida BOT_TOKEN yo\'q'); process.exit(1); }
const { init } = require('./bot');
const { start } = require('./server');
start();
init().catch((e) => { console.error('Bot ishga tushmadi:', e.message); process.exit(1); });
