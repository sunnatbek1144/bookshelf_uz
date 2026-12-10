const fs = require('fs');
const path = require('path');
const DIR = path.join(__dirname, '..', 'data');
const FILE = path.join(DIR, 'db.json');
fs.mkdirSync(DIR, { recursive: true });

const db = {
  users: {}, listings: [], wanted: [],
  contest: { week: 1, title: '', author: '', history: [] },
  seq: { listing: 0, wanted: 0 },
};
try { Object.assign(db, JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch (_) {}

let timer = null;
function flush() {
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(db));
  fs.renameSync(FILE + '.tmp', FILE);
}
function save() { clearTimeout(timer); timer = setTimeout(flush, 300); }
process.on('SIGINT', () => { flush(); process.exit(0); });
process.on('SIGTERM', () => { flush(); process.exit(0); });

module.exports = { db, save, flush };
