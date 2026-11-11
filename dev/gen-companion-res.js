// Generates the data files embedded in Verse Deck Link from the widget's own sources,
// so the widget and the companion can never disagree about the deck or the log markers.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const scripts = path.join(root, 'widget', 'VerseDeck', 'scripts');
require(path.join(scripts, 'names.js'));
require(path.join(scripts, 'parser.js'));
require(path.join(scripts, 'deckdata.js'));
const VD = globalThis.VD;

const res = path.join(root, 'companion', 'src', 'res');
fs.mkdirSync(res, { recursive: true });

fs.writeFileSync(path.join(res, 'markers.json'), JSON.stringify(VD.parser.MARKERS, null, 1));
fs.writeFileSync(path.join(res, 'deck.default.json'), JSON.stringify(VD.defaultDeck, null, 2));

// Star Citizen 4.10 keyboard defaults: action name -> key combo.
// sc-defaults.json is checked in. It is only rebuilt when a newer bind table is dropped at this path.
const bindsFile = path.join(root, 'vendor', 'sc-mapper', 'binds.json');
const out = path.join(res, 'sc-defaults.json');
if (fs.existsSync(bindsFile)) {
  const binds = JSON.parse(fs.readFileSync(bindsFile, 'utf8'));
  const table = {};
  for (const a of binds.actions) {
    if (!a.kb.length || table[a.name]) continue;
    const combo = a.kb[0].replace(/\s*\(.*\)$/, '').toLowerCase();
    if (/hmd_|maxis|mouse_?[xy]$/.test(combo)) continue;
    table[a.name] = combo;
  }
  fs.writeFileSync(out, JSON.stringify(table, null, 0));
  console.log('sc-defaults.json:', Object.keys(table).length, 'actions');
} else if (!fs.existsSync(out)) {
  throw new Error('sc-defaults.json is missing and there is no source table to build it from');
}

// Every deck key that names a game action should agree with the default table.
const defaults = JSON.parse(fs.readFileSync(out, 'utf8'));
const norm = s => s.split('+').map(x => x.trim()).sort().join('+');
let checked = 0;
for (const page of VD.defaultDeck.groups) {
  for (const key of page.keys) {
    if (!key.sc) continue;
    checked++;
    if (!(key.sc in defaults)) console.log('NOTE no default for', key.sc, '(deck uses', key.keys + ')');
    else if (norm(defaults[key.sc]) !== norm(key.keys)) console.log('MISMATCH', key.id, key.sc, 'deck:', key.keys, 'game default:', defaults[key.sc]);
  }
}
console.log('deck keys checked against game defaults:', checked);