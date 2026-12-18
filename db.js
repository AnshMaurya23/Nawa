// Tiny JSON-file datastore with atomic writes. Swap for Postgres/Mongo when you outgrow it.
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILE = path.join(DATA_DIR, 'db.json');

const empty = () => ({ users: [], songs: [], comments: [], collections: [], seq: 1 });
let state = empty();

function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(FILE)) {
    try { state = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { state = empty(); }
  }
  return state;
}

let pending = null;
function save() {
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, FILE);
  }, 50);
}
function flush() {
  if (pending) { clearTimeout(pending); pending = null; }
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(state));
  fs.renameSync(FILE + '.tmp', FILE);
}
const nextId = () => state.seq++;
const get = () => state;

module.exports = { load, save, flush, nextId, get };
