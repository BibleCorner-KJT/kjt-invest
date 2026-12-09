/* KJT Finance 2.8 (Knowing Jesus Today) - one screen code for the Android and Linux apps.
   All data stays in one SQLite file on the device. The only network calls are the
   price updates (metal prices from gold-api.com, exchange rates from the European Central Bank). */
'use strict';

const APP_VERSION = '2.8';
const SCHEMA = 11;
const OZT_G = 31.1034768;
const METALS = [
  { sym: 'XAU', name: 'Gold', purity: 0.9999 },
  { sym: 'XAG', name: 'Silver', purity: 0.999 },
  { sym: 'XPT', name: 'Platinum', purity: 0.9995 },
  { sym: 'XPD', name: 'Palladium', purity: 0.9995 },
  { sym: 'XRH', name: 'Rhodium', purity: 0.999, pgm: 1 },   /* 2.6: the rarer platinum-group metals; no free public price: Metals-API (your free key) or a price you type */
  { sym: 'XIR', name: 'Iridium', purity: 0.999, pgm: 1 },
  { sym: 'XRU', name: 'Ruthenium', purity: 0.999, pgm: 1 },
];
const METAL = Object.fromEntries(METALS.map(m => [m.sym, m]));
const UNITS = { ozt: 'troy oz', g: 'grams', kg: 'kilograms' };
const COMMON_CUR = ['CAD', 'USD', 'EUR', 'GBP', 'CHF', 'AUD', 'JPY'];
/* property types and their icons (simple line drawings, 24x24) */
const PROP_TYPES = {
  house: ['House', '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'],
  apartment: ['Apartment', '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M11 21v-3h2v3"/>'],
  condo: ['Condo', '<path d="M4 21V8l6-4v17M10 21V10h10v11M3 21h18"/><path d="M13 13h1M16 13h1M13 17h1M16 17h1M6.5 10h1M6.5 14h1"/>'],
  multiplex: ['Duplex / multiplex', '<path d="M2 11l5-5 5 5 5-5 5 5"/><path d="M4 9v11h16V9M12 11v9M7 20v-4M17 20v-4"/>'],
  cottage: ['Cottage', '<path d="M3 13l9-9 9 9"/><path d="M5 11v9h14v-9M10 20v-5h4v5M16 6V3h2v5"/>'],
  land: ['Land', '<path d="M3 19l6-8 4 5 3-3 5 6z"/><circle cx="17" cy="7" r="2"/>'],
  commercial: ['Commercial', '<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9c0 1.5 1.3 2.5 3 2.5S9 10.5 9 9c0 1.5 1.3 2.5 3 2.5s3-1 3-2.5c0 1.5 1.3 2.5 3 2.5S21 10.5 21 9"/><path d="M5 11.5V20h14v-8.5M10 20v-5h4v5"/>'],
  other: ['Other', '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 12h6M12 9v6"/>'],
};
const propIcon = (t, size) => `<svg class="picon" viewBox="0 0 24 24" width="${size || 26}" height="${size || 26}" aria-hidden="true">${(PROP_TYPES[t] || PROP_TYPES.house)[1]}</svg>`;
const ACCT_TYPES = { chequing: 'Chequing', savings: 'Savings', cash: 'Cash', gic: 'GIC / term deposit', credit: 'Credit card', loc: 'Line of credit', other: 'Other' };
const ACCT_GROUP = { credit: 'Credit cards', loc: 'Lines of credit' };
/* 1.51: overdrafts (a chequing account with an overdraft limit) and lines of credit: simple figures, no compounding.
   available = limit + balance; interest this month ≈ what you owe × yearly rate ÷ 12 */
function borrowInfo(a, b) {
  if (!(a.type === 'loc' || (a.type === 'chequing' && a.credit_limit > 0))) return null;
  const bal = b ? b.balance : 0, owed = Math.max(0, -bal), lim = a.credit_limit || 0;
  return { lim, owed, avail: lim ? lim + bal : null, monthly: a.interest_rate ? owed * a.interest_rate / 100 / 12 : null, kind: a.type === 'loc' ? 'Line of credit' : 'Overdraft' };
}
const COSTS = [
  ['condo_fees', 'Condo fees'], ['insurance', 'Insurance'], ['municipal_tax', 'Municipal taxes'],
  ['school_tax', 'School taxes'], ['other_costs', 'Other costs (repairs, maintenance)'],
];

/* ---------------- native bridge (Android, Linux, or a plain browser for testing) ---------------- */
const pending = new Map();
let nextId = 1;
window.__nativeReply = function (id, payload) {
  const p = pending.get(String(id)); if (!p) return;
  pending.delete(String(id));
  let data = payload;
  if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { data = { error: 'bad reply' }; } }
  p(data || {});
};
const LEAVES_APP = ['exportDb', 'importDb', 'bioUnlock', 'bioEnable', 'print', 'syncPick'];
function native(cmd, args) {
  const away = LEAVES_APP.includes(cmd);
  if (away) nativeBusy++;
  return new Promise(resolve => {
    const id = String(nextId++);
    pending.set(id, away ? (d => { setTimeout(() => { nativeBusy--; }, 1500); resolve(d); }) : resolve);
    const json = JSON.stringify(args || {});
    if (window.AndroidNative) window.AndroidNative.call(id, cmd, json);
    else if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.native)
      window.webkit.messageHandlers.native.postMessage(JSON.stringify({ id, cmd, args: args || {} }));
    else browserNative(id, cmd, args || {});
  });
}
async function browserNative(id, cmd, a) {
  const reply = d => window.__nativeReply(id, d);
  try {
    if (cmd === 'loadDb') reply({ b64: localStorage.getItem('it-db') });
    else if (cmd === 'saveDb') { localStorage.setItem('it-db', a.b64); reply({ ok: true }); }
    else if (cmd === 'getPrefs') reply({ json: localStorage.getItem('it-prefs') || '{}' });
    else if (cmd === 'setPrefs') { localStorage.setItem('it-prefs', a.json); reply({ ok: true }); }
    else if (cmd === 'secure' || cmd === 'bioDisable' || cmd === 'statusBar' || cmd === 'openUrl') reply({ ok: true });
    else if (cmd === 'appInfo') reply({ platform: 'browser', version: APP_VERSION });
    else if (cmd === 'print') { window.print(); reply({ ok: true }); }
    /* a pretend sync folder in the browser, for testing */
    else if (cmd === 'syncPick') { localStorage.setItem('fs-on', '1'); reply({ ok: true, label: 'Test folder' }); }
    else if (cmd === 'syncInfo') reply({ set: localStorage.getItem('fs-on') === '1', label: 'Test folder' });
    else if (cmd === 'syncForget') { localStorage.removeItem('fs-on'); reply({ ok: true }); }
    else if (cmd === 'syncList') { const files = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('fs:')) { const v = JSON.parse(localStorage.getItem(k)); files.push({ name: k.slice(3), mtime: v.mtime, size: v.b64.length }); } } reply({ files }); }
    else if (cmd === 'syncRead') { const v = localStorage.getItem('fs:' + a.name); reply(v ? { b64: JSON.parse(v).b64 } : { missing: true }); }
    else if (cmd === 'syncWrite') { localStorage.setItem('fs:' + a.name, JSON.stringify({ b64: a.b64, mtime: Date.now() })); reply({ ok: true }); }
    else if (cmd === 'syncDelete') { localStorage.removeItem('fs:' + a.name); reply({ ok: true }); }
    else if (cmd === 'copyText') { try { await navigator.clipboard.writeText(a.text); } catch (e) { } reply({ ok: true }); }
    else if (cmd === 'bioAvailable') reply({ available: false });
    else if (cmd === 'httpGet') { const r = await fetch(a.url); reply({ status: r.status, body: await r.text() }); }
    else if (cmd === 'httpGetB64') { try { const r = await fetch(a.url); const b = new Uint8Array(await r.arrayBuffer()); reply(r.ok && b.length <= 300000 ? { status: r.status, b64: bytesToB64(b), type: r.headers.get('content-type') } : { status: r.status }); } catch (e) { reply({ status: 0 }); } }
    else if (cmd === 'fileWrite') { (window.__kept = window.__kept || {})[a.name] = a.b64; reply({ ok: true }); }   /* 1.39: test stand-in for the app's own files */
    else if (cmd === 'fileRead') { const v = (window.__kept || {})[a.name]; reply(v ? { b64: v } : {}); }
    else if (cmd === 'fileDelete') { if (window.__kept) delete window.__kept[a.name]; reply({ ok: true }); }
    else if (cmd === 'fileList') reply({ files: Object.keys(window.__kept || {}).filter(n => n.startsWith(a.prefix || '')).map(n => ({ name: n, size: window.__kept[n].length, mtime: Date.now() })) });
    else if (cmd === 'exportDb') {
      const link = document.createElement('a'); link.href = 'data:application/x-sqlite3;base64,' + a.b64; link.download = a.name; link.click();
      reply({ ok: true, where: 'Downloads' });
    } else if (cmd === 'importDb') {
      const inp = document.createElement('input'); inp.type = 'file';
      inp.onchange = () => { const f = inp.files[0]; if (!f) return reply({}); const fr = new FileReader();
        fr.onload = () => reply({ b64: String(fr.result).split(',')[1] }); fr.readAsDataURL(f); };
      inp.click();
    } else reply({ error: 'unknown' });
  } catch (e) { reply({ error: String(e) }); }
}
function b64ToBytes(b64) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function bytesToB64(u) { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }

/* ---------------- database ---------------- */
let SQL, db;
const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS prices (symbol TEXT PRIMARY KEY, price REAL, currency TEXT, updated TEXT, source TEXT);
CREATE TABLE IF NOT EXISTS fx (currency TEXT PRIMARY KEY, per_eur REAL, updated TEXT, source TEXT);
CREATE TABLE IF NOT EXISTS metal_holdings (id INTEGER PRIMARY KEY, metal TEXT NOT NULL, description TEXT, quantity REAL DEFAULT 1,
  weight REAL, unit TEXT DEFAULT 'ozt', purity REAL DEFAULT 1, form TEXT DEFAULT 'coin', cost REAL, commission REAL DEFAULT 0, shipping REAL DEFAULT 0, other_fees REAL DEFAULT 0,
  currency TEXT, purchase_date TEXT, notes TEXT);
CREATE TABLE IF NOT EXISTS properties (id INTEGER PRIMARY KEY, name TEXT NOT NULL, address TEXT, currency TEXT, purchase_date TEXT,
  purchase_price REAL, purchase_costs REAL DEFAULT 0, current_value REAL, notes TEXT, owners INTEGER DEFAULT 1, type TEXT DEFAULT 'house');
CREATE TABLE IF NOT EXISTS rent_periods (id INTEGER PRIMARY KEY, property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL, end_date TEXT, monthly_rent REAL NOT NULL, tenant TEXT, notes TEXT);
CREATE TABLE IF NOT EXISTS property_years (id INTEGER PRIMARY KEY, property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  year INTEGER NOT NULL, rent REAL DEFAULT 0, condo_fees REAL DEFAULT 0, insurance REAL DEFAULT 0, municipal_tax REAL DEFAULT 0,
  school_tax REAL DEFAULT 0, other_costs REAL DEFAULT 0, value_end REAL, notes TEXT, UNIQUE(property_id, year));
CREATE TABLE IF NOT EXISTS accounts (id INTEGER PRIMARY KEY, name TEXT NOT NULL, type TEXT DEFAULT 'savings', institution TEXT, currency TEXT,
  interest_rate REAL, owners INTEGER DEFAULT 1, notes TEXT);
CREATE TABLE IF NOT EXISTS account_balances (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  date TEXT NOT NULL, balance REAL NOT NULL, note TEXT);
CREATE TABLE IF NOT EXISTS source_quotes (source TEXT NOT NULL, kind TEXT NOT NULL, code TEXT NOT NULL, value REAL NOT NULL, updated TEXT,
  PRIMARY KEY(source, kind, code));
CREATE TABLE IF NOT EXISTS property_items (id INTEGER PRIMARY KEY, property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, amount REAL NOT NULL, freq TEXT NOT NULL, start_date TEXT, end_date TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS property_values (id INTEGER PRIMARY KEY, property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  date TEXT NOT NULL, value REAL NOT NULL, note TEXT);
CREATE TABLE IF NOT EXISTS other_assets (id INTEGER PRIMARY KEY, name TEXT NOT NULL, type TEXT DEFAULT 'other', purchase_date TEXT,
  purchase_price REAL, currency TEXT, owners INTEGER DEFAULT 1, notes TEXT);
CREATE TABLE IF NOT EXISTS asset_values (id INTEGER PRIMARY KEY, asset_id INTEGER NOT NULL REFERENCES other_assets(id) ON DELETE CASCADE,
  date TEXT NOT NULL, value REAL NOT NULL, note TEXT);
CREATE TABLE IF NOT EXISTS price_history (symbol TEXT NOT NULL, date TEXT NOT NULL, price REAL NOT NULL, source TEXT, PRIMARY KEY(symbol, date));
CREATE TABLE IF NOT EXISTS fx_history (currency TEXT NOT NULL, date TEXT NOT NULL, per_eur REAL NOT NULL, PRIMARY KEY(currency, date));
CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL, parent_id INTEGER, kind TEXT NOT NULL DEFAULT 'out', sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS transactions (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL, amount REAL NOT NULL,
  category_id INTEGER, payee TEXT, note TEXT, to_account_id INTEGER, link TEXT, recurring_id INTEGER, created INTEGER);
CREATE INDEX IF NOT EXISTS tx_date ON transactions(date);
CREATE INDEX IF NOT EXISTS tx_acct ON transactions(account_id, date);
CREATE TABLE IF NOT EXISTS recurring (id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL, kind TEXT NOT NULL, amount REAL NOT NULL, category_id INTEGER,
  payee TEXT, note TEXT, to_account_id INTEGER, link TEXT, freq TEXT NOT NULL, next_date TEXT NOT NULL, end_date TEXT, auto INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS loans (id INTEGER PRIMARY KEY, person TEXT NOT NULL, amount REAL NOT NULL, currency TEXT, date TEXT NOT NULL, due_date TEXT,
  rate REAL, notes TEXT, closed INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS loan_payments (id INTEGER PRIMARY KEY, loan_id INTEGER NOT NULL, date TEXT NOT NULL, principal REAL DEFAULT 0, interest REAL DEFAULT 0,
  account_id INTEGER, note TEXT);
`;
/* 1.57: alphabetical order that ignores emojis, symbols and accents at the start ("🏠 Rent" sorts under R) */
const skey = v => String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^[^\p{L}\p{N}]+/u, '').toLowerCase();
const abc = (a, b) => skey(a).localeCompare(skey(b), 'en', { sensitivity: 'base', numeric: true }) || String(a || '').localeCompare(String(b || ''));
const ABC_DBS = new WeakSet();
function q(sql, params) {
  if (sql.includes('abc(') && !ABC_DBS.has(db)) { db.create_function('abc', v => skey(v)); ABC_DBS.add(db); }
  const st = db.prepare(sql); const out = [];
  try { if (params) st.bind(params); let cols = null;   /* 1.20: column names once, not once per row */
    while (st.step()) { if (!cols) cols = st.getColumnNames(); const v = st.get(), o = {}; for (let i = 0; i < cols.length; i++) o[cols[i]] = v[i]; out.push(o); } } finally { st.free(); }
  return out;
}
let BALC = {};   /* 1.20: balances worked out once until something changes */
function run(sql, params) { if (!/^\s*(INSERT OR REPLACE INTO|INSERT INTO|UPDATE|DELETE FROM)\s+settings\b/i.test(sql)) BALC = {}; db.run(sql, params || []); }
function bulk(sql, rows) {   /* many rows with one prepared statement, in one transaction */
  BALC = {}; const st = db.prepare(sql); db.exec('BEGIN');
  try { for (const r of rows) { st.run(r); } db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } finally { st.free(); }
}
function getSetting(k, d) { const r = q('SELECT value FROM settings WHERE key=?', [k]); return r.length ? r[0].value : d; }
function setSetting(k, v) { run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [k, String(v)]); }
function prepareDb() { BALC = {};
  run('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA_SQL);
  if (!getSetting('app')) { setSetting('app', 'investment-tracker'); setSetting('schema', SCHEMA); setSetting('home_currency', 'CAD'); setSetting('auto_prices', '1'); }
  /* 1.1: purchase fees on metals (databases from 1.0, also when imported) */
  const cols = q('PRAGMA table_info(metal_holdings)').map(r => r.name);
  for (const c of ['commission', 'shipping', 'other_fees']) if (!cols.includes(c)) run(`ALTER TABLE metal_holdings ADD COLUMN ${c} REAL DEFAULT 0`);
  if (!cols.includes('form')) run("ALTER TABLE metal_holdings ADD COLUMN form TEXT DEFAULT 'coin'");
  for (const tb of ['metal_holdings', 'loans']) { const cc = q(`PRAGMA table_info(${tb})`).map(r => r.name);   /* 1.51: your share of metals and loans owned with someone */
    if (!cc.includes('share_pct')) run(`ALTER TABLE ${tb} ADD COLUMN share_pct REAL`); if (!cc.includes('owners')) run(`ALTER TABLE ${tb} ADD COLUMN owners INTEGER DEFAULT 1`); if (!cc.includes('co_owners')) run(`ALTER TABLE ${tb} ADD COLUMN co_owners TEXT`); }
  if (!getSetting('metal_currency')) setSetting('metal_currency', 'USD');
  /* 1.2: co-owners */
  const pcols = q('PRAGMA table_info(properties)').map(r => r.name);
  if (!pcols.includes('owners')) run('ALTER TABLE properties ADD COLUMN owners INTEGER DEFAULT 1');
  if (!pcols.includes('type')) run("ALTER TABLE properties ADD COLUMN type TEXT DEFAULT 'house'");
  /* 1.62: rent added to Cash flow by itself: into which account, on which day, from which date; the last month done */
  for (const [c0, ty] of [['rent_account', 'INTEGER'], ['rent_day', 'INTEGER'], ['rent_from', 'TEXT'], ['rent_last', 'TEXT'], ['rent_mode', 'TEXT'], ['coowner', 'TEXT'], ['coown_last', 'TEXT']]) if (!pcols.includes(c0)) run(`ALTER TABLE properties ADD COLUMN ${c0} ${ty}`);
  /* 1.64: costs added by themselves too (condo fees, insurance, taxes…) */
  { const ic = q('PRAGMA table_info(property_items)').map(r => r.name); for (const [c0, ty] of [['auto_account', 'INTEGER'], ['auto_day', 'INTEGER'], ['auto_due', 'TEXT'], ['auto_last', 'TEXT']]) if (!ic.includes(c0)) run(`ALTER TABLE property_items ADD COLUMN ${c0} ${ty}`); }
  /* 1.4: the yearly amounts of earlier versions become yearly items for that year; year-end values become value entries */
  if (!getSetting('items_migrated')) {
    for (const y of q('SELECT * FROM property_years')) {
      const a = y.year + '-01-01', b = y.year + '-12-31';
      for (const [col, kind] of [['condo_fees', 'condo_fees'], ['insurance', 'insurance'], ['municipal_tax', 'municipal_tax'], ['school_tax', 'school_tax'], ['other_costs', 'other_cost'], ['rent', 'other_income']])
        if (y[col] > 0) run('INSERT INTO property_items(property_id,kind,amount,freq,start_date,end_date,note) VALUES(?,?,?,?,?,?,?)', [y.property_id, kind, y[col], 'yearly', a, b, 'from ' + y.year + ' (earlier version)']);
      if (y.value_end != null) run('INSERT INTO property_values(property_id,date,value,note) VALUES(?,?,?,?)', [y.property_id, b, y.value_end, 'Year-end value']);
    }
    for (const p of q('SELECT * FROM properties WHERE current_value IS NOT NULL'))
      if (!q('SELECT id FROM property_values WHERE property_id=? AND date>=?', [p.id, today()]).length) run('INSERT INTO property_values(property_id,date,value,note) VALUES(?,?,?,?)', [p.id, today(), p.current_value, 'Your estimate']);
    setSetting('items_migrated', '1');
  }
  /* 1.8: credit card limits; your share as a percentage (unequal shares) and the co-owners' names */
  const acols = q('PRAGMA table_info(accounts)').map(r => r.name);
  if (!acols.includes('credit_limit')) run('ALTER TABLE accounts ADD COLUMN credit_limit REAL');
  /* when a transaction and a balance check fall on the same day, the one entered later counts as later */
  if (!q('PRAGMA table_info(account_balances)').some(r => r.name === 'created')) run('ALTER TABLE account_balances ADD COLUMN created INTEGER');
  if (!q('PRAGMA table_info(transactions)').some(r => r.name === 'created')) run('ALTER TABLE transactions ADD COLUMN created INTEGER');
  /* 1.9: bank file import remembers what it imported; categories for transfers and loans */
  if (!q('PRAGMA table_info(transactions)').some(r => r.name === 'import_id')) run('ALTER TABLE transactions ADD COLUMN import_id TEXT');
  run('CREATE INDEX IF NOT EXISTS tx_import ON transactions(import_id)');
  /* 1.10: a loan you do not expect back can be written off */
  if (!q('PRAGMA table_info(loans)').some(r => r.name === 'written_off')) run('ALTER TABLE loans ADD COLUMN written_off TEXT');
  if (!q('PRAGMA table_info(loans)').some(r => r.name === 'profit')) run('ALTER TABLE loans ADD COLUMN profit REAL');   /* 1.51: a fixed profit agreed on a loan */
  /* 1.11: remembered payees (payee -> category, or payee -> transfer to an account, like ATM -> cash in hand) */
  run('CREATE TABLE IF NOT EXISTS payee_rules (id INTEGER PRIMARY KEY, pattern TEXT NOT NULL UNIQUE, category_id INTEGER, to_account_id INTEGER, created INTEGER)');
  for (const tb of ['properties', 'accounts', 'other_assets']) {
    const tc = q(`PRAGMA table_info(${tb})`).map(r => r.name);
    if (!tc.includes('share_pct')) { run(`ALTER TABLE ${tb} ADD COLUMN share_pct REAL`); run(`UPDATE ${tb} SET share_pct = 100.0 / owners WHERE owners > 1`); }
    if (!tc.includes('co_owners')) run(`ALTER TABLE ${tb} ADD COLUMN co_owners TEXT`);
  }
  if (!getSetting('cats_seeded')) { seedCategories(); setSetting('cats_seeded', '1'); }
  if (!getSetting('cats_v19')) {
    const addCat = (name, kind, subs) => { if (q('SELECT id FROM categories WHERE parent_id IS NULL AND name=?', [name]).length) return;
      run('INSERT INTO categories(name,parent_id,kind,sort) VALUES(?,?,?,?)', [name, null, kind, 900]); const pid = q('SELECT last_insert_rowid() id')[0].id;
      for (const sname of subs) run('INSERT INTO categories(name,parent_id,kind,sort) VALUES(?,?,?,?)', [sname, pid, kind, 901]); };
    addCat('Transfers & card payments', 'save', []); addCat('Loans', 'save', ['Lent', 'Repaid']);
    setSetting('cats_v19', '1'); clearCats();
  }
  if (!getSetting('cats_v111')) { if (!q("SELECT id FROM categories WHERE parent_id IS NULL AND name='Cash spending'").length)
    run("INSERT INTO categories(name,parent_id,kind,sort) VALUES('Cash spending',NULL,'out',95)"); setSetting('cats_v111', '1'); clearCats(); }
  /* 1.18: which entries the bank has confirmed (2 = a bank file, 1 = you or MMEX said so); the bank line of a transfer's other side */
  if (!q('PRAGMA table_info(transactions)').some(r => r.name === 'bank_ok')) run('ALTER TABLE transactions ADD COLUMN bank_ok INTEGER');
  if (!q('PRAGMA table_info(transactions)').some(r => r.name === 'import_id2')) { run('ALTER TABLE transactions ADD COLUMN import_id2 TEXT'); run('CREATE INDEX IF NOT EXISTS tx_import2 ON transactions(import_id2)'); }
  if (!getSetting('bank_ok_v118')) { run("UPDATE transactions SET bank_ok=2 WHERE bank_ok IS NULL AND (import_id LIKE 'ref:%' OR import_id LIKE 'h:%')"); setSetting('bank_ok_v118', '1'); }
  /* 1.20: speed: lookups by the receiving account and by balance date use an index */
  run('CREATE INDEX IF NOT EXISTS tx_to ON transactions(to_account_id, date)'); run('CREATE INDEX IF NOT EXISTS bal_acct ON account_balances(account_id, date)');
  run('CREATE INDEX IF NOT EXISTS tx_cat ON transactions(category_id)');
  /* 1.27: a transfer between two currencies keeps what actually arrived (e.g. 10,000 CAD -> 7,220 USD) */
  if (!q('PRAGMA table_info(transactions)').some(r => r.name === 'to_amount')) run('ALTER TABLE transactions ADD COLUMN to_amount REAL');
  /* 1.57: an old transaction added only for the detail (spending, categories): it does not change the account's balance */
  if (!q('PRAGMA table_info(transactions)').some(r => r.name === 'nobal')) run('ALTER TABLE transactions ADD COLUMN nobal INTEGER');
  /* 1.58: one payment divided between several properties (or their costs): link='split', link_split = [{"l":"property:1:condo","a":250}, …] */
  if (!q('PRAGMA table_info(transactions)').some(r => r.name === 'link_split')) run('ALTER TABLE transactions ADD COLUMN link_split TEXT');
  /* 1.19: a credit card's expiry month (YYYY-MM) */
  if (!q('PRAGMA table_info(accounts)').some(r => r.name === 'expires')) run('ALTER TABLE accounts ADD COLUMN expires TEXT');
  /* 1.19: an account can be hidden (still counted) or closed */
  if (!q('PRAGMA table_info(accounts)').some(r => r.name === 'status')) { run('ALTER TABLE accounts ADD COLUMN status TEXT'); run("UPDATE accounts SET status='closed' WHERE notes LIKE '%(closed in MMEX)%'"); }
  /* 1.34: a yearly growth % for property and other assets; an icon and a colour for categories */
  for (const [tb, col, ty] of [['properties', 'growth_pct', 'REAL'], ['other_assets', 'growth_pct', 'REAL'], ['categories', 'icon', 'TEXT'], ['categories', 'color', 'TEXT'], ['payee_rules', 'name', 'TEXT'], ['properties', 'main_home', 'INTEGER'], ['payee_rules', 'link', 'TEXT'], ['accounts', 'color', 'TEXT'], ['properties', 'color', 'TEXT'], ['investments', 'color', 'TEXT'], ['loans', 'color', 'TEXT'], ['other_assets', 'color', 'TEXT'], ['metal_holdings', 'color', 'TEXT']])
    { const ti = q(`PRAGMA table_info(${tb})`); if (ti.length && !ti.some(r => r.name === col)) run(`ALTER TABLE ${tb} ADD COLUMN ${col} ${ty}`); }   /* a table made further down gets the column there */
  /* 1.38: investments (stocks, ETFs, funds) and their buys, sells and dividends */
  run(`CREATE TABLE IF NOT EXISTS investments (id INTEGER PRIMARY KEY, kind TEXT DEFAULT 'stock', symbol TEXT, name TEXT NOT NULL, exchange TEXT, currency TEXT,
    account TEXT DEFAULT 'nonreg', broker TEXT, notes TEXT, price REAL, price_date TEXT, created INTEGER, color TEXT)`);
  /* 2.3: the database itself refuses a NEW transaction that cannot be right (unknown kind, a minus amount, an account that does not
     exist, a transfer to nowhere or to the same account), and refuses changing a right one into a wrong one. Rows from before that are
     not right stay as they are (your balances do not move) and are listed in To check, to be put right. */
  try { for (const tn of ['tx_valid_insert', 'tx_valid_update']) db.exec(`DROP TRIGGER IF EXISTS ${tn}`);
    const BAD = n => `(${n}.kind NOT IN ('in','out','transfer') OR ${n}.amount IS NULL OR ${n}.amount<0 OR NOT EXISTS (SELECT 1 FROM accounts WHERE id=${n}.account_id) OR (${n}.kind='transfer' AND (${n}.to_account_id IS NULL OR ${n}.to_account_id=${n}.account_id OR NOT EXISTS (SELECT 1 FROM accounts WHERE id=${n}.to_account_id))))`;
    /* 2.6: one bank line is one transaction: the database refuses a second entry with the same bank id (the bank's own id, or a
       file's fingerprint), on either side of a transfer. Ids that are already doubled from before stay as they are (listed in To check).
       Not while two devices are merging (their own matching joins those). */
    db.exec('CREATE TABLE IF NOT EXISTS sync_busy (x INTEGER)'); db.exec('CREATE INDEX IF NOT EXISTS tx_iid1 ON transactions(import_id)'); db.exec('CREATE INDEX IF NOT EXISTS tx_iid2 ON transactions(import_id2)');
    /* 2.8: unique per account SIDE (a fingerprint like "service charge −4" can be the same in two accounts) */
    for (const tn of ['tx_bankid_insert', 'tx_bankid_update']) db.exec(`DROP TRIGGER IF EXISTS ${tn}`);
    const BID = x => `(${x} LIKE 'ref:%' OR ${x} LIKE 'f:%')`, L2 = r => `(CASE ${r}.kind WHEN 'transfer' THEN ${r}.to_account_id ELSE ${r}.account_id END)`;
    const DUP = (x, acc, self) => `EXISTS (SELECT 1 FROM transactions o WHERE ((o.import_id=${x} AND o.account_id=${acc}) OR (o.import_id2=${x} AND ${L2('o')}=${acc}))${self ? ' AND o.id<>NEW.id' : ''})`;
    db.exec(`CREATE TRIGGER IF NOT EXISTS tx_bankid2_insert BEFORE INSERT ON transactions WHEN NOT EXISTS (SELECT 1 FROM sync_busy) AND ((${BID('NEW.import_id')} AND ${DUP('NEW.import_id', 'NEW.account_id')}) OR (${BID('NEW.import_id2')} AND ${DUP('NEW.import_id2', L2('NEW'))})) BEGIN SELECT RAISE(ABORT, 'This bank line is already in the app (the same bank id).'); END`);
    db.exec(`CREATE TRIGGER IF NOT EXISTS tx_bankid2_update BEFORE UPDATE OF import_id, import_id2, account_id, to_account_id ON transactions WHEN NOT EXISTS (SELECT 1 FROM sync_busy) AND (((NEW.import_id IS NOT OLD.import_id OR NEW.account_id IS NOT OLD.account_id) AND ${BID('NEW.import_id')} AND ${DUP('NEW.import_id', 'NEW.account_id', 1)}) OR ((NEW.import_id2 IS NOT OLD.import_id2 OR NEW.to_account_id IS NOT OLD.to_account_id OR NEW.account_id IS NOT OLD.account_id) AND ${BID('NEW.import_id2')} AND ${DUP('NEW.import_id2', L2('NEW'), 1)})) BEGIN SELECT RAISE(ABORT, 'This bank line is already in the app (the same bank id).'); END`);
    db.exec(`CREATE TRIGGER IF NOT EXISTS tx_ok_insert BEFORE INSERT ON transactions WHEN ${BAD('NEW')} BEGIN SELECT RAISE(ABORT, 'This transaction is not valid (kind, amount or accounts).'); END`);
    db.exec(`CREATE TRIGGER IF NOT EXISTS tx_ok_update BEFORE UPDATE ON transactions WHEN ${BAD('NEW')} AND NOT ${BAD('OLD')} BEGIN SELECT RAISE(ABORT, 'This change would make the transaction not valid (kind, amount or accounts).'); END`); } catch (e) {}
  if (!q('PRAGMA table_info(transactions)').some(r => r.name === 'to_est')) {   /* 2.3 */
    run('ALTER TABLE transactions ADD COLUMN to_est INTEGER');   /* 1 = the amount received is an estimate (a rate), not confirmed */
    run('ALTER TABLE transactions ADD COLUMN plan_date TEXT');   /* the date you typed, when the bank booked it on another day */
    /* amounts received between currencies that no bank file confirmed (and not from MMEX): may have been worked out from a rate */
    run("UPDATE transactions SET to_est=1 WHERE kind='transfer' AND to_amount>0 AND import_id2 IS NULL AND COALESCE(import_id,'') NOT LIKE 'mmex:%' AND to_account_id IN (SELECT b.id FROM accounts b, accounts a WHERE a.id=transactions.account_id AND COALESCE(a.currency,'')<>COALESCE(b.currency,''))");
  }
  if (!q('PRAGMA table_info(account_balances)').some(r => r.name === 'cov_from')) { run('ALTER TABLE account_balances ADD COLUMN cov_from TEXT');   /* 2.4: the first day the bank file covered */
    try { for (const bt of q('SELECT * FROM import_batches')) { let ch = {}; try { ch = JSON.parse(bt.changes || '{}'); } catch (e) {}
      for (const b of ch.bal || []) { const bid = typeof b === 'object' ? b.id : b; if (bt.a) run('UPDATE account_balances SET cov_from=? WHERE id=? AND cov_from IS NULL AND compare IS NOT NULL', [bt.a, bid]); } } } catch (e) {} }
  if (getSetting('est_v24', '') !== '1') {   /* 2.4: amounts the 2.3 update only SUSPECTED of being estimates (it could not tell typed from rate-filled) stay counted, and are listed to check */
    const g = getSetting('dbgen', ''), t0 = g ? parseInt(g.slice(-8), 36) : 0;
    if (t0 > 1.6e12) run('UPDATE transactions SET to_est=2 WHERE to_est=1 AND COALESCE(created,0)<?', [t0]); else run('UPDATE transactions SET to_est=2 WHERE to_est=1');
    setSetting('est_v24', '1'); }
  if (!getSetting('dbgen', '')) setSetting('dbgen', Math.random().toString(36).slice(2) + Date.now().toString(36));   /* this database's own name: an undo never reaches another one */
  run('CREATE TABLE IF NOT EXISTS bank_files (id INTEGER PRIMARY KEY, digest TEXT, name TEXT, fmt TEXT, size INTEGER, b64 TEXT, created INTEGER)');   /* 2.6: every bank file you imported, byte for byte (base64), once per file */
  run('CREATE UNIQUE INDEX IF NOT EXISTS bank_files_digest ON bank_files(digest)');
  run('CREATE TABLE IF NOT EXISTS bank_lines (id INTEGER PRIMARY KEY, batch_id INTEGER, account_id INTEGER, iid TEXT, raw TEXT, status TEXT, tx_uid TEXT, created INTEGER)');   /* 2.3: every line of every bank file, as it was, with what was done with it */
  run('CREATE TABLE IF NOT EXISTS tx_sources (id INTEGER PRIMARY KEY, tx_uid TEXT, raw TEXT, why TEXT, created INTEGER)');   /* 2.3: an entry joined into another (a transfer), kept as it was */
  run('CREATE TABLE IF NOT EXISTS import_batches (id INTEGER PRIMARY KEY, created INTEGER, account_id INTEGER, file TEXT, n INTEGER, a TEXT, b TEXT, changes TEXT, undone INTEGER)');   /* 2.2: every change an import made, to undo it exactly */
  if (!q('PRAGMA table_info(import_batches)').some(r => r.name === 'gen')) run('ALTER TABLE import_batches ADD COLUMN gen TEXT');
  if (!q('PRAGMA table_info(account_balances)').some(r => r.name === 'cut')) {   /* 2.2 */
    const had = q("SELECT COUNT(*) n FROM sqlite_master WHERE name='transactions'")[0].n && q('SELECT COUNT(*) n FROM transactions')[0].n;
    if (had) { try { const pre = db.export(), name = `before-2.2-${today()}.sqlite`; setTimeout(() => { try { fileBytes(pre).then(b => native('fileWrite', { name, b64: bytesToB64(b) })); } catch (e) {} }, 1500); } catch (e) {} }   /* a copy as it was, kept */
    run('ALTER TABLE account_balances ADD COLUMN cut INTEGER');
    if (!q('PRAGMA table_info(transactions)').some(r => r.name === 'to_date')) run('ALTER TABLE transactions ADD COLUMN to_date TEXT');
    /* a check counted, until now, only what was typed or imported before it on its own day. Kept exactly so (your balances do
       not move), and listed in To check, where you can make each one an end-of-day balance after seeing the change. */
    const okIds = [];
    for (const b of q('SELECT * FROM account_balances')) {
      const later = q("SELECT COUNT(*) n FROM transactions WHERE (account_id=? OR to_account_id=?) AND date=? AND COALESCE(created,0)>? AND (nobal IS NULL OR nobal=0)", [b.account_id, b.account_id, b.date, b.created || 0])[0].n;
      if (later) { run('UPDATE account_balances SET cut=? WHERE id=?', [b.created || 0, b.id]); if (/^(Opening balance|First count)/.test(b.note || '')) okIds.push(b.id); } }
    if (okIds.length) setSetting('cut_ok', JSON.stringify(okIds));   /* an opening balance is the start of its day: nothing to ask */
  }
  if (!q('PRAGMA table_info(properties)').some(r => r.name === 'payout_day')) {   /* 2.0: the caretaker pays the other owner their share of what is left, on this day */
    run('ALTER TABLE properties ADD COLUMN payout_day INTEGER');
    run("UPDATE transactions SET link='property:' || substr(import_id, 7, instr(substr(import_id, 7), ':') - 1) || ':payout' WHERE import_id LIKE 'coown:%'");
  }
  if (!q('PRAGMA table_info(recurring)').some(r => r.name === 'day')) {   /* 2.0: the day a monthly payment is meant for (the 31st stays the 31st) */
    run('ALTER TABLE recurring ADD COLUMN day INTEGER');
    for (const r of q('SELECT id, next_date FROM recurring')) { const d0 = +r.next_date.slice(8, 10);
      const mx = (q("SELECT MAX(CAST(substr(date,9,2) AS INTEGER)) m FROM transactions WHERE recurring_id=? AND date>=?", [r.id, dstr(dnum(today()) - 400)])[0] || {}).m || 0;
      run('UPDATE recurring SET day=? WHERE id=?', [d0 >= 28 && mx > d0 ? mx : d0, r.id]); }
  }
  if (!q('PRAGMA table_info(account_balances)').some(r => r.name === 'compare')) {   /* 2.0 */
    run('ALTER TABLE account_balances ADD COLUMN compare INTEGER');
    /* credit cards: a check always meant "owed" (the sign was dropped): keep exactly that, so a minus can now mean "in credit" */
    run("UPDATE account_balances SET balance=ABS(balance) WHERE balance<0 AND account_id IN (SELECT id FROM accounts WHERE type='credit')");
    /* transfers between currencies keep the amount received as it is counted today, so balances stay as they are and never move with rates again */
    loadFx(); const AC = Object.fromEntries(q('SELECT id, currency FROM accounts').map(r => [r.id, r.currency || home()]));
    for (const t of q("SELECT id, account_id, to_account_id, amount FROM transactions WHERE kind='transfer' AND to_account_id IS NOT NULL AND (to_amount IS NULL OR to_amount<=0)")) {
      const fc = AC[t.account_id], tc = AC[t.to_account_id]; if (!fc || !tc || fc === tc) continue;
      const v = conv(t.amount, fc, tc); run('UPDATE transactions SET to_amount=? WHERE id=?', [Math.round((v || t.amount) * 100) / 100, t.id]); }
  }
  if (!q('PRAGMA table_info(accounts)').some(r => r.name === 'no_total')) run('ALTER TABLE accounts ADD COLUMN no_total INTEGER');   /* 1.64: left out of the totals (not closed) */
  for (const [col, ty] of [['color', 'TEXT'], ['principal', 'REAL'], ['rate', 'REAL'], ['start_date', 'TEXT'], ['maturity', 'TEXT'], ['comp', 'TEXT'], ['closed', 'INTEGER'], ['logo', 'TEXT']])   /* 1.40: GICs and bonds */
    if (!q('PRAGMA table_info(investments)').some(r => r.name === col)) run(`ALTER TABLE investments ADD COLUMN ${col} ${ty}`);
  run(`CREATE TABLE IF NOT EXISTS inv_trades (id INTEGER PRIMARY KEY, inv_id INTEGER NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL,
    qty REAL DEFAULT 0, price REAL DEFAULT 0, fees REAL DEFAULT 0, amount REAL DEFAULT 0, note TEXT)`);
  /* 1.45: practice trades with play money (kept apart from real money) */
  run(`CREATE TABLE IF NOT EXISTS play_trades (id INTEGER PRIMARY KEY, date TEXT NOT NULL, kind TEXT NOT NULL, symbol TEXT NOT NULL, name TEXT, currency TEXT,
    qty REAL DEFAULT 0, price REAL DEFAULT 0, fx REAL DEFAULT 1, fees REAL DEFAULT 0)`);
  if (!q('PRAGMA table_info(prices)').some(r => r.name === 'prev')) run('ALTER TABLE prices ADD COLUMN prev REAL');
  syncMeta();   /* 1.14: lasting ids, change times and deletion notes, for syncing and merging */
  if (+getSetting('schema', 1) < SCHEMA) setSetting('schema', SCHEMA);
}
function isOurDb(candidate) {
  try { const r = candidate.exec("SELECT value FROM settings WHERE key='app'"); return r.length && r[0].values[0][0] === 'investment-tracker'; }
  catch (e) { return false; }
}
let saveTimer = null;
/* 1.36: undo and redo for every change. Each saved change keeps a copy of the data as it was before, here in memory
   (the last 30 changes, up to about 60 MB). Price and exchange-rate updates and sync from your other devices are not
   undo steps; undo goes back over your own changes, and an import or a combine is one step. */
let UNDO = [], REDO = [], BASE = null, USERCH = false;
function save(kind) { if (kind !== 'auto') USERCH = true; clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 250); }
const markUser = () => { USERCH = true; };
async function fileBytes(plain) { plain = plain || db.export(); return CRYPT ? encryptBytes(plain) : plain; }   /* what goes into the file */
function undoBtn() { const u = document.getElementById('undo'), r = document.getElementById('redo'); if (u) u.hidden = !UNDO.length; if (r) r.hidden = !REDO.length; }
/* Undo and redo never put an old copy of the data back. Each step remembers the data just before and just after the change;
   undo works out what that change did, row by row, and reverses only that, as a new change: the usual change marks and
   deletion records are made, so sync carries the undo to your other devices like any edit. A row that changed again since
   (on another device, for example) is left as it is and counted. Prices and exchange rates are never touched. */
function undoTables() { return [...SYNC_TABLES.filter(t => q(`PRAGMA table_info(${t})`).length), 'settings']; }
function applyDiff(fromBytes, toBytes) {
  const F = new SQL.Database(fromBytes), T = new SQL.Database(toBytes); let kept = 0, done = 0;
  const same = (x, y, cols) => !x === !y && (!x || cols.every(c => c === 'mod' || (x[c] == null ? null : x[c]) === (y[c] == null ? null : y[c])));
  const rowsOf = (dbx, t, key) => { const m = new Map(); let r = []; try { r = dbx === db ? q(`SELECT * FROM ${t}`) : qd(dbx, `SELECT * FROM ${t}`); } catch (e) { r = []; } for (const x of r) if (x[key] != null) m.set(String(x[key]), x); return m; };
  db.exec('BEGIN');
  try {
    for (const t of undoTables()) {
      const key = t === 'settings' ? 'key' : 'uid', cols = q(`PRAGMA table_info(${t})`).map(r => r.name), edit = cols.filter(c => c !== 'mod');
      const fm = rowsOf(F, t, key), tm = rowsOf(T, t, key), cm = rowsOf(db, t, key);
      for (const k of new Set([...fm.keys(), ...tm.keys()])) {
        const f = fm.get(k), to = tm.get(k); if (same(f, to, cols)) continue;
        const c = cm.get(k); if (!same(c, f, cols)) { if (t !== 'settings') kept++; continue; }   /* changed again since: keep it */
        if (!to) run(`DELETE FROM ${t} WHERE ${key}=?`, [k]);
        else if (!c) { const ic = edit.filter(x => x !== 'id' || !q(`SELECT 1 FROM ${t} WHERE id=?`, [to.id]).length);
          run(`INSERT INTO ${t}(${ic.join(',')}) VALUES(${ic.map(() => '?').join(',')})`, ic.map(x => to[x] == null ? null : to[x]));
          if (t !== 'settings') run('DELETE FROM sync_tomb WHERE tbl=? AND uid=?', [t, k]); }
        else { const uc = edit.filter(x => x !== 'id' && x !== key); run(`UPDATE ${t} SET ${uc.map(x => x + '=?').join(',')} WHERE ${key}=?`, uc.map(x => to[x] == null ? null : to[x]).concat([k])); }
        done++;
      }
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); F.close(); T.close(); throw e; }
  F.close(); T.close(); return { done, kept };
}
async function afterUndo() {
  BALC = {}; clearCats(); loadFx();
  for (const [k, t] of [['propertyId', 'properties'], ['accountId', 'accounts'], ['assetId', 'other_assets'], ['loanId', 'loans'], ['invId', 'investments']]) if (state[k] && !q(`SELECT 1 FROM ${t} WHERE id=?`, [state[k]]).length) state[k] = null;
  if (state.sel) state.sel = null; closeSheet(); await saveNow(true); const st = view().scrollTop; render(); view().scrollTop = st;
}
/* 1.39: undo steps kept on the device, so Undo still works after the app is closed and opened again. Each step's
   "before" copy is a file (encrypted like the database when a passcode is set); a small list says which files, and the
   fingerprint of the data they lead to. They are used only if the data opened next time is exactly that data. */
function fingerprint(b) { let h = 0x811c9dc5; for (let i = 0; i < b.length; i += 7) { h ^= b[i]; h = Math.imul(h, 16777619); } return (h >>> 0).toString(16) + ':' + b.length; }
let UNDO_W = Promise.resolve();
function keepUndo(step) {
  if (DBCUR) return;   /* 1.51: undo steps are kept across restarts for the main database only */
  UNDO_W = UNDO_W.then(async () => {
    if (step && !step.f) { step.f = 'undo-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.bin'; await native('fileWrite', { name: step.f, b64: bytesToB64(await fileBytes(step.b)) }); }
    await native('fileWrite', { name: 'undo.json', b64: btoa(JSON.stringify({ files: UNDO.map(s0 => s0.f).filter(Boolean), base: BASE ? fingerprint(BASE) : '' })) });
  }).catch(() => {});
}
function dropUndoFile(step) { if (step && step.f) { const f = step.f; step.f = null; UNDO_W = UNDO_W.then(() => native('fileDelete', { name: f })).catch(() => {}); } }
async function loadUndo(loaded) {
  try {
    const r = await native('fileRead', { name: 'undo.json' }); if (!r || !r.b64) return; const m = JSON.parse(atob(r.b64));
    const ls = await native('fileList', { prefix: 'undo-' }), clean = async keep => { for (const f of (ls.files || []).map(x => x.name)) if (!keep.includes(f)) await native('fileDelete', { name: f }); };
    if (!loaded || m.base !== fingerprint(loaded)) { await clean([]); await native('fileDelete', { name: 'undo.json' }); return; }
    const bs = [];
    for (const f of m.files) { const x = await native('fileRead', { name: f }); if (!x || !x.b64) { bs.length = 0; break; } let b = b64ToBytes(x.b64);
      if (isEncrypted(b)) { const o = CRYPT ? await decryptWith(b, null, CRYPT.raw) : null; if (!o) { bs.length = 0; break; } b = o.plain; } bs.push([f, b]); }
    await clean(bs.map(x => x[0])); if (!bs.length) return;
    UNDO = bs.map(([f, b], i) => ({ f, b, a: i + 1 < bs.length ? bs[i + 1][1] : loaded })); undoBtn(); keepUndo(null);
  } catch (e) { /* no kept steps */ }
}
async function undo() { if (saveTimer) await saveNow(); if (!UNDO.length) return toast('Nothing to undo');
  const step = UNDO.pop(); let r; try { r = applyDiff(step.a, step.b); } catch (e) { UNDO.push(step); return toast('Could not undo: ' + (e.message || e)); }
  REDO.push(step); dropUndoFile(step); await afterUndo();
  toast(r.kept ? `Undone · ${r.kept} item${r.kept > 1 ? 's' : ''} changed since ${r.kept > 1 ? 'were' : 'was'} kept as ${r.kept > 1 ? 'they are' : 'it is'}` : UNDO.length ? `Undone · ${UNDO.length} more step${UNDO.length > 1 ? 's' : ''} back` : 'Undone'); }
async function redo() { if (saveTimer) await saveNow(); if (!REDO.length) return toast('Nothing to redo');
  const step = REDO.pop(); let r; try { r = applyDiff(step.b, step.a); } catch (e) { REDO.push(step); return toast('Could not redo: ' + (e.message || e)); }
  UNDO.push(step); await afterUndo(); keepUndo(step); toast(r.kept ? `Redone · ${r.kept} changed since, kept` : 'Redone'); }
/* 2.3: nothing is ever filled in by itself at save time: an amount received that nobody gave stays unknown (see To check) */
function freezeTransfers() {}
/* 2.0: saves happen one at a time, in order; a failed save is tried again until it works, and the header shows
   "Saving…" / "Not saved yet: trying again". Closing the app (Linux) waits for the last save. */
let SAVING = null, SAVEAGAIN = false, SAVEDIRTY = false, SAVEFAILS = 0, SAVERETRY = null;
function saveState(st, msg) { let el = document.getElementById('savest');
  if (!el) { el = document.createElement('div'); el.id = 'savest'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.className = st; el.textContent = msg || ''; if (st === 'ok') setTimeout(() => { if (el.className === 'ok') el.className = ''; }, 1200); }
function saveNow(noStep) {
  clearTimeout(saveTimer); saveTimer = null; SAVEDIRTY = true;
  if (SAVING) { SAVEAGAIN = true; return SAVING; }
  SAVING = saveOnce(noStep).catch(e => ({ error: String(e && e.message || e) })).then(r => {
    SAVING = null;
    if (r && r.error) { SAVEFAILS++; saveState('bad', 'Not saved yet: trying again');
      if (SAVEFAILS === 1 || SAVEFAILS % 5 === 0) toast('Could not save: ' + r.error + '. Trying again; your changes are still here.');
      clearTimeout(SAVERETRY); SAVERETRY = setTimeout(() => saveNow(true), Math.min(30000, 1000 * 2 ** Math.min(SAVEFAILS, 5))); return r; }
    SAVEFAILS = 0; clearTimeout(SAVERETRY);
    if (SAVEAGAIN) { SAVEAGAIN = false; return saveNow(); }
    SAVEDIRTY = false; saveState('ok', 'Saved ✓'); return r; });
  return SAVING;
}
async function flushBeforeClose() {   /* Linux: the window waits for this before it closes */
  let r = null; try { if (saveTimer || SAVEDIRTY || SAVING) { saveState('busy', 'Saving…'); r = await saveNow(); if (SAVING) r = await SAVING; } } catch (e) { r = { error: String(e) }; }
  if (r && r.error) { native('closeCancel', {}); if (await ask(`Your last changes could not be saved (${r.error}). Close anyway and lose them?`, 'Close anyway')) native('closeNow', {}); return; }
  native('closeNow', {});
}
window.flushBeforeClose = flushBeforeClose;
window.addEventListener('pagehide', () => { if (saveTimer || SAVEDIRTY) saveNow(); });
async function saveOnce(noStep) {
  const plain = db.export(), target = DBCUR ? dbFile(DBCUR) : null, slow = setTimeout(() => saveState('busy', 'Saving…'), 700);
  let pushed = null;
  if (USERCH && !noStep && BASE) { pushed = { b: BASE, a: plain }; UNDO.push(pushed); for (const r0 of REDO.splice(0)) dropUndoFile(r0); let tot = 0;   /* steps share copies: after of one = before of the next */
    for (let i = UNDO.length - 1; i >= 0; i--) { tot += UNDO[i].a.length; if (UNDO.length - i > 30 || tot > 60e6) { for (const r0 of UNDO.splice(0, i + 1)) dropUndoFile(r0); break; } } }
  BASE = plain; USERCH = false; undoBtn();
  if (pushed) keepUndo(pushed); else if (UNDO.length) keepUndo(null);
  try {
    const b64 = bytesToB64(await fileBytes(plain)), r = target ? await native('fileWrite', { name: target, b64 }) : await native('saveDb', { b64 });   /* 1.51: the open database (chosen before anything waits) */
    if (!r || r.error) return { error: (r && r.error) || 'no answer' };
    if (!target && typeof SYNC !== 'undefined' && SYNC.on && !SYNC.busy) syncSoon();
    return r;
  } finally { clearTimeout(slow); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && (saveTimer || (SAVEDIRTY && !SAVING))) saveNow(); });

/* ---------------- money ---------------- */
const home = () => getSetting('home_currency', 'CAD');
const mcur = () => getSetting('metal_currency', 'USD');   // the currency metals are shown in
let FX = {};
function loadFx() { FX = { EUR: 1 }; for (const r of q('SELECT currency, per_eur FROM fx')) FX[r.currency] = r.per_eur; }
function conv(amount, from, to) {
  if (amount == null || isNaN(amount)) return null;
  from = from || home(); to = to || home();
  if (from === to) return amount;
  if (!FX[from] || !FX[to]) return null;
  return amount / FX[from] * FX[to];
}
function spot(sym) { const r = q('SELECT price, currency, updated FROM prices WHERE symbol=?', [sym]); return r.length ? r[0] : null; }
function spotIn(sym, cur) { const s = spot(sym); return s ? conv(s.price, s.currency, cur) : null; }
const fmtCache = {};
function money(v, cur, opts) {
  cur = cur || home();
  if (v == null || isNaN(v)) return '—';
  if (opts && opts.dec === 0 && !opts.round) opts = Object.assign({}, opts, { dec: decOf(cur) });   /* 1.51: no rounding (cents shown) unless a place asks for round:true */
  if ((!opts || opts.dec == null) && decOf(cur) !== 2) opts = Object.assign({}, opts || {}, { dec: decOf(cur) });   /* 2.4: 3 decimals for dinars, none for yen */
  const key = cur + (opts && opts.dec);
  if (!fmtCache[key]) {
    try { fmtCache[key] = new Intl.NumberFormat('en-CA', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol',
      maximumFractionDigits: opts && opts.dec != null ? opts.dec : 2, minimumFractionDigits: opts && opts.dec != null ? opts.dec : 2 }); }
    catch (e) { fmtCache[key] = { format: x => cur + ' ' + x.toFixed(2) }; }
  }
  let s = fmtCache[key].format(v);
  if (cur !== home() && cur !== 'USD' && cur !== 'EUR' && cur !== 'GBP') s += ' ' + cur;
  else if (cur === 'USD' && home() !== 'USD' && !/US/.test(s)) s = s.replace('$', 'US$');
  return s;
}
const whole = (v, cur) => money(v, cur, { dec: 0 });
function pct(v) { if (v == null || !isFinite(v)) return '—'; return (v >= 0 ? '+' : '') + (v * 100).toFixed(1) + '%'; }
function signCls(v) { return v == null ? '' : v >= 0 ? 'up' : 'down'; }
function num(s) {
  if (s == null) return null; s = String(s).trim().replace(/[\s$€£]/g, '').replace(/,/g, '');
  if (s === '') return null; const n = Number(s); return isFinite(n) ? n : NaN;
}
function fmtNum(v, maxDec) {   /* 12345.5 -> "12,345.5" for input boxes */
  if (v == null || v === '' || isNaN(v)) return '';
  return Number(v).toLocaleString('en-CA', { maximumFractionDigits: maxDec == null ? 6 : maxDec, useGrouping: true });
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function curOptions(sel) {
  const set = new Set(COMMON_CUR.concat(Object.keys(FX)).concat([sel, home()]).filter(Boolean));
  return Array.from(set).sort().map(c => `<option${c === sel ? ' selected' : ''}>${c}</option>`).join('');
}
function today() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function when(iso) {
  if (!iso) return 'never';
  const d = new Date(iso); if (isNaN(d)) return iso;
  const mins = Math.round((Date.now() - d) / 60000);
  if (mins < 2) return 'just now'; if (mins < 60) return mins + ' min ago';
  if (mins < 60 * 24) return Math.round(mins / 60) + ' h ago';
  return d.toLocaleDateString('en-CA');
}

/* ---------------- calculations ---------------- */
function pureOz(h) {
  const w = (h.weight || 0) * (h.unit === 'g' ? 1 / OZT_G : h.unit === 'kg' ? 1000 / OZT_G : 1);
  return (h.quantity || 0) * w * (h.purity == null ? 1 : h.purity);
}
function holdingStats(h) {
  const oz = pureOz(h);
  const priceIn = spotIn(h.metal, h.currency || home());
  const value = priceIn == null ? null : oz * priceIn;            // in the holding's own currency
  const fees = (h.commission || 0) + (h.shipping || 0) + (h.other_fees || 0);
  const cost = h.cost == null && !fees ? null : (h.cost || 0) + fees;   // what it really cost, fees included
  const gain = value == null || cost == null ? null : value - cost;
  const k = shareOf(h), sk = v => v == null ? null : v * k;   /* 1.51: your share, in every total */
  return { oz, ozMine: oz * k, value, fees, cost, gain, gainPct: gain == null || !cost ? null : gain / cost, share: k,
    valueHome: conv(sk(value), h.currency, home()), costHome: conv(sk(cost), h.currency, home()),
    valueM: conv(sk(value), h.currency, mcur()), costM: conv(sk(cost), h.currency, mcur()) };
}
/* dates as 'YYYY-MM-DD' strings; day numbers for counting */
const dnum = s => Math.floor(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5);
const dstr = n => new Date(n * 864e5).toISOString().slice(0, 10);
function fmtDate(s, short) {
  if (!s) return '';
  return new Date(s + 'T12:00:00').toLocaleDateString('en-CA', short ? { year: 'numeric', month: 'short' } : { year: 'numeric', month: 'short', day: 'numeric' });
}
/* ---------------- real estate: money in and out, month by month ----------------
   Rent comes from the rent periods (a monthly rent between two dates). Every other cost or income is an
   item with how often it is paid: monthly (e.g. condo fees, due whether the unit is rented or not),
   yearly (e.g. insurance, taxes: spread over the months), or once (e.g. a repair, in its month). */
const PITEMS = {
  condo_fees: ['Condo fees', 'cost', 'monthly'], insurance: ['Insurance', 'cost', 'yearly'],
  municipal_tax: ['Municipal taxes', 'cost', 'yearly'], school_tax: ['School taxes', 'cost', 'yearly'],
  utilities: ['Utilities (heat, power, water)', 'cost', 'monthly'], management: ['Management fees', 'cost', 'monthly'],
  repairs: ['Repairs & maintenance', 'cost', 'once'], other_cost: ['Other cost', 'cost', 'monthly'],
  other_income: ['Other income (parking, laundry…)', 'income', 'monthly'],
};
/* transactions from your accounts linked to a property join its cashflow */
const PLINK = { linked_out: ['Paid from your accounts', 'cost'], linked_in: ['Received into your accounts', 'income'] };
const pmeta = k => PITEMS[k] || PLINK[k] || PITEMS.other_cost;
const FREQ = { monthly: 'a month', yearly: 'a year', once: 'once' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function monthBounds(y, m) {   /* m 0-11 -> first and last day numbers */
  const a = dnum(`${y}-${String(m + 1).padStart(2, '0')}-01`);
  const b = dnum(m === 11 ? `${y + 1}-01-01` : `${y}-${String(m + 2).padStart(2, '0')}-01`) - 1;
  return [a, b];
}
function monthFlow(p, periods, items, y, m) {
  const [a, b] = monthBounds(y, m), days = b - a + 1;
  const own0 = p.purchase_date ? dnum(p.purchase_date) : -Infinity, oa = Math.max(a, own0);
  const out = { y, m, owned: 0, rent: 0, rented: 0, income: 0, costs: 0, byKind: {}, future: a > dnum(today()) };
  if (oa > b) return out;
  out.owned = (b - oa + 1) / days;
  for (const r of periods) {
    const s = dnum(r.start_date), e = r.end_date ? dnum(r.end_date) : Infinity;
    const lo = Math.max(oa, s), hi = Math.min(b, e); if (hi < lo) continue;
    out.rent += (r.monthly_rent || 0) * (hi - lo + 1) / days; out.rented += (hi - lo + 1) / days;
  }
  for (const it of items) {
    const meta = PITEMS[it.kind] || PITEMS.other_cost, s = it.start_date ? dnum(it.start_date) : own0, e = it.end_date ? dnum(it.end_date) : Infinity;
    let v = 0;
    if (it.freq === 'once') { if (s >= oa && s <= b) v = it.amount || 0; }
    else { const lo = Math.max(oa, s), hi = Math.min(b, e); if (hi >= lo) v = (it.amount || 0) * (it.freq === 'yearly' ? 1 / 12 : 1) * (hi - lo + 1) / days; }
    if (!v) continue;
    if (meta[1] === 'income') out.income += v; else out.costs += v;
    out.byKind[it.kind] = (out.byKind[it.kind] || 0) + v;
  }
  out.empty = Math.max(0, out.owned - out.rented);
  out.net = out.rent + out.income - out.costs;
  return out;
}
/* 1.35: rented or not today, and the tenant's rent */
function rentNow(p, periods) { const t = today(); periods = periods || q('SELECT * FROM rent_periods WHERE property_id=?', [p.id]);
  const now = periods.find(r => r.start_date <= t && (!r.end_date || r.end_date >= t));
  if (now) return { on: true, r: now, ends: now.end_date };
  const next = periods.filter(r => r.start_date > t).sort((a, b) => a.start_date < b.start_date ? -1 : 1)[0];
  return { on: false, next }; }
function rentBadge(p, periods) { if (p.main_home) return '<span class="rbadge home">Main home</span>'; const r = rentNow(p, periods);
  if (r.on) { const soon = r.ends && dnum(r.ends) - dnum(today()) <= 60;
    return `<span class="rbadge ${soon ? 'soon' : 'on'}">${soon ? 'Rented until ' + fmtDate(r.ends) : 'Rented'}</span>`; }
  return `<span class="rbadge off">${r.next ? 'Empty · rented from ' + fmtDate(r.next.start_date) : 'Not rented'}</span>`; }
/* 1.35: an estimate of the next 12 months (from next month): rent periods and costs as entered; a rent without an end goes on */
/* 1.36: how fast the value grows: the % you set, or else the yearly rate from the price you paid to your latest value */
function growthRate(p, st) {
  if (p.growth_pct) return { g: p.growth_pct / 100, how: 'set' };
  const an = st.anchors.filter(a => a[0] <= today()); if (an.length < 2) return { g: null };
  const [d0, v0] = an[0], [d1, v1] = an[an.length - 1], days = dnum(d1) - dnum(d0);
  if (days < 180 || !(v0 > 0) || !(v1 > 0)) return { g: null };
  return { g: Math.pow(v1 / v0, 365.25 / days) - 1, how: 'values', from: d0, to: d1 };
}
const FCST = [[3, '3 months'], [6, '6 months'], [12, '1 year'], [36, '3 years'], [60, '5 years'], [120, '10 years']];
const fcMonths = () => { const n = +getSetting('fcst', '12'); return FCST.some(f => f[0] === n) ? n : 12; };
const fcLabel = n => (FCST.find(f => f[0] === n) || [0, n + ' months'])[1];
function propNext12(p, st, months) { st = st || propertyStats(p); months = months || 12; let y = +today().slice(0, 4), m = +today().slice(5, 7);
  const o = { rent: 0, income: 0, costs: 0, net: 0, empty: 0, from: '', to: '', months };
  const cy = +today().slice(0, 4), cur = st.rows.find(r => r.year === cy), up = (+getSetting('fc_rise', '0') || 0) / 100;
  for (let i = 0; i < months; i++) { m++; if (m > 12) { m = 1; y++; }
    let f = y === cy && cur ? cur.months[m - 1] : monthFlow(p, st.periods, st.items, y, m - 1);   /* this year: with what was already paid */
    if (up) { const g = Math.pow(1 + up, (i + 1) / 12); f = Object.assign({}, f, { rent: f.rent * g, income: f.income * g, costs: f.costs * g }); }
    if (!i) o.from = `${y}-${String(m).padStart(2, '0')}`; o.to = `${y}-${String(m).padStart(2, '0')}`;
    o.rent += f.rent; o.income += f.income; o.costs += f.costs; if (!p.main_home) o.empty += f.empty || 0; }
  o.net = o.rent + o.income - o.costs; const gr = growthRate(p, st); o.g = gr.g; o.ghow = gr.how;
  o.value = gr.g != null ? st.value * Math.pow(1 + gr.g, months / 12) : st.value; return o; }
function fcChips(cls) { const n = fcMonths(); return `<div class="segs fcsegs ${cls || ''}">${FCST.map(([k, l]) => `<button class="seg${k === n ? ' on' : ''}" data-fc="${k}">${l}</button>`).join('')}</div>`; }
/* 1.39: what you actually paid replaces the plan, so nothing is counted twice. For each cost with linked payments, from the
   month of the first one: past months use what was paid (none paid = 0, so a missed payment shows); later months use the plan.
   A yearly cost (taxes, insurance): later months of the year get what is left of the yearly plan after what was paid. */
function planActual(months, y, lkK, kFirst, items) {
  const out = {};
  for (const [kind, byM] of Object.entries(lkK)) {
    const isInc = PITEMS[kind][1] === 'income', its = items.filter(it => it.kind === kind), yearly = its.some(it => it.freq === 'yearly');
    const key = m => `${y}-${String(m + 1).padStart(2, '0')}`, nowKey = today().slice(0, 7);
    const plan = months.map(f => f.byKind[kind] || 0), Py = plan.reduce((a, b) => a + b, 0);
    let paid = 0; months.forEach((f, m) => { if (key(m) <= nowKey) paid += byM[key(m)] || 0; });
    const futPlan = months.reduce((a, f, m) => a + (key(m) > nowKey ? plan[m] : 0), 0), k = yearly && futPlan > 0 ? Math.max(0, Py - paid) / futPlan : 1;
    months.forEach((f, m) => { const ym = key(m); if (ym < kFirst[kind] && !(yearly && ym.slice(0, 4) === kFirst[kind].slice(0, 4))) return;
      let nv; if (ym > nowKey) nv = plan[m] * k; else if (ym === nowKey && !(ym in byM) && !yearly) nv = plan[m]; else nv = byM[ym] || 0;
      if (ym < kFirst[kind] && yearly) { if (ym > nowKey) return; nv = byM[ym] || 0; }
      const d = nv - plan[m]; if (Math.abs(d) < 1e-9) return;
      if (isInc) f.income += d; else f.costs += d; f.byKind[kind] = nv; f.net = f.rent + f.income - f.costs; });
    out[kind] = { plan: Py, paid, rest: months.reduce((a, f, m) => a + (key(m) > nowKey || (key(m) === nowKey && !(key(m) in byM) && !yearly) ? f.byKind[kind] || 0 : 0), 0), n: Object.keys(byM).filter(k2 => k2.startsWith(y + '-') && k2 <= nowKey).length };
  }
  return out;
}
function propertyValues(p) {   /* [[date, value]]: the purchase, then your estimates */
  const an = [[p.purchase_date || '0000-01-01', p.purchase_price || 0]];
  for (const r of q('SELECT date, value FROM property_values WHERE property_id=? ORDER BY date, id', [p.id])) an.push([r.date, r.value]);
  if (an.length === 1 && p.current_value != null) an.push([today(), p.current_value]);   /* a value typed in before 1.4 */
  an.sort((x, z) => x[0] < z[0] ? -1 : x[0] > z[0] ? 1 : 0);
  return growAnchors(an, p.growth_pct);
}
/* 1.34: a yearly growth (or loss) %: from the last value entered (or the price paid), compounded to today;
   a point at the end of each year in between so values over time follow the same curve */
function grown(v, from, to, g) { return v * Math.pow(1 + g / 100, Math.max(0, dnum(to) - dnum(from)) / 365.25); }
function growAnchors(an, g) {
  if (!g || !an.length) return an;
  const [d0, v0] = an[an.length - 1], now = today(); if (d0 >= now || d0 < '1900') return an;
  const out = an.slice();
  for (let y = +d0.slice(0, 4); `${y}-12-31` < now; y++) if (`${y}-12-31` > d0) out.push([`${y}-12-31`, grown(v0, d0, `${y}-12-31`, g)]);
  out.push([now, grown(v0, d0, now, g)]);
  return out;
}
function propertyStats(p) {
  const periods = q('SELECT * FROM rent_periods WHERE property_id=? ORDER BY start_date', [p.id]);
  const items = q('SELECT * FROM property_items WHERE property_id=? ORDER BY start_date', [p.id]);
  const share = shareOf(p), owners = share < 1 ? Math.max(2, Math.round(1 / share)) : 1;
  const invested = (p.purchase_price || 0) + (p.purchase_costs || 0);
  const anchors = propertyValues(p), now = today(), nowY = +now.slice(0, 4), nowM = +now.slice(5, 7) - 1;
  let y0 = p.purchase_date ? +p.purchase_date.slice(0, 4) : nowY;
  for (const r of periods) y0 = Math.min(y0, +r.start_date.slice(0, 4));
  for (const it of items) if (it.start_date) y0 = Math.min(y0, +it.start_date.slice(0, 4));
  /* what you paid or received through your accounts for this property. The property's figures are for the whole
     property and get multiplied by your share, so your own payments are divided by it first. */
  /* 2.0: when you manage it for all the owners (the caretaker), what goes through your accounts is for the whole
     property: nothing is divided. Payments to (or from) the other owner are their share being settled: not income or cost. */
  const caretaker = share < 1 && p.rent_mode !== 'mine', div = caretaker ? 1 : (share || 1), lkP = {};
  const lk = {}, lkK = {}, kFirst = {}, lkR = {};   /* 1.56: rent received through your accounts (property:ID:rent) */   /* 1.39: a payment linked to the property and to one of its costs ("Condo › Condo fees") */
  for (const t of linkedRows("SELECT t.*, a.currency acur FROM transactions t LEFT JOIN accounts a ON a.id=t.account_id", 'property:' + p.id, " AND t.kind<>'transfer' AND (t.category_id IS NULL OR t.category_id NOT IN (SELECT id FROM categories WHERE kind='save'))")) {
    const v = (conv(t.amount, t.acur || home(), p.currency || home()) || 0) / div, key = t.date.slice(0, 7), kind = t.link.split(':')[2];
    if (p.purchase_date && t.date < p.purchase_date) continue;   /* 1.56: nothing before you bought it belongs to it */
    if (kind === 'payout') { lkP[key] = (lkP[key] || 0) + (t.kind === 'out' ? v : -v); continue; }
    if (kind === 'rent') { lkR[key] = (lkR[key] || 0) + (t.kind === 'in' ? v : -v); y0 = Math.min(y0, +t.date.slice(0, 4)); continue; }
    if (kind && PITEMS[kind]) { const o = (lkK[kind] = lkK[kind] || {}); o[key] = (o[key] || 0) + (t.kind === 'in' ? -v : v) * (PITEMS[kind][1] === 'income' ? -1 : 1); if (!kFirst[kind] || key < kFirst[kind]) kFirst[kind] = key; }
    else (lk[key] = lk[key] || { in: 0, out: 0 })[t.kind === 'in' ? 'in' : 'out'] += v;
    y0 = Math.min(y0, +t.date.slice(0, 4));
  }
  const years = []; let sumNet = 0;
  for (let y = y0; y <= nowY; y++) {
    const months = MONTHS.map((_, m) => { const f = monthFlow(p, periods, items, y, m), L = lk[`${y}-${String(m + 1).padStart(2, '0')}`];
      if (L) { f.costs += L.out; f.income += L.in; if (L.out) f.byKind.linked_out = L.out; if (L.in) f.byKind.linked_in = L.in; f.net = f.rent + f.income - f.costs; }
      const R = lkR[`${y}-${String(m + 1).padStart(2, '0')}`]; if (R != null) { f.rentPlan = f.rent; f.rent = R; f.rentActual = true; f.net = f.rent + f.income - f.costs; }   /* 1.56: rent actually received replaces the planned rent */
      return f; });
    const pa = planActual(months, y, lkK, kFirst, items);
    const done = months.filter(f => !f.future);
    const add = (list, k) => list.reduce((s, f) => s + f[k], 0);
    const yr = { year: y, months, current: y === nowY, pa,
      rent: add(done, 'rent'), income: add(done, 'income'), costs: add(done, 'costs'), empty: add(done, 'empty'),
      fullRent: add(months, 'rent'), fullIncome: add(months, 'income'), fullCosts: add(months, 'costs') };
    yr.net = yr.rent + yr.income - yr.costs; yr.fullNet = yr.fullRent + yr.fullIncome - yr.fullCosts;
    yr.byKind = {}; for (const f of done) for (const [k, v] of Object.entries(f.byKind)) yr.byKind[k] = (yr.byKind[k] || 0) + v;
    if (!done.some(f => f.owned) && !yr.rent && !yr.costs) continue;
    const startD = p.purchase_date && p.purchase_date > `${y}-01-01` ? p.purchase_date : `${y - 1}-12-31`;
    const endD = y === nowY ? now : `${y}-12-31`;
    yr.valueStart = interp(anchors, startD) || (p.purchase_price || 0); yr.valueEnd = interp(anchors, endD);
    yr.valChange = anchors.length > 1 ? yr.valueEnd - yr.valueStart : null;
    yr.cash = invested ? yr.net / invested : null;
    yr.total = yr.valChange == null || !invested ? null : (yr.net + yr.valChange) / invested;
    sumNet += yr.net; years.push(yr);
  }
  const value = anchors.length > 1 ? anchors[anchors.length - 1][1] : (p.current_value != null ? p.current_value : p.purchase_price || 0);
  const valueGain = value - (p.purchase_price || 0);
  const gain = sumNet + valueGain - (p.purchase_costs || 0);
  const overall = invested ? gain / invested : null;
  let yearsHeld = null, annual = null;
  if (p.purchase_date) { yearsHeld = (Date.now() - new Date(p.purchase_date)) / (365.25 * 864e5); if (yearsHeld >= 1 && overall > -1) annual = Math.pow(1 + overall, 1 / yearsHeld) - 1; }
  const full = years.filter(r => !r.current), last = full.length ? full[full.length - 1] : years.length ? years[years.length - 1] : null;
  /* the last 12 months, for a "per month" figure */
  const last12 = []; for (const yr of years) for (const f of yr.months) if (!f.future && f.owned) last12.push(f);
  const l12 = last12.slice(-12), perMonth = l12.length ? l12.reduce((s, f) => s + f.net, 0) / l12.length : null;
  /* 2.0: settling with the other owner, since the app keeps it (the "Starting from" date): their share of what is left each month, and what was paid */
  let owner = null;
  if (caretaker && p.rent_from) { const from = p.rent_from.slice(0, 7), nowKey = now.slice(0, 7); let due = 0, paid = 0;
    const pd = p.payout_day || 31, dueBy = key => { const dim = new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7), 0)).getUTCDate(); return key + '-' + String(Math.min(pd, dim)).padStart(2, '0'); };
    for (const yr of years) yr.months.forEach((f, m) => { const key = `${yr.year}-${String(m + 1).padStart(2, '0')}`; if (key < from || key > nowKey || f.future || dueBy(key) > now) return; due += f.net * (1 - share); });   /* months whose day to pay has come */
    for (const [key, v] of Object.entries(lkP)) if (key >= from) paid += v;
    owner = { due, paid, rest: due - paid, from }; }
  return { rows: years, periods, items, anchors, owners, share, invested, caretaker, owner, payouts: lkP, value, valueGain, sumNet, gain, overall, annual, yearsHeld, last, perMonth,
    avgCash: full.length ? full.reduce((s, r) => s + (r.cash || 0), 0) / full.length : null };
}
/* your share of something owned with others: a percentage (1.8), or equal shares from earlier versions */
function shareOf(r) { if (r && r.share_pct > 0 && r.share_pct <= 100) return r.share_pct / 100; return 1 / Math.max(1, (r && r.owners) || 1); }
function shareLbl(r) { return +(shareOf(r) * 100).toFixed(2) + '%'; }
function shareFields(r) {
  return `<div class="f2">${field('share_pct', 'Your share (%)', r && r.share_pct ? +(+r.share_pct).toFixed(4) : (r && r.owners > 1 ? +(100 / r.owners).toFixed(4) : 100), 'inputmode="decimal"')}
    ${field('co_owners', 'Owned with (optional)', r && r.co_owners, 'autocomplete="off" placeholder="names"')}</div>
    <p class="hint">100% if it is all yours. Enter the whole amounts; the app shows your share.</p>`;
}
function readShare(d) {   /* -> [share_pct, owners, co_owners] or null */
  const s = num(String(d.share_pct == null ? '100' : d.share_pct).replace('%', ''));
  if (s == null) return [100, 1, (d.co_owners || '').trim()];
  if (!(s > 0 && s <= 100)) return null;
  return [s, s >= 100 ? 1 : Math.max(2, Math.round(100 / s)), (d.co_owners || '').trim()];
}
function totals() {
  const H = home(); let metals = 0, metalsCost = 0, metalsM = 0, metalsCostM = 0, metalsPaidM = 0, missing = false;
  for (const h of q('SELECT * FROM metal_holdings')) {
    const s = holdingStats(h);
    if (s.valueHome == null || s.valueM == null) { missing = true; continue; }
    metals += s.valueHome; if (s.costHome != null) metalsCost += s.costHome;
    metalsM += s.valueM; if (s.costM != null) { metalsCostM += s.costM; metalsPaidM += s.valueM; }   /* 1.51: gain only over holdings with a price paid */
  }
  let re = 0, reInvested = 0, reIncome = 0, reLastNet = 0, reLastYear = null;
  for (const p of q('SELECT * FROM properties')) {
    const s = propertyStats(p);
    const k = s.share;   /* your share when the property has several owners */
    const v = conv(s.value * k, p.currency, H), inv = conv(s.invested * k, p.currency, H), inc = conv(s.sumNet * k, p.currency, H);
    if (v == null) { missing = true; continue; }
    re += v; reInvested += inv; reIncome += inc;
    if (s.last) { const ly = s.last.year; const n = conv(s.last.net * k, p.currency, H);
      if (reLastYear == null || ly > reLastYear) { reLastYear = ly; reLastNet = n; } else if (ly === reLastYear) reLastNet += n; }
  }
  let cash = 0, debt = 0;
  for (const a of q('SELECT * FROM accounts WHERE no_total IS NULL OR no_total=0')) {
    const b = acctBalance(a.id); if (!b) continue;
    const v = conv(b.balance * shareOf(a), a.currency || H, H);
    if (v == null) { missing = true; continue; } cash += v; if (v < 0) debt -= v;
  }
  const lt = loansTotal();
  let other = 0, otherCost = 0;
  for (const a of q('SELECT * FROM other_assets')) {
    const v = assetValue(a.id), val = v ? v.value : a.purchase_price; if (val == null) continue; const k = shareOf(a);   /* 1.22: no value entered yet = what you paid */
    const hv = conv(val * k, a.currency || H, H); if (hv == null) { missing = true; continue; }
    other += hv; otherCost += conv((a.purchase_price != null ? a.purchase_price : val) * k, a.currency || H, H) || 0;
  }
  const IT = invTotals(); if (IT.missing) missing = true;   /* 1.38 */
  return { inv: IT.value, invCost: IT.cost, other, otherCost, cash, metals, metalsCost, metalsM, metalsCostM, metalsPaidM, re, reInvested, reIncome, reLastNet, reLastYear, debt, loans: lt.total, total: metals + re + cash + other + lt.total + IT.value, missing: missing || lt.missing };
}

/* ---------------- price updates ---------------- */
/* ---------------- several sources for every price ----------------
   Each source is asked for its numbers; they are kept side by side (table source_quotes) and the app uses
   the middle value (the median), so one wrong or late source cannot pull your totals off. You can also pick one source.
   Currencies are kept as "units per 1 US dollar"; metals as "US dollars per troy ounce". */
const FX_SOURCES = [
  { id: 'ecb', name: 'European Central Bank', url: 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml',
    parse: b => { const r = {}, re = /currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g; let m; while ((m = re.exec(b))) r[m[1]] = +m[2];
      if (!r.USD) return null; const out = { EUR: 1 / r.USD }; for (const [c, v] of Object.entries(r)) out[c] = v / r.USD; out.USD = 1; return out; } },
  { id: 'boc', name: 'Bank of Canada', url: 'https://www.bankofcanada.ca/valet/observations/group/FX_RATES_DAILY/json?recent=1',
    parse: b => { const o = JSON.parse(b).observations; const last = o && o[o.length - 1]; if (!last || !last.FXUSDCAD) return null;
      const usd = +last.FXUSDCAD.v, out = { CAD: usd, USD: 1 };
      for (const [k, v] of Object.entries(last)) { const m = /^FX([A-Z]{3})CAD$/.exec(k); if (m && v && +v.v > 0) out[m[1]] = usd / +v.v; }
      out.USD = 1; return out; } },
  { id: 'erapi', name: 'ExchangeRate-API', url: 'https://open.er-api.com/v6/latest/USD',
    parse: b => { const d = JSON.parse(b); return d.result === 'success' && d.rates ? Object.assign({}, d.rates, { USD: 1 }) : null; } },
  { id: 'fawaz', name: 'Currency API', url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json',
    alt: 'https://latest.currency-api.pages.dev/v1/currencies/usd.min.json',
    parse: b => { const d = JSON.parse(b).usd; if (!d) return null; const out = { USD: 1 };
      for (const [c, v] of Object.entries(d)) if (/^[a-z]{3}$/.test(c) && v > 0 && !['xau', 'xag', 'xpt', 'xpd', 'btc', 'eth'].includes(c)) out[c.toUpperCase()] = v; return out; } },
];
const METAL_SOURCES = [
  { id: 'goldapi', name: 'gold-api.com' },
  { id: 'yahoo', name: 'Yahoo Finance (futures)' },
  { id: 'fawaz', name: 'Currency API' },
  { id: 'metalsapi', name: 'Metals-API (your key)' },
];
const SRC_NAME = Object.fromEntries(FX_SOURCES.concat(METAL_SOURCES).map(s => [s.id, s.name]));
let fawazCache = null;
async function getText(url, alt, ua) {
  let r = await native('httpGet', { url, ua });
  if ((r.status !== 200 || !r.body) && alt) r = await native('httpGet', { url: alt, ua });
  return r.status === 200 ? r.body : null;
}
async function fetchFxSource(s) {
  try { const b = await getText(s.url, s.alt); if (!b) return null; if (s.id === 'fawaz') fawazCache = b; return s.parse(b); } catch (e) { return null; }
}
async function fetchMetalSource(id) {
  const out = {};
  try {
    if (id === 'goldapi') {
      for (const m of METALS) { if (m.pgm) continue; const b = await getText('https://api.gold-api.com/price/' + m.sym); if (!b) continue;
        const d = JSON.parse(b); if (d.price > 0 && (d.currency || 'USD') === 'USD') out[m.sym] = +d.price; }
    } else if (id === 'yahoo') {
      for (const m of METALS) { if (!YAHOO[m.sym]) continue; const b = await getText(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(YAHOO[m.sym])}?range=1d&interval=1d`, null, 'Mozilla/5.0'); if (!b) continue;
        const meta = JSON.parse(b).chart.result[0].meta; if (meta.regularMarketPrice > 0) out[m.sym] = +meta.regularMarketPrice; }
    } else if (id === 'metalsapi') {
      const key = (getSetting('metalsapi_key', '') || '').trim(); if (!key) return out;
      const last = getSetting('metalsapi_last', ''); if (last && Date.now() - new Date(last) < 20 * 3600e3) { for (const r of q("SELECT code, value FROM source_quotes WHERE source='metalsapi' AND kind='metal'")) out[r.code] = r.value; return out; }
      const b = await getText('https://metals-api.com/api/latest?access_key=' + encodeURIComponent(key) + '&base=USD&symbols=' + METALS.map(m => m.sym).join(','));
      if (!b) return out; const d = JSON.parse(b); if (!d.success || !d.rates) return out; setSetting('metalsapi_last', new Date().toISOString());
      for (const m of METALS) { const direct = d.rates['USD' + m.sym], inv = d.rates[m.sym]; const v = direct > 0 ? direct : inv > 0 ? 1 / inv : null; if (v > 0) out[m.sym] = +v; }
    } else if (id === 'fawaz') {
      const b = fawazCache || await getText(FX_SOURCES[3].url, FX_SOURCES[3].alt); if (!b) return out;
      const d = JSON.parse(b).usd || {}; for (const m of METALS) { const v = d[m.sym.toLowerCase()]; if (v > 0) out[m.sym] = 1 / v; }
    }
  } catch (e) { /* this source not now */ }
  return out;
}
function median(a) { const s = a.filter(x => x > 0).sort((x, y) => x - y); if (!s.length) return null; const i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; }
function quotes(kind) {   /* { code: { source: value } } */
  const out = {};
  for (const r of q('SELECT source, code, value, updated FROM source_quotes WHERE kind=?', [kind])) (out[r.code] = out[r.code] || {})[r.source] = r.value;
  return out;
}
/* from the kept quotes: the numbers the app uses (median, or the chosen source when it has the number) */
function applyQuotes(now) {
  const fxPick = getSetting('fx_source', 'auto'), mPick = getSetting('metal_source', 'auto');
  const fx = quotes('fx'), mt = quotes('metal');
  const perUsd = {}; for (const [c, byS] of Object.entries(fx)) { const v = srcUse('fx', byS, fxPick); if (v > 0) perUsd[c] = v; }   /* 1.51: ticked sources only */
  perUsd.USD = 1;
  if (perUsd.EUR > 0) {
    const rows = Object.entries(perUsd).map(([c, v]) => [c, v / perUsd.EUR, now, fxPick === 'auto' ? 'middle of the sources' : SRC_NAME[fxPick]]);
    bulk('INSERT INTO fx(currency,per_eur,updated,source) VALUES(?,?,?,?) ON CONFLICT(currency) DO UPDATE SET per_eur=excluded.per_eur, updated=excluded.updated, source=excluded.source', rows);
    bulk('INSERT OR REPLACE INTO fx_history(currency,date,per_eur) VALUES(?,?,?)', rows.map(r => [r[0], now.slice(0, 10), r[1]]));
  }
  for (const [sym, byS] of Object.entries(mt)) { const v = srcUse('metal', byS, mPick); if (!(v > 0)) continue;
    run('INSERT INTO prices(symbol,price,currency,updated,source) VALUES(?,?,?,?,?) ON CONFLICT(symbol) DO UPDATE SET price=excluded.price, currency=excluded.currency, updated=excluded.updated, source=excluded.source',
      [sym, v, 'USD', now, mPick === 'auto' ? 'middle of the sources' : SRC_NAME[mPick]]);
    run('INSERT OR REPLACE INTO price_history(symbol,date,price,source) VALUES(?,?,?,?)', [sym, now.slice(0, 10), v, 'app (daily)']); }
  loadFx();
}
/* 1.51: Price sources page: every source, by category; tick the ones to use. By default all are used and the app takes
   their middle value, so one late or wrong source cannot change your totals. One source can be chosen instead. */
const STOCK_SOURCES = [{ id: 'yahoo', name: 'Yahoo Finance' }, { id: 'stooq', name: 'Stooq' }];
function srcOff() { try { return new Set(JSON.parse(getSetting('src_off', '[]')) || []); } catch (e) { return new Set(); } }
function srcUse(cat, byS, pick) {   /* the value used from the sources' quotes: the chosen one, else the middle of the ticked ones */
  const off = srcOff(), ok = Object.fromEntries(Object.entries(byS).filter(([k, v]) => v > 0 && !off.has(cat + ':' + k)));
  if (pick && pick !== 'auto' && ok[pick] > 0) return ok[pick];
  const vals = Object.values(ok); return vals.length ? median(vals) : median(Object.values(byS).filter(v => v > 0));
}
function renderSources() {
  setTitle('Price sources', true);
  const off = srcOff(), fx = quotes('fx'), mt = quotes('metal');
  const cnt = (byCat, id) => Object.values(byCat).filter(byS => byS[id] > 0).length;
  const stockN = id => q("SELECT COUNT(*) n FROM source_quotes WHERE kind='stock' AND source=?", [id === 'yahoo' ? 'yahoo' : 'stooq'])[0].n;
  const group = (cat, title, intro, list, pickKey, count) => {
    const pick = getSetting(pickKey, 'auto');
    return `<h2 class="sect">${title}</h2><div class="card"><p class="sub" style="margin-top:0">${intro}</p>
      <div class="list">${list.map(s => `<label class="item nolink srcrow"><span class="fn"><b>${esc(s.name)}</b> <span class="sub">${count(s.id) ? count(s.id) + ' price' + (count(s.id) > 1 ? 's' : '') + ' last time' : 'nothing yet'}</span></span>
        <input type="checkbox" data-src="${cat}:${s.id}"${off.has(cat + ':' + s.id) ? '' : ' checked'}></label>`).join('')}</div>
      <label class="f"><span>Use</span><select data-srcpick="${pickKey}"><option value="auto"${pick === 'auto' ? ' selected' : ''}>The middle value of the ticked sources (recommended)</option>${list.map(s => `<option value="${s.id}"${pick === s.id ? ' selected' : ''}>Only ${esc(s.name)}</option>`).join('')}</select></label></div>`;
  };
  let h = `<div class="card"><p style="margin-top:0">Where the app gets prices. By default it asks <b>every source</b> and uses <b>the middle value</b>, so one late or wrong source cannot change your totals. Untick a source to leave it out, or choose one source only.</p>
    <div class="switch"><span>Update prices when the app opens</span><input type="checkbox" id="src-auto"${getSetting('auto_prices', '1') === '1' ? ' checked' : ''}></div>
    <p class="sub">Last updated ${when(getSetting('prices_updated'))}.</p><div class="btns"><button class="btn" data-act="update">Update now</button></div></div>`;
  h += group('fx', 'Exchange rates', 'For converting between currencies and your totals.', FX_SOURCES, 'fx_source', id => cnt(fx, id));
  h += group('metal', 'Precious metals', 'Spot prices for gold, silver, platinum and palladium. Rhodium, iridium and ruthenium have no free public price: paste a free Metals-API key below (50 updates a month; the app asks once a day), or tap a metal’s price under Prices to type it.', METAL_SOURCES, 'metal_source', id => cnt(mt, id));
  h += `<div class="card"><label class="f"><span>Metals-API key (optional, for rhodium, iridium, ruthenium)</span><input id="mapi-key" autocomplete="off" spellcheck="false" placeholder="free key from metals-api.com" value="${esc(getSetting('metalsapi_key', ''))}"></label><p class="sub" style="margin:0">Kept only in your database. Get one free at metals-api.com (sign up, copy the “API key”).</p></div>`;
  h += group('stock', 'Stocks, ETFs and funds', 'For your investments, the watchlist and the practice world. When both answer and differ by more than 5%, Yahoo Finance is used.', STOCK_SOURCES, 'stock_source', stockN);
  view().innerHTML = h;
  { const mk = document.getElementById('mapi-key'); if (mk) mk.onchange = () => { setSetting('metalsapi_key', mk.value.trim()); setSetting('metalsapi_last', ''); save(); toast(mk.value.trim() ? 'Saved. Press ↻ to get rhodium, iridium and ruthenium prices.' : 'Key removed'); }; }
  view().querySelectorAll('[data-src]').forEach(cb => cb.onchange = () => { const o = srcOff(); if (cb.checked) o.delete(cb.dataset.src); else o.add(cb.dataset.src);
    if ([...o].filter(k => k.startsWith(cb.dataset.src.split(':')[0] + ':')).length >= (cb.dataset.src.startsWith('fx:') ? FX_SOURCES : cb.dataset.src.startsWith('metal:') ? METAL_SOURCES : STOCK_SOURCES).length) { cb.checked = true; o.delete(cb.dataset.src); toast('Keep at least one source'); }
    setSetting('src_off', JSON.stringify([...o])); applyQuotes(getSetting('prices_updated') || new Date().toISOString()); save(); });
  view().querySelectorAll('[data-srcpick]').forEach(sl => sl.onchange = () => { setSetting(sl.dataset.srcpick, sl.value); applyQuotes(getSetting('prices_updated') || new Date().toISOString()); save(); });
  const au = document.getElementById('src-auto'); au.onchange = () => { setSetting('auto_prices', au.checked ? '1' : '0'); save(); };
}
/* ---- 1.51: several databases, switched with tabs (like documents in OnlyOffice).
   "My finances" is the main one (the only one that syncs between devices). Others are kept next to it, encrypted the same
   way when a passcode is on: for a business, a parent's affairs, a church or a "what if" copy. The app always opens on the
   main one. Undo works inside the database you are in, and starts fresh when you switch. */
let DBCUR = null;
const dbList = () => Array.isArray(PREFS.dbs) ? PREFS.dbs : [];
const dbFile = id => 'db-' + id + '.kjtdb';
const dbName = id => id ? ((dbList().find(d => d.id === id) || {}).name || 'Database') : (PREFS.mainName || 'My finances');
/* 1.57: tabs are the databases you have open; ✕ closes a tab (the database stays, open it again from Settings › Databases) */
const dbOpenIds = () => { const ids = dbList().map(d => d.id); if (!Array.isArray(PREFS.dbOpen)) return ids; return PREFS.dbOpen.filter(x => ids.includes(x)); };
async function dbTabClose(id) {
  PREFS.dbOpen = dbOpenIds().filter(x => x !== id); await savePrefs();
  if (DBCUR === id) await switchDb(null); else dbTabsRender(); toast(`Closed “${dbName(id)}”. It is kept: open it again from Settings › Databases.`);
}
function dbTabsRender() {
  const n = document.getElementById('dbtabs'); if (!n) return; const O = dbOpenIds(), L = dbList().filter(d => O.includes(d.id));
  n.hidden = !L.length; document.body.classList.toggle('hasdbtabs', !!L.length); if (!L.length) { n.innerHTML = ''; return; }
  n.innerHTML = [{ id: null }].concat(L).map(d => `<span class="dbtw${(d.id || null) === DBCUR ? ' on' : ''}"><button class="dbt${(d.id || null) === DBCUR ? ' on' : ''}" data-db="${d.id || ''}" title="${esc(dbName(d.id) + ' · ' + (d.id ? dbFile(d.id) : 'portfolio.sqlite'))}">${d.id ? '' : '<span class="dbm">★</span>'}${esc(dbName(d.id))}</button>${d.id ? `<button class="dbx" data-dbclose="${d.id}" aria-label="Close ${esc(dbName(d.id))}" title="Close this tab (the database is kept)">✕</button>` : ''}</span>`).join('')
    + `<button class="dbt add" data-dbnew="1" title="New database" aria-label="New database">+</button>`;
}
async function switchDb(id) {
  id = id || null; if (id === DBCUR) return;
  if (id && !dbOpenIds().includes(id)) { PREFS.dbOpen = dbOpenIds().concat([id]); await savePrefs(); }
  if (saveTimer) await saveNow(); 
  let bytes = null;
  try { const r = id ? await native('fileRead', { name: dbFile(id) }) : await native('loadDb', {}); if (r && r.b64) bytes = b64ToBytes(r.b64); } catch (e) { bytes = null; }
  if (id && !bytes) return toast('That database file is missing.');
  if (bytes && isEncrypted(bytes)) { const o = CRYPT ? await decryptWith(bytes, null, CRYPT.raw) : null; if (!o) return toast('Could not open it: it was locked with another passcode.'); bytes = o.plain; }
  let nd; try { nd = bytes ? new SQL.Database(bytes) : new SQL.Database(); } catch (e) { return toast('Could not open that database. It was not changed.'); }
  if (bytes && !isOurDb(nd)) { nd.close(); return toast('That file is not a KJT Finance database.'); }
  const old = db; db = nd; try { old.close(); } catch (e) {}
  DBCUR = id; UNDO = []; REDO = []; BASE = null; USERCH = false; undoBtn(); FOLDED = null; BALC = {}; clearHist(); clearCats();
  prepareDb(); loadFx(); processRecurring();
  Object.assign(state, { tab: 'overview', propertyId: null, accountId: null, assetId: null, loanId: null, invId: null, txAcct: '', txCat: '', txSearch: '', txLink: '', sel: null });
  NAVH.length = 0; navLast = null;
  await saveNow(true); closeSheet(); dbTabsRender(); render(); toast('Now in: ' + dbName(id));
}
function dbForm(id) {
  const isNew = id === undefined, d = isNew ? {} : { name: dbName(id) };
  openSheet(`<h2>${isNew ? 'New database' : 'Database'}</h2>
    ${field('name', 'Name', d.name || '', 'autocomplete="off" placeholder="e.g. Business, Mother’s affairs, Church"')}
    ${isNew ? `<label class="f"><span>Start with</span><select name="from"><option value="empty">An empty database</option><option value="copy">A copy of “${esc(dbName(DBCUR))}”</option></select></label>
      <p class="hint">Only “${esc(dbName(null))}” syncs between your devices. Each database has its own accounts, prices and settings; the passcode is the same.</p>` : ''}
    <div class="btns"><button class="btn" data-f="save">${isNew ? 'Create and open' : 'Save'}</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${!isNew && id ? `<div class="btns"><button class="btn danger" data-f="del">Delete this database</button></div>` : ''}`, box => {
    box.onclick = async e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      if (f === 'del') { if (!await ask(`Delete “${dbName(id)}” and everything in it? Export it first if you may want it back.`, 'Delete it')) return;
        if (DBCUR === id) await switchDb(null); await native('fileDelete', { name: dbFile(id) }); PREFS.dbs = dbList().filter(x => x.id !== id); await savePrefs(); closeSheet(); dbTabsRender(); render(); return; }
      const nm = (formData(box).name || '').trim().slice(0, 40); if (!nm) return bad('Give it a name.');
      if (!isNew) { if (id) { const x = dbList().find(y => y.id === id); if (x) x.name = nm; } else PREFS.mainName = nm; await savePrefs(); closeSheet(); dbTabsRender(); render(); return; }
      if (saveTimer) await saveNow();
      const nid = Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), from = formData(box).from;
      let plain;
      if (from === 'copy') plain = db.export();
      else { const H = home(), nd = new SQL.Database(), keep = db; db = nd; try { prepareDb(); setSetting('home_currency', H); plain = db.export(); } finally { db = keep; nd.close(); } BALC = {}; clearCats(); }
      const w = await native('fileWrite', { name: dbFile(nid), b64: bytesToB64(await fileBytes(plain)) }); if (w && w.error) return bad('Could not create it: ' + w.error);
      PREFS.dbs = dbList().concat([{ id: nid, name: nm }]); await savePrefs(); closeSheet(); await switchDb(nid); };
  });
}
/* 1.57: the real file each database lives in, so you always know what you are working with */
const dbPath = id => { const dir = (appInfo && appInfo.dataDir) || ''; const f = id ? 'kept/' + dbFile(id) : 'portfolio.sqlite'; return dir ? dir.replace(/\/$/, '') + '/' + f : f; };
function dbCardHtml() {
  const L = dbList();
  if (!appInfo) native('appInfo', {}).then(x => { if (x && x.dataDir) { appInfo = x; if (state.tab === 'more') render(); } }).catch(() => {});
  return `<h2 class="sect">Databases</h2><div class="card"><p style="margin-top:0">You are working in <b>${esc(dbName(DBCUR))}</b><br><span class="sub">File: <code class="fpath">${esc(dbPath(DBCUR))}</code>${CRYPT ? ' · locked with your passcode' : ''}</span></p>
    ${SYNC.on && !DBCUR ? `<p class="sub">Synced as <code class="fpath">${esc(SYNC_FILE)}</code> in the folder <b>${esc(SYNC.label || 'chosen')}</b> (an encrypted copy; your devices combine it with this file).</p>` : ''}
    <p class="sub">Keep separate records, each with its own accounts and settings: for a business, a parent's affairs, a church, or a “what if” copy. With more than one, tabs at the top switch between them.</p>
    <div class="list">${[{ id: null }].concat(L).map(d => `<div class="item"><span class="fn"><b>${d.id ? '' : '★ '}${esc(dbName(d.id))}</b> <span class="sub">${d.id ? '' : 'main · syncs between devices'}${(d.id || null) === DBCUR ? ' · open now' : ''}<br>${esc(d.id ? dbFile(d.id) : 'portfolio.sqlite')}</span></span>
      <span class="r">${(d.id || null) === DBCUR ? '' : `<button class="btn light small" data-db="${d.id || ''}">Open</button> `}<button class="btn light small" data-dbedit="${d.id || ''}">Rename${d.id ? ' / delete' : ''}</button></span></div>`).join('')}</div>
    <div class="btns"><button class="btn" data-dbnew="1">+ New database</button></div></div>`;
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-db],[data-dbnew],[data-dbedit],[data-dbclose]'); if (!t || !APP_READY) return;
  e.preventDefault(); e.stopPropagation();
  if (t.dataset.dbclose) dbTabClose(t.dataset.dbclose); else if (t.dataset.dbnew) dbForm(); else if (t.dataset.dbedit != null) dbForm(t.dataset.dbedit || null); else switchDb(t.dataset.db || null);
}, true);
let updating = false;
async function updatePrices(quiet) {
  if (updating) return; updating = true;
  const btn = document.getElementById('refresh'); btn.classList.add('spin');
  const now = new Date().toISOString(); const got = [];
  try {
    fawazCache = null;
    const fxRes = await Promise.all(FX_SOURCES.map(fetchFxSource));
    const mRes = [];
    for (const s of METAL_SOURCES) mRes.push(await fetchMetalSource(s.id));
    const rows = [];
    FX_SOURCES.forEach((s, i) => { const r = fxRes[i]; if (!r) return; got.push(s.name); for (const [c, v] of Object.entries(r)) if (v > 0) rows.push([s.id, 'fx', c, v, now]); });
    METAL_SOURCES.forEach((s, i) => { const r = mRes[i]; if (!r || !Object.keys(r).length) return; got.push(s.name + ' (metals)'); for (const [c, v] of Object.entries(r)) rows.push([s.id, 'metal', c, v, now]); });
    if (rows.length) {
      bulk('INSERT OR REPLACE INTO source_quotes(source,kind,code,value,updated) VALUES(?,?,?,?,?)', rows);
      applyQuotes(now); setSetting('prices_updated', now); save('auto');
    }
    const ns = await updateStocks(now);   /* 1.38: investments */
    const nf = FX_SOURCES.length + METAL_SOURCES.length;
    if (!quiet || !rows.length) toast(rows.length ? `Prices updated from ${got.length} of ${nf} sources${ns ? ` · ${ns} investment${ns > 1 ? 's' : ''}` : ''}` : 'No connection: prices not updated');
  } finally { updating = false; btn.classList.remove('spin'); clearHist(); render(); }
  if (!getSetting('history_loaded') && getSetting('auto_prices', '1') === '1') loadHistory(true);
  else if (getSetting('auto_prices', '1') === '1') { const dl = getSetting('daily_loaded');
    if (!dl || Date.now() - new Date(dl) > 2 * 864e5) loadDaily(dl ? '1mo' : '5y').then(n => { if (n) { save('auto'); clearHist(); render(); } }); }
}
/* the numbers of each source next to each other */
function spreadOf(byS) { const v = Object.values(byS).filter(x => x > 0); if (v.length < 2) return null; return (Math.max(...v) - Math.min(...v)) / median(v); }
function metalSourcesHtml() {
  const mt = quotes('metal'), M = mcur();
  if (!Object.keys(mt).length) return '<p class="sub">No sources yet: press ↻ when you are online.</p>';
  return `<div class="srcgrid" style="--n:${METAL_SOURCES.length}"><span></span>${METAL_SOURCES.map(s => `<span class="sh">${esc(s.name.replace(' (futures)', ''))}</span>`).join('')}` +
    METALS.map(m => { const byS = mt[m.sym] || {}, sp = spreadOf(byS);
      return `<span class="sm">${m.name}${sp != null ? `<small>${(sp * 100).toFixed(1)}% apart</small>` : ''}</span>` + METAL_SOURCES.map(s => `<span class="sv">${byS[s.id] ? money(conv(byS[s.id], 'USD', M) * pfactor(), M, { dec: pfactor() < 0.2 ? 2 : 0 }) : '—'}</span>`).join(''); }).join('') + `</div>`;
}

/* ---------------- price history ----------------
   Past prices: monthly prices back to the 1960s from DataHub (public-domain datasets, no key),
   exchange rates back to 1999 from Frankfurter (European Central Bank data). From then on the app
   adds each day's prices itself when it updates. Everything is kept in the database. */
const HIST_SRC = {
  XAU: 'https://datahub.io/core/gold-prices/_r/-/data/monthly.csv',
  XAG: 'https://datahub.io/energy-and-commodities/precious-metals-prices/_r/-/data/silver.csv',
  XPT: 'https://datahub.io/energy-and-commodities/precious-metals-prices/_r/-/data/platinum.csv',
  XPD: 'https://datahub.io/energy-and-commodities/precious-metals-prices/_r/-/data/palladium.csv',
};
const YAHOO = { XAU: 'GC=F', XAG: 'SI=F', XPT: 'PL=F', XPD: 'PA=F' };
async function loadDaily(range) {   /* daily closing prices (futures, USD per troy ounce) from Yahoo Finance; no account needed */
  let n = 0;
  for (const m of METALS) { if (!YAHOO[m.sym]) continue;
    const r = await native('httpGet', { url: `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(YAHOO[m.sym])}?range=${range}&interval=1d`, ua: 'Mozilla/5.0' });
    try {
      const res = JSON.parse(r.body || '').chart.result[0], ts = res.timestamp || [], cl = res.indicators.quote[0].close || [];
      const rows = []; for (let i = 0; i < ts.length; i++) if (cl[i] > 0) rows.push([m.sym, new Date(ts[i] * 1000).toISOString().slice(0, 10), cl[i], 'Yahoo Finance (daily)']);
      if (rows.length) { bulk('INSERT OR REPLACE INTO price_history(symbol,date,price,source) VALUES(?,?,?,?)', rows); n += rows.length; }
    } catch (e) { /* this metal not now */ }
  }
  if (n) setSetting('daily_loaded', new Date().toISOString());
  return n;
}
let loadingHist = false;
async function loadHistory(quiet) {
  if (loadingHist) return; loadingHist = true;
  const done = [], fail = [];
  try {
    for (const m of METALS) { if (!HIST_SRC[m.sym]) continue;
      const r = await native('httpGet', { url: HIST_SRC[m.sym] });
      const rows = [];
      if (r.status === 200 && r.body) {
        for (const line of r.body.split(/\r?\n/)) {
          const c = line.split(','); if (c.length < 2) continue;
          let d = c[0].trim().replace(/"/g, ''); const v = Number(String(c[1]).replace(/"/g, ''));
          if (/^\d{4}-\d{2}$/.test(d)) d += '-15'; else if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
          if (v > 0) rows.push([m.sym, d, v, 'DataHub (monthly)']);
        }
      }
      if (rows.length) bulk('INSERT OR IGNORE INTO price_history(symbol,date,price,source) VALUES(?,?,?,?)', rows);
      (rows.length ? done : fail).push(m.name);
    }
    if (await loadDaily('5y')) done.push('daily prices');
    const curs = new Set(['USD', 'CAD', home(), mcur()]);
    q('SELECT DISTINCT currency FROM metal_holdings UNION SELECT DISTINCT currency FROM properties').forEach(r => r.currency && curs.add(r.currency));
    curs.delete('EUR');
    const fr = await native('httpGet', { url: 'https://api.frankfurter.dev/v1/1999-01-04..?symbols=' + Array.from(curs).join(',') });
    try {
      const d = JSON.parse(fr.body || '');
      const rows = []; let lastWeek = '';
      for (const date of Object.keys(d.rates || {}).sort()) {   /* one rate a week is plenty for history */
        const wk = Math.floor(new Date(date + 'T00:00:00Z') / (7 * 864e5)); if (String(wk) === lastWeek) continue; lastWeek = String(wk);
        for (const [c, v] of Object.entries(d.rates[date])) if (v > 0) rows.push([c, date, v]);
      }
      if (rows.length) bulk('INSERT OR IGNORE INTO fx_history(currency,date,per_eur) VALUES(?,?,?)', rows);
      if (!Object.keys(d.rates || {}).length) fail.push('exchange rates');
    } catch (e) { fail.push('exchange rates'); }
    if (done.length) { setSetting('history_loaded', new Date().toISOString()); save('auto'); }
    if (!quiet || fail.length) toast(done.length ? (fail.length ? 'Price history loaded, except ' + fail.join(', ') : 'Price history loaded') : 'No connection: price history not loaded');
  } finally { loadingHist = false; clearHist(); render(); }
}
let HIST = {}, FXH = {};
function clearHist() { HIST = {}; FXH = {}; }
function series(sym) {
  if (!HIST[sym]) HIST[sym] = q('SELECT date, price FROM price_history WHERE symbol=? ORDER BY date', [sym]).map(r => [r.date, r.price]);
  return HIST[sym];
}
function fxSeries(cur) {
  if (!FXH[cur]) FXH[cur] = q('SELECT date, per_eur FROM fx_history WHERE currency=? ORDER BY date', [cur]).map(r => [r.date, r.per_eur]);
  return FXH[cur];
}
function lastOnOrBefore(arr, date) {     /* [date, value] of the last entry on or before date */
  let lo = 0, hi = arr.length - 1, ans = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (arr[mid][0] <= date) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return ans < 0 ? null : arr[ans][1];
}
function fxOn(cur, date) {
  if (cur === 'EUR') return 1;
  const a = fxSeries(cur);
  if (!a.length) return FX[cur] || null;
  let lo = 0, hi = a.length - 1, i = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m][0] <= date) { i = m; lo = m + 1; } else hi = m - 1; }
  /* 1.24: the stored rate must be from within 10 days of that date; otherwise (gaps, a currency added lately) today's rate */
  if (i >= 0 && dnum(date) - dnum(a[i][0]) <= 10) return a[i][1];
  if (FX[cur] && (i < 0 ? dnum(a[0][0]) - dnum(date) > 10 : true) && dnum(today()) - dnum(date) <= 400) return FX[cur];
  return i >= 0 ? a[i][1] : a[0][1];
}
function convOn(amount, from, to, date) {
  if (amount == null || from === to) return amount;
  const a = fxOn(from, date), b = fxOn(to, date); return a && b ? amount / a * b : null;
}
function priceOn(sym, date, cur) {   /* USD price of a troy ounce on a date, in cur */
  const p = lastOnOrBefore(series(sym), date); return p == null ? null : convOn(p, 'USD', cur || 'USD', date);
}

/* ---------------- screens ---------------- */
const state = { tab: 'overview', propertyId: null };
let PFROM = {};   /* 1.18: per account, the first day a bank file covered (cleared at each render) */
const view = () => document.getElementById('view');
function setTitle(t, back) {
  document.getElementById('title').textContent = t;
  document.getElementById('back').hidden = !back;
}
/* Menus: Overview · Assets (Accounts, Property, Metals, Loans, Other assets) · Cash flow · Prices (metal prices, currencies) */
/* small coloured pictures for the sub-menus */
const SUBICON = {
  giving: () => `<svg class="sico" viewBox="0 0 24 24"><rect class="f" x="4" y="10" width="16" height="10" rx="1.5"/><path d="M3 7h18v3H3zM12 7v13M12 7c-1.5-3-5-3.5-5-1.2C7 7 12 7 12 7zM12 7c1.5-3 5-3.5 5-1.2C17 7 12 7 12 7z"/></svg>`,
  metals: () => metalIcon('XAU', 'bar', 22),
  property: () => `<svg class="sico" viewBox="0 0 24 24"><path class="f" d="M5 10.5 12 5l7 5.5V20H5z"/><path d="M3 11.5 12 4l9 7.5M5 10v10h14V10M10 20v-5.5h4V20"/></svg>`,
  accounts: () => `<svg class="sico" viewBox="0 0 24 24"><rect class="f" x="3" y="7.5" width="18" height="12.5" rx="2.5"/><path d="M5.5 7.5 15.5 4l1.2 3.5M21 12h-4.5a1.75 1.75 0 0 0 0 3.5H21"/></svg>`,
  loans: () => `<svg class="sico" viewBox="0 0 24 24"><circle class="f" cx="15.5" cy="6.5" r="3"/><path d="M2.5 16l3.5-.5 4 2.5h4a1.5 1.5 0 0 0 0-3h-3M6 15.5l4.2-3.2a2 2 0 0 1 2.3-.1l2.5 1.8 4.5-1.6"/><circle cx="15.5" cy="6.5" r="3"/></svg>`,
  invest: () => `<svg class="sico" viewBox="0 0 24 24"><path class="f" d="M4 20V14l4-3 4 3 7-7v13z" stroke="none"/><path d="M3.5 20.5h17M4 15l4-4 4 3 7.5-7.5M15 6.5h4.5V11"/></svg>`,
  assets: () => `<svg class="sico" viewBox="0 0 24 24"><path class="f" d="M3 16v-3l2-5h14l2 5v3z"/><path d="M3 16v-3l2-5h14l2 5v3zM5 13h14"/><circle cx="7.5" cy="17" r="1.8"/><circle cx="16.5" cy="17" r="1.8"/></svg>`,
  tx: () => `<svg class="sico" viewBox="0 0 24 24"><rect class="f" x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>`,
  reports: () => `<svg class="sico" viewBox="0 0 24 24"><path class="f" d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M12 3a9 9 0 1 0 9 9h-9zM15 3.5A8 8 0 0 1 20.5 9H15z"/></svg>`,
  recurring: () => `<svg class="sico" viewBox="0 0 24 24"><circle class="f" cx="12" cy="12" r="8.5" stroke="none"/><path d="M19.5 9A8 8 0 0 0 5 7.5M4.5 15A8 8 0 0 0 19 16.5M5 3.5v4h4M19 20.5v-4h-4"/></svg>`,
  payees: () => `<svg class="sico" viewBox="0 0 24 24"><circle class="f" cx="12" cy="8" r="4"/><circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>`,
  categories: () => `<svg class="sico" viewBox="0 0 24 24"><path class="f" d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8-9 9z"/><path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8-9 9z"/><circle cx="8" cy="8" r="1.5"/></svg>`,
};
const subBtn = (k, l, on, attr) => `<button class="${on ? 'on' : ''}" ${attr}="${k}">${SUBICON[k] ? SUBICON[k]() : ''}<span>${l}</span></button>`;
const ASECS = [['accounts', 'Accounts'], ['property', 'Property'], ['metals', 'Metals'], ['invest', 'Investments'], ['loans', 'Loans'], ['assets', 'Other']];
const isAsset = t => ASECS.some(a => a[0] === t);
function render() {
  navBefore(); PFROM = {}; BALC = {};
  if (isAsset(state.tab)) state.lastAsec = state.tab;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === state.tab || (b.dataset.tab === 'assetsgroup' && (isAsset(state.tab) || state.tab === 'play'))));
  document.getElementById('settings').classList.toggle('on', state.tab === 'more');
  if (state.tab === 'overview') renderOverview();
  else if (state.tab === 'markets') renderMarkets();
  else if (state.tab === 'metals') renderMetals();
  else if (state.tab === 'property') state.propertyId ? renderProperty(state.propertyId) : renderProperties();
  else if (state.tab === 'accounts') state.accountId ? renderAccount(state.accountId) : renderAccounts();
  else if (state.tab === 'assets') state.assetId ? renderAsset(state.assetId) : renderAssets();
  else if (state.tab === 'loans') state.loanId ? renderLoan(state.loanId) : renderLoans();
  else if (state.tab === 'invest') state.invId ? renderInvestment(state.invId) : renderInvestments();
  else if (state.tab === 'currency') renderMarkets();
  else if (state.tab === 'money') renderMoney();
  else if (state.tab === 'recon') renderRecon(state.reconId);
  else if (state.tab === 'stewardship') renderStewardship();
  else if (state.tab === 'play') renderPlay();
  else if (state.tab === 'sources') renderSources();
  else if (state.tab === 'tidy') renderTidy();
  else if (state.tab === 'check') renderCheck();
  else renderMore();
  const inDetail = state.propertyId && state.tab === 'property' || state.accountId && state.tab === 'accounts' || state.assetId && state.tab === 'assets' || state.loanId && state.tab === 'loans' || state.invId && state.tab === 'invest';
  if (isAsset(state.tab) && !inDetail) {
    setTitle('Assets');
    view().insertAdjacentHTML('afterbegin', `<div class="subnav">${ASECS.map(([k, l]) => subBtn(k, l, k === state.tab, 'data-asec')).join('')}</div>`);
  }
  { const pv = pageVerse(); if (pv) view().insertAdjacentHTML('beforeend', pv); }   /* 1.31 */
  document.body.classList.toggle('playmode', state.tab === 'play'); if (state.tab === 'play') musicStart(); else musicStop();   /* 1.45: the practice world looks different */
  view().dataset.page = state.tab; searchSelects(view());   /* 1.22: each section of Assets has its own colour */
  enhanceView();
  settingsNav();
  document.body.classList.toggle('negred', getSetting('neg_red', '1') === '1');
  markAmounts();
  navAfter();
}
/* "hide amounts" (the eye): find every amount on the page, inside any sentence, and wrap it so it can be blurred.
   Market prices (Prices page) and Settings are left alone: they are not your money. */
const AMT_RE = /[-+\u2212]?\s?(?:[A-Z]{1,3})?[$\u20ac\u00a3\u00a5\u20b9]\s?\d[\d,.\u00a0\u202f]*\d|[-+\u2212]?\s?(?:[A-Z]{1,3})?[$\u20ac\u00a3\u00a5\u20b9]\s?\d|\d[\d,.\u00a0\u202f]*\s?[\u20ac\u00a3]|[-+\u2212]?\d[\d,]*(?:\.\d+)?\s?%|[-+\u2212]?\d{1,3}(?:,\d{3})+(?:\.\d+)?|\b\d+\.\d{2}\b/g;
function markAmounts(root) {
  if (['markets', 'currency', 'more'].includes(state.tab)) return;
  root = root || view(); if (!root) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
  while (w.nextNode()) { const n = w.currentNode, el = n.parentElement;
    if (!el || el.closest('.amt, input, textarea, select, option, script, style, .nomask')) continue;
    AMT_RE.lastIndex = 0; if (AMT_RE.test(n.textContent)) nodes.push(n); }
  for (const n of nodes) {
    const el = n.parentElement;
    if (el.closest('svg')) { el.classList.add('amt'); continue; }
    const t = n.textContent, f = document.createDocumentFragment(); let i = 0; AMT_RE.lastIndex = 0; let m;
    while ((m = AMT_RE.exec(t))) { if (m.index > i) f.append(t.slice(i, m.index));
      const sp = document.createElement('span'); sp.className = /^\s*[-\u2212]/.test(m[0]) ? 'amt neg' : 'amt'; sp.textContent = m[0]; f.append(sp); i = m.index + m[0].length; }
    if (i < t.length) f.append(t.slice(i));
    n.replaceWith(f);
  }
}
/* metal prices in the unit you like: troy ounce (the market's), gram, kilogram, tola, tael */
const PUNITS = { ozt: ['troy ounce', 'oz t', 31.1034768], g: ['gram', 'g', 1], kg: ['kilogram', 'kg', 1000], tola: ['tola', 'tola', 11.6638038], tael: ['tael', 'tael', 37.429], oz: ['ounce (avoirdupois)', 'oz', 28.349523125] };
const punit = () => PUNITS[getSetting('price_unit', 'ozt')] ? getSetting('price_unit', 'ozt') : 'ozt';
const pfactor = () => PUNITS[punit()][2] / 31.1034768;   /* troy-ounce price x this = price per unit */
const pname = () => PUNITS[punit()][0];
/* 1.57: flip the currency metals are shown in, right on the Prices page (USD, CAD, your home currency, your favourites) */
function mcurSegs() { const M = mcur(), list = [...new Set(['USD', 'CAD', home(), M].concat(favs()))].slice(0, 6);
  return `<div class="segs units mcurs" aria-label="Currency for metals">${list.map(c => `<button class="seg${M === c ? ' on' : ''}" data-mcur="${c}">${c}</button>`).join('')}</div>`; }
function unitSegs() { return `<div class="segs units">${Object.entries(PUNITS).map(([k, [, s]]) => `<button class="seg${punit() === k ? ' on' : ''}" data-punit="${k}">${s}</button>`).join('')}</div>`; }
function priceStrip() {
  const H = mcur();
  const f = pfactor(), u = PUNITS[punit()][1], y = dstr(dnum(today()) - 1);
  const cells = METALS.map(m => { const p = spotIn(m.sym, H), p0 = priceOn(m.sym, y, H), ch = p != null && p0 ? p / p0 - 1 : null;
    return `<div class="price">${metalIcon(m.sym, 'bar', 22)}<div class="m">${m.name} / ${u}</div><div class="p">${p == null ? '—' : money(p * f, H, f < 0.2 ? { dec: 2 } : undefined)}</div>${ch != null && Math.abs(ch) > 0.00005 ? `<div class="pc ${signCls(ch)}">${ch > 0 ? '▲' : '▼'} ${Math.abs(ch * 100).toFixed(2)}%</div>` : ''}</div>`; }).join('');
  return `<div class="prices">${cells}</div><div class="sub" style="margin-top:8px">Prices updated ${when(getSetting('prices_updated'))}</div>`;
}
function missingWarn() {
  if (Object.keys(FX).length > 1) return '';
  const H = home(), other = q('SELECT COUNT(*) n FROM metal_holdings')[0].n + ['properties', 'accounts', 'other_assets'].reduce((n, tb) => n + q(`SELECT COUNT(*) n FROM ${tb} WHERE currency IS NOT NULL AND currency <> ?`, [H])[0].n, 0);
  if (!other) return '';
  return `<div class="warn">No exchange rates yet. Press <b>↻</b> (top right) when you are online, or enter rates under Settings (⚙) › Prices.</div>`;
}
function renderOverview() {
  setTitle('KJT Finance');
  const t = totals(), H = home();
  const nAll = ['metal_holdings', 'properties', 'accounts', 'other_assets', 'loans'].reduce((n, tb) => n + q(`SELECT COUNT(*) n FROM ${tb}`)[0].n, 0);
  let h = missingWarn() + checkCard() + dailyCard() + `<h2 class="sect" data-ftot="${esc(whole(t.total, H))}">Summary</h2>` + summaryHtml(t) + playDoor(true);
  if (!nAll) {
    h += `<div class="card"><h2>Welcome</h2><p class="sub">Add what you own. Everything stays on this device, in one file you can export at any time.</p>
      <div class="btns"><button class="btn" data-act="add-metal">Add precious metal</button><button class="btn" data-act="add-property">Add property</button><button class="btn" data-act="add-account">Add bank account</button><button class="btn" data-act="add-asset">Add other asset</button></div>
      <div class="btns"><button class="btn light" data-act="mmex-import">Bring my data from MMEX</button><button class="btn light" data-act="merge-file">From my other device (file)</button></div>${moodVerse('start')}</div>`;
  }
  const M = mcur(), mGain = t.metalsPaidM - t.metalsCostM;
  h += remindersCard();
  if (q('SELECT COUNT(*) n FROM transactions')[0].n) h += monthCard();
  const cards = {};
  cards.metals = `<div class="card tap ocard${cardFolded('metals') ? ' folded' : ''}" data-go="metals"><div class="phead"><span class="pbadge">${metalIcon('XAU', 'bar', 28)}</span><h2 style="margin:0">Precious metals${M !== H ? ' (' + M + ')' : ''}</h2>${foldBits('metals', whole(t.metals, H))}</div>
    <div class="row strong"><span class="k">Value</span><span class="v">${whole(t.metalsM, M)}</span></div>
    <div class="row"><span class="k">Paid (fees included)</span><span class="v">${whole(t.metalsCostM, M)}</span></div>
    <div class="row"><span class="k">Gain</span><span class="v ${signCls(mGain)}">${whole(mGain, M)} ${t.metalsCostM ? '(' + pct(mGain / t.metalsCostM) + ')' : ''}</span></div>
    ${M !== H ? `<div class="row"><span class="k">Value in ${H}</span><span class="v">${whole(t.metals, H)}</span></div>` : ''}</div>`;
  const reGain = t.re - t.reInvested + t.reIncome;
  cards.property = `<div class="card tap ocard${cardFolded('property') ? ' folded' : ''}" data-go="property"><div class="phead"><span class="pbadge">${propIcon('house')}</span><h2 style="margin:0">Real estate</h2>${foldBits('property', whole(t.re, H))}</div>
    <div class="row strong"><span class="k">Value (your estimate)</span><span class="v">${whole(t.re, H)}</span></div>
    <div class="row"><span class="k">Invested</span><span class="v">${whole(t.reInvested, H)}</span></div>
    ${t.reLastYear ? `<div class="row"><span class="k">Net income ${t.reLastYear}</span><span class="v ${signCls(t.reLastNet)}">${whole(t.reLastNet, H)}</span></div>` : ''}
    <div class="row"><span class="k">Total gain (value + income)</span><span class="v ${signCls(reGain)}">${whole(reGain, H)} ${t.reInvested ? '(' + pct(reGain / t.reInvested) + ')' : ''}</span></div></div>`;
  cards.accounts = `<div class="card tap ocard${cardFolded('accounts') ? ' folded' : ''}" data-go="accounts"><div class="phead"><span class="pbadge"><svg class="picon" viewBox="0 0 24 24" width="26" height="26"><path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l13-3v3M16 13.5h2"/></svg></span><h2 style="margin:0">Cash & bank accounts</h2>${foldBits('accounts', whole(t.cash, H))}</div>
    <div class="row strong"><span class="k">Balance${t.debt > 0.005 ? ' (less what you owe)' : ''}</span><span class="v ${t.cash < 0 ? 'down' : ''}">${whole(t.cash, H)}</span></div>
    ${t.debt > 0.005 ? `<div class="row"><span class="k">Owed (cards, overdrafts, credit lines)</span><span class="v down">${whole(t.debt, H)}</span></div>` : ''}</div>`;
  cards.assets = `<div class="card tap ocard${cardFolded('assets') ? ' folded' : ''}" data-go="assets"><div class="phead"><span class="pbadge">${assetIcon('car')}</span><h2 style="margin:0">Other assets</h2>${foldBits('assets', whole(t.other, H))}</div>
    <div class="row strong"><span class="k">Value (your estimate)</span><span class="v">${whole(t.other, H)}</span></div>
    ${t.otherCost ? `<div class="row"><span class="k">Paid</span><span class="v">${whole(t.otherCost, H)}</span></div>` : ''}</div>`;
  if (q('SELECT COUNT(*) n FROM loans')[0].n) cards.loans = `<div class="card tap ocard${cardFolded('loans') ? ' folded' : ''}" data-go="loans"><div class="phead"><span class="pbadge">${loanIcon()}</span><h2 style="margin:0">Loans you made</h2>${foldBits('loans', whole(t.loans, H))}</div>
    <div class="row strong"><span class="k">Owed to you</span><span class="v">${whole(t.loans, H)}</span></div></div>`;
  /* in the same order as the Assets menu */
  h += `<h2 class="sect" data-ftot="${esc(money(t.total + t.debt, H))}">What you own</h2>` + ['accounts', 'property', 'metals', 'loans', 'assets'].map(k => cards[k] || '').join('');
  h += oweHtml(t);
  const ie12 = ieRange(ieModel(), 'L12');
  h += `<h2 class="sect" data-ftot="${esc((ie12.net >= 0 ? '+' : '') + whole(ie12.net, H))} net, 12 months">Income & expenses</h2>` + ieCard();
  h += `<h2 class="sect">Current prices <span class="sub">${mcur()} per ${pname()}</span></h2><div class="card tap" data-go="markets">${priceStrip()}</div>`;
  if (nAll) h += `<button class="btn wide light" data-act="print-menu">Print or save as PDF: one-page summary or full report</button>`;
  view().innerHTML = h; bindChart();
}
/* 1.51: what you owe, next to what you own: every account below zero (cards, overdrafts, lines of credit) */
function oweHtml(t) {
  const H = home(), rows = [];
  for (const a of q('SELECT * FROM accounts WHERE no_total IS NULL OR no_total=0 ORDER BY abc(name)')) { const b = acctBalance(a.id); if (!b) continue; const mine = b.balance * shareOf(a); if (mine > -0.005) continue;
    const c = a.currency || H, hv = conv(-mine, c, H), bi = borrowInfo(a, b), lim = a.type === 'credit' ? a.credit_limit : bi && bi.lim;
    const mo = a.interest_rate ? -mine * a.interest_rate / 100 / 12 : null;
    rows.push({ a, c, owed: -mine, hv, lim, mo }); }
  const own = t.total + t.debt, owe = t.debt, net = t.total, pOwn = own > 0 ? Math.min(100, owe / own * 100) : 0;
  let h = `<h2 class="sect" data-ftot="${esc(owe > 0.005 ? '−' + money(owe, H) : money(0, H))}">What you owe</h2><div class="card owec">
    <div class="ie3"><div class="stat"><div class="k">You own</div><div class="v">${money(own, H)}</div></div><div class="stat"><div class="k">You owe</div><div class="v ${owe > 0.005 ? 'down' : ''}">${owe > 0.005 ? '−' : ''}${money(owe, H)}</div></div><div class="stat"><div class="k">Net worth</div><div class="v ${signCls(net)}">${money(net, H)}</div></div></div>
    <div class="owebar" title="What you owe, against what you own"><i style="width:${pOwn.toFixed(1)}%"></i></div><p class="sub" style="margin:4px 0 8px">${own > 0 ? `You owe ${pOwn < 0.1 && owe > 0 ? 'less than 0.1' : pOwn.toFixed(1)}% of what you own.` : ''}</p>`;
  h += rows.length ? `<div class="txns" style="margin-top:0">${rows.sort((x, y) => (y.hv || 0) - (x.hv || 0)).map(r => `<div class="txn" data-go="accounts"><div class="txn-top"><span class="txn-date">${esc(ACCT_TYPES[r.a.type] || '')}</span><span class="txn-desc">${esc(r.a.name)}</span></div>
      <div class="txn-body"><div class="sub">${r.lim ? 'limit ' + money(r.lim, r.c) + ' · ' + money(r.lim - r.owed, r.c) + ' left' : ''}${r.mo ? (r.lim ? ' · ' : '') + 'about ' + money(r.mo, r.c) + ' interest a month' : ''}</div><div class="r"><div class="strongv down">−${money(r.owed, r.c)}</div>${r.c !== H && r.hv != null ? `<div class="sub">${money(r.hv, H)}</div>` : ''}</div></div></div>`).join('')}</div>`
    : '<p class="up" style="margin:0">✓ You owe nothing: no card, overdraft or line of credit below zero.</p>';
  return h + '</div>';
}
/* ---------------- 1.3: metal pictures, other assets, overview pages ---------------- */
const METAL_COL = { XAU: ['#f7dc85', '#c9971f', '#7a5a06'], XAG: ['#f3f5f7', '#a9b2ba', '#59626b'], XPT: ['#e6edf3', '#93a6b8', '#4a5b6c'], XPD: ['#f1ebe3', '#b6a998', '#675d50'], XRH: ['#eef1f4', '#b4bcc6', '#56606c'], XIR: ['#ecefef', '#a3abae', '#4d5559'], XRU: ['#eceae6', '#a8a39a', '#55514a'] };
const FORMS = { coin: 'Coin', bar: 'Bar', round: 'Round', jewelry: 'Jewellery', other: 'Other' };
let iconSeq = 0;
function metalIcon(sym, form, size) {
  const [a, b, c] = METAL_COL[sym] || METAL_COL.XAU, id = 'mg' + (iconSeq++), s = size || 26;
  const g = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>`;
  const f = `url(#${id})`;
  const shapes = {
    coin: `<circle cx="12" cy="12" r="10" fill="${f}" stroke="${c}" stroke-width="1.2"/><circle cx="12" cy="12" r="7" fill="none" stroke="${c}" stroke-width="1" opacity=".7"/><path d="M9.5 12h5M12 9.5v5" stroke="${c}" stroke-width="1.1" stroke-linecap="round" opacity=".6"/>`,
    bar: `<path d="M2.5 18 6 8h12l3.5 10z" fill="${f}" stroke="${c}" stroke-width="1.2" stroke-linejoin="round"/><path d="M6 8l1.8 3.5h8.4L18 8" fill="none" stroke="${c}" stroke-width="1" opacity=".7"/>`,
    round: `<circle cx="12" cy="12" r="10" fill="${f}" stroke="${c}" stroke-width="1.2"/><path d="M7.5 9.5a5.5 5.5 0 0 1 9 0" fill="none" stroke="${a}" stroke-width="1.6" stroke-linecap="round"/>`,
    jewelry: `<ellipse cx="12" cy="14" rx="8" ry="6.5" fill="none" stroke="${f}" stroke-width="3.4"/><ellipse cx="12" cy="14" rx="8" ry="6.5" fill="none" stroke="${c}" stroke-width=".8" opacity=".6"/><path d="M12 3.5l2.2 2.6-2.2 2.4-2.2-2.4z" fill="${a}" stroke="${c}" stroke-width="1"/>`,
    other: `<path d="M5 15c-1.5-3 .5-7 4-8 2-.6 3 .4 5 0 3-.6 6 1.8 5.5 5.5-.4 3.2-3 5.5-7 5.5-3.5 0-6.3-.6-7.5-3z" fill="${f}" stroke="${c}" stroke-width="1.2"/>`,
  };
  return `<svg class="micon" viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true">${g}${shapes[form] || shapes.coin}</svg>`;
}

const ASSET_TYPES = {
  car: ['Car / truck', '<path d="M3 16v-3l2-5h14l2 5v3z"/><path d="M5 13h14"/><circle cx="7.5" cy="17" r="1.8"/><circle cx="16.5" cy="17" r="1.8"/>'],
  motorcycle: ['Motorcycle', '<circle cx="5.5" cy="16" r="3.2"/><circle cx="18.5" cy="16" r="3.2"/><path d="M5.5 16l4-6h5l4 6M9.5 10l-1-3H6M14.5 10l1.5-3h2.5"/>'],
  boat: ['Boat', '<path d="M3 15h18l-3 5H6z"/><path d="M12 3v12M12 4l6 9h-6"/>'],
  rv: ['RV / trailer', '<rect x="2" y="6" width="16" height="10" rx="1.5"/><path d="M18 9h2.5l1.5 3v4h-4M5 9h4v3H5z"/><circle cx="6" cy="17" r="1.8"/><circle cx="17" cy="17" r="1.8"/>'],
  jewelry: ['Jewellery & watches', '<circle cx="12" cy="14" r="6"/><path d="M9 5h6l-3 3zM10 8l2 0"/>'],
  art: ['Art', '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 16l5-5 4 4 3-3 6 6"/><circle cx="15.5" cy="8.5" r="1.5"/>'],
  collectible: ['Collectibles', '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.3l6-.7z"/>'],
  equipment: ['Equipment / tools', '<path d="M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z"/>'],
  other: ['Other', '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 12h6M12 9v6"/>'],
};
const assetIcon = (t, size) => `<svg class="picon" viewBox="0 0 24 24" width="${size || 26}" height="${size || 26}" aria-hidden="true">${(ASSET_TYPES[t] || ASSET_TYPES.other)[1]}</svg>`;
function assetValue(id) {   /* its latest value; 1.22: with none entered yet, what you paid for it (everywhere the same) */
  const r = q('SELECT * FROM asset_values WHERE asset_id=? ORDER BY date DESC, id DESC LIMIT 1', [id]);
  const a = q('SELECT purchase_price, purchase_date, growth_pct FROM other_assets WHERE id=?', [id])[0];
  const base = r[0] || (a && a.purchase_price != null ? { value: a.purchase_price, date: a.purchase_date, note: 'price paid', paid: true } : null);
  if (base && a && a.growth_pct && base.date && base.date < today())   /* 1.34: grown by its yearly % since that value */
    return { value: grown(base.value, base.date, today(), a.growth_pct), date: today(), note: `${a.growth_pct > 0 ? '+' : ''}${+a.growth_pct}% a year from ${fmtDate(base.date)}`, grownFrom: base };
  return base;
}

function renderAssets() {
  setTitle('Other assets');
  const H = home(), as = q('SELECT * FROM other_assets ORDER BY type, abc(name)');
  let total = 0, paid = 0, body = '';
  for (const a of as) {
    const v = assetValue(a.id), c = a.currency || H, k = shareOf(a);
    const val = v ? v.value * k : null, cost = a.purchase_price != null ? a.purchase_price * k : null;
    const hv = conv(val, c, H); if (hv != null) { total += hv; paid += conv(cost, c, H) || 0; }
    const ch = val != null && cost ? val / cost - 1 : null;
    body += `<div class="txn${a.color ? ' icol' : ''}" data-asset="${a.id}"${a.color ? ` style="--ic:${a.color}"` : ''}><div class="txn-top"><span class="ticon">${assetIcon(a.type, 22)}</span><span class="txn-date">${a.purchase_date ? 'bought ' + fmtDate(a.purchase_date, true) : (ASSET_TYPES[a.type] || ASSET_TYPES.other)[0]}</span><span class="txn-desc">${esc(a.name)}</span></div>
      <div class="txn-body"><div class="sub">${(ASSET_TYPES[a.type] || ASSET_TYPES.other)[0]}${cost != null ? ' · paid ' + money(cost, c, { dec: 0 }) : ''}${shareOf(a) < 1 ? ' · your share ' + shareLbl(a) : ''}</div>
      <div class="r"><div class="strongv">${val == null ? '—' : homeVal(val, c)}</div><div class="sub ${signCls(ch)}">${pct(ch)}</div></div></div></div>`;
  }
  /* 1.30: summary, by kind */
  const byT = {}; for (const a of as) { const v = assetValue(a.id), c = a.currency || H, k = shareOf(a), hv = conv(v ? v.value * k : null, c, H); if (hv == null) continue; const t = byT[a.type || 'other'] = byT[a.type || 'other'] || { v: 0, c: 0, n: 0 }; t.v += hv; t.c += conv(a.purchase_price != null ? a.purchase_price * k : null, c, H) || 0; t.n++; }
  let h = as.length ? secSummary({ label: `Other assets (${H})`, big: whole(total, H), sub: [`${as.length} asset${as.length === 1 ? '' : 's'}`],
    stats: [['Paid', whole(paid, H)], ['Up or down', sgnW(total - paid, H), signCls(total - paid)], ['Change', paid ? pct(total / paid - 1) : '—', signCls(total - paid)]],
    rows: Object.entries(byT).sort((a, b) => b[1].v - a[1].v).map(([t, x]) => [`${(ASSET_TYPES[t] || ASSET_TYPES.other)[0]} <small class="sub">${x.n}</small>`, whole(x.v, H), '', x.c ? `paid ${whole(x.c, H)} · <span class="${signCls(x.v - x.c)}">${pct(x.v / x.c - 1)}</span>` : '']),
    foot: ['Values you have not updated count at what you paid. Open an asset to add today\'s value.'] }) : '';
  h += `<h2 class="sect"${as.length ? ` data-ftot="${esc(whole(total, H))}"` : ''}>Your assets</h2>`;
  h += as.length ? `<div class="card"><div class="txns" style="margin-top:0">${body}</div></div>` : `<div class="card empty">No other assets yet: cars, boats, trailers, jewellery, art, collections, equipment…</div>`;
  h += `<button class="btn wide" data-act="add-asset">+ Add asset</button><button class="btn wide light" data-act="match-buys">Find these purchases in your accounts</button>`;
  view().innerHTML = h;
}
function renderAsset(id) {
  const a = q('SELECT * FROM other_assets WHERE id=?', [id])[0];
  if (!a) { state.assetId = null; return renderAssets(); }
  setTitle(a.name, true);
  const c = a.currency || home(), k = shareOf(a), vs = q('SELECT * FROM asset_values WHERE asset_id=? ORDER BY date DESC, id DESC', [id]), v = vs[0];
  const val = v ? v.value * k : null, cost = a.purchase_price != null ? a.purchase_price * k : null;
  let h = `<div class="card"><div class="phead"><span class="pbadge">${assetIcon(a.type)}</span><div><h3>${(ASSET_TYPES[a.type] || ASSET_TYPES.other)[0]}</h3>${a.purchase_date ? `<div class="sub">Bought ${fmtDate(a.purchase_date)}</div>` : ''}</div></div>
    ${shareOf(a) < 1 ? `<div class="note" style="margin-top:10px">Your share is ${shareLbl(a)}${a.co_owners ? ' (owned with ' + esc(a.co_owners) + ')' : ''}: amounts show your share.</div>` : ''}
    <div class="row strong" style="margin-top:8px"><span class="k">Value (your estimate)</span><span class="v">${val == null ? '—' : money(val, c, { dec: 0 })}</span></div>
    ${cost != null ? `<div class="row"><span class="k">Paid</span><span class="v">${money(cost, c, { dec: 0 })}</span></div>
    <div class="row"><span class="k">Change</span><span class="v ${signCls(val - cost)}">${val == null ? '—' : money(val - cost, c, { dec: 0 }) + ' (' + pct(val / cost - 1) + ')'}</span></div>` : ''}
    <div class="btns"><button class="btn" data-act="add-avalue" data-id="${a.id}">Update value</button><button class="btn light" data-act="edit-asset" data-id="${a.id}">Edit</button></div></div>`;
  h += `<div class="card"><h2>Value history</h2>` + (vs.length ? `<div class="txns">` + vs.map((r, i) => { const p = vs[i + 1], ch = p ? r.value - p.value : null;
    return `<div class="txn" data-aval="${r.id}"><div class="txn-top"><span class="txn-date">${fmtDate(r.date)}</span><span class="txn-desc">${esc(r.note || '')}</span></div>
      <div class="txn-body"><div class="sub ${signCls(ch)}">${ch == null ? '' : (ch >= 0 ? '+' : '') + money(ch, c, { dec: 0 })}</div><div class="r"><div class="strongv">${money(r.value, c, { dec: 0 })}</div></div></div></div>`; }).join('') + `</div>` : '<p class="sub">No values yet.</p>') + `</div>`;
  h += linkedTxHtml('asset:' + a.id, 'Transactions linked to this') + `<button class="btn wide light" data-act="add-tx" data-link="asset:${a.id}">+ Transaction for this</button>`;
  view().innerHTML = h;
}
function assetForm(id, copyOf) {
  const a = id ? q('SELECT * FROM other_assets WHERE id=?', [id])[0] : copyOf || { type: 'car', currency: home(), purchase_date: today() };
  openSheet(`<h2>${id ? 'Edit' : copyOf ? 'Copy of' : 'Add'} asset</h2>
    <div class="f"><span class="flabel">Type</span><div class="ptypes">${Object.entries(ASSET_TYPES).map(([k, [l]]) => `<label class="ptype"><input type="radio" name="type" value="${k}"${k === (a.type || 'car') ? ' checked' : ''}><span>${assetIcon(k, 28)}<b>${l}</b></span></label>`).join('')}</div></div>
    ${field('name', 'Name', a.name, 'autocomplete="off" placeholder="e.g. 2021 Toyota RAV4"')}
    <div class="f2">${field('purchase_date', 'Date bought', a.purchase_date, 'type="date"')}<label class="f"><span>Currency</span><select name="currency">${curOptions(a.currency || home())}</select></label></div>
    <div class="f2">${field('purchase_price', 'Price paid', a.purchase_price)}${id ? '' : field('value', 'Worth today (your estimate)', null)}</div>
    ${field('growth_pct', 'Grows by (% a year, optional)', a.growth_pct, 'inputmode="decimal" placeholder="e.g. 3, or −15 for a car"')}
    <p class="hint">With a %, today's value is worked out from your last value (or the price paid): each year it grows (or, with a minus, loses) that much. A new value you enter starts it again from there.</p>
    ${colorField('other_assets', id, a.color)}
    ${shareFields(a)}
    <label class="f"><span>Notes</span><textarea name="notes">${esc(a.notes)}</textarea></label>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${id ? '<div class="btns"><button class="btn light" data-f="dup">Duplicate</button><button class="btn light" data-f="similar">🔍 Find similar</button><button class="btn danger" data-f="delete">Delete</button></div>' : ''}`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'dup') { const cp = Object.assign({}, a); delete cp.id; cp.name = a.name + ' (copy)'; return assetForm(null, cp); }
      if (f === 'delete') { ask('Delete this asset and its value history?').then(y => { if (!y) return;
        run('DELETE FROM asset_values WHERE asset_id=?', [id]); run('DELETE FROM other_assets WHERE id=?', [id]); run('UPDATE transactions SET link=NULL WHERE link=?', ['asset:' + id]); run('UPDATE recurring SET link=NULL WHERE link=?', ['asset:' + id]); state.assetId = null; save(); closeSheet(); render(); }); return; }
      const d = formData(box), pp = num(d.purchase_price), v = id ? null : num(d.value), gp = readGrowth(d.growth_pct);
      if (!d.name.trim()) return bad('Give it a name.');
      if (gp === false) return bad('The yearly % is a number between −90 and 100.');
      if (Number.isNaN(pp) || Number.isNaN(v)) return bad('Check the amounts.');
      const sh = readShare(d); if (!sh) return bad('Your share is a percentage from 1 to 100.');
      const vals = [d.name.trim(), d.type || 'other', d.purchase_date || null, pp, d.currency, sh[1], d.notes.trim(), sh[0], sh[2]];
      if (id) run('UPDATE other_assets SET name=?,type=?,purchase_date=?,purchase_price=?,currency=?,owners=?,notes=?,share_pct=?,co_owners=? WHERE id=?', vals.concat([id]));
      else { run('INSERT INTO other_assets(name,type,purchase_date,purchase_price,currency,owners,notes,share_pct,co_owners) VALUES(?,?,?,?,?,?,?,?,?)', vals);
        const nid = q('SELECT last_insert_rowid() id')[0].id;
        const first = v != null ? v : pp;
        if (first != null) run('INSERT INTO asset_values(asset_id,date,value,note) VALUES(?,?,?,?)', [nid, v != null ? today() : d.purchase_date || today(), first, v != null ? 'Your estimate' : 'Price paid']);
        state.tab = 'assets'; state.assetId = nid; }
      run('UPDATE other_assets SET growth_pct=? WHERE id=?', [gp, id || state.assetId]);
      save(); closeSheet(); render(); };
  });
}
function assetValueForm(assetId, valId) {
  const a = q('SELECT * FROM other_assets WHERE id=?', [assetId])[0]; if (!a) return;
  const r = valId ? q('SELECT * FROM asset_values WHERE id=?', [valId])[0] : { date: today() };
  openSheet(`<h2>${esc(a.name)}: ${valId ? 'edit' : 'new'} value</h2>
    <div class="f2">${field('date', 'Date', r.date, 'type="date"')}${field('value', 'Worth (' + (a.currency || home()) + ', whole)', r.value)}</div>
    ${field('note', 'Note (optional)', r.note, 'autocomplete="off" placeholder="e.g. dealer estimate"')}
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${valId ? '<div class="btns"><button class="btn danger" data-f="delete">Delete</button></div>' : ''}`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'delete') { ask('Delete this value?').then(y => { if (!y) return; run('DELETE FROM asset_values WHERE id=?', [valId]); save(); closeSheet(); render(); }); return; }
      const d = formData(box), v = num(d.value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return bad('Enter the date.');
      if (v == null || Number.isNaN(v)) return bad('Enter the value.');
      if (valId) run('UPDATE asset_values SET date=?,value=?,note=? WHERE id=?', [d.date, v, d.note.trim(), valId]);
      else run('INSERT INTO asset_values(asset_id,date,value,note) VALUES(?,?,?,?)', [assetId, d.date, v, d.note.trim()]);
      save(); closeSheet(); render(); };
  });
}

/* ---------------- worth on any day (for the performance chart) ---------------- */
function interp(anchors, d) {   /* anchors: [[date, value]] sorted; straight line between them; 0 before the first */
  if (!anchors.length || d < anchors[0][0]) return 0;
  for (let i = anchors.length - 1; i >= 0; i--) if (anchors[i][0] <= d) {
    const a = anchors[i], b = anchors[i + 1]; if (!b) return a[1];
    const t = (dnum(d) - dnum(a[0])) / Math.max(1, dnum(b[0]) - dnum(a[0])); return a[1] + (b[1] - a[1]) * t;
  }
  return 0;
}
function worthModel() { return BALC.__wm || (BALC.__wm = worthModel0()); }   /* 1.22: built once until something changes */
function worthModel0() {
  const H = home(), now = today(), items = [];
  for (const h of q('SELECT * FROM metal_holdings')) { const s = holdingStats(h);
    items.push({ kind: 'm', from: h.purchase_date || '0000', at: d => { const p = d >= now ? spotIn(h.metal, H) : priceOn(h.metal, d, H); return p == null ? null : s.ozMine * p; },
      fallback: () => { const p = spotIn(h.metal, H); return p == null ? null : s.ozMine * p; },
      paid: d => convOn(s.cost || 0, h.currency || H, H, h.purchase_date || d) }); }
  for (const p of q('SELECT * FROM properties')) { const st = propertyStats(p), k = st.share, c = p.currency || H;
    const an = st.anchors;
    items.push({ kind: 'p', from: p.purchase_date || '0000', at: d => convOn(interp(an, d) * k, c, H, d), paid: d => convOn(st.invested * k, c, H, p.purchase_date || d) }); }
  for (const a of q('SELECT * FROM accounts WHERE no_total IS NULL OR no_total=0')) { const k = shareOf(a), c = a.currency || H;
    const f1 = q('SELECT MIN(date) d FROM account_balances WHERE account_id=?', [a.id])[0].d, f2 = q('SELECT MIN(date) d FROM transactions WHERE account_id=? OR to_account_id=?', [a.id, a.id])[0].d;
    const from = [f1, f2].filter(Boolean).sort()[0]; if (!from) continue;
    const bf = balanceFn(a); items.push({ kind: 'c', from, at: d => { const b = bf(d); return b == null ? 0 : (c === H ? b * k : convOn(b * k, c, H, d)); }, paid: null }); }
  for (const iv of q('SELECT * FROM investments')) { const c = iv.currency || H, tr = q('SELECT date FROM inv_trades WHERE inv_id=? ORDER BY date LIMIT 1', [iv.id])[0] || (iv.start_date ? { date: iv.start_date } : null); if (!tr) continue;
    if (iv.kind === 'gic' || iv.kind === 'bond') { items.push({ kind: 'i', from: iv.start_date || tr.date, at: d => convOn(fixedValue(iv, d), c, H, d), paid: d => convOn(iv.principal || 0, c, H, d) }); continue; }
    const pnow = () => { const pr = invPrice(iv); return pr ? pr.price : null; };
    items.push({ kind: 'i', from: tr.date, at: d => { const qn = invPos(iv, d).qty; if (!qn) return 0; const p = d >= now ? pnow() : (iv.symbol ? lastOnOrBefore(series('S:' + iv.symbol), d) : null) ?? pnow(); return p == null ? null : convOn(qn * p, c, H, d); },
      fallback: () => { const p = pnow(); return p == null ? null : conv(invPos(iv).qty * p, c, H); }, paid: d => convOn(invPos(iv, d).cost, c, H, d) }); }
  for (const l of q('SELECT * FROM loans')) { const c = l.currency || H;
    items.push({ kind: 'l', from: l.date, at: d => convOn(loanStats(l, d).owed, c, H, d), paid: d => convOn(loanStats(l, d).owed, c, H, d) }); }
  for (const a of q('SELECT * FROM other_assets')) { const k = shareOf(a), c = a.currency || H;
    const an = q('SELECT date, value FROM asset_values WHERE asset_id=? ORDER BY date, id', [a.id]).map(r => [r.date, r.value]);
    if (a.purchase_date && a.purchase_price != null && (!an.length || an[0][0] > a.purchase_date)) an.unshift([a.purchase_date, a.purchase_price]);
    if (!an.length) continue; const ga = growAnchors(an, a.growth_pct).slice(); an.length = 0; an.push(...ga);   /* 1.38 fix: growAnchors can return the same list */
    items.push({ kind: 'o', from: an[0][0], at: d => convOn(interp(an, d) * k, c, H, d), paid: d => convOn((a.purchase_price != null ? a.purchase_price : an[0][1]) * k, c, H, an[0][0]) }); }
  return items;
}
/* 1.24: the change between two days, explained: money in and out, bank balance updates (when a balance from the bank
   replaces the running total), currency changes, prices, purchases. Every part comes from the same numbers. */
function changeAudit(d1) {
  const H = home(), d0 = today(), rows = [], acct = [];
  let flow = 0, jump = 0, fx = 0, a1 = 0, a0 = 0;
  for (const a of q('SELECT * FROM accounts WHERE no_total IS NULL OR no_total=0')) {
    const c = a.currency || H, k = shareOf(a), bf = balanceFn(a), b1 = bf(d1), b0 = bf(d0); if (b1 == null && b0 == null) continue;
    const txs = q('SELECT * FROM transactions WHERE (account_id=? OR to_account_id=?) AND date>? AND date<=?', [a.id, a.id, d1, d0]);
    const cc = (cats().rows.find(x => !x.parent_id && x.name === 'Balance corrections') || {}).id;
    let f = 0; for (const t of txs) if (!(cc && t.category_id === cc)) f += txEffect(t, a.id, c) || 0;   /* corrections are balance updates, not money */
    const j = ((b0 || 0) - (b1 || 0)) - f;
    const v1 = c === H ? (b1 || 0) * k : convOn((b1 || 0) * k, c, H, d1) || 0, v0 = c === H ? (b0 || 0) * k : conv((b0 || 0) * k, c, H) || 0;
    const fH = c === H ? f * k : conv(f * k, c, H) || 0, jH = c === H ? j * k : conv(j * k, c, H) || 0, xH = v0 - v1 - fH - jH;
    flow += fH; jump += jH; fx += xH; a1 += v1; a0 += v0;
    const checks = q('SELECT date, balance FROM account_balances WHERE account_id=? AND date>? AND date<=? ORDER BY date', [a.id, d1, d0]);
    acct.push({ a, v1, v0, fH, jH, xH, n: txs.length, checks });
  }
  const items = worthModel(), by = k => items.filter(it => it.kind === k);
  const part = k => { let v1 = 0, v0 = 0, bought = 0; for (const it of by(k)) { const x0 = it.at(d0) ?? (it.fallback ? it.fallback() : null) ?? 0;
      if (it.from > d1) { bought += x0; v0 += x0; continue; } let x1 = it.at(d1); if (x1 == null && it.fallback) x1 = it.fallback(); v1 += x1 || 0; v0 += x0; } return { v1, v0, bought }; };
  const m = part('m'), p = part('p'), l = part('l'), o = part('o'), iv = part('i');
  rows.push(['Money in and out of your accounts', flow, 'cash flow: what you received and paid (transfers between your accounts cancel out)']);
  rows.push(['Bank balance updates', jump, 'a balance from the bank (or a cash count) replaced the running total: the difference was already there before; see Reconcile']);
  rows.push(['Exchange rates (accounts)', fx, 'the same money in another currency, worth more or less in ' + H]);
  rows.push(['Metals: new purchases', m.bought, 'bought in this time']);
  rows.push(['Metals: price change', m.v0 - m.v1 - m.bought, 'what you held before, at today\'s price']);
  rows.push(['Property: value', p.v0 - p.v1 - p.bought, 'your estimates, drawn as a straight line between dates']);
  rows.push(['Property: new', p.bought, '']);
  rows.push(['Investments: new purchases', iv.bought, 'bought in this time (first purchase)']);
  rows.push(['Investments: price changes and trades', iv.v0 - iv.v1 - iv.bought, 'prices, and buying more or selling']);
  rows.push(['Other assets', o.v0 - o.v1, 'new ones and new values']);
  rows.push(['Loans you made', l.v0 - l.v1, 'lent or repaid']);
  const total = rows.reduce((x, r) => x + r[1], 0);
  return { d1, d0, rows: rows.filter(r => Math.abs(r[1]) >= 0.5), total, acct: acct.filter(x => Math.abs(x.fH) + Math.abs(x.jH) + Math.abs(x.xH) >= 0.5).sort((x, y) => Math.abs(y.jH) - Math.abs(x.jH)) };
}
function changeSheet() {
  const H = home(), A = changeAudit(dstr(dnum(today()) - 30)), sg = v => (v >= 0 ? '+' : '−') + whole(Math.abs(v), H);
  openSheet(`<h2>How the change since ${fmtDate(A.d1)} is worked out</h2>
    <div class="alloc">${A.rows.map(([l, v, why]) => `<div class="arow ie"><span class="al">${esc(l)}${why ? `<span class="sub"><br>${esc(why)}</span>` : ''}</span><span class="av ${signCls(v)}">${sg(v)}</span><span class="ap"></span></div>`).join('')}
      <div class="arow ie tot"><span class="al"><b>Total</b></span><span class="av ${signCls(A.total)}"><b>${sg(A.total)}</b></span><span class="ap"></span></div></div>
    ${A.acct.length ? `<h3 class="ieh">Account by account</h3><div class="txlist">${A.acct.map(x => `<div class="txrow" data-acct="${x.a.id}"><div class="txl"><div class="txt">${esc(x.a.name)} <small class="sub">${esc(x.a.currency || H)}</small></div>
      <div class="sub">${x.n} transaction${x.n === 1 ? '' : 's'} ${sg(x.fH)}${Math.abs(x.jH) >= 0.5 ? ` · <b class="${signCls(x.jH)}">bank balance update ${sg(x.jH)}</b>${x.checks.length ? ' (' + x.checks.map(c => fmtDate(c.date)).slice(-3).join(', ') + ')' : ''}` : ''}${Math.abs(x.xH) >= 0.5 ? ` · exchange rate ${sg(x.xH)}` : ''}</div></div>
      <div class="txa">${whole(x.v1, H)} → ${whole(x.v0, H)}</div></div>`).join('')}</div>` : ''}
    <p class="hint">A large bank balance update means your transactions before that date did not add up to what the bank showed. Open the account's Reconcile page to find the month.</p>
    <div class="btns"><button class="btn light" data-f="recon">Open Reconcile</button><button class="btn light" data-f="cancel">Close</button></div>`, box => {
    box.onclick = e => { const r = e.target.closest('[data-acct]'); if (r) { closeSheet(); navRoot(); state.tab = 'recon'; state.reconId = +r.dataset.acct; render(); return; }
      const f = e.target.dataset.f; if (f === 'cancel') closeSheet(); if (f === 'recon') { closeSheet(); state.tab = 'recon'; state.reconId = null; render(); } };
  });
}
/* 1.22: what everything was worth on one day, by kind, valued the same way as today (a missing old price uses today's) */
function worthAt(d, items) {
  const by = { c: 0, m: 0, p: 0, l: 0, o: 0, i: 0 };
  for (const it of items || worthModel()) { if (it.from > d) continue; let x = it.at(d); if (x == null && it.fallback) x = it.fallback(); if (x != null && !Number.isNaN(x)) by[it.kind] += x; }
  return by;
}
function worthSeries(range) {
  const items = worthModel(); if (!items.length) return [];
  const now = today(), RG = { '1Y': 366, '5Y': 1827, 'All': 0 }, days = range in RG ? RG[range] : 366;
  let start = days ? dstr(dnum(now) - days) : items.map(i => i.from).filter(x => x > '1900').sort()[0] || now;
  const dates = []; let y = +start.slice(0, 4), m = +start.slice(5, 7);
  for (;;) { const d = dstr(dnum(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`) - 1); if (d >= now) break; if (d >= start) dates.push(d); m++; if (m > 12) { m = 1; y++; } }
  if (dates.length > 180) { const k = dates.length / 180, out = []; for (let i = 0; i < 180; i++) out.push(dates[Math.floor(i * k)]); dates.length = 0; dates.push(...out); }
  dates.push(now);
  const pts = [];
  for (const d of dates) {
    let v = 0, paid = 0, ok = true;
    for (const it of items) { if (it.from > d) continue; const x = it.at(d); if (x == null) { ok = false; break; } v += x; paid += it.paid ? it.paid(d) || 0 : x; }
    if (ok) pts.push([d, v, paid]);
  }
  return pts;
}

/* ---------------- shared line chart (with touch read-out) ---------------- */
window.__charts = {};
function lineChart(cid, pts, two, M, shortDates, names, opts) {
  const W = 340, Hh = 170, L = 6, Rr = 6, T = 8, B = 20;
  const vals = pts.flatMap(p => two ? [p[1], p[2]] : [p[1]]).filter(v => v != null);   /* 1.44: the second line may have gaps */
  let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.08 || hi * 0.05 || 1; lo -= pad; hi += pad;
  if (lo < 0 && Math.min(...vals) >= 0) lo = 0;
  const x = i => L + (W - L - Rr) * i / (pts.length - 1), y = v => T + (Hh - T - B) * (1 - (v - lo) / (hi - lo));
  const path = j => { let o = '', on = false; pts.forEach((p, i) => { if (p[j] == null) { on = false; return; } o += (on ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[j]).toFixed(1); on = true; }); return o; };
  const grid = niceTicks(lo, hi).map(v => `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${L}" y="${y(v) - 3}" class="tl">${shortMoney(v, M)}</text>`).join('');
  const fmtD = d => new Date(d + 'T12:00:00').toLocaleDateString('en-CA', shortDates ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short' });
  const xl = `<text x="${L}" y="${Hh - 4}" class="tl">${fmtD(pts[0][0])}</text><text x="${W - Rr}" y="${Hh - 4}" class="tl" text-anchor="end">${fmtD(pts[pts.length - 1][0])}</text>`;
  window.__charts[cid] = { pts, two, M, names, dec: opts && opts.dec, geo: { W, Hh, x, y } };
  return `${two ? `<div class="legend"><span><i class="k1"></i>${names[0]}</span><span><i class="k2"></i>${names[1]}</span></div>` : ''}
    <div class="chart-wrap"><svg viewBox="0 0 ${W} ${Hh}" class="chart" data-cid="${cid}">${grid}${xl}
      ${two ? `<path d="${path(2)}" class="ln2"/>` : ''}<path d="${path(1)}" class="ln1"/>
      <line class="xh" x1="0" x2="0" y1="${T}" y2="${Hh - B}" visibility="hidden"/><circle class="dot1" r="4" visibility="hidden"/>${two ? '<circle class="dot2" r="4" visibility="hidden"/>' : ''}
      <rect class="hit" x="0" y="0" width="${W}" height="${Hh}" fill="transparent"/></svg><div class="tip" hidden></div></div>`;
}
function bindChart(rootEl) {
  (rootEl || view()).querySelectorAll('svg.chart').forEach(svg => {
    const c = window.__charts[svg.dataset.cid]; if (!c) return;
    const wrap = svg.parentNode, tip = wrap.querySelector('.tip');
    const show = e => {
      const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * c.geo.W;
      let i = Math.round((px - c.geo.x(0)) / (c.geo.x(1) - c.geo.x(0))); i = Math.max(0, Math.min(c.pts.length - 1, i));
      const p = c.pts[i], X = c.geo.x(i);
      const xh = svg.querySelector('.xh'); xh.setAttribute('x1', X); xh.setAttribute('x2', X); xh.setAttribute('visibility', 'visible');
      const d1 = svg.querySelector('.dot1'); d1.setAttribute('cx', X); d1.setAttribute('cy', c.geo.y(p[1])); d1.setAttribute('visibility', 'visible');
      const d2 = svg.querySelector('.dot2'); if (d2) { if (p[2] == null) d2.setAttribute('visibility', 'hidden'); else { d2.setAttribute('cx', X); d2.setAttribute('cy', c.geo.y(p[2])); d2.setAttribute('visibility', 'visible'); } }
      tip.innerHTML = `<b>${new Date(p[0] + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' })}</b><br>` +
        (c.two ? `${c.names[0]} ${money(p[1], c.M, { dec: c.dec != null ? c.dec : 0 })}${p[2] != null ? `<br>${c.names[1]} ${money(p[2], c.M, { dec: c.dec != null ? c.dec : 0 })}` : ''}` : money(p[1], c.M));
      markAmounts(tip); tip.hidden = false; const left = X / c.geo.W * r.width; tip.style.left = Math.min(Math.max(left - tip.offsetWidth / 2, 0), r.width - tip.offsetWidth) + 'px';
    };
    const hide = () => { tip.hidden = true; svg.querySelectorAll('.xh,.dot1,.dot2').forEach(el => el.setAttribute('visibility', 'hidden')); };
    const hit = svg.querySelector('.hit');
    hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show); hit.addEventListener('pointerleave', hide);
  });
}

/* ---------------- overview: the top box has pages you swipe ---------------- */
const CATS = [['cash', 'Cash & bank', 'cat-c'], ['re', 'Real estate', 'cat-p'], ['metals', 'Precious metals', 'cat-m'], ['loans', 'Loans you made', 'cat-l'], ['other', 'Other assets', 'cat-o']];
function heroPages(t) {
  const H = home(), parts = { metals: t.metals, re: t.re, cash: Math.max(0, t.cash), other: t.other, loans: t.loans || 0 };
  const sum = Object.values(parts).reduce((a, b) => a + b, 0) || 1;
  const paid = { metals: t.metalsCost, re: t.reInvested, cash: t.cash, other: t.otherCost };
  const gainOf = { metals: t.metals - t.metalsCost, re: t.re - t.reInvested + t.reIncome, cash: 0, other: t.other - t.otherCost };
  const totalGain = gainOf.metals + gainOf.re + gainOf.other, totalPaid = paid.metals + paid.re + paid.other;
  state.prange = state.prange || '1Y';
  const pts = worthSeries(state.prange);
  let perf;
  if (pts.length < 3) perf = `<p class="sub" style="padding:24px 0;text-align:center">The graph fills in as your items have dates, values and price history.</p>`;
  else { const f = pts[0][1], l = pts[pts.length - 1][1];
    perf = `<div class="chart-head"><div class="sub">Value of everything (${H})</div><div class="r ${signCls(l - f)}">${pct(f ? l / f - 1 : null)}</div></div>` + lineChart('worth', pts, true, H, false, ['Value', 'Paid in']); }
  const prs = ['1Y', '5Y', 'All'].map(k => `<button class="seg${state.prange === k ? ' on' : ''}" data-prange="${k}">${k}</button>`).join('');
  /* 1.22: the change over exactly 30 days, both days valued the same way, and where it came from */
  const items = worthModel(), d30 = dstr(dnum(today()) - 30), AU = items.some(it => it.from <= d30) ? changeAudit(d30) : null;
  /* the headline is the real change; a bank balance update (an old difference coming to light) is shown on its own line */
  const jump30 = AU ? (AU.rows.find(r => r[0] === 'Bank balance updates') || [0, 0])[1] : 0;
  const ch30 = AU ? AU.total - jump30 : null, parts30 = AU ? AU.rows.filter(r => r[0] !== 'Bank balance updates' && Math.abs(r[1]) >= 1).slice(0, 4) : [];
  return [
    `<div class="label">Total value (${H})</div><div class="big">${whole(t.total, H)}</div>
      ${ch30 != null ? `<div class="sub"><span class="${signCls(ch30)}">${ch30 >= 0 ? '+' : ''}${whole(ch30, H)}</span> since ${fmtDate(d30)}</div>
        ${Math.abs(jump30) >= 1 ? `<div class="sub small tap" data-act="why-change">Bank balance updates <span class="${signCls(jump30)}">${jump30 >= 0 ? '+' : '−'}${whole(Math.abs(jump30), H)}</span> not included: your earlier entries did not match the bank (see Reconcile) <span class="chev">›</span></div>` : ''}
        ${parts30.length ? `<div class="sub small tap" data-act="why-change">${parts30.map(([l, v]) => `${esc(l.replace('Money in and out of your accounts', 'money in/out').replace('Bank balance updates', 'bank balance updates').replace('Exchange rates (accounts)', 'exchange rates').toLowerCase())} <span class="${signCls(v)}">${v >= 0 ? '+' : '−'}${whole(Math.abs(v), H)}</span>`).join(' · ')} <span class="chev">›</span></div>` : ''}` : ''}
      ${totalPaid ? `<div class="sub">Gain on what you bought: <span class="${signCls(totalGain)}">${whole(totalGain, H)} (${pct(totalGain / totalPaid)})</span></div>` : ''}
      ${t.missing ? '<div class="sub">Some items are not counted yet: an exchange rate or price is missing.</div>' : ''}
      <div class="sub swipehint">Swipe for more ›</div>`,
    `<div class="label">What you own</div>
      <div class="stack">${CATS.map(([k, , cl]) => parts[k] > 0 ? `<i class="${cl}" style="width:${(parts[k] / sum * 100).toFixed(2)}%"></i>` : '').join('')}</div>
      <div class="alloc">${CATS.filter(([k]) => k !== 'loans' || parts.loans > 0).map(([k, l, cl]) => `<div class="arow tap" data-go="${{ metals: 'metals', re: 'property', cash: 'accounts', other: 'assets', loans: 'loans' }[k]}"><span class="sw ${cl}"></span><span class="al">${l}</span><span class="ap">${(parts[k] / sum * 100).toFixed(1)}%</span><span class="av">${whole(parts[k], H)}</span><span class="go">›</span></div>`).join('')}</div>
      <div class="sub" style="margin-top:6px">Tap one to open it.</div>`,
    (() => { const ie = ieRange(ieModel(), 'L12'); return `<div class="label">Income & expenses, last 12 months</div>
      <div class="ie3" style="margin-top:10px"><div class="stat"><div class="k">Income</div><div class="v up">${whole(ie.income, H)}</div></div><div class="stat"><div class="k">Expenses</div><div class="v down">${whole(ie.costs, H)}</div></div><div class="stat"><div class="k">Net</div><div class="v ${signCls(ie.net)}">${whole(ie.net, H)}</div></div></div>
      <div class="sub" style="margin-top:8px">${whole(ie.net / 12, H)} net a month on average</div>`; })(),
    `<div class="segs" style="justify-content:center">${prs}</div>${perf}`,
    `<div class="label">Gains</div><div class="alloc">${CATS.filter(c => c[0] !== 'cash' && c[0] !== 'loans').map(([k, l, cl]) => `<div class="arow"><span class="sw ${cl}"></span><span class="al">${l}<span class="sub"> paid ${whole(paid[k], H)}</span></span><span class="av ${signCls(gainOf[k])}">${whole(gainOf[k], H)}</span><span class="ap ${signCls(gainOf[k])}">${pct(paid[k] ? gainOf[k] / paid[k] : null)}</span></div>`).join('')}
      <div class="arow tot"><span class="al">All</span><span class="av ${signCls(totalGain)}">${whole(totalGain, H)}</span><span class="ap ${signCls(totalGain)}">${pct(totalPaid ? totalGain / totalPaid : null)}</span></div></div>
      <p class="sub" style="margin:8px 0 0">Real estate counts its net rent too. Cash is not a gain.</p>`,
  ];
}
/* 1.25: the summary. Net worth and its parts are today's values only (no history, so nothing can drift);
   cash flow is the money in and out in the chosen months, the same figures as Cash flow › Reports. */
const CF_TABS = [[1, '1 month'], [3, '3'], [6, '6'], [9, '9'], [12, '12']];
function cfPeriod(n) { const t = today(), y = +t.slice(0, 4), m = +t.slice(5, 7) - (n - 1), yy = y + Math.floor((m - 1) / 12), mm = ((m - 1) % 12 + 12) % 12 + 1; return [`${yy}-${String(mm).padStart(2, '0')}-01`, t]; }
function summaryHtml(t) {
  const H = home(), gross = t.cash + t.debt;
  const parts = [['accounts', 'Cash & bank accounts', gross, 'cat-c'], ['invest', 'Investments', t.inv || 0, 'cat-i'], ['property', 'Property', t.re, 'cat-p'], ['metals', 'Precious metals', t.metals, 'cat-m'], ['loans', 'Loans you made', t.loans || 0, 'cat-l'], ['assets', 'Other assets', t.other, 'cat-o']].filter(x => Math.abs(x[2]) >= 0.5);
  const own = parts.reduce((a, x) => a + Math.max(0, x[2]), 0) || 1;
  /* 1.26: each property, and each metal, under its line */
  const subRows = { property: [], metals: [] };
  const props = q('SELECT * FROM properties ORDER BY abc(name)');
  if (props.length > 1) for (const p of props) { const st = propertyStats(p), v = conv(st.value * st.share, p.currency || H, H); if (v == null) continue;
    const inv = conv(st.invested * st.share, p.currency || H, H), ch = inv ? v / inv - 1 : null;
    subRows.property.push({ name: p.name, v, attr: `data-prop="${p.id}"`, note: ch != null ? `<span class="${signCls(ch)}">${pct(ch)}</span>` : '' }); }
  const byMetal = {}; for (const h of q('SELECT * FROM metal_holdings')) { const st = holdingStats(h); if (st.valueHome == null) continue; const m = byMetal[h.metal] = byMetal[h.metal] || { v: 0, cost: 0, oz: 0 }; m.v += st.valueHome; m.cost += st.costHome || 0; m.oz += st.ozMine; }
  const mk = Object.keys(byMetal); if (mk.length > 1 || (mk.length === 1 && props.length)) for (const k of mk.sort((x, y) => byMetal[y].v - byMetal[x].v)) { const m = byMetal[k], ch = m.cost ? m.v / m.cost - 1 : null;
    subRows.metals.push({ name: (METAL[k] || { name: k }).name, v: m.v, attr: 'data-go="metals"', note: `${m.oz.toFixed(m.oz < 10 ? 3 : 1)} oz${ch != null ? ` · <span class="${signCls(ch)}">${pct(ch)}</span>` : ''}` }); }
  const n = state.cfN || 1, [a, b] = cfPeriod(n), S = spendBy(a, b);
  const mlist = []; for (let k = n - 1; k >= 0; k--) { const [ma] = cfPeriod(k + 1); const y = +ma.slice(0, 4), m = +ma.slice(5, 7), end = dstr(dnum(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`) - 1); const x = spendBy(ma, end > today() ? today() : end); mlist.push({ ym: ma.slice(0, 7), inn: x.moneyIn, out: x.moneyOut }); }
  const mx = Math.max(1, ...mlist.map(x => Math.max(x.inn, x.out))), net = S.moneyIn - S.moneyOut, gain = (t.metals - t.metalsCost) + (t.re - t.reInvested) + (t.other - t.otherCost) + ((t.inv || 0) - (t.invCost || 0)), paid = (t.invCost || 0) + t.metalsCost + t.reInvested + t.otherCost;
  return `<div class="card hero sumc">
    <div class="label">Net worth (${H})</div><div class="big">${whole(t.total, H)}</div>
    ${t.debt > 0.5 ? `<div class="sub">You own ${whole(t.total + t.debt, H)} · you owe ${whole(t.debt, H)} on credit cards</div>` : ''}
    ${paid ? `<div class="sub">Gain on what you bought: <span class="${signCls(gain)}">${whole(gain, H)} (${pct(gain / paid)})</span></div>` : ''}
    ${t.missing ? '<div class="sub warn-t">Some items are not counted: an exchange rate or price is missing.</div>' : ''}
    <div class="stack" style="margin-top:12px">${parts.filter(x => x[2] > 0).map(x => `<i class="${x[3]}" style="width:${(x[2] / own * 100).toFixed(2)}%"></i>`).join('')}</div>
    <div class="alloc">${parts.map(x => `<div class="arow tap" data-go="${x[0]}"><span class="sw ${x[3]}"></span><span class="al">${x[1]}</span><span class="ap">${x[2] > 0 ? (x[2] / own * 100).toFixed(1) + '%' : ''}</span><span class="av">${whole(x[2], H)}</span><span class="go">›</span></div>` + (subRows[x[0]] || []).map(r => `<div class="arow subrow tap" ${r.attr}><span class="sw"></span><span class="al">${esc(r.name)}${r.note ? ` <small class="sub">${r.note}</small>` : ''}</span><span class="ap">${r.v > 0 ? (r.v / own * 100).toFixed(1) + '%' : ''}</span><span class="av">${whole(r.v, H)}</span><span class="go">›</span></div>`).join('')).join('')}
      ${t.debt > 0.5 ? `<div class="arow tap" data-go="accounts"><span class="sw" style="background:var(--down)"></span><span class="al">Owed (cards, overdrafts, credit lines)</span><span class="ap"></span><span class="av down">−${whole(t.debt, H)}</span><span class="go">›</span></div>` : ''}
      <div class="arow tot"><span class="sw"></span><span class="al"><b>Net worth</b></span><span class="ap"></span><span class="av"><b>${whole(t.total, H)}</b></span><span class="go"></span></div></div>
    <div class="sumcf"><div class="row" style="padding:0"><b>Cash flow, last ${n === 1 ? 'month (this month so far)' : n + ' months'}</b><span class="sub">${fmtDate(a)} – ${fmtDate(b)}</span></div>
      <div class="segs" style="margin:8px 0">${CF_TABS.map(([k]) => `<button class="seg${n === k ? ' on' : ''}" data-act="cf-n" data-v="${k}">${k} mo</button>`).join('')}</div>
      <div class="ie3"><div class="stat tap" data-drill="MIN" data-d1="${a}" data-d2="${b}" data-dt="Money in"><div class="k">Money in</div><div class="v up">${whole(S.moneyIn, H)}</div></div><div class="stat tap" data-drill="MOUT" data-d1="${a}" data-d2="${b}" data-dt="Money out"><div class="k">Money out</div><div class="v down">${whole(S.moneyOut, H)}</div></div><div class="stat"><div class="k">Net</div><div class="v ${signCls(net)}">${(net >= 0 ? '+' : '−') + whole(Math.abs(net), H)}</div></div></div>
      ${n > 1 ? `<div class="sub" style="margin-top:6px">${whole(S.moneyIn / n, H)} in and ${whole(S.moneyOut / n, H)} out a month on average</div>
        <div class="iebars" style="grid-template-columns:repeat(${n},1fr)">${mlist.map(x => `<div class="ieb" title="${x.ym}: in ${whole(x.inn, H)}, out ${whole(x.out, H)}"><div class="iebp"><i class="in" style="height:${(x.inn / mx * 100).toFixed(1)}%"></i><i class="out" style="height:${(x.out / mx * 100).toFixed(1)}%"></i></div><span>${MONTHS[+x.ym.slice(5, 7) - 1][0]}</span></div>`).join('')}</div>
        <div class="legend"><span><i class="lin"></i>Money in</span><span><i class="lout"></i>Money out</span></div>` : ''}
      <p class="sub" style="margin:6px 0 0">Every deposit and payment in your accounts, plus rent and costs set on your properties; moves between your own accounts left out. The same as Cash flow › Reports. <span class="tap" data-go="money" style="text-decoration:underline">Open Cash flow ›</span></p></div></div>`;
}
/* ---------------- 1.30: a summary at the top of every Assets page ----------------
   o = { label, big, sub[], stats:[[k, v, cls]], rows:[[name, value, cls, note, attr]], rowsTitle, foot[] } */
function secSummary(o) {
  return `<h2 class="sect" data-ftot="${esc(o.ftot || o.big || '')}">Summary</h2><div class="card hero sumc">
    <div class="label">${o.label}</div><div class="big">${o.big}</div>${(o.sub || []).filter(Boolean).map(x => `<div class="sub">${x}</div>`).join('')}
    ${o.stats && o.stats.length ? `<div class="ie3" style="margin-top:10px">${o.stats.map(([k, v, c]) => `<div class="stat"><div class="k">${k}</div><div class="v ${c || ''}">${v}</div></div>`).join('')}</div>` : ''}
    ${o.rows && o.rows.length ? `${o.rowsTitle ? `<div class="sumh">${o.rowsTitle}</div>` : ''}<div class="alloc">${o.rows.map(([n, v, c, note, attr]) => `<div class="arow ie${attr ? ' tap' : ''}"${attr ? ' ' + attr : ''}><span class="al">${n}${note ? `<span class="sub note">${note}</span>` : ''}</span><span class="av ${c || ''}">${v}</span><span class="ap"></span></div>`).join('')}</div>` : ''}
    ${(o.foot || []).filter(Boolean).map(x => `<div class="sub" style="margin-top:6px">${x}</div>`).join('')}</div>`;
}
const sgnW = (v, c) => (v >= 0 ? '+' : '−') + whole(Math.abs(v), c);
function heroHtml(t) {
  const pages = heroPages(t);
  return `<div class="card hero heroc"><div class="hero-scroll" id="heroS">${pages.map(p => `<section class="hpage">${p}</section>`).join('')}</div>
    <div class="hdots">${pages.map((_, i) => `<button data-hpage="${i}" aria-label="Page ${i + 1}" class="${i === (state.hpage || 0) ? 'on' : ''}"></button>`).join('')}</div></div>`;
}
/* a swipe box is as tall as the page shown, not as tall as its tallest page */
function fitSwipe(s, i) {
  const pg = s.children[i]; if (!pg) return;
  s.style.height = pg.scrollHeight + 'px';
}
function bindHero() {
  const s = document.getElementById('heroS'); if (!s) return;
  s.scrollLeft = (state.hpage || 0) * s.clientWidth; fitSwipe(s, state.hpage || 0);
  s.addEventListener('scroll', () => { const i = Math.round(s.scrollLeft / s.clientWidth); if (i !== state.hpage) { state.hpage = i; fitSwipe(s, i);
    s.parentNode.querySelectorAll('.hdots button').forEach((b, j) => b.classList.toggle('on', j === i)); } }, { passive: true });
}

/* ---------------- price history chart ---------------- */
const RANGES = [['1W', 8], ['1M', 31], ['6M', 183], ['1Y', 366], ['5Y', 1827], ['20Y', 7305], ['All', 0]];
function dayStr(d) { return d.toISOString().slice(0, 10); }
function chartData(key) {
  const M = mcur(), days = (RANGES.find(r => r[0] === state.range) || RANGES[2])[1];
  const start = days ? dayStr(new Date(Date.now() - days * 864e5)) : '0000', now = today();
  const holdings = q('SELECT * FROM metal_holdings');
  const syms = key === 'MINE' ? Array.from(new Set(holdings.map(h => h.metal))) : [key];
  if (!syms.length) return { pts: [], two: key === 'MINE' };
  let first = start;
  if (key === 'MINE') { const ds = holdings.map(h => h.purchase_date).filter(Boolean).sort(); if (ds.length && ds[0] > first) first = ds[0]; }
  const dates = new Set();
  for (const sy of syms) for (const [d] of series(sy)) if (d >= first && d <= now) dates.add(d);
  let list = Array.from(dates).sort();
  if (list.length > 240) { const k = list.length / 240; const out = []; for (let i = 0; i < 240; i++) out.push(list[Math.floor(i * k)]); out.push(list[list.length - 1]); list = out; }
  const spotNow = sy => spotIn(sy, M);
  const pts = [];
  const at = (d, live) => {
    if (key !== 'MINE') { const v = live ? spotNow(key) : priceOn(key, d, M); return v == null ? null : [d, v]; }
    let v = 0, paid = 0, any = false;
    for (const h of holdings) {
      if (h.purchase_date && h.purchase_date > d) continue;
      const pr = live ? spotNow(h.metal) : priceOn(h.metal, d, M); if (pr == null) return null;
      const st = holdingStats(h); v += st.oz * pr; any = true;
      if (st.cost != null) paid += convOn(st.cost, h.currency, M, h.purchase_date || d) || 0;
    }
    return any ? [d, v, paid] : null;
  };
  for (const d of list) { const p = at(d, false); if (p) pts.push(p); }
  if ((!pts.length || pts[pts.length - 1][0] < now) && spot(syms[0])) { const p = at(now, true); if (p) pts.push(p); }
  return { pts, two: key === 'MINE' };
}
function niceTicks(min, max) {
  const span = max - min || Math.abs(max) || 1, step0 = span / 4, mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= step0);
  const out = []; for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(v); return out;
}
function shortMoney(v, cur) {
  const a = Math.abs(v); const sym = money(0, cur, { dec: 0 }).replace(/[\d.,\s-]/g, '').replace(/^0/, '') || '';
  return a >= 1e6 ? sym + (v / 1e6).toFixed(1) + 'M' : a >= 1e4 ? sym + (Math.round(v / 100) % 10 ? (v / 1e3).toFixed(1) : Math.round(v / 1e3)) + 'k' : money(v, cur, { dec: 0 });
}
function chartCard() {
  const M = mcur(); state.range = state.range || '1Y';
  const nH = q('SELECT COUNT(*) n FROM metal_holdings')[0].n;
  const key = !nH && (!state.chart || state.chart === 'MINE') ? 'XAU' : state.chart || 'MINE';
  const tabs = (nH ? [['MINE', 'My metals']] : []).concat(METALS.map(m => [m.sym, m.name]))
    .map(([k, l]) => `<button class="seg${key === k ? ' on' : ''}" data-chart="${k}">${l}</button>`).join('');
  const ranges = RANGES.map(([k]) => `<button class="seg${state.range === k ? ' on' : ''}" data-range="${k}">${k}</button>`).join('');
  let { pts, two } = chartData(key);
  if (!two) { const f = pfactor(); if (f !== 1) pts = pts.map(([d, v]) => [d, v * f]); }   /* per the unit you chose */
  let body;
  if (pts.length < 2) {
    body = `<p class="sub" style="padding:18px 0;text-align:center">${getSetting('history_loaded') ? 'Not enough prices for this period yet.' : 'No price history yet.'}</p>
      ${getSetting('history_loaded') ? '' : '<div class="btns"><button class="btn light" data-act="history">Load price history</button></div>'}`;
  } else {
    const f = pts[0][1], l = pts[pts.length - 1][1], ch = f ? l / f - 1 : null;
    body = `<div class="chart-head"><div><div class="big2">${money(l, M)}</div><div class="sub">${two ? 'value of your metals' : 'per ' + pname()}</div></div>
      <div class="r"><div class="${signCls(ch)}">${pct(ch)}</div><div class="sub">over ${state.range}</div></div></div>
      ${lineChart('metals', pts, two, M, state.range === '1W' || state.range === '1M' || state.range === '6M', ['Value', 'Paid (fees included)'])}
      <p class="sub" style="margin:6px 0 0">Daily prices for the last years (Yahoo Finance), monthly before that (DataHub).</p>`;
  }
  return `<div class="card"><div class="segs">${tabs}</div><div class="segs">${ranges}</div>${body}</div>`;
}
function renderMetals() {
  setTitle('Precious metals');
  const H = mcur(), hs = q("SELECT * FROM metal_holdings ORDER BY metal, COALESCE(purchase_date,'') DESC, abc(description)");
  let tv = 0, tc = 0, tvp = 0; for (const x of hs) { const st = holdingStats(x); if (st.valueM != null) { tv += st.valueM; if (st.costM != null) { tc += st.costM; tvp += st.valueM; } } }
  /* 1.30: summary: per metal, ounces, value, what you paid, the price per ounce against your average cost, and today's move */
  const per = {}, yd = dstr(dnum(today()) - 1);
  for (const x of hs) { const st = holdingStats(x), m = per[x.metal] = per[x.metal] || { oz: 0, v: 0, c: 0, n: 0 }; m.oz += st.ozMine; m.n++; if (st.valueM != null) { m.v += st.valueM; m.c += st.costM || 0; } }
  let day = 0; const mrows = METALS.filter(m => per[m.sym]).map(m => { const x = per[m.sym], spot = spotIn(m.sym, H), p0 = priceOn(m.sym, yd, H); if (spot != null && p0) day += (spot - p0) * x.oz;
    return [`${m.name} <small class="sub">${x.n} holding${x.n > 1 ? 's' : ''}</small>`, whole(x.v, H), '', `${x.oz.toFixed(x.oz < 10 ? 3 : 1)} oz · paid ${whole(x.c, H)}${x.c ? ` · <span class="${signCls(x.v - x.c)}">${pct(x.v / x.c - 1)}</span>` : ''}${x.oz && spot != null ? ` · your average ${money(x.c / x.oz, H, { dec: 0 })}/oz, now ${money(spot, H, { dec: 0 })}` : ''}`]; });
  let h = missingWarn() + (hs.length ? secSummary({ label: `Precious metals (${H})`, big: whole(tv, H), sub: [`${hs.length} holding${hs.length === 1 ? '' : 's'}`, day ? `<span class="${signCls(day)}">${sgnW(day, H)}</span> since yesterday's prices` : ''],
      stats: [['Paid (fees included)', whole(tc, H)], ['Up or down', sgnW(tvp - tc, H), signCls(tvp - tc)], ['Change', tc ? pct(tvp / tc - 1) : '—', signCls(tvp - tc)]], rows: mrows,
      foot: ['<a href="#" data-go="markets">Prices, sources and the price chart are under Prices ›</a>'] }) : `<h2 class="sect">Summary</h2><div class="card empty">No metals yet.</div>`)
    + `<h2 class="sect"${hs.length ? ` data-ftot="${esc(whole(tv, H))}"` : ''}>Your holdings</h2>`;
  if (!hs.length) h += `<div class="card empty">No metals yet.</div>`;
  for (const m of METALS) {
    const mine = hs.filter(x => x.metal === m.sym); if (!mine.length) continue;
    let oz = 0, val = 0, cost = 0;
    const items = mine.map(x => { const s = holdingStats(x); oz += s.ozMine; if (s.valueM != null) { val += s.valueM; cost += s.costM || 0; }
      return `<div class="txn" data-metal="${x.id}">
        <div class="txn-top"><span class="ticon">${metalIcon(x.metal, x.form, 24)}</span><span class="txn-date">${x.purchase_date ? fmtDate(x.purchase_date) : 'No date'}</span><span class="txn-desc">${esc(x.description || m.name)}</span></div>
        <div class="txn-body"><div class="sub">${FORMS[x.form] || 'Coin'} · ${fmtNum(x.quantity)} × ${fmtNum(x.weight)} ${x.unit === 'ozt' ? 'oz' : x.unit} · ${s.oz.toFixed(3)} oz pure<br>
          paid ${(x.currency || H) !== H && s.costM != null ? money(s.costM / (s.share || 1), H) + ' (' + money(s.cost, x.currency) + ')' : money(s.cost, x.currency)}${s.fees ? ' · fees ' + money(s.fees, x.currency) : ''}${s.share < 0.9999 ? ` · your share ${+(s.share * 100).toFixed(2)}%` : ''}</div>
        <div class="r"><div class="strongv">${s.valueM != null ? money(s.valueM, H) : money(s.value, x.currency)}</div>${(x.currency || H) !== H || s.share < 0.9999 ? `<div class="sub">${money(s.value, x.currency)}${s.share < 0.9999 ? ' whole' : ''}</div>` : ''}<div class="sub ${signCls(s.gain)}">${pct(s.gainPct)}</div></div></div></div>`; }).join('');   /* 1.56: in the same currency (and share) as the totals above it, so the rows add up */
    h += `<div class="card"><div class="phead"><span class="pbadge">${metalIcon(m.sym, 'coin', 30)}</span><div style="flex:1"><div class="row strong" style="padding:0"><span class="k">${m.name}</span><span class="v">${whole(val, H)}</span></div>
      <div class="sub">${oz.toFixed(3)} troy oz pure · paid ${whole(cost, H)} · <span class="${signCls(val - cost)}">${pct(cost ? (val - cost) / cost : null)}</span></div></div></div>
      <div class="txns">${items}</div></div>`;
  }
  h += `<button class="btn wide" data-act="add-metal">+ Add precious metal</button><button class="btn wide light" data-act="match-buys">Find these purchases in your accounts</button>`;
  h += linkedTxHtml('metal:%', 'Transactions linked to your metals');
  view().innerHTML = h;
}
function renderProperties() {
  setTitle('Real estate');
  const ps = q('SELECT * FROM properties ORDER BY abc(name)');
  let h = missingWarn(), propTot = '';
  if (ps.length) {   /* 1.25: totals, in your home currency, your share */
    const H = home(); let val = 0, inv = 0, perM = 0, inc = 0, miss = false;
    for (const p of ps) { const s = propertyStats(p), k = s.share, c = p.currency || H, cv = v => conv(v * k, c, H);
      const v = cv(s.value), i = cv(s.invested); if (v == null || i == null) { miss = true; continue; } val += v; inv += i; perM += cv(s.perMonth || 0) || 0; inc += cv(s.sumNet || 0) || 0; }
    const ch = inv ? val / inv - 1 : null;
    const y = +today().slice(0, 4), mo = +today().slice(5, 7); let rentM = 0, costM = 0, rented = 0, homes = 0, perRows = [];
    for (const p of ps) { const st = propertyStats(p), k = st.share, c = p.currency || H, yr0 = (st.rows || []).find(r => r.year === y), f = yr0 && yr0.months[mo - 1] || monthFlow(p, st.periods, st.items, y, mo - 1);   /* 1.51: with linked payments, as on the property's page */
      const now = st.periods.find(r => r.start_date <= today() && (!r.end_date || r.end_date >= today())); if (now) rented++; if (p.main_home) homes++;
      rentM += conv((f.rent + f.income) * k, c, H) || 0; costM += conv(f.costs * k, c, H) || 0;
      const v = conv(st.value * k, c, H), i0 = conv(st.invested * k, c, H); if (v != null) perRows.push([esc(p.name), whole(v, H), '', `${i0 ? `<span class="${signCls(v - i0)}">${pct(v / i0 - 1)}</span> · ` : ''}${p.main_home ? 'main home' : now ? 'rented ' + money(now.monthly_rent * k, c, { dec: 0 }) + ' a month' : 'not rented'}`, `data-prop="${p.id}"`]); }
    const netM = rentM - costM; propTot = whole(val, H);
    h += secSummary({ label: `Real estate (${H}${ps.some(p => shareOf(p) < 1) ? ', your share' : ''})`, big: whole(val, H),
      sub: [`${ps.length} propert${ps.length === 1 ? 'y' : 'ies'} · ${homes ? homes + ' main home · ' : ''}${rented} rented${ps.length - rented - homes > 0 ? `, ${ps.length - rented - homes} not rented` : ''}`],
      stats: [['Initial investment', whole(inv, H)], ['Up or down', sgnW(val - inv, H), signCls(val - inv)], ['Change', pct(ch), signCls(ch)]],
      rowsTitle: 'This month', rows: [['Rent and other income', whole(rentM, H), 'up'], ['Costs', costM ? '−' + whole(costM, H) : whole(0, H), costM ? 'down' : ''], ['<b>Net</b>', '<b>' + sgnW(netM, H) + '</b>', signCls(netM), val ? `${pct(netM * 12 / val)} a year on the value` : '']].concat(ps.length > 1 ? perRows : []),
      foot: [`Net rent and costs since you bought: ${sgnW(inc, H)}`, miss ? '<span class="warn-t">One property is not counted: an exchange rate is missing.</span>' : ''] });
    /* 1.35: the coming year, estimated */
    const FM = fcMonths(); let tr = 0, tc = 0, tv = 0, rowsN = '', rng = '';
    for (const p of ps) { const st = propertyStats(p), k = st.share, c = p.currency || H, n = propNext12(p, st, FM); rng = ymLabel(n.from) + ' – ' + ymLabel(n.to);
      const r1 = conv((n.rent + n.income) * k, c, H), c1 = conv(n.costs * k, c, H), v1 = conv(n.value * k, c, H); if (r1 == null || c1 == null) continue; tr += r1; tc += c1; tv += v1 || 0;
      rowsN += `<tr><td>${esc(p.name)}<div class="sub">rent <span class="up">${whole(r1, H)}</span> · costs <span class="down">${whole(c1, H)}</span>${n.empty > 0.05 ? ` · ${Math.round(n.empty * 10) / 10} month${Math.abs(n.empty - 1) < 0.05 ? '' : 's'} empty` : p.main_home ? ' · main home' : ''}</div></td><td class="n ${signCls(r1 - c1)}">${sgnW(r1 - c1, H)}</td><td class="n">${whole(v1, H)}<div class="sub">${n.g != null ? (n.g >= 0 ? '+' : '') + (n.g * 100).toFixed(1) + '%/yr' + (n.ghow === 'values' ? ' *' : '') : 'no growth'}</div></td></tr>`; }
    h += `<h2 class="sect" data-ftot="${esc(sgnW(tr - tc, H))}">Forecast <span class="sub">${fcLabel(FM)}</span></h2><div class="card">${fcChips()}<p class="sub" style="margin-top:8px">${rng}. Rent and costs as you entered them${+getSetting('fc_rise', '0') ? '' : ', with no increases'}; a rent with no end date is taken to go on; this year's costs count what you already paid. Values grow by the % you set, or * by the yearly rate from the price you paid to your latest value.</p>
      <label class="f frise"><span>Rent and costs rise by</span><input id="fc-rise" inputmode="decimal" value="${esc(getSetting('fc_rise', '0'))}"><span>% a year</span></label>
      <div class="tblwrap"><table class="n12t"><thead><tr><th>Property</th><th class="n">Net</th><th class="n">Value then</th></tr></thead><tbody>${rowsN}</tbody>
      <tfoot><tr><td>Total<div class="sub">rent <span class="up">${whole(tr, H)}</span> · costs <span class="down">${whole(tc, H)}</span></div></td><td class="n ${signCls(tr - tc)}">${sgnW(tr - tc, H)}</td><td class="n">${whole(tv, H)}<div class="sub ${signCls(tv - val)}">${sgnW(tv - val, H)}</div></td></tr></tfoot></table></div></div>`;

  }
  h += `<h2 class="sect"${propTot ? ` data-ftot="${esc(propTot)}"` : ''}>Your properties</h2>`;
  if (!ps.length) h += `<div class="card empty">No properties yet.</div>`;
  for (const p of ps) {
    const s = propertyStats(p), c = p.currency || home(), k = s.share;
    const n12 = propNext12(p, s, fcMonths());
    h += `<div class="card tap pcard ${rentNow(p, s.periods).on ? 'is-rented' : 'is-empty'}" data-prop="${p.id}"${p.color ? ` style="--tc:${p.color}"` : ''}><div class="phead"><span class="pbadge">${propIcon(p.type)}</span><div style="flex:1;min-width:0"><h3>${esc(p.name)} ${rentBadge(p, s.periods)}</h3>
      <div class="sub">${(PROP_TYPES[p.type] || PROP_TYPES.house)[0]}${p.address ? ' · ' + esc(p.address) : ''}${s.share < 1 ? ' · your share ' + shareLbl(p) : ''}</div></div></div>
      <div class="grid2" style="margin-top:10px">
        <div class="stat"><div class="k">Value${s.share < 1 ? ' (your share)' : ''}</div><div class="v">${whole(s.value * k, c)}</div></div>
        <div class="stat"><div class="k">Invested${s.share < 1 ? ' (your share)' : ''}</div><div class="v">${whole(s.invested * k, c)}</div></div>
        <div class="stat"><div class="k">Net per month</div><div class="v ${signCls(s.perMonth)}">${s.perMonth == null ? '—' : whole(s.perMonth * k, c)}</div></div>
        <div class="stat"><div class="k">${s.annual != null ? 'Per year, overall' : 'Overall return'}</div><div class="v ${signCls(s.overall)}">${pct(s.annual != null ? s.annual : s.overall)}</div></div>
      </div><div class="n12"><span class="k">Next ${fcLabel(n12.months)} (estimate)</span> rent ${whole((n12.rent + n12.income) * k, c)} · costs ${whole(n12.costs * k, c)} · <b class="${signCls(n12.net)}">net ${sgnW(n12.net * k, c)}</b></div></div>`;
  }
  h += `<button class="btn wide" data-act="add-property">+ Add property</button><button class="btn wide light" data-act="match-buys">Find these purchases in your accounts</button>`;
  view().innerHTML = h;
  const fr = document.getElementById('fc-rise'); if (fr) fr.onchange = () => { const v = num(fr.value); if (v == null || v < -20 || v > 30) { toast('A % between −20 and 30'); return; } setSetting('fc_rise', String(v)); save(); const st = view().scrollTop; render(); view().scrollTop = st; };
}
function renderProperty(id) {
  const p = q('SELECT * FROM properties WHERE id=?', [id])[0];
  if (!p) { state.propertyId = null; return renderProperties(); }
  setTitle(p.name, true);
  const s = propertyStats(p), c = p.currency || home(), k = s.share, sh = v => whole(v * k, c);
  const n12 = propNext12(p, s, fcMonths()), gr = growthRate(p, s);
  let h = `<div class="card"><div class="phead"><span class="pbadge">${propIcon(p.type)}</span><div><h3>${(PROP_TYPES[p.type] || PROP_TYPES.house)[0]} ${rentBadge(p, s.periods)}</h3>${p.address ? `<div class="sub">${esc(p.address)}</div>` : ''}</div></div>
    ${s.share < 1 ? `<div class="note" style="margin-top:10px">Your share is ${shareLbl(p)}${p.co_owners ? ' (owned with ' + esc(p.co_owners) + ')' : ''}: amounts show your share. Whole property value ${whole(s.value, c)}.</div>` : ''}
    <div class="row strong" style="margin-top:6px"><span class="k">Value (your estimate)</span><span class="v">${sh(s.value)}</span></div>
    <div class="row"><span class="k">Purchase price${p.purchase_costs ? ' + costs' : ''}</span><span class="v">${sh(s.invested)}</span></div>
    <div class="row"><span class="k">Value gain</span><span class="v ${signCls(s.valueGain)}">${sh(s.valueGain)}</span></div>
    <div class="row"><span class="k">Net cashflow, all time</span><span class="v ${signCls(s.sumNet)}">${sh(s.sumNet)}</span></div>
    ${s.perMonth != null ? `<div class="row"><span class="k">Net cashflow per month (last 12)</span><span class="v ${signCls(s.perMonth)}">${sh(s.perMonth)}</span></div>` : ''}
    <div class="row strong"><span class="k">Total return</span><span class="v ${signCls(s.gain)}">${sh(s.gain)} (${pct(s.overall)})</span></div>
    <div class="btns" style="margin:6px 0 2px"><button class="btn light small" data-act="asset-report" data-which="property:${p.id}">📊 Money report: in, out, taxes, capital gain</button></div>
    ${gr.g != null ? `<div class="row"><span class="k">Value growth ${gr.how === 'set' ? '(the % you set)' : `(from ${fmtDate(gr.from)} to your latest value)`}</span><span class="v ${signCls(gr.g)}">${gr.g >= 0 ? '+' : ''}${(gr.g * 100).toFixed(1)}% a year</span></div>` : ''}
    <div class="row"><span class="k">Next ${fcLabel(n12.months)}, estimate (${ymLabel(n12.from)} – ${ymLabel(n12.to)})</span><span class="v">rent ${sh(n12.rent + n12.income)} · costs ${sh(n12.costs)} · <b class="${signCls(n12.net)}">${n12.net >= 0 ? '+' : '−'}${sh(Math.abs(n12.net))}</b>${gr.g != null ? ` · value then ${sh(n12.value)}` : ''}</span></div>
    <div class="row">${fcChips('small')}</div>
    ${(() => { const cy = +today().slice(0, 4), yr = s.rows.find(r => r.year === cy); const pa = yr && yr.pa || {}; const ks = Object.keys(pa); if (!ks.length) return '';
      return `<div class="sumh" style="margin-top:12px">${cy}: planned and paid from your accounts</div>` + ks.map(k => { const x = pa[k], diff = x.paid + x.rest - x.plan;
        return `<div class="row"><span class="k">${esc(PITEMS[k][0])}<div class="sub">paid ${sh(x.paid)} so far (${x.n} month${x.n === 1 ? '' : 's'})${x.rest > 0.5 ? ` · ${sh(x.rest)} still to come` : ''}</div></span><span class="v">plan ${sh(x.plan)}${Math.abs(diff) >= 1 ? `<div class="sub ${diff > 0 === (PITEMS[k][1] === 'cost') ? 'down' : 'up'}">${diff > 0 ? '+' : '−'}${sh(Math.abs(diff))} against the plan</div>` : ''}</span></div>`; }).join(''); })()}
    ${s.annual != null ? `<div class="row"><span class="k">Per year, on average</span><span class="v ${signCls(s.annual)}">${pct(s.annual)}</span></div>` : ''}
    ${p.purchase_date ? `<div class="sub" style="margin-top:6px">Bought ${fmtDate(p.purchase_date)}${c !== home() ? ' · amounts in ' + c : ''}</div>` : ''}
    <div class="btns"><button class="btn light" data-act="edit-property" data-id="${p.id}">Edit</button><button class="btn light" data-act="dup-property" data-id="${p.id}">Duplicate</button></div></div>`;
  h = `<h2 class="sect" data-ftot="${esc(sh(s.value))}">Summary</h2>` + h + `<h2 class="sect">Cashflow <span class="sub">swipe for Monthly · Yearly · Costs</span></h2>` + cashflowCard(p, s, c, k).replace('<h2>Cashflow</h2>', '') + `<h2 class="sect">Money in and out</h2>`;
  /* rent periods */
  h += `<div class="card"><h2>Rent</h2>`;
  if (!s.periods.length) h += `<p class="sub">Add each rental: from when, to when (leave the end empty while it is still rented) and the rent per month. Months without rent show as empty.</p>`;
  else h += `<div class="txns">` + s.periods.slice().reverse().map(r => `<div class="txn" data-rent="${r.id}">
      <div class="txn-top"><span class="txn-date">${fmtDate(r.start_date)} – ${r.end_date ? fmtDate(r.end_date) : 'still rented'}</span><span class="txn-desc">${esc(r.tenant || 'Rental')}</span></div>
      <div class="txn-body"><div class="sub">Rent${s.share < 1 ? ' (whole property)' : ''}</div><div class="r"><div class="strongv">${money(r.monthly_rent, c, { dec: 0 })} <span class="freq">a month</span></div></div></div></div>`).join('') + `</div>`;
  { const ra = p.rent_account ? (q('SELECT name FROM accounts WHERE id=?', [p.rent_account])[0] || {}).name : null;
    const nAuto = q('SELECT COUNT(*) n FROM property_items WHERE property_id=? AND auto_account IS NOT NULL', [p.id])[0].n;
    h += (ra || nAuto) && p.rent_from ? `<div class="card note" style="margin:8px 0">🔁 <b>Added to Cash flow by itself</b>: ${ra ? `the rent on the ${ordinal(p.rent_day || 1)} into <b>${esc(ra)}</b>${shareOf(p) < 1 && p.rent_mode !== 'mine' ? ', and the other owner\'s share paid out' : ''}` : ''}${ra && nAuto ? ', ' : ''}${nAuto ? nAuto + ' cost' + (nAuto > 1 ? 's' : '') : ''}, as <i>expected</i> until it really happens (your bank file confirms it, or you tap it). <button class="linkbtn" data-act="rent-auto" data-id="${p.id}">Change</button></div>`
      : (s.periods.length || q("SELECT 1 FROM property_items WHERE property_id=? AND freq IN ('monthly','yearly')", [p.id]).length) && !p.main_home ? `<div class="card note" style="margin:8px 0"><b>No need to type the rent (and costs) twice.</b> Let the app add each month's rent, and costs like condo fees or insurance, to Cash flow by itself, as expected until the bank confirms it. <div class="btns" style="margin-top:6px"><button class="btn small" data-act="rent-auto" data-id="${p.id}">🔁 Set it up</button></div></div>` : ''; }
  if (s.owner) { const o = s.owner, who = esc(p.coowner || 'the other owner'), r = o.rest;   /* 2.0: settling with the other owner */
    h += `<div class="card note" style="margin:8px 0">🤝 <b>With ${who}</b> since ${fmtDate(o.from + '-01')}: their share of what is left (rent less costs) is <b>${money(o.due, c)}</b>; paid or scheduled <b>${money(o.paid, c)}</b>.
      <div style="margin-top:4px">${Math.abs(r) < 0.5 ? '✓ Settled' : r > 0 ? `You still owe them <b class="down">${money(r, c)}</b>` : `They owe you <b class="up">${money(-r, c)}</b>`}</div><div class="sub">You manage it: all rent and costs go through your accounts; their share is paid after the costs.</div></div>`; }
  h += `<button class="btn wide light" data-act="add-rent" data-id="${p.id}">+ Add rent period</button></div>`;
  /* costs and other income */
  h += `<div class="card"><h2>Costs & other income</h2>`;
  if (!s.items.length) h += `<p class="sub">Add what this property costs: condo fees, insurance, taxes, repairs… For each one you choose whether it is paid every month, every year, or once.</p>`;
  else h += `<div class="txns">` + s.items.slice().sort((a, b) => (b.start_date || '') < (a.start_date || '') ? -1 : 1).map(it => { const meta = PITEMS[it.kind] || PITEMS.other_cost, inc = meta[1] === 'income';
    return `<div class="txn${inc ? ' inc' : ' cost'}" data-item="${it.id}">
      <div class="txn-top"><span class="txn-date">${it.freq === 'once' ? fmtDate(it.start_date) : (it.start_date ? 'from ' + fmtDate(it.start_date, true) : 'from purchase') + (it.end_date ? ' to ' + fmtDate(it.end_date, true) : '')}</span><span class="txn-desc">${esc(meta[0])}</span></div>
      <div class="txn-body"><div class="sub">${esc(it.note || (inc ? 'Income' : 'Cost'))}${it.freq === 'yearly' ? ' · ' + money(it.amount / 12, c, { dec: 0 }) + ' a month' : it.freq === 'monthly' ? ' · ' + money(it.amount * 12, c, { dec: 0 }) + ' a year' : ''}</div>
      <div class="r"><div class="strongv ${inc ? 'up' : ''}">${inc ? '+' : '−'}${money(it.amount, c, { dec: 0 })} <span class="freq">${FREQ[it.freq] || ''}</span></div></div></div></div>`; }).join('') + `</div>`;
  h += `<button class="btn wide light" data-act="add-item" data-id="${p.id}">+ Add cost or income</button></div>`;
  /* value history */
  const vals = q('SELECT * FROM property_values WHERE property_id=? ORDER BY date DESC, id DESC', [p.id]);
  h += `<h2 class="sect">Value over time</h2><div class="card">` + (vals.length ? `<div class="txns">` + vals.map(r => `<div class="txn" data-pval="${r.id}"><div class="txn-top"><span class="txn-date">${fmtDate(r.date)}</span><span class="txn-desc">${esc(r.note || 'Your estimate')}</span></div>
      <div class="txn-body"><div class="sub">${s.share < 1 ? 'whole property' : ''}</div><div class="r"><div class="strongv">${money(r.value, c, { dec: 0 })}</div></div></div></div>`).join('') + `</div>` : '<p class="sub">Add what you think it is worth now and then; the value between dates is drawn as a straight line.</p>') +
    `<button class="btn wide light" data-act="add-pvalue" data-id="${p.id}">+ Update value</button></div>`;
  h += linkedTxHtml('property:' + p.id, 'Transactions linked to this property <span class="sub">counted in its cashflow</span>') + `<button class="btn wide light" data-act="add-tx" data-link="property:${p.id}">+ Transaction for this property</button>`;
  view().innerHTML = h; bindCashflow();
}
/* Cashflow box: Monthly / Yearly / Costs pages, swiped or chosen above */
function cashflowCard(p, s, c, k) {
  if (!s.rows.length) return `<div class="card"><h2>Cashflow</h2><p class="sub">Add rent periods and costs below to see the money coming in and going out, month by month and year by year.</p></div>`;
  const years = s.rows.map(r => r.year), nowY = new Date().getFullYear();
  if (!state.cfYear || !years.includes(state.cfYear)) state.cfYear = years.includes(nowY) ? nowY : years[years.length - 1];
  const yr = s.rows.find(r => r.year === state.cfYear), sh = v => whole(v * k, c), i = years.indexOf(state.cfYear);
  const ysel = `<div class="ysel"><button data-cfy="${years[i - 1] || ''}"${i > 0 ? '' : ' disabled'} aria-label="Previous year">‹</button><b>${state.cfYear}</b><button data-cfy="${years[i + 1] || ''}"${i < years.length - 1 ? '' : ' disabled'} aria-label="Next year">›</button></div>`;
  /* monthly */
  const maxAbs = Math.max(1, ...yr.months.map(f => Math.abs(f.net)));
  const bars = `<div class="mbars">${yr.months.map((f, m) => `<div class="mb${f.future ? ' fut' : ''}${!f.owned ? ' none' : ''}"><div class="mbt">${f.net > 0 ? `<i class="pos" style="height:${(f.net / maxAbs * 100).toFixed(1)}%"></i>` : ''}</div><div class="mbb">${f.net < 0 ? `<i class="neg" style="height:${(-f.net / maxAbs * 100).toFixed(1)}%"></i>` : ''}</div><span>${MONTHS[m][0]}</span></div>`).join('')}</div>`;
  const mrows = yr.months.map((f, m) => !f.owned ? '' : `<div class="cfrow${f.future ? ' fut' : ''}"><span class="cfm">${MONTHS[m]}${f.future ? '<small>expected</small>' : ''}${f.empty >= 0.05 ? `<small class="warn-t">${f.empty >= 0.95 ? 'empty' : Math.round(f.empty * 100) + '% empty'}</small>` : ''}</span>
      <span class="cfin">${sh(f.rent + f.income)}</span><span class="cfout">−${sh(f.costs).replace('-', '')}</span><span class="cfnet ${signCls(f.net)}">${sh(f.net)}</span></div>`).join('');
  const monthly = `${ysel}${bars}<div class="cfhead"><span></span><span>In</span><span>Out</span><span>Net</span></div>${mrows}
    <div class="cfrow tot"><span class="cfm">${yr.current ? 'So far' : 'Year'}</span><span class="cfin">${sh(yr.rent + yr.income)}</span><span class="cfout">−${sh(yr.costs).replace('-', '')}</span><span class="cfnet ${signCls(yr.net)}">${sh(yr.net)}</span></div>
    ${yr.current ? `<p class="sub" style="margin:6px 0 0">Whole year expected: net ${sh(yr.fullNet)}.</p>` : ''}`;
  /* yearly */
  const yearly = s.rows.slice().reverse().map(r => `<div class="yrow" data-cfy="${r.year}">
      <div class="yt"><b>${r.year}</b>${r.current ? '<span class="sub"> so far</span>' : ''}<span class="yn ${signCls(r.net)}">${sh(r.net)}</span></div>
      <div class="sub">In ${sh(r.rent + r.income)} · Out ${sh(r.costs)}${r.empty >= 0.05 ? ` · <span class="warn-t">${r.empty.toFixed(1).replace('.0', '')} mo empty</span>` : ''}</div>
      <div class="ystats"><span>Cash return <b class="${signCls(r.cash)}">${pct(r.cash)}</b></span><span>Value <b class="${signCls(r.valChange)}">${r.valChange == null ? '—' : (r.valChange >= 0 ? '+' : '') + sh(r.valChange)}</b></span><span>Total <b class="${signCls(r.total)}">${pct(r.total)}</b></span></div></div>`).join('');
  /* where the money goes (selected year) */
  const kinds = Object.entries(yr.byKind).filter(([kk]) => pmeta(kk)[1] === 'cost').sort((a, b) => b[1] - a[1]);
  const totalCost = kinds.reduce((a, [, v]) => a + v, 0) || 1;
  const costs = `${ysel}<div class="alloc">${kinds.length ? kinds.map(([kk, v]) => `<div class="arow"><span class="sw cat-p" style="opacity:${0.35 + 0.65 * v / totalCost}"></span><span class="al">${esc(pmeta(kk)[0])}<span class="sub">${sh(v / 12)} a month on average</span></span><span class="av">${sh(v)}</span><span class="ap">${Math.round(v / totalCost * 100)}%</span></div>`).join('') : '<p class="sub">No costs entered for this year.</p>'}</div>`;
  const pages = [['Monthly', monthly], ['Yearly', `<div class="ylist">${yearly}</div><p class="sub" style="margin:8px 0 0">Cash return = net ÷ what you invested. Total also counts the change in value.</p>`], ['Costs', costs]];
  state.cfPage = state.cfPage || 0;
  return `<div class="card cfc"><h2>Cashflow</h2><div class="segs cftabs">${pages.map(([l], j) => `<button class="seg${j === state.cfPage ? ' on' : ''}" data-cfp="${j}">${l}</button>`).join('')}</div>
    <div class="hero-scroll" id="cfS">${pages.map(([, body]) => `<section class="cfpage">${body}</section>`).join('')}</div></div>`;
}
function bindCashflow() {
  const s = document.getElementById('cfS'); if (!s) return;
  s.scrollLeft = (state.cfPage || 0) * s.clientWidth; fitSwipe(s, state.cfPage || 0);
  s.addEventListener('scroll', () => { const i = Math.round(s.scrollLeft / s.clientWidth); if (i !== state.cfPage) { state.cfPage = i; fitSwipe(s, i);
    document.querySelectorAll('.cftabs .seg').forEach((b, j) => b.classList.toggle('on', j === i)); } }, { passive: true });
}
function itemForm(propertyId, itemId, copyOf) {
  const p = q('SELECT * FROM properties WHERE id=?', [propertyId])[0]; if (!p) return;
  const it = itemId ? q('SELECT * FROM property_items WHERE id=?', [itemId])[0] : copyOf || { kind: 'condo_fees', freq: null, start_date: p.purchase_date || today() };
  const c = p.currency || home();
  openSheet(`<h2>${itemId ? 'Edit' : 'Add'} cost or income</h2>
    <label class="f"><span>What is it?</span><select name="kind">${Object.entries(PITEMS).map(([kk, [l]]) => `<option value="${kk}"${kk === it.kind ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    ${field('amount', 'Amount (' + c + ', whole property)', it.amount)}
    <div class="f"><span class="flabel">How often is it paid?</span><div class="freqs">${Object.entries({ monthly: 'Every month', yearly: 'Every year', once: 'Once' }).map(([f, l]) => `<label class="freqo"><input type="radio" name="freq" value="${f}"${f === it.freq ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
    <div class="f2" id="dates">${field('start_date', 'From', it.start_date, 'type="date"')}${field('end_date', 'Until (empty: still paid)', it.end_date, 'type="date"')}</div>
    ${field('note', 'Note (optional)', it.note, 'autocomplete="off"')}
    <div class="preview" id="pv"></div>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${itemId && it.freq !== 'once' ? `<div class="card note" style="margin:8px 0">💡 <b>The amount changed?</b> Changing it above changes every month since “From”, the past too. To keep the past as it was: <button type="button" class="linkbtn" data-f="newamt">New amount from a date…</button> (this one ends the day before, a new one starts${it.auto_account ? ', still added by itself' : ''}).</div>` : ''}
    ${itemId ? '<div class="btns"><button class="btn light" data-f="dup">Duplicate</button><button class="btn danger" data-f="delete">Delete</button></div>' : ''}`, box => {
    const sync = () => { const d = formData(box), once = d.freq === 'once';
      box.querySelector('#dates').querySelectorAll('label.f')[0].querySelector('span').textContent = once ? 'Date paid' : 'From';
      box.querySelector('#dates').querySelectorAll('label.f')[1].style.display = once ? 'none' : '';
      const a = num(d.amount);
      box.querySelector('#pv').innerHTML = !d.freq ? '<b>Choose how often it is paid.</b>' : !(a > 0) ? 'Enter the amount.'
        : d.freq === 'monthly' ? `${money(a, c, { dec: 0 })} every month = ${money(a * 12, c, { dec: 0 })} a year`
        : d.freq === 'yearly' ? `${money(a, c, { dec: 0 })} a year = about ${money(a / 12, c, { dec: 0 })} a month`
        : `${money(a, c, { dec: 0 })} once, counted in the month it was paid`; };
    box.oninput = sync; box.onchange = sync; sync();
    box.onclick = e => { const a = e.target.dataset.f; if (!a) return;
      if (a === 'cancel') return closeSheet();
      if (a === 'dup') { const cp = Object.assign({}, it); delete cp.id; return itemForm(propertyId, null, cp); }
      if (a === 'newamt') return itemNewAmount(p, it);
      if (a === 'delete') { ask('Delete this item?').then(y => { if (!y) return; run('DELETE FROM property_items WHERE id=?', [itemId]); save(); closeSheet(); render(); }); return; }
      const d = formData(box), amt = num(d.amount);
      if (!d.freq) return bad('Choose how often it is paid: every month, every year or once.');
      if (!(amt > 0)) return bad('Enter the amount.');
      if (d.freq === 'once' && !/^\d{4}-\d{2}-\d{2}$/.test(d.start_date)) return bad('Enter the date it was paid.');
      if (d.end_date && d.start_date && d.end_date < d.start_date) return bad('The end date is before the start date.');
      const vals = [d.kind, amt, d.freq, d.start_date || null, d.freq === 'once' ? null : (d.end_date || null), d.note.trim()];
      if (itemId) run('UPDATE property_items SET kind=?,amount=?,freq=?,start_date=?,end_date=?,note=? WHERE id=?', vals.concat([itemId]));
      else run('INSERT INTO property_items(property_id,kind,amount,freq,start_date,end_date,note) VALUES(?,?,?,?,?,?,?)', [propertyId].concat(vals));
      save(); closeSheet(); render(); };
  });
}
/* 1.64: a cost changes from a date on: the old one ends the day before, a new one starts (the past stays as it was) */
function itemNewAmount(p, it) {
  const c = p.currency || home(), meta = PITEMS[it.kind] || PITEMS.other_cost, k = shareOf(p);
  openSheet(`<h2>New amount: ${esc(it.note || meta[0])}</h2><p class="sub" style="margin-top:0">Now ${money(it.amount, c)} ${FREQ[it.freq]}${it.start_date ? ' since ' + fmtDate(it.start_date) : ''}. Before the date you choose, nothing changes.</p>
    <div class="f2">${field('amt', 'New amount (' + c + ', whole property)', '', 'inputmode="decimal"')}${field('from', 'From', today().slice(0, 8) + '01', 'type="date"')}</div>
    <div class="btns"><button class="btn" data-f="ok">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      const d = formData(box), amt = num(d.amt);
      if (!(amt > 0)) return bad('Enter the new amount.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.from)) return bad('Choose the date it starts.');
      if (it.start_date && d.from <= it.start_date) return bad('That is not after ' + fmtDate(it.start_date) + ', when this one starts. To change the whole thing, change the amount on the form itself.');
      if (it.end_date && d.from > it.end_date) return bad('This one already ended on ' + fmtDate(it.end_date) + '.');
      run('UPDATE property_items SET end_date=? WHERE id=?', [dstr(dnum(d.from) - 1), it.id]);
      run('INSERT INTO property_items(property_id,kind,amount,freq,start_date,end_date,note,auto_account,auto_day,auto_due,auto_last) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
        [it.property_id, it.kind, amt, it.freq, d.from, it.end_date || null, it.note, it.auto_account, it.auto_day, it.auto_due, it.auto_last]);
      const nid = q('SELECT last_insert_rowid() id')[0].id;
      /* expected entries already added from that date (not confirmed yet) take the new amount */
      let n = 0;
      for (const t of q("SELECT id, import_id FROM transactions WHERE import_id LIKE ? AND nobal=1 AND amount>0 AND date>=?", ['pitem:' + it.id + ':%', d.from])) {
        run('UPDATE transactions SET amount=?, import_id=? WHERE id=?', [Math.round(amt * k * 100) / 100, t.import_id.replace('pitem:' + it.id + ':', 'pitem:' + nid + ':'), t.id]); n++; }
      save(); closeSheet(); toast(`${money(amt, c)} from ${fmtDate(d.from)}${n ? ` · ${n} expected entr${n > 1 ? 'ies' : 'y'} updated` : ''}`); render(); };
  });
}
function propertyValueForm(propertyId, valId) {
  const p = q('SELECT * FROM properties WHERE id=?', [propertyId])[0]; if (!p) return;
  const r = valId ? q('SELECT * FROM property_values WHERE id=?', [valId])[0] : { date: today() };
  openSheet(`<h2>${esc(p.name)}: ${valId ? 'edit' : 'new'} value</h2>
    <div class="f2">${field('date', 'Date', r.date, 'type="date"')}${field('value', 'Worth (' + (p.currency || home()) + ', whole property)', r.value)}</div>
    ${field('note', 'Note (optional)', r.note, 'autocomplete="off" placeholder="e.g. municipal assessment, agent estimate"')}
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${valId ? '<div class="btns"><button class="btn danger" data-f="delete">Delete</button></div>' : ''}`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'delete') { ask('Delete this value?').then(y => { if (!y) return; run('DELETE FROM property_values WHERE id=?', [valId]); save(); closeSheet(); render(); }); return; }
      const d = formData(box), v = num(d.value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return bad('Enter the date.');
      if (!(v > 0)) return bad('Enter the value.');
      if (valId) run('UPDATE property_values SET date=?,value=?,note=? WHERE id=?', [d.date, v, d.note.trim(), valId]);
      else run('INSERT INTO property_values(property_id,date,value,note) VALUES(?,?,?,?)', [propertyId, d.date, v, d.note.trim()]);
      save(); closeSheet(); render(); };
  });
}

/* ---------------- bank accounts & cash ---------------- */
function renderAccounts() {
  setTitle('Bank accounts & cash');
  state.txAcct = '';
  const H = home(), as = q('SELECT * FROM accounts ORDER BY type, abc(name)');
  let h = missingWarn() + simCard(), total = 0, yearly = 0;
  const groups = {};
  for (const a of as) { const g = acctOpen(a) ? a.type : '_off'; (groups[g] = groups[g] || []).push(a); }
  let body = '';
  let owed = 0;
  let offBody = '', seenOff = false;
  for (const [type, label] of Object.entries(ACCT_TYPES).concat([['_off', 'Hidden and closed']])) {
    const list = groups[type]; if (!list) continue; if (type === '_off') { offBody = body; body = ''; seenOff = true; }
    let gsum = 0; const rowsH = list.map(a => {
      const b = acctBalance(a.id), c = a.currency || H, share = shareOf(a), cr = a.type === 'credit';
      const mine = b ? b.balance * share : null, hv = conv(mine, c, H); if (hv != null && !a.no_total) { total += hv; gsum += hv; if (hv < 0) owed -= hv; }   /* 1.51: every account below zero, as on Overview */
      if (mine != null && a.interest_rate && !cr && !a.no_total) yearly += conv(mine * a.interest_rate / 100, c, H) || 0;
      const used = cr && a.credit_limit > 0 && b ? -b.balance / a.credit_limit : null;
      const ex = cardExpiry(a), sub = [b ? (cr ? 'owed, ' : '') + fmtDate(b.date) : 'no balance yet', ex ? (ex.gone ? 'expired ' : 'expires ') + ex.label : '', a.institution, a.interest_rate && !cr ? a.interest_rate + '%' : '', shareOf(a) < 1 ? 'your share ' + shareLbl(a) : ''].filter(Boolean).map(esc).join(' · ');
      return `<div class="arowx${acctOpen(a) ? '' : ' offacct'}${a.color ? ' icol' : ''}" data-acct="${a.id}"${a.color ? ` style="--ic:${a.color}"` : ''}><div class="al"><div class="an">${esc(a.name)}${a.status === 'closed' ? ' <span class="badge">closed</span>' : a.status === 'hidden' ? ' <span class="badge">hidden</span>' : ''}${a.no_total ? ' <span class="badge nototal" title="Left out of the totals">⊘ not in totals</span>' : ''}</div><div class="sub">${sub}</div>
        ${(() => { const bi = borrowInfo(a, b); if (!bi) return ''; return `<div class="sub">${bi.kind}${bi.lim ? ` limit ${money(bi.lim, c)} · <b class="${bi.avail < 0 ? 'down' : 'up'}">${money(bi.avail, c)} available</b>` : ''}${bi.owed > 0.005 ? ` · <b class="down">${money(bi.owed, c)} used</b>${bi.monthly ? ` · about ${money(bi.monthly, c)} interest a month` : ''}` : ''}</div>`; })()}
        ${cr && a.credit_limit ? `<div class="sub">limit ${money(a.credit_limit, c, { dec: 0 })}${b ? ` · <b class="${a.credit_limit + b.balance < 0 ? 'down' : 'up'}">${money(a.credit_limit + b.balance, c, { dec: 0 })} left</b>` : ''}</div>` : ''}</div>
        <div class="ar"><div class="av${mine < 0 ? ' down' : ''}${a.no_total ? ' nototv' : ''}">${mine == null ? '—' : money(mine, c)}</div>${c !== H && hv != null ? `<div class="sub">${money(hv, H)}</div>` : ''}${used != null ? `<div class="sub${used > .7 ? ' down' : ''}">${Math.round(used * 100)}% used</div>` : ''}</div>
        ${used != null ? limitBar(used) : ''}</div>`; }).join('');
    body += `<div class="card acard${folded().has('accounts:grp:' + type) ? ' folded' : ''}" data-t="${type}"><h2 class="gh" data-agrp="${type}" title="Fold or unfold"><span class="ghl"><span class="gbadge">${acctIcon(type)}</span><span class="gname">${ACCT_GROUP[type] || label}</span>${list.length > 1 ? `<span class="gcount">${list.length}</span>` : ''}</span><span class="gt ${gsum < -0.005 ? 'down' : ''}">${list.some(x => x.no_total) ? `<small class="sub" title="Left out of this total">⊘ ${list.filter(x => x.no_total).length} left out</small> ` : ''}${money(gsum, H)}</span><svg class="gfold" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></h2><div class="alist">${rowsH}</div></div>`;
  }
  h += `<h2 class="sect">Total</h2><div class="card hero"><div class="label">Cash & bank (${H})</div><div class="big">${whole(total, H)}</div>
    ${owed > 0.005 ? `<div class="sub">${whole(total + owed, H)} in accounts and cash, less ${whole(owed, H)} owed</div>` : ''}
    ${yearly ? `<div class="sub">About ${whole(yearly, H)} interest a year</div>` : ''}</div>`;
  { /* 1.30: summary */
    const open = as.filter(acctOpen), nB = open.filter(a => a.type !== 'credit' && a.type !== 'cash').length, nC = open.filter(a => a.type === 'credit').length, nK = open.filter(a => a.type === 'cash').length;
    let limit = 0, used = 0; for (const a of open.filter(x => x.type === 'credit' && x.credit_limit > 0)) { const b = acctBalance(a.id); limit += conv(a.credit_limit, a.currency || H, H) || 0; used += Math.max(0, -(conv(b ? b.balance : 0, a.currency || H, H) || 0)); }
    const [ma, mb] = cfPeriod(1), S = spendBy(ma, mb), [qa] = cfPeriod(3), S3 = spendBy(qa, mb);
    const off = open.filter(a => reconPeriods(a).some(pOff)), waits = open.reduce((n, a) => { const pf = pendFrom(a.id); return n + (pf ? q('SELECT * FROM transactions WHERE (account_id=? OR to_account_id=?) AND date>=?', [a.id, a.id, pf]).filter(t => isWaiting(t, a.id)).length : 0); }, 0);
    const exp = typeof expiringCards === 'function' ? expiringCards() : [];
    h = h.replace(/<h2 class="sect">Total<\/h2><div class="card hero">[\s\S]*$/, '') + secSummary({
      label: `Cash & bank (${H})`, big: whole(total, H),
      sub: [`${open.length} account${open.length === 1 ? '' : 's'}: ${[nB && nB + ' bank', nC && nC + ' credit card' + (nC > 1 ? 's' : ''), nK && nK + ' cash'].filter(Boolean).join(', ')}`],
      stats: [['In accounts', whole(total + owed, H)], ['Owed',  owed > 0.005 ? '−' + whole(owed, H) : whole(0, H), owed > 0.005 ? 'down' : ''], limit ? ['Credit left', whole(Math.max(0, limit - used), H) + ` <small>(${Math.round(used / limit * 100)}% used)</small>`, used / limit > 0.7 ? 'down' : ''] : ['Interest a year', yearly ? '≈ ' + whole(yearly, H) : '—']],
      rowsTitle: 'Money in and out',
      rows: [['This month', sgnW(S.moneyIn - S.moneyOut, H), signCls(S.moneyIn - S.moneyOut), `in ${whole(S.moneyIn, H)} · out ${whole(S.moneyOut, H)}`, 'data-go="money"'],
             ['3-month average', sgnW((S3.moneyIn - S3.moneyOut) / 3, H), signCls(S3.moneyIn - S3.moneyOut), `in ${whole(S3.moneyIn / 3, H)} · out ${whole(S3.moneyOut / 3, H)}`, 'data-go="money"']],
      foot: [limit && yearly ? `About ${whole(yearly, H)} interest a year on savings` : '',
             off.length ? `<span class="tap warn-t" data-act="recon" data-id="">⚠ ${off.length} account${off.length > 1 ? 's do' : ' does'} not match the bank: Reconcile ›</span>` : (open.length ? '<span class="up">✓ Every account matches the bank</span>' : ''),
             waits ? `${waits} entr${waits === 1 ? 'y' : 'ies'} not in a bank file yet` : '',
             exp.length ? `<span class="warn-t">${exp.map(([a, e]) => esc(a.name) + (e.gone ? ' expired' : ' expires ' + e.label)).join(' · ')}</span>` : '']
    });
  }
  let offSum = 0; for (const a of groups._off || []) { const b = acctBalance(a.id), hv = b && !a.no_total ? conv(b.balance * shareOf(a), a.currency || H, H) : null; if (hv != null) offSum += hv; }
  h += `<h2 class="sect"${as.length ? ` data-ftot="${esc(whole(total - offSum, H))}"` : ''}>Your accounts</h2>`;
  if (seenOff) { const off = body; body = offBody; offBody = off; }   /* body = the open ones; offBody = hidden and closed */
  h += as.length ? (body || '<div class="card empty">Every account is hidden or closed.</div>') : `<div class="card empty">No accounts yet. Add your chequing and savings accounts, credit cards, and cash on hand.</div>`;
  if (offBody) h += `<h2 class="sect" data-fdef="1" data-ftot="${esc(whole(offSum, H))}">Hidden and closed <span class="sub">${(groups._off || []).length} · still counted if they hold money</span></h2>` + offBody;
  h += `<button class="btn wide" data-act="add-account">+ Add account</button>`;
  if (as.length) h += `<button class="btn wide light" data-act="recon" data-id="">Reconcile with the bank</button>`;
  view().innerHTML = h;
}
/* does a balance check agree with your transactions since the check before it? */
function reconcile(acct, r, prev) {   /* 2.2: the same calculation as Reconcile (one place); null only when there is nothing to compare with */
  BALC = {}; const p = reconPeriods(acct).find(x => x.check.id === r.id); if (!p) return null;
  if (p.unknown) return { unknown: true, n: p.n };
  return { expected: p.expected, diff: p.gap, n: p.n, noStart: p.noStart };
}
function reconLine(acct, rc) {
  if (!rc) return '<div class="recon">Not compared yet: there is no earlier balance or transaction to compare it with.</div>';
  const c = acct.currency || home(), cr = acct.type === 'credit';
  if (rc.unknown) return '<div class="recon bad">Cannot be checked yet: a transfer between currencies has no amount received. Open it and enter what arrived.</div>';
  if (Math.abs(rc.diff) < 0.01) return `<div class="recon ok">✓ Agrees with your ${rc.n} transaction${rc.n > 1 ? 's' : ''} since the check before</div>`;
  const more = cr ? rc.diff < 0 : rc.diff > 0;
  if (acct.type === 'cash') return `<div class="recon bad">You counted ${money(Math.abs(rc.diff), c)} ${more ? 'more' : 'less'} than your records${more ? '' : ': cash spent and not written down?'}</div>`;
  return `<div class="recon bad">${cr ? 'The bank says you owe' : 'The bank shows'} ${money(Math.abs(rc.diff), c)} ${more ? 'more' : 'less'} than your transactions add up to: one may be missing or entered twice.</div>`;
}
/* you counted your wallet and have less than your records say: record the gap as cash spending, in one tap */
function offerCashSpending(accountId) {
  const a = q('SELECT * FROM accounts WHERE id=?', [accountId])[0]; if (!a) return;
  const bs = q('SELECT * FROM account_balances WHERE account_id=? AND (compare IS NULL OR compare=0) ORDER BY date DESC, id DESC LIMIT 2', [accountId]);
  if (!bs.length) return; const prev = bs[1] || { date: '0000-00-00', balance: 0, created: 0 }, rc = reconcile(a, bs[0], prev);
  const exp = rc ? rc.expected : prev.balance, gap = exp - bs[0].balance;
  if (!(gap > 0.009)) return;
  setTimeout(() => ask(`You have ${money(gap, a.currency || home())} less cash than your records. Record it as cash spending (not itemised)?`, 'Record it').then(y => { if (!y) return;
    const cat = (q("SELECT id FROM categories WHERE parent_id IS NULL AND name='Cash spending'")[0] || {}).id || null;
    run('INSERT INTO transactions(account_id,date,kind,amount,category_id,payee,note,created) VALUES(?,?,?,?,?,?,?,?)', [accountId, bs[0].date, 'out', +gap.toFixed(2), cat, 'Cash spending', 'Not itemised (from counting your cash)', (bs[0].created || Date.now()) - 1]);
    save(); toast('Recorded'); render(); }), 400);
}
function lastReconText(accountId) {   /* for the message after a new balance check */
  const a = q('SELECT * FROM accounts WHERE id=?', [accountId])[0]; if (!a) return '';
  const bs = q('SELECT * FROM account_balances WHERE account_id=? AND (compare IS NULL OR compare=0) ORDER BY date DESC, id DESC LIMIT 2', [accountId]);
  const rc = bs[0] ? reconcile(a, bs[0], bs[1]) : null; if (!rc) return ' · not compared yet (nothing before it to compare with)';
  if (rc.unknown) return ' · cannot be checked yet (a transfer between currencies has no amount received)';
  if (a.type === 'cash') return Math.abs(rc.diff) < 0.01 ? ' · matches your records ✓' : '';
  return Math.abs(rc.diff) < 0.01 ? ' · agrees with your transactions ✓' : ` · differs by ${money(Math.abs(rc.diff), a.currency || home())} from your transactions`;
}
const ACCT_ICON = { loc: '<path d="M4 18h16M6 18V10M10 18V10M14 18V10M18 18V10M3 9l9-5 9 5"/><path d="M9 6.5h6"/>', cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/>', credit: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 9.5h19M6 15h4"/>',
  chequing: '<path d="M3 9.5 12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>', savings: '<path d="M3 9.5 12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>', gic: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', other: '<rect x="4" y="4" width="16" height="16" rx="3"/>' };
const acctIcon = t => `<svg class="gico" viewBox="0 0 24 24" aria-hidden="true">${ACCT_ICON[t] || ACCT_ICON.other}</svg>`;
function limitBar(used) { const u = Math.max(0, Math.min(1, used)); return `<div class="limitbar${used > .7 ? ' hi' : ''}"><i style="width:${(u * 100).toFixed(1)}%"></i></div>`; }
function renderAccount(id) {
  const a = q('SELECT * FROM accounts WHERE id=?', [id])[0];
  if (!a) { state.accountId = null; return renderAccounts(); }
  setTitle(a.name, true);
  const c = a.currency || home(), cr = a.type === 'credit', isCash = a.type === 'cash', bs = q('SELECT * FROM account_balances WHERE account_id=? ORDER BY date DESC, id DESC', [id]);
  const share = shareOf(a), b = acctBalance(id);
  let h;
  if (cr) {
    const owed = b ? -b.balance : 0, lim = a.credit_limit || 0, used = lim ? owed / lim : null;
    h = `<div class="card hero"><div class="label">Credit card${a.institution ? ' · ' + esc(a.institution) : ''}</div>
      <div class="big ${owed > 0 ? 'down' : ''}">${b ? money(owed, c) : '—'}</div><div class="sub">owed${b ? ' as of ' + fmtDate(b.date) : ''}${share < 1 ? ' · your share ' + shareLbl(a) + ': ' + money(owed * share, c) : ''}</div>
      ${lim ? `${limitBar(used)}<div class="ie3" style="margin-top:10px"><div class="stat"><div class="k">Limit</div><div class="v">${money(lim, c, { dec: 0 })}</div></div><div class="stat"><div class="k">Available</div><div class="v ${lim - owed < 0 ? 'down' : 'up'}">${money(lim - owed, c, { dec: 0 })}</div></div><div class="stat"><div class="k">Used</div><div class="v ${used > .7 ? 'down' : ''}">${Math.round(used * 100)}%</div></div></div>` : '<p class="sub">Add the credit limit (Edit) to see what is still available.</p>'}
      ${a.interest_rate ? `<div class="sub" style="margin-top:8px">${a.interest_rate}% interest a year on what is not paid in time</div>` : ''}
      ${(() => { const e = cardExpiry(a); return e ? `<div class="sub${e.soon ? ' down' : ''}" style="margin-top:6px">${e.gone ? 'Expired' : 'Expires'} ${e.label}${e.soon && !e.gone ? ` · in ${e.days} day${e.days === 1 ? '' : 's'}` : ''}</div>` : ''; })()}
      <div class="btns"><button class="btn" data-act="add-tx" data-acct-id="${a.id}">+ Expense</button><button class="btn light" data-act="pay-card" data-id="${a.id}">Pay the card</button></div>
      <div class="btns"><button class="btn light" data-act="add-balance" data-id="${a.id}">Statement / what you owe</button><button class="btn light" data-act="bank-import" data-id="${a.id}">Import bank file</button></div>
      <div class="btns"><button class="btn light" data-act="recon" data-id="${a.id}">Reconcile</button><button class="btn light" data-act="err-add" data-id="${a.id}">Record an error</button><button class="btn light" data-act="edit-account" data-id="${a.id}">Edit</button></div></div>`;
  } else {
    h = `<div class="card hero"><div class="label">${esc(ACCT_TYPES[a.type] || 'Account')}${a.institution ? ' · ' + esc(a.institution) : ''}</div>
      <div class="big">${b ? money(b.balance * share, c) : '—'}</div>
      <div class="sub">${b ? 'as of ' + fmtDate(b.date) : 'no balance yet'}${share < 1 ? ' · your share (' + shareLbl(a) + ') of ' + money(b ? b.balance : 0, c) : ''}${a.interest_rate ? ' · ' + a.interest_rate + '% interest' : ''}</div>
      <div class="btns"><button class="btn" data-act="add-tx" data-acct-id="${a.id}">+ New transaction</button><button class="btn light" data-act="add-balance" data-id="${a.id}">${isCash ? 'Count your cash' : 'Update balance'}</button></div>
      <div class="btns">${isCash ? '' : `<button class="btn light" data-act="bank-import" data-id="${a.id}">Import bank file</button>`}<button class="btn light" data-act="recon" data-id="${a.id}">Reconcile</button><button class="btn light" data-act="err-add" data-id="${a.id}">Record an error</button><button class="btn light" data-act="edit-account" data-id="${a.id}">Edit</button></div>
      ${isCash ? '<p class="sub" style="margin:8px 0 0">Counting your cash is optional: do it now and then, and any difference can be recorded as cash spending.</p>' : ''}</div>`;
  }
  const txs = q('SELECT * FROM transactions WHERE account_id=? OR to_account_id=? ORDER BY date DESC, id DESC LIMIT 60', [id, id]);
  if (txs.length) {
    const A = Object.fromEntries(q('SELECT * FROM accounts').map(x => [x.id, x]));
    h += `<h2 class="sect">Transactions <span class="sub">latest</span></h2><div class="card"><div class="txlist">` + txs.map(t => `<div class="txday small">${fmtDate(t.date)}</div>` + txRow(t, A)).join('') + `</div>
      <div class="btns"><button class="btn light" data-act="tx-of" data-id="${a.id}">All of them under Cash flow</button></div></div>`;
  }
  if (isCash && !bs.length) { view().innerHTML = h; return; }   /* nothing to show until you count your cash once */
  h += `<h2 class="sect">${cr ? 'Statements' : isCash ? 'Cash counts' : 'Balance checks'} <span class="sub">${cr ? 'what you owed' : isCash ? 'what you counted in your wallet' : 'the real balance from your bank'}</span></h2><div class="card">`;
  if (!bs.length) h += `<p class="sub">None yet.</p>`;
  else h += `<div class="txns" style="margin-top:0">` + bs.map((r, i) => { const prev = bs[i + 1], ch = prev ? r.balance - prev.balance : null;
    return `<div class="txn" data-bal="${r.id}"><div class="txn-top"><span class="txn-date">${fmtDate(r.date)}</span><span class="txn-desc">${esc(r.note || '')}</span></div>
      <div class="txn-body"><div class="sub ${cr ? signCls(ch == null ? null : -ch) : signCls(ch)}">${ch == null ? '' : (ch >= 0 ? '+' : '') + money(ch, c)}</div><div class="r"><div class="strongv">${money(cr ? Math.abs(r.balance) : r.balance, c)}</div></div></div>${reconLine(a, reconcile(a, r, prev))}</div>`; }).join('') + `</div>`;
  h += `<p class="sub" style="margin:8px 0 0">The balance is the last ${cr ? 'statement' : isCash ? 'count' : 'balance check'} plus the transactions after it.</p></div>`;
  view().innerHTML = h;
}
function accountForm(id, copyOf) {
  const a = id ? q('SELECT * FROM accounts WHERE id=?', [id])[0] : copyOf || { type: 'savings', currency: home() };
  openSheet(`<h2>${id ? 'Edit' : copyOf ? 'Copy of' : 'Add'} account</h2>
    ${field('name', 'Name', a.name, 'autocomplete="off" placeholder="e.g. Everyday chequing"')}
    <div class="f2"><label class="f"><span>Type</span><select name="type">${Object.entries(ACCT_TYPES).map(([k, l]) => `<option value="${k}"${k === a.type ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f"><span>Currency</span><select name="currency">${curOptions(a.currency || home())}</select></label></div>
    ${field('institution', 'Bank (optional)', a.institution, 'autocomplete="off"')}
    ${id ? '' : `<span id="bal-wrap">${field('balance', 'Balance today', null)}</span>`}
    <div class="f2">${field('interest_rate', 'Interest % a year (optional)', a.interest_rate)}
<span id="limit-wrap">${field('credit_limit', 'Credit limit', a.credit_limit)}<label class="f" id="exp-wrap"><span>Card expires (month / year)</span><input type="month" name="expires" value="${esc(a.expires || '')}"></label></span></div>
    <p class="hint" id="loc-hint" hidden></p>
    ${colorField('accounts', id, a.color)}
    ${shareFields(a)}
    <label class="f"><span>Notes</span><textarea name="notes">${esc(a.notes)}</textarea></label>
    ${id ? `<label class="f"><span>Show this account</span><select name="status"><option value="">Open: in all lists</option><option value="hidden"${a.status === 'hidden' ? ' selected' : ''}>Hidden: not in lists, still counted in totals</option><option value="closed"${a.status === 'closed' ? ' selected' : ''}>Closed: not in lists</option></select></label>` : ''}
    <label class="switch"><span>⊘ Leave it out of the totals<small class="sub" style="display:block">Still open and in the lists, with its balance. Its group, Cash & bank and your net worth add up without it.</small></span><input type="checkbox" name="no_total"${a.no_total ? ' checked' : ''}></label>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${id ? '<div class="btns"><button class="btn light" data-f="dup">Duplicate</button><button class="btn danger" data-f="delete">Delete account</button></div>' : ''}`, box => {
    const ts = box.querySelector('[name=type]'), sync = () => { const cr = ts.value === 'credit', lc = ts.value === 'loc', ch = ts.value === 'chequing';
      box.querySelector('#limit-wrap').style.display = cr || lc || ch ? '' : 'none'; box.querySelector('#exp-wrap').style.display = cr ? '' : 'none';
      box.querySelector('[name=credit_limit]').closest('label').querySelector('span').textContent = ch ? 'Overdraft limit (optional)' : 'Credit limit';
      const lh = box.querySelector('#loc-hint'); lh.hidden = !(lc || ch); lh.textContent = lc ? 'Enter the balance as a minus amount when you owe (e.g. −5,000). The app shows what is available and about how much interest a month.' : 'With an overdraft limit, a balance below zero shows as overdraft used, with about how much interest a month.';
      const bl = box.querySelector('#bal-wrap span'); if (bl) bl.textContent = cr ? 'What you owe today' : ts.value === 'cash' ? 'Cash you have now (optional)' : lc ? 'Balance today (minus if you owe)' : 'Balance today';
      const ir = box.querySelector('[name=interest_rate]').closest('label').querySelector('span'); ir.textContent = cr ? 'Interest % a year (optional)' : 'Interest % a year (optional)'; };
    ts.onchange = sync; sync();
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'dup') { const cp = Object.assign({}, a); delete cp.id; cp.name = a.name + ' (copy)'; return accountForm(null, cp); }
      if (f === 'delete') {   /* 2.2: transfers with your other accounts are part of THEIR history: an account with them is closed, not deleted */
        const xt = q("SELECT COUNT(*) n FROM transactions WHERE kind='transfer' AND ((account_id=? AND to_account_id<>?) OR (to_account_id=? AND account_id<>?))", [id, id, id, id])[0].n;
        if (xt) { ask(`This account has ${xt} transfer${xt > 1 ? 's' : ''} with your other accounts. Deleting it would change their balances, so it is closed instead: it keeps its history, leaves the lists, and still counts if it holds money.`, 'Close it').then(y => { if (!y) return;
            run("UPDATE accounts SET status='closed' WHERE id=?", [id]); state.accountId = null; save(); closeSheet(); toast('Closed (Edit › Status brings it back)'); render(); }); return; }
        ask('Delete this account, its balance history and its transactions? (Undo ↶ brings it back.)').then(y => { if (!y) return;
        run('DELETE FROM account_balances WHERE account_id=?', [id]);
        run('DELETE FROM transactions WHERE account_id=?', [id]); run('DELETE FROM recurring WHERE account_id=? OR to_account_id=?', [id, id]); run('DELETE FROM accounts WHERE id=?', [id]); state.accountId = null; save(); closeSheet(); render(); }); return; }
      const d = formData(box), rate = num(d.interest_rate), bal = id ? null : num(d.balance);
      if (!d.name.trim()) return bad('Give the account a name.');
      if (Number.isNaN(rate) || Number.isNaN(bal)) return bad('Check the amounts.');
      const sh = readShare(d); if (!sh) return bad('Your share is a percentage from 1 to 100.');
      const lim = ['credit', 'loc', 'chequing'].includes(d.type) ? num(d.credit_limit) : null; if (Number.isNaN(lim)) return bad('Check the limit.');
      const vals = [d.name.trim(), d.type, d.institution.trim(), d.currency, rate, sh[1], d.notes.trim(), sh[0], sh[2], lim];
      const exp = d.type === 'credit' && /^\d{4}-\d{2}$/.test(d.expires || '') ? d.expires : null;
      if (id) { run('UPDATE accounts SET name=?,type=?,institution=?,currency=?,interest_rate=?,owners=?,notes=?,share_pct=?,co_owners=?,credit_limit=? WHERE id=?', vals.concat([id]));
        run('UPDATE accounts SET expires=? WHERE id=?', [exp, id]);
        run('UPDATE accounts SET status=? WHERE id=?', [d.status || null, id]);
        run('UPDATE accounts SET no_total=? WHERE id=?', [box.querySelector('[name=no_total]').checked ? 1 : null, id]);
        if (d.status === 'closed') { const bb = acctBalance(id); if (bb && Math.abs(bb.balance) > 0.005) setTimeout(() => toast('Closed. It still holds ' + money(Math.abs(bb.balance), d.currency) + ', so it is still counted in your totals.'), 300); } }
      else { run('INSERT INTO accounts(name,type,institution,currency,interest_rate,owners,notes,share_pct,co_owners,credit_limit) VALUES(?,?,?,?,?,?,?,?,?,?)', vals);
        const nid = q('SELECT last_insert_rowid() id')[0].id; run('UPDATE accounts SET expires=?, no_total=? WHERE id=?', [exp, box.querySelector('[name=no_total]').checked ? 1 : null, nid]);
        if (bal != null) { const now = Date.now(); run('INSERT INTO account_balances(account_id,date,balance,note,created,cut) VALUES(?,?,?,?,?,?)', [nid, today(), bal, d.type === 'cash' ? 'First count' : 'Opening balance', now, now]);   /* 2.2: an opening balance is where it starts: what you enter after it counts after */
          const ok = cutOk(); ok.push(q('SELECT last_insert_rowid() id')[0].id); setSetting('cut_ok', JSON.stringify(ok)); }
        state.tab = 'accounts'; state.accountId = nid; }
      save(); closeSheet(); render(); };
  });
}
function balanceForm(accountId, balId) {
  const a = q('SELECT * FROM accounts WHERE id=?', [accountId])[0]; if (!a) return;
  const r = balId ? q('SELECT * FROM account_balances WHERE id=?', [balId])[0] : { date: today() };
  openSheet(`<h2>${esc(a.name)}: ${a.type === 'cash' ? (balId ? 'edit the count' : 'count your cash') : (balId ? 'edit' : 'new') + ' balance'}</h2>
    <div class="f2">${field('date', 'Date', r.date, 'type="date"')}${field('balance', (a.type === 'credit' ? 'What you owe (' : a.type === 'cash' ? 'Cash you have (' : 'Balance (') + (a.currency || home()) + ', whole account)', a.type === 'credit' && r.balance != null ? Math.abs(r.balance) : r.balance)}</div>
    ${!balId ? `<label class="switch"><span>Counted now, during the day<small class="sub" style="display:block">On: what you enter later the same day counts after this balance (a cash count). Off: this is the balance at the end of the day (a bank or statement balance): everything dated that day is in it.</small></span><input type="checkbox" name="midday"${a.type === 'cash' ? ' checked' : ''}></label>` : ''}
    ${a.type === 'credit' ? `<label class="switch"><span>The card is in credit (it owes you)<small class="sub" style="display:block">After paying more than you owed, or a refund.</small></span><input type="checkbox" name="incredit"${r.balance < 0 ? ' checked' : ''}></label>` : ''}
    ${balId ? `<label class="switch"><span>Only compare<small class="sub" style="display:block">On: the app only checks this balance against your transactions. Off: the app uses it as your balance from that day.</small></span><input type="checkbox" name="compare"${r.compare ? ' checked' : ''}></label>` : ''}
    ${field('note', 'Note (optional)', r.note, 'autocomplete="off" placeholder="e.g. interest paid, transfer"')}
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${balId ? '<div class="btns"><button class="btn danger" data-f="delete">Delete</button></div>' : ''}`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'delete') { ask('Delete this balance?').then(y => { if (!y) return; run('DELETE FROM account_balances WHERE id=?', [balId]); save(); closeSheet(); render(); }); return; }
      const d = formData(box); let v = num(d.balance); if (a.type === 'credit' && v != null && box.querySelector('[name=incredit]') && box.querySelector('[name=incredit]').checked) v = -Math.abs(v);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return bad('Enter the date.');
      if (v == null || Number.isNaN(v)) return bad('Enter the balance.');
      if (balId) { const cmp = box.querySelector('[name=compare]').checked ? 1 : null, b0 = acctBalance(accountId);
        run('UPDATE account_balances SET date=?,balance=?,note=?,compare=? WHERE id=?', [d.date, v, d.note.trim(), cmp, balId]);
        const b1 = acctBalance(accountId); if (b0 && b1 && Math.abs(b0.balance - b1.balance) >= 0.005) { const m0 = money(b0.balance, a.currency || home()), m1 = money(b1.balance, a.currency || home()); setTimeout(() => toast(`Today's balance: ${m0} → ${m1} (Undo ↶ takes it back)`), 400); } }
      else { const now = Date.now(), mid = box.querySelector('[name=midday]') && box.querySelector('[name=midday]').checked;   /* 2.2: end of day, unless counted during the day */
        run('INSERT INTO account_balances(account_id,date,balance,note,created,cut) VALUES(?,?,?,?,?,?)', [accountId, d.date, v, d.note.trim(), now, mid ? now : null]); if (mid) { const ok = cutOk(); ok.push(q('SELECT last_insert_rowid() id')[0].id); setSetting('cut_ok', JSON.stringify(ok)); } }
      save(); closeSheet(); render(); if (!balId) { const rt = lastReconText(accountId); toast((a.type === 'cash' ? 'Count saved' : 'Balance saved') + rt); if (a.type === 'cash') offerCashSpending(accountId); } };
  });
}

/* ---------------- Currency: convert, favourites, and the sources side by side ---------------- */
let curNames = null;
function curName(c) {
  try { curNames = curNames || new Intl.DisplayNames(['en-CA'], { type: 'currency' }); return curNames.of(c); } catch (e) { return c; }
}
function allCurrencies() {
  const set = new Set(COMMON_CUR.concat(Object.keys(FX)).concat([home(), mcur()]));
  return Array.from(set).filter(c => /^[A-Z]{3}$/.test(c)).sort();
}
function favs() { try { const f = JSON.parse(getSetting('fav_currencies', '') || 'null'); if (Array.isArray(f)) return f; } catch (e) { /* none */ } return ['USD', 'EUR', 'GBP', 'CHF'].filter(c => c !== home()); }
function setFavs(f) { setSetting('fav_currencies', JSON.stringify(f)); save(); }
function curSelect(name, sel) {
  const f = favs().concat([home()]), all = allCurrencies();
  const opt = c => `<option value="${c}"${c === sel ? ' selected' : ''}>${c} · ${esc(curName(c))}</option>`;
  return `<select id="${name}" class="cursel"><optgroup label="Favourites">${Array.from(new Set(f)).filter(c => all.includes(c)).map(opt).join('')}</optgroup><optgroup label="All currencies">${all.map(opt).join('')}</optgroup></select>`;
}
/* pictures for the Prices page */
function secIcon(k) {
  const I = {
    metals: `<svg class="secico" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="sgA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7dd8c"/><stop offset="1" stop-color="#b8861b"/></linearGradient><linearGradient id="sgS" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2f4f6"/><stop offset="1" stop-color="#9aa3ad"/></linearGradient></defs>
      <path d="M3 27l2.6-7h9.8l2.6 7z" fill="url(#sgA)" stroke="#8a6412" stroke-width=".8"/><path d="M15 27l2.6-7h9.8L30 27z" fill="url(#sgS)" stroke="#6e7782" stroke-width=".8"/><path d="M9 19.4l2.6-7h9.8l2.6 7z" fill="url(#sgA)" stroke="#8a6412" stroke-width=".8"/><path d="M12.6 14.6h6.4M7 24h5.6M19 24h5.6" stroke="#fff" stroke-opacity=".55" stroke-width="1"/></svg>`,
    star: '<svg class="secico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z" fill="#d9a92c" stroke="#a87a12" stroke-width=".8"/></svg>',
    chart: '<svg class="secico ln" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20h18"/><path d="M4 16l5-5 4 3 7-8"/><path d="M16 6h4v4"/></svg>',
    fx: '<svg class="secico ln" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h13l-3.5-3.5M20 15H7l3.5 3.5"/></svg>',
    shield: '<svg class="secico ln" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 4.6-3 8.3-7 10-4-1.7-7-5.4-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  };
  return I[k] || '';
}
/* a small coin with the currency's sign, in its own colour */
const CUR_SIGN = { USD: 'US$', CAD: 'C$', AUD: 'A$', NZD: 'NZ$', HKD: 'HK$', SGD: 'S$', MXN: 'Mex$', EUR: '€', GBP: '£', JPY: '¥', CNY: '元', CHF: 'Fr', INR: '₹', KRW: '₩', RUB: '₽', TRY: '₺', BRL: 'R$', SEK: 'kr', NOK: 'kr', DKK: 'kr', ISK: 'kr', PLN: 'zł', CZK: 'Kč', HUF: 'Ft', ILS: '₪', ZAR: 'R', THB: '฿', PHP: '₱', NGN: '₦', UAH: '₴', IDR: 'Rp', MYR: 'RM', RON: 'lei', BGN: 'лв', AED: 'د.إ', SAR: '﷼', EGP: 'E£', LBP: 'L£', VND: '₫', PKR: '₨' };
const CUR_COL = { USD: '#2e6b45', CAD: '#b3261e', EUR: '#1f4fa3', GBP: '#4b2a7b', JPY: '#a33a4a', CHF: '#c0392b', AUD: '#1a6b7a', CNY: '#b8312f', INR: '#d07a12', MXN: '#2a7a4b' };
function curBadge(c) {
  let col = CUR_COL[c]; if (!col) { let h = 0; for (const ch of String(c)) h = (h * 31 + ch.charCodeAt(0)) % 360; col = `hsl(${h} 42% 36%)`; }
  const s = CUR_SIGN[c] || String(c).slice(0, 2);
  return `<span class="cbadge${s.length > 2 ? ' sm' : ''}" style="background:${col}" aria-hidden="true">${esc(s)}</span>`;
}
function renderMarkets() {
  const M = mcur();
  const pre = `<h2 class="sect">${secIcon('metals')}Precious metals <span class="sub">${M} per ${pname()}</span></h2><div class="card">${mcurSegs()}${unitSegs()}${priceStrip()}
    <details class="fold"><summary><h2>Compare the sources</h2></summary>${metalSourcesHtml()}</details></div>
    <h2 class="sect">${secIcon('chart')}Price over time</h2>` + chartCard();
  renderCurrency(pre); bindChart();
}
function renderCurrency(prefix) {
  setTitle('Prices');
  const from = getSetting('conv_from', 'USD'), to = getSetting('conv_to', home()), amt = num(getSetting('conv_amt', '100')) || 0;
  const r1 = conv(1, from, to), res = conv(amt, from, to);
  const dec = c => ['JPY', 'KRW', 'IDR', 'HUF', 'ISK', 'CLP', 'VND'].includes(c) ? 0 : 2;
  let h = missingWarn();
  /* favourites (1.49: inside the currency box, above the converter) */
  const f = favs(), H = home();
  let favH = `<h3 class="convh">Favourite currencies <span class="sub">1 ${H} is worth</span></h3><div class="list">` +
    (f.length ? f.map(c => { const v = conv(1, H, c), inv = conv(1, c, H), v0 = convOn(1, H, c, dstr(dnum(today()) - 1)), ch = v != null && v0 ? v / v0 - 1 : null;
      return `<div class="item nolink fav">${curBadge(c)}<span class="fn"><b>${c}</b> <span class="sub">${esc(curName(c))}</span></span>
      <span class="r">${v == null ? '—' : fmtNum(v, 4)}${ch != null && Math.abs(ch) > 0.00005 ? ` <small class="pc ${signCls(ch)}">${ch > 0 ? '▲' : '▼'}${Math.abs(ch * 100).toFixed(2)}%</small>` : ''}<small class="sub">1 ${c} = ${inv == null ? '—' : money(inv, H, { dec: 4 })}</small></span>
      <span class="favmv"><button class="mv" data-favmv="${c}|-1" aria-label="Move ${c} up"${f.indexOf(c) === 0 ? ' disabled' : ''}>▲</button><button class="mv" data-favmv="${c}|1" aria-label="Move ${c} down"${f.indexOf(c) === f.length - 1 ? ' disabled' : ''}>▼</button></span>
      <button class="iconbtn star on" data-unfav="${c}" aria-label="Remove ${c} from favourites">★</button></div>`; }).join('') : '<p class="sub">No favourites yet.</p>') +
    `</div><div class="addfav"><select id="fav-add"><option value="">+ Add a favourite currency…</option>${allCurrencies().filter(c => !f.includes(c) && c !== H).map(c => `<option value="${c}">${c} · ${esc(curName(c))}</option>`).join('')}</select></div>`;
  h += playDoor(true) + (prefix || '') + watchHtml();
  h += `<h2 class="sect">${secIcon('fx')}Currencies</h2><div class="card conv">${favH}<h3 class="convh" style="margin-top:16px">Currency converter</h3>
    <label class="f"><span>Amount</span><input id="cv-amt" value="${esc(fmtNum(amt))}" inputmode="decimal" autocomplete="off"></label>
    <div class="convrow"><label class="f"><span>${curBadge(from)} From</span>${curSelect('cv-from', from)}</label>
      <button class="iconbtn swap" id="cv-swap" aria-label="Swap"><svg viewBox="0 0 24 24"><path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/></svg></button>
      <label class="f"><span>${curBadge(to)} To</span>${curSelect('cv-to', to)}</label></div>
    <div class="convres"><div class="big">${res == null ? '—' : money(res, to, { dec: dec(to) })}</div>
      <div class="sub">${r1 == null ? 'No rate for this pair yet.' : `1 ${from} = ${fmtNum(r1, 6)} ${to} · 1 ${to} = ${fmtNum(1 / r1, 6)} ${from}`}</div></div></div>`;
  /* sources for this pair */
  const fx = quotes('fx');
  const rows = FX_SOURCES.map(s => { const a = (fx[from] || {})[s.id], b = (fx[to] || {})[s.id]; return [s, a > 0 && b > 0 ? b / a : null]; });
  const vals = rows.map(r => r[1]).filter(Boolean), md = median(vals);
  h += `<h2 class="sect">${secIcon('shield')}Sources for ${from} → ${to}</h2><div class="card"><div class="list">${rows.map(([s, v]) => `<div class="item nolink"><span>${esc(s.name)}</span><span class="r">${v == null ? '<span class="sub">no rate</span>' : fmtNum(v, 6)}${v != null && md ? `<small class="sub"> ${((v / md - 1) * 100 >= 0 ? '+' : '')}${((v / md - 1) * 100).toFixed(2)}%</small>` : ''}</span></div>`).join('')}</div>
    <p class="sub" style="margin:8px 0 0">${vals.length === 1 ? 'Only ' + esc(rows.find(r => r[1])[0].name) + ' has a rate for this pair. ' : ''}${vals.length > 1 ? `The app uses ${getSetting('fx_source', 'auto') === 'auto' ? 'the middle value of the ' + vals.length + ' sources' : esc(SRC_NAME[getSetting('fx_source')])} (change it in Settings).` : vals.length ? '' : 'Press ↻ when you are online to compare the sources.'} Updated ${when(getSetting('prices_updated'))}.</p></div>`;
  h += `<button class="btn wide light" data-go="sources">Price sources: where prices come from ›</button>`;
  view().innerHTML = h;
  const keep = () => { setSetting('conv_from', document.getElementById('cv-from').value); setSetting('conv_to', document.getElementById('cv-to').value); save('auto'); };
  document.getElementById('cv-from').onchange = () => { keep(); render(); };
  document.getElementById('cv-to').onchange = () => { keep(); render(); };
  document.getElementById('cv-swap').onclick = () => { setSetting('conv_from', to); setSetting('conv_to', from); save('auto'); render(); };
  const ai = document.getElementById('cv-amt');
  ai.oninput = () => { const n = num(ai.value); if (n == null || Number.isNaN(n)) return; setSetting('conv_amt', String(n));
    const v = conv(n, from, to); document.querySelector('.convres .big').textContent = v == null ? '—' : money(v, to, { dec: dec(to) }); };
  ai.onblur = () => { save('auto'); const n = num(ai.value); if (n != null && !Number.isNaN(n)) ai.value = fmtNum(n); };
  bindChart();
  document.getElementById('fav-add').onchange = e => { if (!e.target.value) return; setFavs(favs().concat([e.target.value])); render(); };
}

/* ---- 1.49: Stocks & funds to watch, on the Prices page: any stock, ETF, fund or market index, owned or not.
   Prices come with the others (↻); tap one for its chart, 1 month to 5 years. Only the ones you add are fetched. */
function watchList() { try { return JSON.parse(getSetting('watchlist', '[]')) || []; } catch (e) { return []; } }
function setWatch(l) { setSetting('watchlist', JSON.stringify(l)); save(); }
const WATCH_QUICK = [['^GSPC', 'S&P 500 (US)'], ['^GSPTSE', 'Toronto (TSX)'], ['^IXIC', 'Nasdaq'], ['^DJI', 'Dow Jones']];
function sparkSvg(sym) {   /* 1.50: a small one-year line, green if up over the year, red if down */
  const h = q('SELECT price FROM price_history WHERE symbol=? AND date>=? ORDER BY date', ['S:' + sym, dstr(dnum(today()) - 366)]).map(r => r.price);
  const live = (q('SELECT price FROM prices WHERE symbol=?', ['S:' + sym])[0] || {}).price; if (live) h.push(live);
  if (h.length < 5) return '<span class="wspark"></span>';
  const step = Math.max(1, Math.floor(h.length / 80)), v = h.filter((x, i) => i % step === 0 || i === h.length - 1), lo = Math.min(...v), hi = Math.max(...v), W = 100, H = 30;
  const pts = v.map((x, i) => `${(i * W / (v.length - 1)).toFixed(1)},${(H - 2 - (hi > lo ? (x - lo) / (hi - lo) : .5) * (H - 4)).toFixed(1)}`).join(' ');
  return `<span class="wspark ${v[v.length - 1] >= v[0] ? 'up' : 'down'}" title="The last year"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline points="${pts}"/></svg></span>`;
}
function watchHtml(inGame) {
  const W = watchList(), H = home();
  const rows = W.map(w => { const p = q('SELECT price, currency, prev, updated FROM prices WHERE symbol=?', ['S:' + w.s])[0], ch = p && p.prev ? p.price / p.prev - 1 : null, idx = w.s.startsWith('^');
    const own = q('SELECT 1 FROM investments WHERE symbol=? AND closed IS NOT 1 LIMIT 1', [w.s]).length, play = playOn() && q('SELECT 1 FROM play_trades WHERE symbol=? LIMIT 1', [w.s]).length;
    return `<div class="item wrow" data-watch="${esc(w.s)}"><span class="wsym">${esc(w.s.replace(/^\^/, ''))}</span><span class="fn"><b>${esc(w.n || w.s)}</b> <span class="sub">${idx ? 'index' : esc(w.t || '')}${own ? ' · you own it' : ''}${play ? ' · in your practice game' : ''}</span></span>${sparkSvg(w.s)}
      <span class="r">${p ? (idx ? fmtNum(p.price, 2) : money(p.price, p.currency || H)) : '<span class="sub">press ↻</span>'}${ch != null ? ` <small class="pc ${signCls(ch)}">${ch > 0 ? '▲' : ch < 0 ? '▼' : ''}${Math.abs(ch * 100).toFixed(2)}%</small>` : ''}</span><span class="wgo" aria-hidden="true">›</span></div>`; }).join('');
  const quick = WATCH_QUICK.filter(x => !W.some(w => w.s === x[0]));
  return `<h2 class="sect">${inGame ? '📈 Market watch <span class="sub">real prices</span>' : secIcon('chart') + 'Stocks & funds'}</h2><div class="card">
    ${W.length ? `<p class="sub" style="margin:0 0 4px">Small line: the last year. <b>Tap one</b> for its full chart (1 month to its whole history)${inGame ? ' and to buy it with play money' : ''}.</p><div class="list">${rows}</div>` : `<p class="sub" style="margin-top:0">Follow any stock, ETF, fund or market here, to see how it does before you buy it${inGame ? ' with play money' : ''}. Tap one for its chart.</p>`}
    <div class="btns"><button class="btn light" data-act="watch-add">+ Add a stock, ETF or fund</button></div>
    ${quick.length ? `<p class="sub" style="margin:10px 0 4px">Markets:</p><div class="segs fcsegs small">${quick.map(x => `<button class="seg" data-watchq="${esc(x[0])}|${esc(x[1])}">+ ${esc(x[1])}</button>`).join('')}</div>` : ''}</div>`;
}
function watchAdd() {
  openSheet(`<h2>Add to watch</h2><label class="f"><span>Find it: symbol or name</span><div class="srow"><input name="find" autocomplete="off" placeholder="e.g. Apple, XEQT, Royal Bank, S&P 500"><button class="btn light" data-f="find" type="button">Search</button></div></label><div class="ires"></div>
    <div class="btns"><button class="btn light" data-f="cancel">Close</button></div>`, box => {
    const find = async () => { const v = (box.querySelector('[name=find]').value || '').trim(); if (!v) return; const res = box.querySelector('.ires'); res.innerHTML = '<p class="sub">Searching…</p>';
      const r = await stockSearch(v); if (r == null) { res.innerHTML = '<p class="sub warn-t">No connection. Try again when you are online.</p>'; return; }
      const W = watchList(); res.innerHTML = r.length ? `<div class="ilist">${r.map((x, k) => `<button type="button" class="ipick" data-k="${k}"${W.some(w => w.s === x.symbol) ? ' disabled' : ''}><b>${esc(x.symbol)}</b> <span>${esc(x.name)}</span><small>${esc(x.type)} · ${esc(x.exch)}${W.some(w => w.s === x.symbol) ? ' · already watched' : ''}</small></button>`).join('')}</div>` : '<p class="sub">Nothing found. Try the symbol.</p>';
      res.querySelectorAll('.ipick').forEach(bn => bn.onclick = async () => { const x = r[+bn.dataset.k]; closeSheet(); await watchPut(x.symbol, x.name, x.type); }); };
    const fi = box.querySelector('[name=find]'); fi.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); find(); } }); setTimeout(() => fi.focus(), 50);
    box.onclick = e => { const f = e.target.dataset.f; if (f === 'cancel') closeSheet(); else if (f === 'find') find(); };
  });
}
async function watchPut(sym, name, type) {
  const W = watchList(); if (W.some(w => w.s === sym)) return; W.push({ s: sym, n: name, t: type }); setWatch(W); render();
  toast(`Watching ${name || sym}`); if (await refreshStock(sym)) { save('auto'); if (state.tab === 'markets' || state.tab === 'prices') render(); }
}
function watchSheet(sym) {
  const w = watchList().find(x => x.s === sym); if (!w) return; const p = q('SELECT price, currency, prev, updated FROM prices WHERE symbol=?', ['S:' + sym])[0];
  openSheet(`<h2>${esc(w.n || sym)}</h2><p class="sub" style="margin-top:-6px">${esc(sym)}${w.t ? ' · ' + esc(w.t) : ''}${p && p.updated ? ' · price of ' + fmtDate(p.updated.slice(0, 10)) : ''}</p><div class="plook"></div>
    <div class="btns">${!sym.startsWith('^') ? `<button class="btn" data-f="play">🎮 ${playOn() ? 'Buy with play money' : 'Try it with play money'}</button>` : ''}<button class="btn light" data-f="tm">⏳ What if I had bought it?</button><button class="btn light" data-f="del">Stop watching</button></div>
    <div class="btns"><button class="btn light" data-f="cancel">Close</button></div>`, box => {
    playLook(box, sym);
    box.onclick = e => { if (e.target.dataset.plook) return playLook(box, sym, e.target.dataset.plook); const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'del') { setWatch(watchList().filter(x => x.s !== sym)); closeSheet(); render(); return; }
      if (f === 'tm') { closeSheet(); return timeMachine(sym); }
      if (f === 'play') { closeSheet(); state.playFrom = state.tab; state.tab = 'play'; render(); if (playOn()) playBuy(sym); } };
  });
}
function renderMore() {
  setTitle('Settings');
  const H = home(), fxRows = q('SELECT * FROM fx ORDER BY currency');
  const PALS = [['Classic', [['purple', 'KJT Purple', '#3e093f', '#f3e2b8', '#f5f1ec'], ['navy', 'Navy & Gold', '#0f2a4a', '#f2d27a', '#f2f5f9'], ['ledger', 'Ledger', '#1b2321', '#0d7a5c', '#f3f5f4'], ['sepia', 'Sepia', '#6b4a2b', '#fbf1d8', '#f3ead5']]],
    ['Easy on the eyes', [['sage', 'Eye comfort', '#3d5a47', '#9cc7a7', '#e9efe4'], ['dim', 'Dim (night)', '#4a3b2a', '#d9a75c', '#ece4d8'], ['contrast', 'High contrast', '#000000', '#ffe600', '#ffffff']]],
    ['Modern', [['midnight', 'Midnight', '#1e293b', '#22d3ee', '#eef2f7'], ['graphite', 'Graphite', '#18181b', '#2563eb', '#f2f2f3'], ['arctic', 'Arctic', '#d4e6f3', '#1769aa', '#f4f8fb'], ['trader', 'Trader', '#0b0f0d', '#39ff9c', '#eef1ef']]],
    ['Church colours', [['byzantine', 'Byzantine', '#13285a', '#f3d27c', '#f6f1e4'], ['burgundy', 'Burgundy', '#5a1220', '#f2d38a', '#f6efed']]]];
  let h = `<h2 class="sect">Look</h2><div class="card">${PALS.map(([g, list]) => `<p class="palg">${g}</p><div class="pals">${list.map(([k, l, a, b, c]) => `<button class="pal${(PREFS.palette || 'purple') === k ? ' on' : ''}" data-pal="${k}"><span class="pv" style="background:${c}"><i style="background:${a}"></i><b style="background:${b}"></b></span>${l}</button>`).join('')}</div>`).join('')}
    <p class="sub" style="margin:6px 0 10px">Every theme has a light and a dark side: choose below. For long evenings, Dim on its dark side is the gentlest on the eyes.</p>
    <div class="f2"><label class="f"><span>Light or dark</span><select id="set-theme">${[['', 'Same as device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<option value="${v}"${(PREFS.theme || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f"><span>Text size</span><select id="set-size">${[['', 'Normal'], ['large', 'Large'], ['larger', 'Larger']].map(([v, l]) => `<option value="${v}"${(PREFS.size || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label><label class="f"><span>Spacing</span><select id="set-density">${[['', 'Compact (more on screen)'], ['roomy', 'Roomy (as before 2.5)']].map(([v, l]) => `<option value="${v}"${(PREFS.density || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="switch"><span>Show totals in section headings and folded cards</span><input type="checkbox" id="set-ftot"${getSetting('fold_totals', '1') === '1' ? ' checked' : ''}></div>
    <p class="sub" style="margin:4px 0 0">Tap a heading (or the arrow on an Overview card) to fold it. Turn this off to hide those totals, for privacy.</p>
    <div class="switch"><span>Negative amounts in red, everywhere</span><input type="checkbox" id="set-negred"${getSetting('neg_red', '1') === '1' ? ' checked' : ''}></div></div>`;
  h += `<h2 class="sect">Transactions</h2><div class="card"><label class="f"><span>Account for a new transaction</span><select id="set-txdef" class="nosearch"><option value="">The last one I used</option>${q('SELECT id, name FROM accounts ORDER BY name').filter(a => acctOpen(q('SELECT * FROM accounts WHERE id=?', [a.id])[0])).map(a => `<option value="${a.id}"${getSetting('tx_acct_def', '') === String(a.id) ? ' selected' : ''}>Always ${esc(a.name)}</option>`).join('')}</select></label><label class="f"><span>Colour coding in transaction lists</span><select id="set-txcolor">${[['cat', 'By category'], ['acct', 'By account'], ['off', 'No colours']].map(([k, l]) => `<option value="${k}"${txColorBy() === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <p class="sub" style="margin:4px 0 0">Icons and colours of categories: Cash flow › Categories, tap a category.</p></div>`;
  h += `<h2 class="sect">Stewards</h2><div class="card"><p class="sub" style="margin-top:0">Also on the bottom bar (the cross). Bible verses on work, honesty and the right use of money (King James Version).</p>
    <div class="switch"><span>Show Bible verses around the app</span><input type="checkbox" id="set-verses"${versesOn() ? ' checked' : ''}></div>
    <p class="sub" style="margin:4px 0 0">A verse of the day on Overview, and a verse at the foot of some pages. The Stewards page is always here.</p>
    <div class="btns"><button class="btn light" data-act="stewardship">Open the Stewards page</button></div></div>`;
  h += `<h2 class="sect">Currencies</h2><div class="card">
    <label class="f"><span>Home currency (for totals)</span><select id="set-home">${curOptions(H)}</select></label>
    <label class="f"><span>Currency for precious metals</span><select id="set-mcur">${curOptions(mcur())}</select></label></div>`;
  h += `<h2 class="sect">Price sources</h2><div class="card">
    <div class="switch"><span>Update prices when the app opens</span><input type="checkbox" id="set-auto"${getSetting('auto_prices', '1') === '1' ? ' checked' : ''}></div>
    <div class="btns"><button class="btn light" data-go="sources">Choose the price sources ›</button></div>
    <label class="f" hidden><span>Metal prices from</span><select id="set-msrc"><option value="auto">The middle of all sources (recommended)</option>${METAL_SOURCES.map(x => `<option value="${x.id}"${getSetting('metal_source', 'auto') === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <label class="f" hidden><span>Exchange rates from</span><select id="set-fsrc"><option value="auto">The middle of all sources (recommended)</option>${FX_SOURCES.map(x => `<option value="${x.id}"${getSetting('fx_source', 'auto') === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <p class="sub">With the middle value, one late or wrong source cannot change your totals. Every source is shown on the Metals and Currency pages. Updated ${when(getSetting('prices_updated'))}.</p>
    <div class="btns"><button class="btn" data-act="update">Update now</button></div>
    <details class="fold"><summary><h2>Enter a price yourself</h2></summary><p class="sub">For when there is no internet; the next update replaces it.</p><div class="list">`;
  for (const m of METALS) { const sp = spot(m.sym);
    h += `<div class="item" data-price="${m.sym}"><span>${m.name} (per troy oz)</span><span class="r">${sp ? money(sp.price, sp.currency) : '—'}</span></div>`; }
  const shown = new Set(COMMON_CUR.concat(favs()));
  for (const c of Array.from(shown).sort()) { if (c === H) continue; const r = conv(1, H, c);
    h += `<div class="item" data-fx="${c}"><span>1 ${H} in ${c}</span><span class="r">${r == null ? '—' : r.toFixed(4)}</span></div>`; }
  h += `</div></details></div>`;
  const nh = q('SELECT COUNT(*) n, MIN(date) d FROM price_history')[0];
  h += `<h2 class="sect">Price history</h2><div class="card"><p class="sub">${nh.n ? nh.n.toLocaleString('en-CA') + ' prices kept, from ' + esc(nh.d.slice(0, 4)) + '. Daily for the last years (Yahoo Finance), monthly before that (DataHub), and each day the app updates.' : 'No price history yet.'}${getSetting('daily_loaded') ? ' Daily prices updated ' + when(getSetting('daily_loaded')) + '.' : ''}</p>
    <div class="btns"><button class="btn light" data-act="history">${getSetting('history_loaded') ? 'Refresh past prices' : 'Load past prices'}</button></div></div>`;
  h += `<h2 class="sect">Security</h2><div id="sec"></div>`;
  h += dbCardHtml();
  h += syncCard();
  h += `<h2 class="sect">Your data</h2><div class="card">
    <p class="sub">Everything is kept in one SQLite database file on this device. Export it to back it up or to move it to another phone or computer; import it there.</p>
    <div class="btns"><button class="btn" data-act="export">Export database</button><button class="btn light" data-act="import-ask">Import a database file…</button></div>
    <p class="sub" style="margin-top:4px">Import asks first: merge the file into your data, or replace everything with it.</p>
    <h3 class="ieh">From MMEX (Money Manager Ex)</h3><p class="sub">Brings your accounts, categories, payees, every transaction (cash too), scheduled bills and assets from an MMEX database (.mmb). Import the same file again later and only what is new is added.</p>
    <div class="btns"><button class="btn" data-act="mmex-import">Import MMEX file</button>${getSetting('mmex_backup') && !DBCUR ? '<button class="btn light" data-act="mmex-undo">Go back to before the last import</button>' : ''}</div>
    <h3 class="ieh">From another money program</h3><p class="sub">GnuCash (.gnucash, XML or SQLite), KMyMoney (.kmy), HomeBank (.xhb) or YNAB (the register CSV, or Budget.yfull of YNAB 4): accounts, categories, payees and every transaction, with the same care as MMEX.</p>
    <div class="btns"><button class="btn" data-act="app-import">Import from another program</button></div>
    <h3 class="ieh">From your bank</h3><p class="sub">In your online banking, download your account's history (OFX, QFX, QIF, CSV, CAMT.053 or MT940), or use a spreadsheet (Excel or LibreOffice), then import it here. Your bank password is never needed and the file is read only on this device. Transactions already here are skipped.</p>
    <div class="btns"><button class="btn" data-act="bank-import">Import bank file</button></div>
    ${importsHtml()}
    <h3 class="ieh">Printable report</h3><p class="sub">A clean summary on paper: net worth, every holding, income & expenses, bills coming. Print it, or choose "Save as PDF" (Android) / "Print to File" (Linux) to keep a PDF.</p>
    <div class="btns"><button class="btn" data-act="print-report">Print or save as PDF</button></div>
    <h3 class="ieh">For a spreadsheet (CSV)</h3><p class="sub">Opens in LibreOffice Calc, Excel or Google Sheets. Amounts in each item's own currency, with your share.</p>
    <div class="btns"><button class="btn light" data-act="csv" data-which="tx">Transactions</button><button class="btn light" data-act="csv" data-which="assets">Assets</button><button class="btn light" data-act="csv" data-which="propcf">Property cashflow</button></div></div>`;
  h += `<div class="card"><h3 class="ieh" style="margin-top:0">Start fresh</h3><p class="sub">Erases everything on this device (accounts, transactions, assets, loans…) so you can import again cleanly. Your settings stay. Export a backup first.</p>
    <div class="btns"><button class="btn light" data-act="books">Check the books</button><button class="btn danger" data-act="start-fresh">Erase everything and start fresh</button></div></div>`;
  if (appInfo && appInfo.flathub) h += `<h2 class="sect">Updates</h2><div class="card"><p class="sub" style="margin:0">This is version ${APP_VERSION}, installed from Flathub. Software (or <code>flatpak update</code>) keeps it up to date.</p></div>`;
  else h += `<h2 class="sect">Updates</h2><div class="card">
    <div class="switch"><span>Update by itself</span><input type="checkbox" id="set-upd"${getSetting('auto_update', '1') === '1' ? ' checked' : ''}></div>
    <p class="sub">This is version ${APP_VERSION}. Last checked ${when(getSetting('update_checked'))}.${updateInfo ? ' Version ' + esc(updateInfo.version) + ' is ready.' : ''} It looks for a new version at every start and every few hours. Android: the first update asks you to press Update once; after that (Android 12 and newer) updates install quietly when you leave the app. Linux: the update installs by itself and a bar offers to restart.</p>
    <div class="btns"><button class="btn light" data-act="check-update">Check for updates now</button>${updateInfo ? '<button class="btn" data-act="install-update">Update</button>' : ''}</div></div>`;
  h += `<h2 class="sect">About</h2><div class="card"><p style="margin-top:0">A finance app designed to encourage good money management, stewardship and a clear understanding of your material position in this life. The verses placed around the app are there to encourage a life better lived, in a more humane and human way.</p><p class="sub">KJT Finance ${APP_VERSION}, by Knowing Jesus Today (knowingjesus.today). Open source (GPL-2.0-or-later), no accounts, no analytics, no tracking.
    The app only goes online to update prices and to look for app updates. Metals: gold-api.com, Yahoo Finance, Currency API. Exchange rates: European Central Bank, Bank of Canada, ExchangeRate-API (exchangerate-api.com), Currency API. Past prices: DataHub, Yahoo Finance, Frankfurter. Nothing about you or your holdings is sent.</p></div>`;
  view().innerHTML = h;
  const on = (id, f) => { const el = document.getElementById(id); if (el) el.onchange = f; };
  on('set-home', e => { setSetting('home_currency', e.target.value); save(); render(); });
  on('set-mcur', e => { setSetting('metal_currency', e.target.value); save(); render(); });
  on('set-negred', e => { setSetting('neg_red', e.target.checked ? '1' : '0'); save('auto'); render(); });
  on('set-upd', e => { setSetting('auto_update', e.target.checked ? '1' : '0'); save(); });
  on('set-auto', e => { setSetting('auto_prices', e.target.checked ? '1' : '0'); save(); });
  on('set-theme', e => { PREFS.theme = e.target.value; applyLook(); savePrefs(); });
  on('set-txdef', e => { setSetting('tx_acct_def', e.target.value); save(); toast(e.target.value ? 'New transactions start in that account' : 'New transactions start in the last account you used'); });
  on('set-size', e => { PREFS.size = e.target.value; applyLook(); savePrefs(); });
  on('set-density', e => { PREFS.density = e.target.value; applyLook(); savePrefs(); });
  on('set-txcolor', e => { setSetting('txcolor', e.target.value); save(); });
  on('set-verses', e => { setSetting('verses', e.target.checked ? '1' : '0'); save(); });
  on('set-ftot', e => { setSetting('fold_totals', e.target.checked ? '1' : '0'); save(); });
  on('set-msrc', e => { setSetting('metal_source', e.target.value); applyQuotes(getSetting('prices_updated') || new Date().toISOString()); save(); render(); });
  on('set-fsrc', e => { setSetting('fx_source', e.target.value); applyQuotes(getSetting('prices_updated') || new Date().toISOString()); save(); render(); });
  view().querySelectorAll('[data-pal]').forEach(b => b.onclick = () => { PREFS.palette = b.dataset.pal; applyLook(); savePrefs(); render(); });
  securityCard().then(html => { const el = document.getElementById('sec'); if (el) { el.outerHTML = html.replace('<h2>Security</h2>', ''); bindSecurity(); } });
}

/* ---------------- forms ---------------- */
function openSheet(html, onReady) {
  const sh = document.getElementById('sheet'), bx = sh.querySelector('.sheet-box'); bx.oninput = bx.onclick = bx.onchange = null; bx.innerHTML = html; sh.hidden = false;
  sh.querySelector('.sheet-box').scrollTop = 0; if (onReady) onReady(sh.querySelector('.sheet-box')); searchSelects(sh.querySelector('.sheet-box'));
}
/* 1.23: every long list (categories, payees, accounts…) gets a search box: type a few letters, the list keeps only what matches */
const fold = x => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function searchSelects(root) {
  for (const sel of root.querySelectorAll('select:not([multiple]):not(.nosearch)')) {
    if (sel.dataset.srch || sel.options.length < 9) continue; sel.dataset.srch = '1';
    const all = Array.from(sel.children).map(n => n.cloneNode(true)), box = document.createElement('input');
    box.type = 'search'; box.className = 'selsearch'; box.placeholder = 'Search ' + sel.options.length + '…'; box.autocomplete = 'off'; box.setAttribute('aria-label', 'Search the list');
    sel.parentNode.insertBefore(box, sel);
    const keep = o => o.cloneNode(true);
    box.addEventListener('input', e => { e.stopPropagation();
      const w = fold(box.value).trim().split(/\s+/).filter(Boolean), before = sel.value, hit = t => w.every(x => fold(t).includes(x));
      sel.innerHTML = '';
      for (const n of all) {
        if (n.tagName === 'OPTGROUP') { const gl = n.label, os = Array.from(n.children).filter(o => !w.length || hit(gl + ' ' + o.textContent)); if (!os.length) continue;
          const g = n.cloneNode(false); os.forEach(o => g.appendChild(keep(o))); sel.appendChild(g); }
        else if (!w.length || hit(n.textContent) || (n.value === before && !w.length)) sel.appendChild(keep(n));
      }
      if (!sel.options.length) { const o = document.createElement('option'); o.disabled = true; o.textContent = 'Nothing matches "' + box.value + '"'; sel.appendChild(o); return; }
      const still = Array.from(sel.options).some(o => o.value === before && !o.disabled);
      if (still) sel.value = before; else { const f = Array.from(sel.options).find(o => !o.disabled && o.value !== ''); if (f) { sel.value = f.value; sel.dispatchEvent(new Event('change', { bubbles: true })); } }
    });
    box.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sel.focus(); } });
  }
}
function closeSheet() { document.getElementById('sheet').hidden = true; }
document.querySelector('#sheet .sheet-bg').onclick = closeSheet;
const field = (name, label, value, extra) => extra
  ? `<label class="f"><span>${label}</span><input name="${name}" value="${esc(value == null ? '' : value)}" ${extra}></label>`
  : `<label class="f"><span>${label}</span><input name="${name}" value="${esc(fmtNum(value))}" inputmode="decimal" autocomplete="off" data-amt></label>`;
/* amounts get their thousands separators when you leave the box */
document.getElementById('sheet').addEventListener('focusout', e => {
  const el = e.target; if (!el.hasAttribute || !el.hasAttribute('data-amt')) return;
  const n = num(el.value); if (n != null && !Number.isNaN(n)) el.value = fmtNum(n);
});
function formData(box) { const d = {}; box.querySelectorAll('[name]').forEach(el => { if (el.type === 'radio' && !el.checked) return; d[el.name] = el.value; }); return d; }
function bad(msg) { toast(msg); return false; }

function metalForm(id, copyOf) {
  const x = id ? q('SELECT * FROM metal_holdings WHERE id=?', [id])[0]
    : copyOf ? Object.assign({}, copyOf, { purchase_date: today() })
    : { metal: 'XAU', quantity: 1, weight: 1, unit: 'ozt', purity: 0.9999, currency: mcur(), purchase_date: today() };
  openSheet(`<h2>${id ? 'Edit' : copyOf ? 'Copy of' : 'Add'} precious metal${copyOf ? ': check the date and amounts' : ''}</h2>
    <div class="f"><span class="flabel">Metal</span><div class="ptypes">${METALS.map(m => `<label class="ptype"><input type="radio" name="metal" value="${m.sym}"${m.sym === x.metal ? ' checked' : ''}><span>${metalIcon(m.sym, 'coin', 28)}<b>${m.name}</b></span></label>`).join('')}</div></div>
    <div class="f"><span class="flabel">Kind</span><div class="ptypes ptypes5" id="formtiles"></div></div>
    ${field('description', 'Description (e.g. Maple Leaf 1 oz coin, 100 g bar)', x.description, 'autocomplete="off"')}
    <div class="f2">${field('quantity', 'How many', x.quantity)}${field('weight', 'Weight of each', x.weight)}</div>
    <div class="f2"><label class="f"><span>Weight unit</span><select name="unit">${Object.entries(UNITS).map(([k, v]) => `<option value="${k}"${k === x.unit ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    ${field('purity', 'Purity (fine content)', x.purity)}</div>
    <p class="hint">Purity: 0.9999 for most bullion; 0.9167 for 22 carat coins (Krugerrand, Eagle); 0.925 for sterling silver.</p>
    <div class="f2">${field('cost', 'Price paid for the metal', x.cost)}<label class="f"><span>Currency</span><select name="currency">${curOptions(x.currency || mcur())}</select></label></div>
    <div class="f2">${field('commission', 'Commission', x.commission || '')}${field('shipping', 'Shipping', x.shipping || '')}</div>
    ${field('other_fees', 'Other fees (bank fees, insurance, storage…)', x.other_fees || '')}
    <p class="hint">Fees are added to what you paid, so the gain shows your real return.</p>
    ${field('purchase_date', 'Date bought', x.purchase_date, 'type="date"')}
    ${shareFields(x)}
    <label class="f"><span>Notes</span><textarea name="notes">${esc(x.notes)}</textarea></label>
    <div class="preview" id="pv"></div>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${id ? '<div class="btns"><button class="btn light" data-f="dup">Duplicate</button><button class="btn danger" data-f="delete">Delete</button></div>' : ''}`, box => {
    const curMetal = () => (box.querySelector('[name=metal]:checked') || {}).value || 'XAU';
    const tiles = form => { box.querySelector('#formtiles').innerHTML = Object.entries(FORMS).map(([k, l]) => `<label class="ptype"><input type="radio" name="form" value="${k}"${k === form ? ' checked' : ''}><span>${metalIcon(curMetal(), k, 28)}<b>${l}</b></span></label>`).join(''); };
    tiles(x.form || 'coin');
    box.querySelectorAll('[name=metal]').forEach(r => r.onchange = () => { if (!id) box.querySelector('[name=purity]').value = METAL[curMetal()].purity;
      tiles((box.querySelector('[name=form]:checked') || {}).value || 'coin'); pv(); });
    const pv = () => { const d = formData(box);
      const hh = { metal: d.metal, quantity: num(d.quantity), weight: num(d.weight), unit: d.unit, purity: num(d.purity), cost: num(d.cost), commission: num(d.commission), shipping: num(d.shipping), other_fees: num(d.other_fees), currency: d.currency };
      const s = holdingStats(hh);
      let prem = '';
      if (d.purchase_date && s.oz > 0 && s.cost) { const sp = priceOn(d.metal, d.purchase_date, d.currency);
        if (sp) prem = `<br>Spot price then: about ${money(sp, d.currency)}/oz · you paid <b>${pct(s.cost / s.oz / sp - 1)}</b> over spot`; }
      box.querySelector('#pv').innerHTML = `${s.oz.toFixed(4)} troy oz pure · worth ${money(s.value, d.currency)}${s.fees ? ` · total cost ${money(s.cost, d.currency)}` : ''}${s.gain != null ? ` · <span class="${signCls(s.gain)}">${pct(s.gainPct)}</span>` : ''}${prem}`; };
    box.oninput = pv; pv();
    box.onclick = e => { const a = e.target.dataset.f; if (!a) return;
      if (a === 'cancel') return closeSheet();
      if (a === 'dup') { const cp = Object.assign({}, x); delete cp.id; return metalForm(null, cp); }
      if (a === 'delete') { ask('Delete this holding?').then(y => { if (!y) return; run('DELETE FROM metal_holdings WHERE id=?', [id]); run('UPDATE transactions SET link=NULL WHERE link=?', ['metal:' + id]); run('UPDATE recurring SET link=NULL WHERE link=?', ['metal:' + id]); save(); closeSheet(); render(); }); return; }
      const d = formData(box), qn = num(d.quantity), w = num(d.weight), pu = num(d.purity), cost = num(d.cost);
      if (!(qn > 0) || !(w > 0)) return bad('Enter how many and the weight.');
      if (!(pu > 0 && pu <= 1)) return bad('Purity is a number between 0 and 1, e.g. 0.9999.');
      const com = num(d.commission), ship = num(d.shipping), oth = num(d.other_fees);
      if ([cost, com, ship, oth].some(Number.isNaN)) return bad('Check the amounts: one is not a number.');
      const vals = [d.metal, d.description.trim(), qn, w, d.unit, pu, cost, com || 0, ship || 0, oth || 0, d.currency, d.purchase_date, d.notes.trim(), d.form || 'coin'];
      const sh = readShare(d); if (!sh) return bad('Your share is a percentage from 1 to 100.');
      if (id) run('UPDATE metal_holdings SET metal=?,description=?,quantity=?,weight=?,unit=?,purity=?,cost=?,commission=?,shipping=?,other_fees=?,currency=?,purchase_date=?,notes=?,form=? WHERE id=?', vals.concat([id]));
      else run('INSERT INTO metal_holdings(metal,description,quantity,weight,unit,purity,cost,commission,shipping,other_fees,currency,purchase_date,notes,form) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', vals);
      run('UPDATE metal_holdings SET share_pct=?,owners=?,co_owners=? WHERE id=?', [sh[0], sh[1], sh[2], id || q('SELECT last_insert_rowid() id')[0].id]);
      save(); closeSheet(); render(); };
  });
}
/* 1.34: '' = none; a number from −90 to 100; false = not valid */
function readGrowth(x) { const t = String(x == null ? '' : x).trim().replace('−', '-').replace('%', '').replace(',', '.'); if (!t) return null; const g = +t; return Number.isFinite(g) && g >= -90 && g <= 100 ? (g || null) : false; }
function propertyForm(id) {
  const p = id ? q('SELECT * FROM properties WHERE id=?', [id])[0] : { currency: home() };
  openSheet(`<h2>${id ? 'Edit' : 'Add'} property</h2>
    <div class="f"><span class="flabel">Type</span><div class="ptypes">${Object.entries(PROP_TYPES).map(([k, [l]]) => `<label class="ptype"><input type="radio" name="type" value="${k}"${k === (p.type || 'house') ? ' checked' : ''}><span>${propIcon(k, 28)}<b>${l}</b></span></label>`).join('')}</div></div>
    ${field('name', 'Name', p.name, 'autocomplete="off" placeholder="e.g. Condo on Main Street"')}
    ${field('address', 'Address (optional)', p.address, 'autocomplete="off"')}
    <div class="f2"><label class="f"><span>Currency</span><select name="currency">${curOptions(p.currency || home())}</select></label>
    ${field('purchase_date', 'Date bought', p.purchase_date, 'type="date"')}</div>
    <div class="f2">${field('purchase_price', 'Purchase price', p.purchase_price)}${field('purchase_costs', 'Purchase costs', p.purchase_costs)}</div>
    <p class="hint">Purchase costs: notary, transfer tax, inspection and the like.</p>
    ${id ? '' : field('current_value', 'What it is worth today (your estimate)', null)}
    <label class="switch"><span>Main home: I live here (no rent, not counted as empty)</span><input type="checkbox" name="main_home"${p.main_home ? ' checked' : ''}></label>
    ${colorField('properties', id, p.color)}
    ${field('growth_pct', 'Grows by (% a year, optional)', p.growth_pct, 'inputmode="decimal" placeholder="e.g. 4"')}
    <p class="hint">With a %, today's value is worked out from your last estimate (or the purchase price and date), growing that much each year. A new estimate starts it again from there.</p>
    ${shareFields(p)}
    <label class="f"><span>Notes</span><textarea name="notes">${esc(p.notes)}</textarea></label>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${id ? '<div class="btns"><button class="btn danger" data-f="delete">Delete property</button></div>' : ''}`, box => {
    box.onclick = e => { const a = e.target.dataset.f; if (!a) return;
      if (a === 'cancel') return closeSheet();
      if (a === 'delete') { ask('Delete this property and all its years?').then(y => { if (!y) return;
        for (const tb of ['property_years', 'rent_periods', 'property_items', 'property_values']) run(`DELETE FROM ${tb} WHERE property_id=?`, [id]);
        run('DELETE FROM properties WHERE id=?', [id]); run("UPDATE transactions SET link=NULL WHERE link=? OR link LIKE ?", ['property:' + id, 'property:' + id + ':%']); run("UPDATE recurring SET link=NULL WHERE link=? OR link LIKE ?", ['property:' + id, 'property:' + id + ':%']);
        state.propertyId = null; save(); closeSheet(); render(); }); return; }
      const d = formData(box), pp = num(d.purchase_price), pc = num(d.purchase_costs), cv = id ? null : num(d.current_value), gp = readGrowth(d.growth_pct);
      if (!d.name.trim()) return bad('Give the property a name.');
      if (gp === false) return bad('The yearly % is a number between −90 and 100.');
      if (!(pp > 0)) return bad('Enter the purchase price.');
      if (Number.isNaN(pc) || Number.isNaN(cv)) return bad('Check the amounts.');
      const ty = (box.querySelector('[name=type]:checked') || {}).value || 'house';
      const sh = readShare(d); if (!sh) return bad('Your share is a percentage from 1 to 100.');
      const vals = [d.name.trim(), d.address.trim(), d.currency, d.purchase_date, pp, pc || 0, d.notes.trim(), sh[1], ty, sh[0], sh[2]];
      if (id) run('UPDATE properties SET name=?,address=?,currency=?,purchase_date=?,purchase_price=?,purchase_costs=?,notes=?,owners=?,type=?,share_pct=?,co_owners=? WHERE id=?', vals.concat([id]));
      else { run('INSERT INTO properties(name,address,currency,purchase_date,purchase_price,purchase_costs,notes,owners,type,share_pct,co_owners) VALUES(?,?,?,?,?,?,?,?,?,?,?)', vals);
        state.propertyId = q('SELECT last_insert_rowid() id')[0].id; state.tab = 'property';
        if (cv > 0) run('INSERT INTO property_values(property_id,date,value,note) VALUES(?,?,?,?)', [state.propertyId, today(), cv, 'Your estimate']); }
      run('UPDATE properties SET growth_pct=?, main_home=? WHERE id=?', [gp, box.querySelector('[name=main_home]').checked ? 1 : 0, id || state.propertyId]);
      save(); closeSheet(); render(); };
  });
}
function rentForm(propertyId, rentId, copyOf) {
  const p = q('SELECT * FROM properties WHERE id=?', [propertyId])[0]; if (!p) return;
  const r = rentId ? q('SELECT * FROM rent_periods WHERE id=?', [rentId])[0] : copyOf || { start_date: today() };
  const c = p.currency || home();
  openSheet(`<h2>${rentId ? 'Edit' : 'Add'} rent period</h2>
    <div class="f2">${field('start_date', 'Rented from', r.start_date, 'type="date"')}${field('end_date', 'Rented until (empty: still rented)', r.end_date, 'type="date"')}</div>
    ${field('monthly_rent', 'Rent per month (' + c + ', whole property)', r.monthly_rent)}
    ${field('tenant', 'Tenant or note (optional)', r.tenant, 'autocomplete="off"')}
    <div class="preview" id="pv"></div>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${rentId ? '<div class="btns"><button class="btn light" data-f="dup">Duplicate</button><button class="btn danger" data-f="delete">Delete</button></div>' : ''}`, box => {
    const pv = () => { const d = formData(box), m = num(d.monthly_rent);
      box.querySelector('#pv').innerHTML = m > 0 ? `${whole(m * 12, c)} a year when rented all year` + (d.start_date && d.end_date ? ` · ${((dnum(d.end_date) - dnum(d.start_date) + 1) / 30.44).toFixed(1)} months` : '') : 'Enter the monthly rent.'; };
    box.oninput = pv; pv();
    box.onclick = e => { const a = e.target.dataset.f; if (!a) return;
      if (a === 'cancel') return closeSheet();
      if (a === 'dup') { const cp = Object.assign({}, r); delete cp.id; cp.start_date = r.end_date ? dstr(dnum(r.end_date) + 1) : today(); cp.end_date = null; return rentForm(propertyId, null, cp); }
      if (a === 'delete') { ask('Delete this rent period?').then(y => { if (!y) return; run('DELETE FROM rent_periods WHERE id=?', [rentId]); save(); closeSheet(); render(); }); return; }
      const d = formData(box), m = num(d.monthly_rent);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.start_date)) return bad('Enter the date the rent started.');
      if (d.end_date && d.end_date < d.start_date) return bad('The end date is before the start date.');
      if (!(m >= 0) || Number.isNaN(m) || m == null) return bad('Enter the monthly rent.');
      const vals = [d.start_date, d.end_date || null, m, d.tenant.trim()];
      if (rentId) run('UPDATE rent_periods SET start_date=?,end_date=?,monthly_rent=?,tenant=? WHERE id=?', vals.concat([rentId]));
      else run('INSERT INTO rent_periods(property_id,start_date,end_date,monthly_rent,tenant) VALUES(?,?,?,?,?)', [propertyId].concat(vals));
      save(); closeSheet(); render(); };
  });
}
function duplicateProperty(id) {
  const p = q('SELECT * FROM properties WHERE id=?', [id])[0]; if (!p) return;
  ask('Make a copy of "' + p.name + '" with its rent periods, costs and values? You can then change what differs.', 'Duplicate').then(y => { if (!y) return;
    run('INSERT INTO properties(name,address,currency,purchase_date,purchase_price,purchase_costs,current_value,notes,owners,type,share_pct,co_owners) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
      [p.name + ' (copy)', p.address, p.currency, p.purchase_date, p.purchase_price, p.purchase_costs, p.current_value, p.notes, p.owners || 1, p.type || 'house', p.share_pct, p.co_owners]);
    const nid = q('SELECT last_insert_rowid() id')[0].id;
    run('INSERT INTO rent_periods(property_id,start_date,end_date,monthly_rent,tenant,notes) SELECT ?,start_date,end_date,monthly_rent,tenant,notes FROM rent_periods WHERE property_id=?', [nid, id]);
    run('INSERT INTO property_items(property_id,kind,amount,freq,start_date,end_date,note) SELECT ?,kind,amount,freq,start_date,end_date,note FROM property_items WHERE property_id=?', [nid, id]);
    run('INSERT INTO property_values(property_id,date,value,note) SELECT ?,date,value,note FROM property_values WHERE property_id=?', [nid, id]);
    state.propertyId = nid; save(); render(); view().scrollTop = 0; toast('Copy made: edit its name and amounts'); });
}
function priceForm(sym) {
  const s = spot(sym), m = METAL[sym];
  openSheet(`<h2>${m.name} price</h2>${field('price', 'Price per troy ounce', s ? s.price : '')}
    <label class="f"><span>Currency</span><select name="currency">${curOptions(s ? s.currency : 'USD')}</select></label>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const a = e.target.dataset.f; if (!a) return; if (a === 'cancel') return closeSheet();
      const d = formData(box), p = num(d.price); if (!(p > 0)) return bad('Enter a price.');
      run('INSERT INTO prices(symbol,price,currency,updated,source) VALUES(?,?,?,?,?) ON CONFLICT(symbol) DO UPDATE SET price=excluded.price, currency=excluded.currency, updated=excluded.updated, source=excluded.source',
        [sym, p, d.currency, new Date().toISOString(), 'entered by you']);
      save(); closeSheet(); render(); };
  });
}
function fxForm(cur) {
  const H = home(), r = conv(1, H, cur);
  openSheet(`<h2>Exchange rate</h2>${field('rate', '1 ' + H + ' = how many ' + cur + '?', r == null ? '' : +r.toFixed(6))}
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const a = e.target.dataset.f; if (!a) return; if (a === 'cancel') return closeSheet();
      const v = num(formData(box).rate); if (!(v > 0)) return bad('Enter a rate.');
      const now = new Date().toISOString();
      if (H === 'EUR') run('INSERT OR REPLACE INTO fx(currency,per_eur,updated,source) VALUES(?,?,?,?)', [cur, v, now, 'entered by you']);
      else if (cur === 'EUR') run('INSERT OR REPLACE INTO fx(currency,per_eur,updated,source) VALUES(?,?,?,?)', [H, 1 / v, now, 'entered by you']);
      else { if (!FX[H]) run('INSERT OR REPLACE INTO fx(currency,per_eur,updated,source) VALUES(?,?,?,?)', [H, 1, now, 'entered by you']);
        loadFx(); run('INSERT OR REPLACE INTO fx(currency,per_eur,updated,source) VALUES(?,?,?,?)', [cur, FX[H] * v, now, 'entered by you']); }
      loadFx(); save(); closeSheet(); render(); };
  });
}

/* ---------------- export / import ---------------- */
async function exportDb() {
  await saveNow();
  const r = await native('exportDb', { b64: bytesToB64(await fileBytes()), name: 'kjt-finance-' + today() + (CRYPT ? '-encrypted.itdb' : '.sqlite') });
  if (r.ok) toast('Exported' + (r.where ? ' to ' + r.where : ''));
  else if (r.error) toast('Export failed: ' + r.error);
}
/* 1.39: one Import button. It asks first what to do with the file: merge it into your data (recommended), or replace
   everything (a copy of what is here now is kept, and Undo can bring it back). */
async function readDbFile(bytes) {   /* a database file, decrypted when needed (does not change this device's passcode) */
  if (isEncrypted(bytes)) {
    if (!(window.crypto && crypto.subtle)) { toast('Encryption is not available on this device.'); return null; }
    let o = CRYPT ? await decryptWith(bytes, null, CRYPT.raw) : null, msg = '';
    for (let i = 0; i < 5 && !o; i++) { const v = await pad({ title: 'This file is protected: enter its passcode', cancel: true, msg }); if (v == null) break; o = await decryptWith(bytes, v); msg = 'Wrong passcode'; }
    hideLock(); if (!o) return null; bytes = o.plain;
  }
  let c; try { c = new SQL.Database(bytes); } catch (e) { toast('That file is not a database.'); return null; }
  if (!isOurDb(c)) { c.close(); toast('That file is not a KJT Finance database.'); return null; }
  const hz = dbHealth(c); if (!hz.ok) { c.close(); bad('That file is damaged (' + hz.why + '). Nothing was changed.'); return null; } return c;
}
/* 2.0: a database must be whole before it is merged or takes the place of yours */
function dbHealth(c) {
  try { const r = qd(c, 'PRAGMA integrity_check'); const v = r.length && Object.values(r[0])[0];
    if (v !== 'ok') return { ok: false, why: 'the file is not whole' };
    const orphan = qd(c, 'SELECT COUNT(*) n FROM transactions WHERE account_id NOT IN (SELECT id FROM accounts)')[0].n;
    return { ok: true, orphan }; } catch (e) { return { ok: false, why: String(e.message || e).slice(0, 80) }; }
}
/* a copy of your data before it is replaced: if the copy cannot be written, nothing is replaced */
async function keepBeforeReplace() {
  const keep = `before-replace-${today()}-${Date.now() % 100000}.sqlite`, r = await native('fileWrite', { name: keep, b64: bytesToB64(await fileBytes()) });
  if (!r || r.error) { bad('Your data could not be copied first (' + ((r && r.error) || 'no answer') + '), so nothing was replaced.'); return false; } return true;
}
async function importAsk() {
  const r = await native('importDb', {}); if (!r.b64) { if (r.error) toast('Import failed: ' + r.error); return; }
  const c = await readDbFile(b64ToBytes(r.b64)); if (!c) return;
  const nT = (() => { try { return qd(c, 'SELECT COUNT(*) n FROM transactions')[0].n; } catch (e) { return '?'; } })(), nA = (() => { try { return qd(c, 'SELECT COUNT(*) n FROM accounts')[0].n; } catch (e) { return '?'; } })();
  openSheet(`<h2>Import a database file</h2><p class="sub">The file has ${nA} account${nA === 1 ? '' : 's'} and ${nT} transaction${nT === 1 ? '' : 's'}. What should happen with it?</p>
    <div class="choice"><button class="btn" data-f="merge">Merge it into my data</button><p class="sub">Recommended. What is new is added; what is the same is recognised and not doubled; the newer change wins. Nothing of yours is removed.</p></div>
    <div class="choice"><button class="btn danger" data-f="replace">Replace everything with it</button><p class="sub">Your data here is set aside and the file takes its place. A copy of your data is kept on this device, and Undo brings it back.</p></div>
    <div class="btns"><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = async e => { const f = e.target.dataset.f; if (!f) return; closeSheet(); if (f === 'cancel') { c.close(); return; }
      if (f === 'merge') { const st = mergeDb(c, true); c.close(); markUser(); await saveNow(); syncSoon(); toast(`Merged: ${st.added} added, ${st.updated} updated, ${st.deleted} removed`); render(); return; }
      if (!await ask('Replace everything here with the file? A copy of what is here now is kept, and Undo brings it back.', 'Replace')) { c.close(); return; }
      if (!await keepBeforeReplace()) { c.close(); return; }
      db.close(); db = c; prepareDb(); loadFx(); markUser(); await saveNow(); state.propertyId = null; toast('Replaced · your previous data is kept, and Undo brings it back'); render(); };
  });
}
async function importDb() {
  const r = await native('importDb', {});
  if (!r.b64) { if (r.error) toast('Import failed: ' + r.error); return; }
  let cand, bytes = b64ToBytes(r.b64);
  if (isEncrypted(bytes)) {
    if (!(window.crypto && crypto.subtle)) return toast('Encryption is not available on this device.');
    let o = null, msg = '';
    for (let i = 0; i < 5 && !o; i++) {
      const v = await pad({ title: 'This file is encrypted: enter its passcode', cancel: true, msg });
      if (v == null) break; o = await decryptWith(bytes, v); msg = 'Wrong passcode';
    }
    hideLock(); if (!o) return; bytes = o.plain;
  }
  try { cand = new SQL.Database(bytes); } catch (e) { return toast('That file is not a database.'); }
  if (!isOurDb(cand)) { cand.close(); return toast('That file is not a KJT Finance database.'); }
  { const hz = dbHealth(cand); if (!hz.ok) { cand.close(); return bad('That file is damaged (' + hz.why + '). Nothing was changed.'); } }
  if (!await ask('Replace everything in the app with the imported database? A copy of what is here now is kept first, and Undo brings it back.', 'Replace')) { cand.close(); return; }
  if (!await keepBeforeReplace()) { cand.close(); return; }
  db.close(); db = cand; prepareDb(); loadFx(); markUser(); await saveNow();
  state.propertyId = null; toast('Database imported · Undo brings back what was here'); render();
}

/* ---------------- events ---------------- */
function ask(msg, yes) {
  return new Promise(res => {
    const d = document.getElementById('dlg');
    const yb = d.querySelector('[data-y]'); d.querySelector('p').textContent = msg; yb.textContent = yes || 'Delete';
    yb.classList.toggle('danger', /^(delete|erase|yes, start fresh|replace|remove|write it off|turn off)/i.test(yb.textContent));   /* 1.34: red when it removes or replaces */
    d.hidden = false;
    d.onclick = e => { const b = e.target.closest('button'); if (!b && !e.target.classList.contains('dlg-bg')) return;
      d.hidden = true; res(!!(b && b.hasAttribute('data-y'))); };
  });
}
/* 1.19: keyboard: Ctrl+H hides or shows amounts; Esc closes what is open (a window, a question, the selection), or goes back */
document.addEventListener('keydown', e => {
  const L = document.getElementById('lock'); if (L && !L.hidden && L.innerHTML) return;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'h' || e.key === 'H')) { e.preventDefault(); const eb = document.getElementById('eye'); if (eb) eb.click(); return; }
  if (e.key !== 'Escape') return;
  const dlg = document.getElementById('dlg'), sh = document.getElementById('sheet');
  if (dlg && !dlg.hidden) { e.preventDefault(); const no = dlg.querySelector('button:not([data-y])'); if (no) no.click(); else dlg.hidden = true; return; }
  if (sh && !sh.hidden) { e.preventDefault(); closeSheet(); return; }
  const ae = document.activeElement; if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) { ae.blur(); return; }
  if (state.sel) { state.sel = null; selBar(); render(); return; }
  if (navBack()) e.preventDefault();
});
let toastTimer;
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 2600); }
document.getElementById('tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return;
  let t = b.dataset.tab;
  if (t === 'assetsgroup') t = isAsset(state.tab) ? state.tab : (state.lastAsec || 'accounts');
  if (state.tab === t || b.dataset.tab === 'assetsgroup') { state.propertyId = null; state.accountId = null; state.assetId = null; state.loanId = null; state.invId = null; }
  navRoot(); state.tab = t; render(); view().scrollTop = 0; };
document.getElementById('refresh').onclick = () => updatePrices(false);
document.getElementById('undo').onclick = () => undo();
document.getElementById('redo').onclick = () => redo();
document.addEventListener('keydown', e => { if (!(e.ctrlKey || e.metaKey) || e.altKey) return; const k = e.key.toLowerCase();
  if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;   /* typing keeps its own undo */
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); } else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); } });
document.getElementById('eye').onclick = () => { PREFS.hideAmt = !PREFS.hideAmt; applyLook(); savePrefs(); toast(PREFS.hideAmt ? 'Amounts hidden' : 'Amounts shown'); };
document.getElementById('search').onclick = () => { navRoot(); Object.assign(state, { tab: 'money', msec: 'tx', txPer: 'all', txCat: '', propertyId: null, accountId: null, assetId: null, loanId: null, invId: null }); render();
  const s = document.getElementById('tx-search'); if (s) { s.focus(); s.scrollIntoView({ block: 'center' }); } };
document.getElementById('fab').onclick = () => txForm(null, null, state.txAcct ? { account_id: +state.txAcct } : null);
document.getElementById('game').onclick = () => { if (state.tab !== 'play') { state.playFrom = state.tab; state.tab = 'play'; render(); view().scrollTop = 0; } };
document.getElementById('settings').onclick = () => { navRoot(); state.tab = 'more'; render(); view().scrollTop = 0; };
document.getElementById('back').onclick = () => goBack();
function goBack() {
  const dl = document.getElementById('dlg'); if (!dl.hidden) { dl.querySelector('[data-n]').click(); return true; }
  if (!document.getElementById('sheet').hidden) { closeSheet(); return true; }
  if (state.sel) { endSel(); return true; }
  if (navBack()) return true;
  if (state.tab === 'property' && state.propertyId) { state.propertyId = null; render(); return true; }
  if (state.tab === 'accounts' && state.accountId) { state.accountId = null; render(); return true; }
  if (state.tab === 'assets' && state.assetId) { state.assetId = null; render(); return true; }
  if (state.tab === 'loans' && state.loanId) { state.loanId = null; render(); return true; }
  if (state.tab === 'invest' && state.invId) { state.invId = null; render(); return true; }
  if (state.tab === 'play') { state.tab = 'invest'; render(); return true; }
  if (state.tab === 'sources') { state.tab = 'more'; render(); return true; }
  if (state.tab === 'tidy') { state.tab = 'money'; render(); return true; }
  if (state.tab !== 'overview') { navRoot(); state.tab = 'overview'; render(); return true; }
  return false;
}
window.__onBack = () => goBack();
window.addEventListener('resize', () => { for (const [id, k] of [['heroS', 'hpage'], ['cfS', 'cfPage']]) { const el = document.getElementById(id); if (el) fitSwipe(el, state[k] || 0); } });
view().addEventListener('click', e => {
  { const td = e.target.closest('[data-tidy]'); if (td) { const [a, x] = td.dataset.tidy.split('|'); tidyDo(a, x); return; } }
  { const gy = e.target.closest('[data-gy]'); if (gy) { state.gYear = gy.dataset.gy; render(); return; } }
  if (e.target.closest('[data-balfold]')) { const F = folded(); if (F.has('tx:balbar')) F.delete('tx:balbar'); else F.add('tx:balbar'); setSetting('folded', JSON.stringify(Array.from(F))); save('auto'); const st = view().scrollTop; render(); view().scrollTop = st; return; }
  { const bc = e.target.closest('[data-balacct]'); if (bc) { state.txAcct = String(state.txAcct) === bc.dataset.balacct ? '' : bc.dataset.balacct; render(); return; } }
  { const wr = e.target.closest('[data-watch]'); if (wr) return watchSheet(wr.dataset.watch);
    const wq = e.target.closest('[data-watchq]'); if (wq) { const [sy, nm] = wq.dataset.watchq.split('|'); return watchPut(sy, nm, 'Index'); } }
  { const gh = e.target.closest('h2.gh[data-agrp]'); if (gh) {   /* 1.49: each kind of account folds on its own (Chequing, Savings, Cards…) */
    const F = folded(), key = 'accounts:grp:' + gh.dataset.agrp; if (F.has(key)) F.delete(key); else F.add(key);
    setSetting('folded', JSON.stringify(Array.from(F))); save('auto'); gh.closest('.acard').classList.toggle('folded', F.has(key)); return; } }
  const el = e.target.closest('[data-act],[data-go],[data-fc],[data-irange],[data-inv],[data-itr],[data-metal],[data-prop],[data-item],[data-pval],[data-cfy],[data-cfp],[data-rent],[data-price],[data-fx],[data-chart],[data-range],[data-acct],[data-iecat],[data-bal],[data-asset],[data-aval],[data-hpage],[data-prange],[data-unfav],[data-favmv],[data-ie],[data-asec],[data-msec],[data-txm],[data-tx],[data-rec],[data-cat],[data-addsub],[data-addcat],[data-rp],[data-remdo],[data-remskip],[data-loan],[data-lpay],[data-txper],[data-rule],[data-cfold],[data-payee],[data-ptick],[data-punit],[data-mcur]'); if (!el) return;
  const d = el.dataset;
  if (d.chart) { state.chart = d.chart; const st = view().scrollTop; render(); view().scrollTop = st; }
  else if (d.range) { state.range = d.range; const st = view().scrollTop; render(); view().scrollTop = st; }
  else if (d.go) { e.preventDefault(); state.tab = d.go; state.propertyId = null; state.accountId = null; state.assetId = null; state.invId = d.invid ? +d.invid : null; state.loanId = d.loanid ? +d.loanid : null; render(); view().scrollTop = 0; }
  else if (d.metal) metalForm(+d.metal);
  else if (d.prop) { state.tab = 'property'; state.propertyId = +d.prop; render(); view().scrollTop = 0; }
  else if (d.item) itemForm(state.propertyId, +d.item);
  else if (d.pval) propertyValueForm(state.propertyId, +d.pval);
  else if (d.cfy) { state.cfYear = +d.cfy; if (el.classList.contains('yrow')) state.cfPage = 0; const st = view().scrollTop; render(); view().scrollTop = st; }
  else if (d.cfp) { state.cfPage = +d.cfp; const sc = document.getElementById('cfS'); if (sc) sc.scrollTo({ left: +d.cfp * sc.clientWidth, behavior: 'smooth' }); document.querySelectorAll('.cftabs .seg').forEach((b, j) => b.classList.toggle('on', j === +d.cfp)); }
  else if (d.rent) rentForm(state.propertyId, +d.rent);
  else if (d.asec) { state.tab = d.asec; state.propertyId = null; state.accountId = null; state.assetId = null; state.loanId = null; state.invId = null; render(); view().scrollTop = 0; }
  else if (d.msec) { state.msec = d.msec; render(); view().scrollTop = 0; }
  else if (d.mcur) { setSetting('metal_currency', d.mcur); save('auto'); const st = view().scrollTop; render(); view().scrollTop = st; }
  else if (d.punit) { setSetting('price_unit', d.punit); save('auto'); const st = view().scrollTop; render(); view().scrollTop = st; }
  else if (d.ptick != null) { state.psel = state.psel || new Set(); if (state.psel.has(d.ptick)) state.psel.delete(d.ptick); else state.psel.add(d.ptick); const st = view().scrollTop; render(); view().scrollTop = st; }
  else if (d.payee != null) payeeForm(d.payee);
  else if (d.cfold) { e.preventDefault(); toggleCard(d.cfold); }
  else if (d.rule) ruleForm(+d.rule);
  else if (d.txper) { state.txPer = d.txper; render(); }
  else if (d.txm) { state.txMonth = d.txm; const st = view().scrollTop; render(); view().scrollTop = st; }
  else if (d.tx) { if (state.sel) pickTx(el, +d.tx); else txForm(+d.tx); }
  else if (d.loan) { state.loanId = +d.loan; render(); view().scrollTop = 0; }
  else if (d.inv) { state.invId = +d.inv; render(); view().scrollTop = 0; }
  else if (d.itr) invTradeForm(state.invId, null, +d.itr);
  else if (d.lpay) loanPayForm(state.loanId, +d.lpay);
  else if (d.rec) recForm(+d.rec);
  else if (d.cat) catManage(+d.cat);
  else if (d.addsub) catForm(null, +d.addsub);
  else if (d.addcat) catForm(null, null, d.addcat);
  else if (d.rp) { state.rp = d.rp; const st = view().scrollTop; render(); view().scrollTop = st; }
  else if (d.remdo) { const r = q('SELECT * FROM recurring WHERE id=?', [+d.remdo])[0]; if (r) { addFromRecurring(r, r.next_date); advance(r); save(); toast('Added'); render(); } }
  else if (d.remskip) { const r = q('SELECT * FROM recurring WHERE id=?', [+d.remskip])[0]; if (r) { advance(r); save(); toast('Skipped this time'); render(); } }
  else if (d.ie) { state.ieRange = d.ie; const st = view().scrollTop; render(); view().scrollTop = st; }
  else if (d.unfav) { setFavs(favs().filter(c => c !== d.unfav)); render(); }
  else if (d.irange) { state.irange = d.irange; const st = view().scrollTop; render(); view().scrollTop = st;
    const iv = state.invId && q('SELECT symbol FROM investments WHERE id=?', [state.invId])[0];   /* 1.50: long ranges fetch the whole history once */
    if (iv && iv.symbol && LONG_RANGES.includes(d.irange)) longHistory(iv.symbol).then(n => { if (n && state.invId) { const s2 = view().scrollTop; render(); view().scrollTop = s2; } }); }
  else if (d.fc) { setSetting('fcst', d.fc); save('auto'); const st = view().scrollTop; render(); view().scrollTop = st; }
  else if (d.favmv) { const [c, dir] = d.favmv.split('|'), f = favs(), i = f.indexOf(c), j = i + +dir; if (i >= 0 && j >= 0 && j < f.length) { [f[i], f[j]] = [f[j], f[i]]; setFavs(f); const st = view().scrollTop; render(); view().scrollTop = st; } }
  else if (d.hpage) { const sc = document.getElementById('heroS'); if (sc) sc.scrollTo({ left: +d.hpage * sc.clientWidth, behavior: 'smooth' }); }
  else if (d.prange) { state.prange = d.prange; const st = view().scrollTop; render(); view().scrollTop = st; }
  else if (d.asset) { state.assetId = +d.asset; render(); view().scrollTop = 0; }
  else if (d.aval) assetValueForm(state.assetId, +d.aval);
  else if (d.acct) { state.tab = 'accounts'; state.accountId = +d.acct; render(); view().scrollTop = 0; }
  else if (d.iecat) { const r = state.ieRange || 'L12', y = new Date().getFullYear(); Object.assign(state, { tab: 'money', msec: 'tx', txCat: d.iecat, txAcct: '', txSearch: '', txPer: r === 'L12' ? 'all' : 'y', txMonth: r === 'PY' ? `${y - 1}-12` : today().slice(0, 7) }); render(); view().scrollTop = 0; }
  else if (d.bal) balanceForm(state.accountId, +d.bal);
  else if (d.price) priceForm(d.price);
  else if (d.fx) fxForm(d.fx);
  else switch (d.act) {
    case 'add-metal': metalForm(); break;
    case 'add-property': propertyForm(); break;
    case 'edit-property': propertyForm(+d.id); break;
    case 'dup-property': duplicateProperty(+d.id); break;
    case 'add-rent': rentForm(+d.id); break;
    case 'add-account': accountForm(); break;
    case 'add-tx': txForm(null, null, Object.assign(d.acctId ? { account_id: +d.acctId } : {}, d.link ? { link: d.link } : {})); break;
    case 'pay-card': { const bank = q("SELECT id FROM accounts WHERE type<>'credit' ORDER BY type='chequing' DESC, abc(name) LIMIT 1")[0];
      if (!bank) { toast('First add the bank account you pay the card from.'); break; }
      const ow = acctBalance(+d.id); txForm(null, null, { kind: 'transfer', account_id: bank.id, to_account_id: +d.id, amount: ow && ow.balance < 0 ? +(-ow.balance).toFixed(2) : null, note: 'Card payment' }); break; }
    case 'stewardship': state.tab = 'stewardship'; render(); view().scrollTop = 0; break;
    case 'recon': state.tab = 'recon'; state.reconId = d.id ? +d.id : null; render(); view().scrollTop = 0; break;
    case 'find-xfer': offerTransfers(false); break;
    case 'books': booksSheet(); break;
    case 'bank-file-save': saveBankFile(d.id); break;
    case 'xsaid-all': { const ids = (d.ids || '').split(',').map(Number).filter(Boolean), XC = transferCat(); if (!XC || !ids.length) break;
      ask(`Count ${ids.length} entr${ids.length > 1 ? 'ies' : 'y'} as transfers between your accounts? Their category becomes “Transfers & card payments”. Balances do not change.`, 'Count as transfers').then(y => { if (!y) return;
        db.exec('BEGIN'); try { for (const id of ids) { const t = q('SELECT * FROM transactions WHERE id=?', [id])[0]; if (!t) continue; run('INSERT INTO tx_sources(tx_uid,raw,why,created) VALUES(?,?,?,?)', [t.uid, JSON.stringify(t), 'counted as a transfer', Date.now()]); run('UPDATE transactions SET category_id=? WHERE id=?', [XC, id]); } db.exec('COMMIT'); } catch (er) { db.exec('ROLLBACK'); return bad('Could not change: ' + er.message); }
        BALC = {}; save(); toast(ids.length + ' counted as transfers'); render(); offerTransfers(true); }); break; }
    case 'stmt-bal': stmtBalances(+d.id); break;
    case 'why-change': changeSheet(); break;
    case 'cf-n': { state.cfN = +d.v; const st = view().scrollTop; render(); view().scrollTop = st; break; }
    case 'fix-all-accts': correctEveryAccount(); break;
    case 'bd-view': { state.bdView = d.v; const st = view().scrollTop; render(); view().scrollTop = st; break; }
    case 'bd-measure': { state.bdMeasure = d.v; const st = view().scrollTop; render(); view().scrollTop = st; break; }
    case 'why-month': monthSheet(); break;
    case 'match-buys': matchPurchases(); break;
    case 'find-repeat': findRepeatSheet(); break;
    case 'p-similar': similarPayeesSheet(); break;
    case 'sim-new': { const since = +getSetting('sim_since', '0'); similarPayeesSheet(new Set(q('SELECT DISTINCT payee FROM transactions WHERE created>=?', [since]).map(r => r.payee))); break; }
    case 'sim-later': setSetting('sim_since', ''); save('auto'); render(); break;
    case 'p-tickall': { const srch = low(state.psearch); state.psel = new Set(payeeList().filter(r => !srch || low(r.payee).includes(srch)).map(r => r.payee)); render(); break; }
    case 'cat-merge-many': catMergeMany(); break;
    case 'err-add': errorForm(+d.id); break;
    case 'err-all': correctAll(+d.id); break;
    case 'xfer-apply': applyLoose(+d.id); break;
    case 'recon-month': reconMonth(+d.id, d.ym); break;
    case 'tx-of': state.tab = 'money'; state.msec = 'tx'; state.txAcct = d.id; state.accountId = null; render(); view().scrollTop = 0; break;
    case 'csv': exportCsv(d.which); break;
    case 'add-loan': loanForm(); break;
    case 'edit-loan': loanForm(+d.id); break;
    case 'add-loanpay': loanPayForm(+d.id); break;
    case 'bank-import': bankImport(d.id ? +d.id : null); break;
    case 'add-rule': ruleForm(); break;
    case 'p-merge': payeeMergeForm(Array.from(state.psel || [])); break;
    case 'p-cat': payeeCatForm(Array.from(state.psel || [])); break;
    case 'p-clear': state.psel = new Set(); render(); break;
    case 'cat-clean': removeUnusedCats(); break;
    case 'cat-openall': state.copen = new Set(cats().rows.map(c => c.id)); render(); break;
    case 'cat-closeall': state.copen = new Set(); render(); break;
    case 'cat-slash': catSlashFix(); break;
    case 'cat-dups': catDupFix(); break;
    case 'tx-out': outMenu(txOutSpec); break;
    case 'rep-out': outMenu(() => reportSpec(el.dataset.d1, el.dataset.d2)); break;
    case 'rent-auto': rentAutoForm(+d.id); break;
    case 'rent-got': rentGot(+d.id, true); break;
    case 'rent-none': rentGot(+d.id, false); break;
    case 'rent-forgive': rentGot(+d.id, 'forgive'); break;
    case 'edit-tx': txForm(+d.id); break;
    case 'xmatch': expMatchSheet(); break;
    case 'cutfix': cutFixSheet(); break;
    case 'fxok': ask('Mark every estimated amount received (between currencies) as right, as they are now?', 'They are right').then(y => { if (!y) return; run("UPDATE transactions SET to_est=NULL WHERE to_est IN (1,2)"); save(); render(); }); break;
    case 'bankgap': bankBalanceAsk(q('SELECT id FROM accounts').map(a => a.id)); break;
    case 'chk-all': state.chkAll = +d.id; render(); break;
    case 'edit-bal': balanceForm(+d.id, +d.bid); break;
    case 'chk-accept': run('UPDATE account_balances SET compare=2 WHERE id=?', [+d.id]); save(); toast('Kept the app’s balance. It will not ask about this one again.'); render(); break;
    case 'chk-mode': case 'use-bank': chkMode(+d.id); break;
    case 'link-tx': navTo({ tab: 'money', msec: 'tx', txPer: 'all', txLink: el.dataset.link, txCat: '', txSearch: '', txAcct: '' }); break;
    case 'cat-tx': navTo({ tab: 'money', msec: 'tx', txPer: 'all', txCat: String(d.id), txSearch: '', txAcct: '' }); break;
    case 'app-import': appImport(); break;
    case 'check': navRoot(); state.tab = 'check'; render(); view().scrollTop = 0; break;
    case 'chk-recon': correctAll(+d.id); break;
    case 'chk-nocat': navRoot(); Object.assign(state, { tab: 'money', msec: 'tx', txPer: 'all', txCat: 'none', txSearch: '', txAcct: '' }); render(); break;
    case 'chk-props': payeeProps(d.name); break;
    case 'chk-later': { let L = []; try { L = JSON.parse(getSetting('chk_later', '[]')); } catch (e) {} L.push(d.key); setSetting('chk_later', JSON.stringify(L.slice(-500))); save('auto'); render(); break; }
    case 'asset-report': assetReport(el.dataset.which || null); break;
    case 'mmex-import': mmexImport(); break;
    case 'mmex-undo': mmexRestore(); break;
    case 'undo-import': undoImport(+d.id); break;
    case 'start-fresh': startFresh(); break;
    case 'sync-setup': syncSetup(); break;
    case 'sync-now': syncNow(true); break;
    case 'sync-stop': syncStop(); break;
    case 'merge-file': mergeFile(); break;
    case 'import-ask': importAsk(); break;
    case 'copy-upd': native('copyText', { text: updateInfo && updateInfo.command || '' }).then(() => toast('Copied: open Terminal and paste it (Ctrl+Shift+V), then press Enter')); break;
    case 'tx-clear': state.txCat = ''; state.txSearch = ''; state.txLink = ''; render(); break;
    case 'select-tx': state.sel = new Set(); render(); selBar(); break;
    case 'sort-uncat': state.txCat = 'none'; render(); state.sel = new Set(Array.from(view().querySelectorAll('[data-tx]')).map(r => +r.dataset.tx)); render(); selBar();
      toast('All of them are ticked: press Edit to choose a category, or untick some first'); break;
    case 'print-report': printReport(); break;
    case 'print-menu': printMenu(); break;
    case 'give': giveForm(); break;
    case 'giving-page': state.tab = 'money'; state.msec = 'giving'; render(); break;
    case 'add-inv': invTypeSheet(); break;
    case 'find-dups': findDups(); break;
    case 'play': if (state.tab !== 'play') state.playFrom = state.tab; state.tab = 'play'; render(); view().scrollTop = 0; break;
    case 'time-machine': timeMachine(); break;
    case 'play-setup': playSetup(); break;
    case 'play-buy': playBuy(); break;
    case 'watch-add': watchAdd(); break;
    case 'play-exit': state.tab = state.playFrom && state.playFrom !== 'play' ? state.playFrom : 'overview'; state.playFrom = null; render(); view().scrollTop = 0; break;
    case 'play-sound': setSetting('psound', soundOn() ? '0' : '1'); save('auto'); if (soundOn()) musicStart(); else musicStop(); render(); break;
    case 'inv-edit': { const k = (q('SELECT kind FROM investments WHERE id=?', [state.invId])[0] || {}).kind; k === 'gic' || k === 'bond' ? fixedForm(k, state.invId) : invForm(state.invId); break; }
    case 'inv-cash': invCash(state.invId); break;
    case 'inv-buy': invTradeForm(state.invId, 'buy'); break;
    case 'inv-sell': invTradeForm(state.invId, 'sell'); break;
    case 'inv-div': invTradeForm(state.invId, 'div'); break;
    case 'inv-price': invPriceForm(state.invId); break;
    case 'add-asset': assetForm(); break;
    case 'check-update': checkUpdate(true); break;
    case 'install-update': installUpdate(); break;
    case 'edit-asset': assetForm(+d.id); break;
    case 'add-avalue': assetValueForm(+d.id); break;
    case 'pin-on': case 'pin-change': case 'pin-off': securityAction(d.act); break;
    case 'edit-account': accountForm(+d.id); break;
    case 'add-balance': balanceForm(+d.id); break;
    case 'add-item': itemForm(+d.id); break;
    case 'add-pvalue': propertyValueForm(+d.id); break;
    case 'update': updatePrices(false); break;
    case 'history': toast('Loading price history…'); loadHistory(false); break;
    case 'export': exportDb(); break;
    case 'import': importDb(); break;
  }
});

/* ---------------- passcode, encryption and fingerprint ----------------
   With a passcode the database file is encrypted (AES-256-GCM). The data key is random; it is kept
   in the file wrapped with a key made from the passcode (PBKDF2-SHA-256, 310,000 rounds).
   Fingerprint / face unlock keeps a copy of the data key that only the phone's biometric hardware
   (Android Keystore) or the desktop keyring + fingerprint reader (Linux) can release.
   File: "ITENC1" | version 1 | rounds (4) | salt (16) | wrap iv (12) | wrapped key (48) | data iv (12) | data */
const ENC_MAGIC = [73, 84, 69, 78, 67, 49];   // "ITENC1"
const ENC_ROUNDS = 310000;
let CRYPT = null;      // { dek: CryptoKey, raw: Uint8Array, salt, wrapIv, wrapped, rounds }
let PREFS = {};        // small settings readable before unlocking: theme, size, passcode length, fingerprint, lock delay
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
function isEncrypted(b) { return b && b.length > 110 && ENC_MAGIC.every((v, i) => b[i] === v); }
async function kekFrom(pass, salt, rounds) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const importDek = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
function parseEnc(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); let o = 7;
  const rounds = dv.getUint32(o); o += 4;
  const salt = b.slice(o, o += 16), wrapIv = b.slice(o, o += 12), wrapped = b.slice(o, o += 48), iv = b.slice(o, o += 12);
  return { rounds, salt, wrapIv, wrapped, iv, data: b.slice(o) };
}
async function encryptBytes(plain) {
  const iv = rnd(12), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, CRYPT.dek, plain));
  const out = new Uint8Array(7 + 4 + 16 + 12 + 48 + 12 + ct.length);
  out.set(ENC_MAGIC, 0); out[6] = 1; new DataView(out.buffer).setUint32(7, CRYPT.rounds);
  let o = 11; for (const part of [CRYPT.salt, CRYPT.wrapIv, CRYPT.wrapped, iv, ct]) { out.set(part, o); o += part.length; }
  return out;
}
/* opens an encrypted file with a passcode, or with the data key itself (fingerprint); null if wrong */
async function decryptWith(b, pass, rawKey) {
  const e = parseEnc(b);
  try {
    let raw = rawKey;
    if (!raw) { const kek = await kekFrom(pass, e.salt, e.rounds); raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: e.wrapIv }, kek, e.wrapped)); }
    const dek = await importDek(raw);
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: e.iv }, dek, e.data));
    return { plain, crypt: { dek, raw, salt: e.salt, wrapIv: e.wrapIv, wrapped: e.wrapped, rounds: e.rounds } };
  } catch (err) { return null; }
}
async function setPasscode(pass) {   /* new passcode: keeps the data key if there is one, wraps it again */
  const raw = CRYPT ? CRYPT.raw : rnd(32), salt = rnd(16), wrapIv = rnd(12), kek = await kekFrom(pass, salt, ENC_ROUNDS);
  const wrapped = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: wrapIv }, kek, raw));
  CRYPT = { dek: await importDek(raw), raw, salt, wrapIv, wrapped, rounds: ENC_ROUNDS };
}
async function checkPasscode(pass) {
  try { const kek = await kekFrom(pass, CRYPT.salt, CRYPT.rounds);
    const raw = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: CRYPT.wrapIv }, kek, CRYPT.wrapped));
    return raw.length === CRYPT.raw.length && raw.every((v, i) => v === CRYPT.raw[i]);
  } catch (e) { return false; }
}
async function loadPrefs() { const r = await native('getPrefs', {}); try { PREFS = JSON.parse(r.json || '{}') || {}; } catch (e) { PREFS = {}; } applyLook(); }
function savePrefs() { return native('setPrefs', { json: JSON.stringify(PREFS) }); }
const darkQuery = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', () => applyLook());
function applyLook() {
  const de = document.documentElement;
  de.dataset.palette = PREFS.palette || 'purple';
  const dark = PREFS.theme === 'dark' || (PREFS.theme !== 'light' && darkQuery && darkQuery.matches);
  de.dataset.mode = dark ? 'dark' : 'light';
  setTimeout(() => { const cs = getComputedStyle(de); native('statusBar', { color: cs.getPropertyValue('--head').trim(), nav: cs.getPropertyValue('--card').trim(), dark }); }, 0);
  if (PREFS.size === 'large' || PREFS.size === 'larger') de.dataset.size = PREFS.size; else delete de.dataset.size;
  de.dataset.density = PREFS.density === 'roomy' ? 'roomy' : 'compact';   /* 2.5: compact by default: more on each screen */
  de.classList.toggle('hideamt', !!PREFS.hideAmt); const eb = document.getElementById('eye'); if (eb) eb.classList.toggle('on', !!PREFS.hideAmt);
}

/* the keypad screen; resolves with the digits, 'BIO' or null (cancel) */
const lockEl = () => document.getElementById('lock');
let padKey = null;
function pad(o) {
  return new Promise(res => {
    const L = lockEl(); let val = '';
    const fp = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 11v3M8.5 9.5a3.5 3.5 0 0 1 7 0V14a6 6 0 0 1-1 3.3M8.5 13v1a3.5 3.5 0 0 0 1 2.5M5.5 15V10a6.5 6.5 0 0 1 11.6-4M18.5 10v3"/></svg>';
    const left = o.length ? (o.bio ? `<button class="txt" data-k="bio" aria-label="Fingerprint">${fp}</button>` : '<button class="txt" data-k="" disabled></button>') : '<button class="txt" data-k="ok">OK</button>';
    L.innerHTML = `<h2>${esc(o.title)}</h2><div class="dots"></div><div class="msg">${esc(o.msg || '')}</div>
      <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-k="${n}">${n}</button>`).join('')}${left}<button data-k="0">0</button><button class="txt" data-k="del" aria-label="Delete">⌫</button></div>
      ${o.cancel ? '<button class="lockbtn" data-k="cancel">Cancel</button>' : ''}`;
    L.hidden = false;
    const dots = () => { const n = o.length || Math.max(4, val.length); L.querySelector('.dots').innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < val.length ? 'on' : ''}"></i>`).join(''); };
    const msg = t => { L.querySelector('.msg').textContent = t; };
    const done = v => { L.onclick = null; document.removeEventListener('keydown', padKey); padKey = null; res(v); };
    const key = k => {
      if (k === 'del') val = val.slice(0, -1);
      else if (k === 'cancel') return done(null);
      else if (k === 'bio') return done('BIO');
      else if (k === 'ok') { if (val.length >= 4) return done(val); msg('Use 4 to 8 digits'); }
      else if (/^\d$/.test(k) && val.length < (o.length || 8)) val += k;
      dots();
      if (o.length && val.length === o.length) setTimeout(() => done(val), 120);
    };
    L.onclick = e => { const b = e.target.closest('[data-k]'); if (b && b.dataset.k !== '') key(b.dataset.k); };
    if (padKey) document.removeEventListener('keydown', padKey);
    padKey = e => { if (/^\d$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('del'); else if (e.key === 'Enter') key(o.length ? '' : 'ok'); else if (e.key === 'Escape' && o.cancel) key('cancel'); };
    document.addEventListener('keydown', padKey);
    dots();
  });
}
function hideLock() { const L = lockEl(); L.hidden = true; L.innerHTML = ''; if (window.__quickPending && APP_READY) setTimeout(window.__quickAdd, 200); }
/* quick add: the + button, and "Add transaction" when you long-press (or right-click) the app's icon */
let APP_READY = false;
window.__quickAdd = () => {
  if (!db || !APP_READY || !lockEl().hidden) { window.__quickPending = true; return; }
  window.__quickPending = false;
  if (!q('SELECT COUNT(*) n FROM accounts')[0].n) { state.tab = 'accounts'; render(); return toast('First add an account (or cash), then your transactions.'); }
  closeSheet(); state.tab = 'money'; state.msec = 'tx'; render(); txForm(null, null, state.txAcct ? { account_id: +state.txAcct } : null);
};
async function bioAvailable() { const r = await native('bioAvailable', {}); return r.available ? (r.kind || 'fingerprint') : null; }

/* asks until the right passcode (or fingerprint); opening = the encrypted file at start */
let wrongCount = 0;
async function unlockLoop(opening) {
  const bio = PREFS.bio ? await bioAvailable() : null;
  let msg = '', triedBio = false;
  for (;;) {
    let v;
    if (bio && !triedBio) { triedBio = true; v = 'BIO'; }
    else v = await pad({ title: 'Enter your passcode', length: PREFS.pinLength || null, bio: !!bio, msg });
    if (v === 'BIO') {
      lockEl().hidden = false;
      const r = await native('bioUnlock', {});
      if (r.dek) {
        const raw = b64ToBytes(r.dek);
        if (opening) { const o = await decryptWith(opening, null, raw); if (o) { hideLock(); return o; } }
        else if (CRYPT && raw.every((x, i) => x === CRYPT.raw[i])) { hideLock(); return true; }
        msg = 'Fingerprint unlock needs setting up again (More › Security)';
      } else msg = r.error === 'changed' ? 'Fingerprints changed: use your passcode, then turn fingerprint on again' : (r.error ? '' : '');
      continue;
    }
    if (v == null) continue;
    if (wrongCount >= 5) { msg = 'Too many tries: wait 30 seconds'; await new Promise(r => setTimeout(r, 30000)); wrongCount = 3; }
    const ok = opening ? await decryptWith(opening, v) : (await checkPasscode(v) ? true : null);
    if (ok) { wrongCount = 0; hideLock(); if (PREFS.pinLength !== v.length) { PREFS.pinLength = v.length; savePrefs(); }   /* 1.56: this device now opens as soon as the last digit is typed */
      return ok; }
    wrongCount++; msg = 'Wrong passcode';
  }
}
/* lock again after the app has been in the background (not while a file picker or fingerprint prompt is open) */
let hiddenAt = null, nativeBusy = 0, unlocking = false;
document.addEventListener('visibilitychange', async () => {
  if (!CRYPT || !db || nativeBusy) { hiddenAt = null; return; }
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (hiddenAt == null || unlocking) return;
  const away = Date.now() - hiddenAt; hiddenAt = null;
  if (away >= (PREFS.lockAfter || 0) * 60000) { unlocking = true; try { await unlockLoop(null); } finally { unlocking = false; } }
});

/* settings: turn on, change, turn off */
async function newPasscodeFlow(title) {
  for (;;) {
    const a = await pad({ title: title || 'Choose a passcode (4 to 8 digits)', cancel: true });
    if (a == null) { hideLock(); return null; }
    const b = await pad({ title: 'Enter it again', length: a.length, cancel: true });
    if (b == null) { hideLock(); return null; }
    if (a === b) { hideLock(); return a; }
    title = 'They were not the same. Choose a passcode';
  }
}
async function confirmCurrent() {
  for (let i = 0; i < 5; i++) {
    const v = await pad({ title: 'Enter your current passcode', length: PREFS.pinLength || null, cancel: true, msg: i ? 'Wrong passcode' : '' });
    if (v == null) { hideLock(); return false; }
    if (await checkPasscode(v)) { hideLock(); return true; }
  }
  hideLock(); return false;
}
async function securityAction(act) {
  if (!(window.crypto && crypto.subtle)) return toast('Encryption is not available on this device.');
  if (act === 'pin-on' || act === 'pin-change') {
    if (act === 'pin-change' && !await confirmCurrent()) return;
    const p = await newPasscodeFlow(); if (!p) return;
    toast('Encrypting…'); await setPasscode(p); PREFS.pinLength = p.length; if (PREFS.lockAfter == null) PREFS.lockAfter = 1;
    await savePrefs(); await saveNow(); native('secure', { on: true });
    if (PREFS.bio) await native('bioEnable', { dek: bytesToB64(CRYPT.raw) });
    toast(act === 'pin-on' ? 'Passcode on: your data file is now encrypted' : 'Passcode changed');
  } else if (act === 'pin-off') {
    if (!await confirmCurrent()) return;
    if (!await ask('Turn off the passcode? The data file will no longer be encrypted.', 'Turn off')) return;
    CRYPT = null; PREFS.pinLength = null; PREFS.bio = false; await savePrefs(); await native('bioDisable', {}); await saveNow(); native('secure', { on: !!PREFS.noShots });
    toast('Passcode off');
  } else if (act === 'bio-on') {
    const r = await native('bioEnable', { dek: bytesToB64(CRYPT.raw) });
    if (r.ok) { PREFS.bio = true; await savePrefs(); toast('Fingerprint unlock on'); } else toast(r.error ? 'Not turned on: ' + r.error : 'Not turned on');
  } else if (act === 'bio-off') { PREFS.bio = false; await savePrefs(); await native('bioDisable', {}); toast('Fingerprint unlock off'); }
  render();
}
async function securityCard() {
  const bio = CRYPT ? await bioAvailable() : null;
  const on = !!CRYPT, la = PREFS.lockAfter == null ? 1 : PREFS.lockAfter;
  return `<div class="card"><h2>Security</h2>
    ${on ? `<p class="sub">Passcode on: the data file on this device and your exports are encrypted.</p>
      ${bio ? `<div class="switch"><span>Unlock with ${bio}</span><input type="checkbox" id="set-bio"${PREFS.bio ? ' checked' : ''}></div>` : ''}
      <label class="f"><span>Lock again after leaving the app</span><select id="set-lock">${[[0, 'Immediately'], [0.5, 'After 30 seconds'], [1, 'After 1 minute'], [2, 'After 2 minutes'], [5, 'After 5 minutes'], [15, 'After 15 minutes']].map(([v, l]) => `<option value="${v}"${v === la ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="btns"><button class="btn light" data-act="pin-change">Change passcode</button><button class="btn danger" data-act="pin-off">Turn off</button></div>`
    : `<p class="sub">Protect the app with a number passcode. Your data file is then encrypted, and so are your exports. If you forget the passcode, nobody can open the data, so keep an exported backup and remember the passcode.</p>
      <div class="btns"><button class="btn" data-act="pin-on">Turn on passcode</button></div>`}
    <div class="switch"><span>Block screenshots and screen recording${on ? ' (always on with a passcode)' : ''}</span><input type="checkbox" id="set-shots"${on || PREFS.noShots ? ' checked' : ''}${on ? ' disabled' : ''}></div>
    <p class="sub" style="margin:4px 0 0">Also hides the app's content in the list of open apps. Works on Android; Linux cannot stop screenshots.</p></div>`;
}
function bindSecurity() {
  const b = document.getElementById('set-bio'); if (b) b.onchange = () => securityAction(b.checked ? 'bio-on' : 'bio-off');
  const l = document.getElementById('set-lock'); if (l) l.onchange = () => { PREFS.lockAfter = +l.value; savePrefs(); };
  const sh = document.getElementById('set-shots'); if (sh) sh.onchange = () => { PREFS.noShots = sh.checked; savePrefs(); native('secure', { on: !!CRYPT || PREFS.noShots }); toast(sh.checked ? 'Screenshots are blocked' : 'Screenshots are allowed'); };
}

/* ---------------- income and expenses, everything together ----------------
   Income: rent and other income from the properties, and the interest the accounts earn (estimated from
   their interest rate and balance). Expenses: every property cost (condo fees, taxes, insurance, repairs…).
   Your share only, in your home currency. */
function ieModel() { return BALC.__ie || (BALC.__ie = ieModel0()); }
function ieModel0() {
  const H = home(), m = {};
  const slot = key => (m[key] = m[key] || { rent: 0, other: 0, interest: 0, hin: 0, costs: 0, byKind: {} });
  for (const p of q('SELECT * FROM properties')) {
    const st = propertyStats(p), k = st.share, c = p.currency || H;
    for (const yr of st.rows) for (const f of yr.months) {
      if (!f.owned || f.future) continue;
      const key = `${f.y}-${String(f.m + 1).padStart(2, '0')}`, d = key + '-15', x = slot(key), cv = v => convOn(v * k, c, H, d) || 0;
      x.rent += cv(f.rent); x.other += cv(f.income); x.costs += cv(f.costs);
      for (const [kk, v] of Object.entries(f.byKind)) if (pmeta(kk)[1] === 'cost') x.byKind[kk] = (x.byKind[kk] || 0) + cv(v);
    }
  }
  const now = today();
  /* your own transactions: not transfers, not those linked to a property (already counted above), not savings */
  const A = Object.fromEntries(q('SELECT * FROM accounts').map(x => [x.id, x])), C = cats();
  /* 1.20: added up by the database per month, account and category (thousands of transactions stay fast) */
  for (const t of q("SELECT substr(date,1,7) ym, account_id, category_id, kind, SUM(amount) amount FROM transactions WHERE kind<>'transfer' AND date<=? AND (link IS NULL OR link NOT LIKE 'property:%') GROUP BY ym, account_id, category_id, kind", [now])) {
    const top = C.top(t.category_id); if (top && top.kind === 'save') continue;
    const a = A[t.account_id] || {}, c = a.currency || H, amt = t.amount * shareOf(a), v = c === H ? amt : convOn(amt, c, H, t.ym + '-15') || 0, x = slot(t.ym);
    if (t.kind === 'in') x.hin += v; else { x.costs += v; const kk = 'cat:' + (top ? top.name : 'No category'); x.byKind[kk] = (x.byKind[kk] || 0) + v; }
  }
  /* a loan written off is a loss in the month it was written off */
  for (const l of q('SELECT * FROM loans WHERE written_off IS NOT NULL')) { const s = loanStats(l); if (!s.lost || l.written_off > now) continue;
    const x = slot(l.written_off.slice(0, 7)), v = convOn(s.lost, l.currency || H, H, l.written_off) || 0; x.costs += v; x.byKind['cat:Loans written off'] = (x.byKind['cat:Loans written off'] || 0) + v; }
  /* 1.38: dividends and distributions you recorded on an investment */
  for (const d of q("SELECT t.date, t.amount, i.currency FROM inv_trades t JOIN investments i ON i.id=t.inv_id WHERE t.kind='div'"))
    if (d.date <= now) { const x = slot(d.date.slice(0, 7)); x.div = (x.div || 0) + (convOn(d.amount, d.currency || H, H, d.date) || 0); }
  for (const iv of q("SELECT * FROM investments WHERE kind IN ('gic','bond')")) for (const [ym, v] of Object.entries(fixedIncome(iv, '0000', now))) { const x = slot(ym); x.div = (x.div || 0) + (convOn(v, iv.currency || H, H, ym + '-15') || 0); }
  /* interest from loans you made, received outside your accounts (in your accounts it is already a transaction) */
  for (const p of q('SELECT p.*, l.currency FROM loan_payments p JOIN loans l ON l.id=p.loan_id WHERE p.interest>0 AND p.account_id IS NULL'))
    if (p.date <= now) slot(p.date.slice(0, 7)).hin += convOn(p.interest, p.currency || H, H, p.date) || 0;
  /* 1.57: no more estimated interest from the rate on savings accounts: real interest arrives as transactions, so This month matches Cash flow */
  return m;
}
function ieRange(model, range) {
  const now = today(), ym = now.slice(0, 7), yNow = +now.slice(0, 4);
  let keys = [];
  if (range === 'Y') keys = Array.from({ length: +now.slice(5, 7) }, (_, i) => `${yNow}-${String(i + 1).padStart(2, '0')}`);
  else if (range === 'PY') keys = Array.from({ length: 12 }, (_, i) => `${yNow - 1}-${String(i + 1).padStart(2, '0')}`);
  else { let y = yNow, mo = +now.slice(5, 7); for (let i = 0; i < 12; i++) { keys.unshift(`${y}-${String(mo).padStart(2, '0')}`); mo--; if (!mo) { mo = 12; y--; } } }
  const t = { rent: 0, other: 0, interest: 0, hin: 0, div: 0, costs: 0, byKind: {}, months: [] };
  for (const key of keys) { const x = model[key] || { rent: 0, other: 0, interest: 0, hin: 0, costs: 0, byKind: {} };
    t.rent += x.rent; t.other += x.other; t.interest += x.interest; t.hin += x.hin || 0; t.div += x.div || 0; t.costs += x.costs;
    for (const [kk, v] of Object.entries(x.byKind)) t.byKind[kk] = (t.byKind[kk] || 0) + v;
    t.months.push({ key, inc: x.rent + x.other + x.interest + (x.hin || 0) + (x.div || 0), out: x.costs, current: key === ym }); }
  t.income = t.rent + t.other + t.interest + t.hin + t.div; t.net = t.income - t.costs;
  return t;
}
function ieCard() {
  const H = home(), model = ieModel();
  if (!Object.keys(model).length) return `<div class="card"><p class="sub">Add transactions under Cash flow, rent periods and costs to your properties, and interest rates to your savings accounts, to see your income and expenses here.</p></div>`;
  state.ieRange = state.ieRange || 'L12';
  const t = ieRange(model, state.ieRange), yNow = new Date().getFullYear();
  const segs = [['L12', 'Last 12 months'], ['Y', String(yNow) + ' so far'], ['PY', String(yNow - 1)]].map(([kk, l]) => `<button class="seg${state.ieRange === kk ? ' on' : ''}" data-ie="${kk}">${l}</button>`).join('');
  const max = Math.max(1, ...t.months.map(x => Math.max(x.inc, x.out)));
  const bars = `<div class="iebars">${t.months.map(x => `<div class="ieb${x.current ? ' cur' : ''}"><div class="iebp"><i class="in" style="height:${(x.inc / max * 100).toFixed(1)}%"></i><i class="out" style="height:${(x.out / max * 100).toFixed(1)}%"></i></div><span>${MONTHS[+x.key.slice(5, 7) - 1][0]}</span></div>`).join('')}</div>
    <div class="legend"><span><i class="lin"></i>Income</span><span><i class="lout"></i>Expenses</span></div>`;
  const rows = (list, total) => list.filter(([, v]) => v > 0.5).map(([l, v, ck]) => `<div class="arow ie${ck ? ' tap' : ''}"${ck ? ` data-iecat="${ck}"` : ''}><span class="al">${l}${ck ? ' <span class="chev">›</span>' : ''}</span><span class="av">${whole(v, H)}</span><span class="ap">${total ? Math.round(v / total * 100) + '%' : ''}</span></div>`).join('') || '<p class="sub">None in this period.</p>';
  const inc = [['Your income (transactions)', t.hin], ['Rent', t.rent], ['Other property income', t.other], ['Dividends & interest', t.div], ['Interest (estimated)', t.interest]];
  const CC = cats(), catKey = kk => { if (!kk.startsWith('cat:')) return ''; const nm = kk.slice(4); if (nm === 'No category') return 'none'; const c = CC.rows.find(x => !x.parent_id && x.name === nm); return c ? String(c.id) : ''; };
  const exp = Object.entries(t.byKind).sort((a, b) => b[1] - a[1]).map(([kk, v]) => [esc(kk.startsWith('cat:') ? kk.slice(4) : pmeta(kk)[0] + ' (property)'), v, catKey(kk)]);
  const n = t.months.length || 1;
  return `<div class="card"><div class="segs">${segs}</div>
    <div class="ie3"><div class="stat"><div class="k">Income</div><div class="v up">${whole(t.income, H)}</div></div>
      <div class="stat"><div class="k">Expenses</div><div class="v down">${whole(t.costs, H)}</div></div>
      <div class="stat"><div class="k">Net</div><div class="v ${signCls(t.net)}">${whole(t.net, H)}</div></div></div>
    <p class="sub" style="margin:8px 0">${whole(t.income / n, H)} in and ${whole(t.costs / n, H)} out a month on average${t.income ? ` · you keep <b class="${signCls(t.net)}">${Math.round(t.net / t.income * 100)}%</b> of your income` : ''}.</p>
    ${bars}
    <h3 class="ieh">Income</h3><div class="alloc">${rows(inc, t.income)}</div>
    <h3 class="ieh">Expenses</h3><div class="alloc">${rows(exp, t.costs)}</div>
    <p class="sub" style="margin:10px 0 0">From your transactions (savings and transfers left out), your properties (your share) and dividends you recorded. Details under Cash flow › Reports.</p></div>`;
}

/* ---------------- Money: transactions, recurring, reminders, categories, reports ----------------
   Kept simple on purpose: a category can have subcategories, and no deeper.
   An account's balance = its last balance check (the real balance from the bank) + the transactions after it.
   Credit cards are accounts too: purchases raise what you owe, a payment is a transfer from a bank account.
   A transaction can be linked to something you own (a property, a metal holding, another asset): it then
   shows on that item's page. Transactions linked to a property are not counted again in Income & expenses,
   because the property's rent and costs already are. "Savings & investments" are not spending. */
const DEFAULT_CATS = [
  ['out', 'Home', ['Maintenance', 'Furniture']], ['out', 'Food', ['Groceries', 'Restaurants']],
  ['out', 'Transport', ['Fuel', 'Car costs', 'Transit']], ['out', 'Bills', ['Phone & internet', 'Utilities', 'Insurance']],
  ['out', 'Health', []], ['out', 'Church & giving', []], ['out', 'Personal', []], ['out', 'Gifts', []],
  ['out', 'Travel', []], ['out', 'Taxes', []], ['out', 'Other', []],
  ['in', 'Salary', []], ['in', 'Rent received', []], ['in', 'Interest', []], ['in', 'Gifts received', []], ['in', 'Other income', []],
  ['save', 'Savings & investments', ['Precious metals', 'Property', 'Big purchases']],
  ['save', 'Transfers & card payments', []], ['save', 'Loans', ['Lent', 'Repaid']], ['out', 'Cash spending', []],
];
const KIND_NAME = { out: 'Expense', in: 'Income', transfer: 'Transfer' };
const FREQS = { weekly: 'Every week', biweekly: 'Every 2 weeks', monthly: 'Every month', bimonthly: 'Every 2 months', quarterly: 'Every 3 months', halfyearly: 'Every 6 months', yearly: 'Every year' };
const FREQ_MONTHS = { monthly: 1, bimonthly: 2, quarterly: 3, halfyearly: 6, yearly: 12 };
function seedCategories() {
  if (q('SELECT COUNT(*) n FROM categories')[0].n) return;
  let i = 0;
  for (const [kind, name, subs] of DEFAULT_CATS) {
    run('INSERT INTO categories(name,parent_id,kind,sort) VALUES(?,?,?,?)', [name, null, kind, i++]);
    const pid = q('SELECT last_insert_rowid() id')[0].id;
    for (const sname of subs) run('INSERT INTO categories(name,parent_id,kind,sort) VALUES(?,?,?,?)', [sname, pid, kind, i++]);
  }
}
let TXCATS = null;
function cats() {
  if (TXCATS) return TXCATS;
  const rows = q('SELECT * FROM categories ORDER BY sort, abc(name)'), byId = {};
  for (const r of rows) byId[r.id] = r;
  TXCATS = { rows, byId, label: id => { const c = byId[id]; if (!c) return 'No category'; const p = c.parent_id && byId[c.parent_id]; return p ? p.name + ' › ' + c.name : c.name; },
    top: id => { const c = byId[id]; return c && c.parent_id ? byId[c.parent_id] || c : c; } };
  return TXCATS;
}
function clearCats() { TXCATS = null; }
/* ---- 1.34: category icons and colours ----
   Each category can have an emoji and a colour; a subcategory uses its main category's when it has none.
   Without a chosen icon, a fitting one is guessed from the name. Colours: chosen, or a fixed one per main category. */
const CAT_GUESS = [[/grocer|supermarket|food store|épicerie/i, '🛒'], [/restaurant|dining|eat|café|coffee|take.?out|fast food/i, '🍽️'], [/fuel|gas\b|petrol|essence/i, '⛽'],
  [/car|auto|vehicle|parking|transport|transit|bus|taxi|uber/i, '🚗'], [/rent|mortgage|housing|home|house|condo/i, '🏠'], [/electric|hydro|utilit|water|heating/i, '💡'],
  [/phone|mobile|internet|cable|tv/i, '📱'], [/insur/i, '🛡️'], [/health|medic|doctor|dental|pharm|drug/i, '🩺'], [/cloth|apparel|shoe/i, '👕'],
  [/shop|amazon|store/i, '🛍️'], [/entertain|movie|cinema|music|game|hobby|sport|gym/i, '🎬'], [/travel|vacation|holiday|hotel|flight|air/i, '✈️'],
  [/salary|wage|pay ?check|payroll|income|job|work/i, '💼'], [/gift/i, '🎁'], [/church|giving|charity|donat|tithe|alms/i, '☦️'], [/school|educat|tuition|book|course/i, '📚'],
  [/child|kid|baby|daycare/i, '🧸'], [/pet|vet\b|dog|cat\b/i, '🐾'], [/tax/i, '🧾'], [/fee|bank charge|interest paid|commission/i, '💳'], [/interest|dividend/i, '📈'],
  [/saving|deposit/i, '🏦'], [/invest|stock|metal|gold|silver/i, '📈'], [/transfer/i, '↔️'], [/correction|adjust/i, '⚖️'], [/loan/i, '🤝'], [/personal|beauty|hair|care/i, '🧴'],
  [/subscri|membership/i, '🔁'], [/repair|maint|hardware|tools|garden/i, '🛠️'], [/cash|atm/i, '💵'], [/refund|rebate|cashback/i, '↩️'], [/property|real estate/i, '🏘️']];
const CAT_EMOJI = ['🛒', '🍽️', '☕', '⛽', '🚗', '🚌', '🏠', '💡', '📱', '🛡️', '🩺', '💊', '👕', '🛍️', '🎬', '🎵', '✈️', '🏨', '💼', '🎁', '☦️', '🕯️', '📚', '🧸',
  '🐾', '🧾', '💳', '🏦', '📈', '💰', '💵', '↔️', '⚖️', '🤝', '🧴', '🔁', '🛠️', '🌱', '🏘️', '🍷', '🎓', '⚽', '🧹', '📦', '❤️', '⭐'];
const CAT_COLORS = ['#2f7ed8', '#e8743b', '#19a979', '#d64e8a', '#8e6bd6', '#c9a227', '#13a4b4', '#d64545', '#6c8a3c', '#8a6d5a'];
function catIcon(id) { const C = cats(), c = C.byId[id]; if (!c) return ''; if (c.icon) return c.icon; const t = C.top(id); if (t && t !== c && t.icon) return t.icon;
  for (const n of [c.name, t && t.name]) if (n) for (const [re, e] of CAT_GUESS) if (re.test(n)) return e; return ''; }
function catColor(id) { const C = cats(), c = C.byId[id]; if (!c) return null; if (c.color) return c.color; const t = C.top(id) || c; return t.color || CAT_COLORS[t.id % CAT_COLORS.length]; }
const ACOL = {}; function acctColor(id) { if (!(id in ACOL)) { const r = q('SELECT color FROM accounts WHERE id=?', [id])[0]; ACOL[id] = r && r.color; } return ACOL[id] || CAT_COLORS[(id || 0) % CAT_COLORS.length]; }
const txColorBy = () => getSetting('txcolor', 'cat');   /* 'cat', 'acct' or 'off' */
const catIco = id => { const i = catIcon(id); return i ? `<span class="cico" aria-hidden="true">${esc(i)}</span>` : ''; };
/* 1.39: your own colour for an account, a property, an investment, a loan or another asset (chosen when you edit it) */
function colorField(tbl, id, cur) {
  if (!id) return '';
  return `<div class="f"><span class="flabel">Colour</span><div class="swatches">${['', ...CAT_COLORS].map(k => `<label class="swc"><input type="radio" name="icolor" data-tbl="${tbl}" data-id="${id}" value="${k}"${(cur || '') === k ? ' checked' : ''}><span style="${k ? 'background:' + k : ''}">${k ? '' : 'auto'}</span></label>`).join('')}</div></div>`;
}
document.addEventListener('change', e => { const x = e.target; if (!x || x.name !== 'icolor' || !x.dataset.tbl) return;
  if (!['accounts', 'properties', 'investments', 'loans', 'other_assets'].includes(x.dataset.tbl)) return;
  run(`UPDATE ${x.dataset.tbl} SET color=? WHERE id=?`, [x.value || null, +x.dataset.id]); for (const k in ACOL) delete ACOL[k]; save(); render(); });
function catOptions(kind, sel) {
  const C = cats(), tops = C.rows.filter(c => !c.parent_id && (kind === 'any' || c.kind === kind || (kind === 'out' && c.kind === 'save')));
  return `<option value="">No category</option>` + tops.map(t => `<option value="${t.id}"${t.id === sel ? ' selected' : ''}>${esc((catIcon(t.id) ? catIcon(t.id) + ' ' : '') + t.name)}</option>` +
    C.rows.filter(c => c.parent_id === t.id).map(c => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>   ${esc((catIcon(c.id) ? catIcon(c.id) + ' ' : '') + t.name + ' › ' + c.name)}</option>`).join('')).join('');
}
/* ---- balances ---- */
function txEffect(t, accountId, cur) {   /* what one transaction does to one account's balance */
  if (t.nobal) return 0;   /* 1.57: added for the detail only */
  if (t.kind === 'transfer') {
    if (t.account_id === accountId) return -t.amount;
    if (t.to_account_id === accountId) { if (t.to_est === 1) return null;   /* 2.4: an estimate is not money that arrived: unknown (—) until confirmed (2 = from before 2.3, not known to be an estimate: counted, and listed to check) */
      if (t.to_amount != null && t.to_amount > 0) return t.to_amount; const AC = BALC.__acur || (BALC.__acur = Object.fromEntries(q('SELECT id, currency FROM accounts').map(r => [r.id, r.currency]))); const fc = AC[t.account_id] || home(); return fc === cur ? t.amount : null; }   /* 2.3: between two currencies only the amount received counts: without it the balance is UNKNOWN (never today's rate, never 0, never 1:1) */
    return 0;
  }
  if (t.account_id !== accountId) return 0;
  return t.kind === 'in' ? t.amount : -t.amount;
}
/* 2.6: the books, checked by double entry. Every transaction is written as postings that must add up to zero:
   money in = +account / −income category · money out = −account / +spending category · a transfer = −from account / +to account
   (between currencies the two sides meet in an exchange line, each in its own currency). Then every account's balance is
   worked out again, all accounts in one pass, from these postings alone (not with the code that shows balances), and compared. */
function booksCheck() {
  if (BALC.__books) return BALC.__books;
  const H = home(), A = Object.fromEntries(q('SELECT * FROM accounts').map(a => [a.id, a])), cu = id => (A[id] || {}).currency || H;
  const sc = c => minorOf(c), mn = (v, c) => Math.round((+v || 0) * sc(c));
  const post = {}, unk = {}, bad = [], add = (id, key, v) => (post[id] = post[id] || []).push([key, v]);
  let n = 0;
  for (const t of q('SELECT id, date, to_date, created, kind, amount, to_amount, to_est, account_id, to_account_id, nobal, payee FROM transactions')) {
    if (t.nobal) continue; n++;   /* expected entries: not money yet */
    if (!A[t.account_id]) { bad.push({ t, why: 'its account no longer exists' }); continue; }
    if (t.kind === 'in' || t.kind === 'out') { const v = mn(t.amount, cu(t.account_id)); add(t.account_id, ckKey(t.date, t.created), t.kind === 'in' ? v : -v); continue; }   /* the other posting is the category: equal and opposite */
    if (t.kind !== 'transfer' || !A[t.to_account_id] || t.to_account_id === t.account_id) { bad.push({ t, why: 'a transfer with no other account' }); continue; }
    const c1 = cu(t.account_id), c2 = cu(t.to_account_id), out1 = mn(t.amount, c1), k2 = ckKey(t.to_date || t.date, t.created);
    add(t.account_id, ckKey(t.date, t.created), -out1);
    let got;
    if (c1 === c2) { got = t.to_amount > 0 ? mn(t.to_amount, c2) : out1; if (got !== out1) bad.push({ t, why: `sent ${money(t.amount, c1)} but ${money(t.to_amount, c2)} arrived, in the same currency` }); }
    else if (t.to_est === 1 || !(t.to_amount > 0)) { (unk[t.to_account_id] = unk[t.to_account_id] || []).push(k2); continue; }
    else got = mn(t.to_amount, c2);
    add(t.to_account_id, k2, got);
  }
  const accts = [];
  for (const a of Object.values(A)) {
    const c = cu(a.id), cr = a.type === 'credit', d = today(), P = (post[a.id] || []).filter(([k]) => k.slice(0, 10) <= d), U = (unk[a.id] || []).filter(k => k.slice(0, 10) <= d);
    const st = q('SELECT * FROM account_balances WHERE account_id=? AND (compare IS NULL OR compare=0) AND date<=? ORDER BY date, id', [a.id, d]).pop();
    const sk = st ? chkKey(st) : '';
    let v = st ? (cr ? -mn(st.balance, c) : mn(st.balance, c)) : 0; for (const [k, x] of P) if (!st || k > sk) v += x;
    const unknown = U.some(k => !st || k > sk), app = acctBalance(a.id), has = st || P.length || U.length;
    if (!has) continue;
    const mine = unknown ? null : v / sc(c), theirs = app ? app.balance : null;
    accts.push({ a, mine, theirs, ok: (mine == null && theirs == null) || (mine != null && theirs != null && Math.abs(mine - theirs) < 0.5 / sc(c)) });
  }
  return (BALC.__books = { n, bad, accts, off: accts.filter(x => !x.ok) });
}
function booksSheet() {
  const B = booksCheck();
  openSheet(`<h2>Check the books</h2>
    <p class="sub">Every transaction is written from both sides: the account and its category, or the two accounts of a transfer. Then every balance is worked out again, from the start, by a separate calculation.</p>
    <div class="rblock"><div class="rrow"><span>Transactions checked</span><b>${B.n}</b></div>
      <div class="rrow"><span>Both sides agree</span><b class="${B.bad.length ? 'down' : 'up'}">${B.bad.length ? (B.n - B.bad.length) + ' of ' + B.n : 'all ✓'}</b></div>
      <div class="rrow"><span>Balances worked out again</span><b class="${B.off.length ? 'down' : 'up'}">${B.off.length ? (B.accts.length - B.off.length) + ' of ' + B.accts.length + ' agree' : 'all ' + B.accts.length + ' agree ✓'}</b></div></div>
    ${B.bad.length ? `<h3 class="ieh">Do not add up</h3>${B.bad.slice(0, 30).map(x => `<div class="rrow"><span>${fmtDate(x.t.date)} ${esc(x.t.payee || '')}</span><span class="sub">${esc(x.why)}</span></div>`).join('')}` : ''}
    ${B.off.length ? `<h3 class="ieh">Balances that differ</h3>${B.off.map(x => `<div class="rrow"><span>${esc(x.a.name)}</span><span>shown ${x.theirs == null ? '—' : money(x.theirs, x.a.currency || home())} · again ${x.mine == null ? '—' : money(x.mine, x.a.currency || home())}</span></div>`).join('')}<p class="sub">Please send a screenshot of this: it is a mistake in the app, not in your data.</p>` : ''}
    <div class="btns"><button class="btn" data-f="cancel">Close</button></div>`, box => { box.onclick = e => { if (e.target.dataset.f) closeSheet(); }; });
}
/* 2.0: ONE place where a balance is worked out. Everything (lists, Overview, charts, reports, checks) asks here.
   An account's balance on a day = its latest balance check on or before that day (a count, a statement you confirmed),
   plus everything that happened after that check, up to that day. Sums are done in whole cents, so nothing drifts.
   A balance check marked "compare" (what a bank file said) is never used as a starting point: it is only compared.
   Credit cards: a check holds what you owe (a negative number means the card is in credit). */
const cents = v => Math.round((+v || 0) * 100);
/* 2.3: each currency in its own smallest unit: 3 decimals for the dinars and rials (KWD 1.234 stays 1.234), 2 for the others */
const U3 = new Set(['KWD', 'BHD', 'OMR', 'JOD', 'TND', 'LYD', 'IQD']);
/* 2.4: and none for the yen and the others without decimals (ISO 4217) */
const U0 = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK', 'PYG', 'UGX', 'XAF', 'XOF', 'XPF', 'BIF', 'DJF', 'GNF', 'KMF', 'RWF', 'VUV']);
const minorOf = cur => U3.has(cur) ? 1000 : U0.has(cur) ? 1 : 100;
const decOf = cur => U3.has(cur) ? 3 : U0.has(cur) ? 0 : 2;
const roundCur = (v, cur) => { const m = minorOf(cur); return Math.round((+v || 0) * m) / m; };
/* 2.2: the day a transaction counts in one account: a transfer reaches the other account on its own day (to_date) */
const txDay = (t, id) => t.kind === 'transfer' && t.to_account_id === id && t.account_id !== id && t.to_date ? t.to_date : t.date;
/* 2.2: a balance check is the balance at the END of its day: everything dated that day is in it, whenever it was typed or
   imported. (Checks from before 2.2 that only counted what was typed before them keep that, in "cut", until you change them.) */
const ckKey = (d, c) => d + '|' + String(Math.round(c || 0) + 1e15).padStart(18, '0');
const chkKey = b => b.cut ? ckKey(b.date, b.cut) : b.date + '|~';
function ledgerOf(id) {
  const key = 'L' + id; if (BALC[key]) return BALC[key];
  const a = q('SELECT * FROM accounts WHERE id=?', [id])[0]; if (!a) return (BALC[key] = null);
  const cur = a.currency || home(), cr = a.type === 'credit', sc = minorOf(cur), mn = v => Math.round((+v || 0) * sc);
  const txs = q('SELECT id, date, to_date, created, kind, amount, to_amount, to_est, account_id, to_account_id, nobal FROM transactions WHERE account_id=? OR to_account_id=?', [id, id])
    .map(t => [ckKey(txDay(t, id), t.created), t]).sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1].id - y[1].id);
  const P = [0], U = [0], keys = [], dates = [];
  for (const [k, t] of txs) { const v = txEffect(t, id, cur); P.push(P[P.length - 1] + (v == null ? 0 : mn(v))); U.push(U[U.length - 1] + (v == null ? 1 : 0)); keys.push(k); dates.push(k.slice(0, 10)); }
  const anchors = q('SELECT id, date, balance, created, cut, note FROM account_balances WHERE account_id=? AND (compare IS NULL OR compare=0) ORDER BY date, id', [id])
    .map(b => ({ id: b.id, date: b.date, key: chkKey(b), c: cr ? -mn(b.balance) : mn(b.balance), note: b.note }));
  return (BALC[key] = { a, cr, sc, P, U, keys, dates, anchors, adates: anchors.map(x => x.date) });
}
const upperB = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m + 1; else hi = m; } return lo; };
/* the balance on day d (in cents), with the check it starts from; null when nothing is known yet; unknown when a transfer
   between currencies has no amount received (shown as "—" and listed in To check, never guessed) */
function ledgerAt(L, d) {
  if (!L) return null;
  const end = upperB(L.dates, d), ai = upperB(L.adates, d) - 1;
  if (ai < 0) return end ? { c: L.U[end] ? null : L.P[end], unknown: L.U[end] > 0, from: null, start: 0, end } : null;
  const an = L.anchors[ai], start = upperB(L.keys, an.key), unk = end > start && L.U[end] - L.U[start] > 0;
  return { c: unk ? null : an.c + (end > start ? L.P[end] - L.P[start] : 0), unknown: unk, from: an, start, end };
}
function balanceFn(a) { const L = ledgerOf(a.id); return d => { const r = ledgerAt(L, d); return r && r.c != null ? r.c / L.sc : null; }; }
function acctBalance(id, onDate) {
  const key = id + '|' + (onDate || '');
  if (key in BALC) return BALC[key] && Object.assign({}, BALC[key]);
  const L = ledgerOf(id), d = onDate || today(), r = ledgerAt(L, d); let out = null;
  if (r) { const from = r.from ? r.from.date : '0000-00-00'; let last = from; for (let i = r.start; i < r.end; i++) if (L.dates[i] > last) last = L.dates[i];
    out = { balance: r.c == null ? null : r.c / L.sc, unknown: !!r.unknown, date: last, checked: r.from ? r.from.date : null }; }
  BALC[key] = out; return out && Object.assign({}, out);
}
/* ---- recurring and reminders ---- */
function nextDate(d, freq, keepDay) {   /* 2.0: keepDay = the day it is meant to fall on (31 = the last day of each month), so the 31st never drifts to the 28th */
  const n = dnum(d);
  if (freq === 'weekly') return dstr(n + 7);
  if (freq === 'biweekly') return dstr(n + 14);
  const y = +d.slice(0, 4), m = +d.slice(5, 7), day = keepDay ? +keepDay : +d.slice(8, 10), k = (y * 12 + m - 1) + (FREQ_MONTHS[freq] || 1);
  const ny = Math.floor(k / 12), nm = k % 12 + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
}
function addFromRecurring(r, date) {
  run('INSERT INTO transactions(account_id,date,kind,amount,category_id,payee,note,to_account_id,link,recurring_id,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    [r.account_id, date, r.kind, r.amount, r.category_id, r.payee, r.note, r.to_account_id, r.link, r.id, Date.now()]);
}
function advance(r) {
  if (!r.day && FREQ_MONTHS[r.freq]) { r.day = +r.next_date.slice(8, 10); run('UPDATE recurring SET day=? WHERE id=?', [r.day, r.id]); }
  const nd = nextDate(r.next_date, r.freq, FREQ_MONTHS[r.freq] ? r.day : null);
  if (r.end_date && nd > r.end_date) run('UPDATE recurring SET next_date=?, active=0 WHERE id=?', [nd, r.id]);
  else run('UPDATE recurring SET next_date=? WHERE id=?', [nd, r.id]);
}
function processRecurring() {   /* automatic ones are added by themselves; the others wait as reminders */
  let added = 0;
  for (let guard = 0; guard < 400; guard++) {
    const r = q("SELECT * FROM recurring WHERE active=1 AND auto=1 AND next_date<=? ORDER BY next_date LIMIT 1", [today()])[0];
    if (!r) break; addFromRecurring(r, r.next_date); advance(r); added++;
  }
  if (added) { save('auto'); toast(added + ' recurring transaction' + (added > 1 ? 's' : '') + ' added'); }
  try { const n = rentAuto(); if (n) toast(n + ' expected rent' + (n > 1 ? 's' : '') + ' added to Cash flow'); } catch (e) { console.log('rent', e); }   /* 1.62 */
}
function reminders(days) {   /* due (or overdue) reminders, and what is coming in the next days */
  const until = dstr(dnum(today()) + (days || 14));
  return q('SELECT * FROM recurring WHERE active=1 AND next_date<=? ORDER BY next_date', [until]);
}
/* a card works until the last day of its expiry month */
function cardExpiry(a) {
  if (!a || a.type !== 'credit' || !a.expires || !/^\d{4}-\d{2}$/.test(a.expires)) return null;
  const y = +a.expires.slice(0, 4), m = +a.expires.slice(5, 7), end = `${a.expires}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`, days = dnum(end) - dnum(today());
  return { end, days, label: a.expires.slice(5, 7) + '/' + a.expires.slice(2, 4), soon: days <= 60, gone: days < 0 };
}
function expiringCards() { return q("SELECT * FROM accounts WHERE type='credit' AND expires IS NOT NULL").filter(acctOpen).map(a => [a, cardExpiry(a)]).filter(([, e]) => e && e.soon); }
function remindersCard() {
  const rs = reminders(14), now = today(), until = dstr(dnum(now) + 14);
  const ls = q('SELECT * FROM loans WHERE closed=0 AND due_date IS NOT NULL AND due_date<=? ORDER BY due_date', [until]);
  const cards = expiringCards(), mats = q("SELECT * FROM investments WHERE kind IN ('gic','bond') AND (closed IS NULL OR closed=0) AND maturity IS NOT NULL AND maturity<=?", [dstr(dnum(now) + 30)]);
  if (!rs.length && !ls.length && !cards.length && !mats.length) return '';
  const matRows = mats.map(i => `<div class="txn inc" data-go="invest" data-invid="${i.id}"><div class="txn-top"><span class="txn-date${i.maturity < now ? ' warn-t' : ''}">${i.maturity < now ? 'matured · ' : 'matures · '}${fmtDate(i.maturity)}</span><span class="txn-desc">${esc(i.name)}</span></div>
      <div class="txn-body"><div class="sub">${i.kind === 'gic' ? 'GIC' : 'Bond'}: decide to renew or move the money, then mark it cashed.</div><div class="r"><div class="strongv">${money(fixedValue(i, i.maturity), i.currency || home())}</div></div></div></div>`).join('');
  const cardRows = cards.map(([a, e]) => `<div class="txn cost" data-acct="${a.id}"><div class="txn-top"><span class="txn-date warn-t">${e.gone ? 'expired · ' : 'expires · '}${e.label}</span><span class="txn-desc">${esc(a.name)}</span></div>
      <div class="txn-body"><div class="sub">${e.gone ? 'This card has expired. ' : `In ${e.days} day${e.days === 1 ? '' : 's'}. `}Activate the new card, update payments that use it, then change the date here.</div></div></div>`).join('');
  const loanRows = ls.map(l => { const s = loanStats(l); if (s.owed <= 0.005) return ''; const late = l.due_date < now;
    return `<div class="txn ${late ? 'cost od' : 'inc'}" data-go="loans" data-loanid="${l.id}"><div class="txn-top"><span class="txn-date${late ? ' warn-t' : ''}">${late ? 'overdue · ' : ''}${fmtDate(l.due_date)}</span><span class="txn-desc">${esc(l.person)} repays you</span></div>
      <div class="txn-body"><div class="sub">loan of ${money(l.amount, l.currency || home(), { dec: 0 })}</div><div class="r"><div class="strongv">${money(s.owed, l.currency || home())}</div></div></div></div>`; }).join('');
  return `<h2 class="sect" data-ftot="${rs.length + ls.length + cards.length + mats.length} coming">Coming up <span class="sub">next 14 days</span></h2><div class="card"><div class="txns" style="margin-top:0">` + cardRows + matRows + loanRows + rs.map(r => {
    const a = q('SELECT * FROM accounts WHERE id=?', [r.account_id])[0], c = (a && a.currency) || home(), due = r.next_date <= now;
    return `<div class="txn tap ${r.kind === 'in' ? 'inc' : 'cost'}${due && r.next_date < now ? ' od' : ''}" data-rec="${r.id}"><div class="txn-top"><span class="txn-date${due ? ' warn-t' : ''}">${due ? (r.next_date < now ? '⚠ OVERDUE · ' : 'today · ') : ''}${fmtDate(r.next_date)}</span><span class="txn-desc">${esc(r.payee || cats().label(r.category_id))}</span></div>
      <div class="txn-body"><div class="sub">${esc(FREQS[r.freq] || '')} · ${esc(a ? a.name : '')}${r.auto ? ' · added by itself' : ''}</div><div class="r"><div class="strongv">${r.kind === 'in' ? '+' : '−'}${money(r.amount, c)}</div></div></div>
      ${!r.auto && due ? `<div class="btns" style="margin-top:6px"><button class="btn" data-remdo="${r.id}">Add it</button><button class="btn light" data-remskip="${r.id}">Skip this time</button></div>` : ''}</div>`; }).join('') + `</div></div>`;
}
/* ---- money tab ---- */
const MSECS = [['tx', 'Transactions'], ['recurring', 'Recurring'], ['giving', 'Giving'], ['categories', 'Categories'], ['payees', 'Payees'], ['reports', 'Reports']];
function renderMoney() {
  setTitle('Cash flow');
  state.msec = state.msec || 'tx';
  let h = `<div class="subnav">${MSECS.map(([k, l]) => subBtn(k, l, k === state.msec, 'data-msec')).join('')}</div>` + (state.msec === 'tx' ? simCard() : '');
  if (!q('SELECT COUNT(*) n FROM accounts')[0].n) {
    view().innerHTML = h + `<div class="card empty">First add a bank account, a credit card or cash under Assets › Accounts; then your transactions go here.<div class="btns"><button class="btn" data-act="add-account">Add an account</button></div></div>`; return;
  }
  if (state.msec === 'reports') h += reportsHtml();
  else if (state.msec === 'recurring') h += recurringHtml();
  else if (state.msec === 'categories') h += categoriesHtml();
  else if (state.msec === 'payees') h += payeesHtml();
  else if (state.msec === 'giving') h += givingPageHtml();
  else h += balBar(q('SELECT * FROM accounts ORDER BY abc(name)')) + remindersCard() + txListHtml();
  view().innerHTML = h; stickBalBar();
  const s = document.getElementById('tx-search'); if (s) { s.oninput = () => { state.txSearch = s.value; clearTimeout(s._t); s._t = setTimeout(() => { const pos = s.selectionStart; render(); const n = document.getElementById('tx-search'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 350); }; }
  const fa = document.getElementById('tx-acct'); if (fa) fa.onchange = () => { state.txAcct = fa.value; render(); };
  const fc = document.getElementById('tx-cat'); if (fc) fc.onchange = () => { state.txCat = fc.value; render(); };
  const ps = document.getElementById('p-sort'); if (ps) ps.onchange = () => { state.psort = ps.value; render(); };
  const csel = document.getElementById('c-sort'); if (csel) csel.onchange = () => { state.csort = csel.value; render(); };
  const cf = document.getElementById('c-find'); if (cf) { cf.oninput = () => { state.cfind = cf.value; catFilter(); }; if (state.cfind) catFilter(); }
  const pq = document.getElementById('p-search'); if (pq) pq.oninput = () => { state.psearch = pq.value; clearTimeout(pq._t); pq._t = setTimeout(() => { const pos = pq.selectionStart; render(); const n = document.getElementById('p-search'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 350); };
  const fs = document.getElementById('tx-sort'); if (fs) fs.onchange = () => { state.txSort = fs.value; render(); };
}
const TXSORTS = [['new', 'Newest first'], ['old', 'Oldest first'], ['big', 'Largest amount'], ['small', 'Smallest amount'], ['payee', 'Payee A–Z'], ['cat', 'Category']];
function txListHtml() {
  const per = state.txPer || 'm', sort = state.txSort || 'new', H = home();
  const ym = state.txMonth || today().slice(0, 7), y = +ym.slice(0, 4), m = +ym.slice(5, 7);
  let from, to, prev, next, label;
  if (per === 'y') { from = `${y}-01-01`; to = `${y}-12-31`; prev = `${y - 1}-${ym.slice(5)}`; next = `${y + 1}-${ym.slice(5)}`; label = String(y); }
  else if (per === 'all') { from = '0000-01-01'; to = '9999-12-31'; label = 'All time'; }
  else { from = ym + '-01'; to = ym + '-31'; prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
    label = new Date(ym + '-15T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'long' }); }
  const accAll = q('SELECT * FROM accounts ORDER BY abc(name)'), A = Object.fromEntries(accAll.map(a => [a.id, a])), C = cats(), accts = accAll.filter(a => acctOpen(a) || String(a.id) === String(state.txAcct));
  let sql = 'SELECT * FROM transactions WHERE date>=? AND date<=?', p = [from, to];
  if (state.txAcct) { sql += ' AND (account_id=? OR to_account_id=?)'; p.push(+state.txAcct, +state.txAcct); }
  if (state.txLink) { sql += " AND (link=? OR link LIKE ? OR (link='split' AND link_split LIKE ?))"; p.push(state.txLink, state.txLink + ':%', '%"' + state.txLink + '%'); }   /* 1.62: linked to a property or asset */
  if (state.txCat === 'none') sql += " AND category_id IS NULL AND kind<>'transfer'";
  else if (state.txCat) { const ids = [+state.txCat].concat(C.rows.filter(c => c.parent_id === +state.txCat).map(c => c.id)); sql += ` AND category_id IN (${ids.map(() => '?').join(',')})`; p.push(...ids); }
  const srch = (state.txSearch || '').trim().toLowerCase();
  let txs = q(sql + ' ORDER BY date DESC, id DESC', p);
  if (srch) txs = txs.filter(t => (t.payee || '').toLowerCase().includes(srch) || (t.note || '').toLowerCase().includes(srch) || C.label(t.category_id).toLowerCase().includes(srch) || String(t.amount).includes(srch));
  const hv = t => conv(t.amount, (A[t.account_id] || {}).currency || H, H) || 0;
  if (sort === 'old') txs.reverse();
  else if (sort === 'big') txs.sort((a, b) => hv(b) - hv(a));
  else if (sort === 'small') txs.sort((a, b) => hv(a) - hv(b));
  else if (sort === 'payee') txs.sort((a, b) => (!a.payee - !b.payee) || abc(a.payee, b.payee) || (b.date < a.date ? -1 : 1));
  else if (sort === 'cat') txs.sort((a, b) => abc(C.label(a.category_id), C.label(b.category_id)) || (b.date < a.date ? -1 : 1));
  let inn = 0, out = 0, xin = 0, xout = 0; const XC = transferCat();
  for (const t of txs) { if (t.kind === 'transfer') continue; if (XC && C.top(t.category_id) && C.top(t.category_id).id === XC) { if (t.kind === 'in') xin += hv(t); else xout += hv(t); continue; }   /* 2.6: half of a transfer is not income or spending */
    if (t.kind === 'in') inn += hv(t); else out += hv(t); }
  const unsorted = q(`SELECT COUNT(*) n FROM transactions WHERE category_id IS NULL AND kind<>'transfer' AND date>=? AND date<=?${state.txAcct ? ' AND account_id=' + (+state.txAcct) : ''}`, [from, to])[0].n;
  const tops = C.rows.filter(c => !c.parent_id);
  const lookAt = [state.txLink ? '🔗 ' + linkLabel(state.txLink) : '', state.txCat ? (state.txCat === 'none' ? 'No category' : cats().label(+state.txCat)) : '', state.txAcct ? (q('SELECT name FROM accounts WHERE id=?', [+state.txAcct])[0] || {}).name : '', state.txSearch ? '“' + state.txSearch + '”' : ''].filter(Boolean).join(' · ');
  TXSHOWN = { n: txs.length, inn, out, H };
  TXOUT = { txs, A, H, inn, out, period: label, what: lookAt };
  let h = `<h2 class="sect" data-ftot="${esc(sgnW(inn - out, home()))}">Transactions${lookAt ? ` <span class="sub">${state.txCat && state.txCat !== 'none' ? catIco(+state.txCat) : ''}${esc(lookAt)}</span>` : ''}${state.txLink || state.txCat || state.txSearch ? ' <button class="linkbtn" data-act="tx-clear" style="font-size:.8rem">✕ show all</button>' : ''}</h2><div class="card">
    <div class="segs">${[['m', 'Month'], ['y', 'Year'], ['all', 'All']].map(([k, l]) => `<button class="seg${per === k ? ' on' : ''}" data-txper="${k}">${l}</button>`).join('')}</div>
    <div class="ysel">${prev ? `<button data-txm="${prev}" aria-label="Before">‹</button>` : '<span></span>'}<b>${label}</b>${next ? `<button data-txm="${next}" aria-label="After">›</button>` : '<span></span>'}</div>
    <div class="f2"><label class="f"><span>Account</span><select id="tx-acct"><option value="">All accounts</option>${accts.map(a => `<option value="${a.id}"${String(a.id) === String(state.txAcct || '') ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
    <label class="f"><span>Category</span><select id="tx-cat"><option value="">All categories</option><option value="none"${state.txCat === 'none' ? ' selected' : ''}>No category yet</option>${[['out', 'Expenses'], ['in', 'Income'], ['save', 'Savings & investments']].map(([k, l]) => { const T = tops.filter(c => c.kind === k).sort((a, b) => abc(a.name, b.name)); if (!T.length) return ''; const o = c => `<option value="${c.id}"${String(c.id) === String(state.txCat || '') ? ' selected' : ''}>${c.parent_id ? '\u00a0\u00a0\u00a0\u00a0↳ ' : ''}${esc(c.name)}</option>`; return `<optgroup label="${l}">${T.map(t => o(t) + C.rows.filter(x => x.parent_id === t.id).sort((a, b) => abc(a.name, b.name)).map(o).join('')).join('')}</optgroup>`; }).join('')}</select></label></div>
    <div class="f2"><label class="f"><span>Sort</span><select id="tx-sort">${TXSORTS.map(([k, l]) => `<option value="${k}"${k === sort ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f"><span>Search</span><input id="tx-search" value="${esc(state.txSearch || '')}" placeholder="payee, note, amount…" autocomplete="off"></label></div>
    <div class="ie3"><div class="stat"><div class="k">In</div><div class="v up">${money(inn, H)}</div></div><div class="stat"><div class="k">Out</div><div class="v down">${money(out, H)}</div></div><div class="stat"><div class="k">Net</div><div class="v ${signCls(inn - out)}">${money(inn - out, H)}</div></div></div>${xin || xout ? `<div class="sub" style="margin-top:4px">🔁 Transfers between your accounts, not counted above: ${xin ? 'in ' + money(xin, H) : ''}${xin && xout ? ' · ' : ''}${xout ? 'out ' + money(xout, H) : ''}</div>` : ''}
    ${unsorted && state.txCat !== 'none' ? `<button class="btn wide light sortcta" data-act="sort-uncat"><b>${unsorted}</b> without a category: choose one for them</button>` : ''}
    <div class="btns"><button class="btn" data-act="add-tx">+ New transaction</button><button class="btn light" data-act="bank-import"${state.txAcct ? ` data-id="${state.txAcct}"` : ''}>Import bank file</button></div>
    ${txs.length ? `<div class="btns"><button class="btn light" data-act="select-tx">Select several…</button><button class="btn light" data-act="find-dups">Find duplicates</button><button class="btn light" data-act="tx-out">🖨 Print, PDF or copy</button></div>` : ''}</div>`;
  if (!txs.length) return h + `<div class="card empty">${state.txCat === 'none' ? 'Every transaction here has a category ✓' : 'No transactions here' + (srch || state.txCat ? ' with these filters' : '') + '.'}${state.txCat || srch ? '<div class="btns"><button class="btn light" data-act="tx-clear">Show all transactions</button></div>' : ''}</div>`;
  /* headings: the day when sorted by date, the category when sorted by category, none otherwise (each row then shows its date) */
  const byDate = sort === 'new' || sort === 'old', head = t => byDate ? t.date : sort === 'cat' ? C.label(t.category_id) : sort === 'payee' ? (t.payee || (t.kind === 'transfer' ? 'Transfers' : 'No payee')) : null;
  /* 1.64: each heading (day, category or payee) shows its own total: in − out, as at the foot (transfers left out).
     With one account chosen, it is what that account did that day (transfers included, expected entries not). */
  const gtot = {}, oneAcct = state.txAcct ? +state.txAcct : null, oac = oneAcct ? ((A[oneAcct] || {}).currency || H) : H;
  for (const t of txs) { const k = head(t); if (k == null) continue; const g = gtot[k] = gtot[k] || { v: 0, n: 0 }; g.n++;
    if (oneAcct) { g.v += txEffect(t, oneAcct, oac) || 0; if (t.nobal && t.kind !== 'transfer') g.e = (g.e || 0) + (t.kind === 'in' ? 1 : -1) * t.amount; } else if (t.kind === 'in') g.v += hv(t); else if (t.kind === 'out') g.v -= hv(t); }
  Object.assign(TXOUT, { head, gtot, oac, byDate });
  let cur = null;
  h += `<div class="card"><div class="txlist">`;
  for (const t of txs) {
    const k = head(t);
    if (k != null && k !== cur) { cur = k; const g = gtot[k];
      h += `<div class="txday"><span>${byDate ? new Date(k + 'T12:00:00').toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: per === 'm' ? undefined : 'numeric' }) : esc(k)}${g.n > 1 ? ` <small class="txdn">${g.n}</small>` : ''}</span><b class="txdt ${signCls(g.v)}">${g.e ? `<small class="sub" title="Expected: not in the balance yet">expected ${g.e > 0 ? '+' : '−'}${money(Math.abs(g.e), oac)} · </small>` : ''}${Math.abs(g.v) < 0.005 ? money(0, oac) : (g.v > 0 ? '+' : '−') + money(Math.abs(g.v), oac)}</b></div>`; }
    h += txRow(t, A, !byDate);
  }
  /* 1.51: the total of what is shown (after filters and search), at the foot of the list */
  const nT = txs.filter(t => t.kind === 'transfer').length;
  TXSHOWN = { n: txs.length, inn, out, H };
  h += `</div><div class="txfoot"><div><b>${txs.length} transaction${txs.length === 1 ? '' : 's'}</b>${lookAt ? ` <span class="sub">· ${esc(lookAt)}</span>` : ''}${nT ? ` <span class="sub">· ${nT} transfer${nT > 1 ? 's' : ''} not counted</span>` : ''}</div>
    <div class="txfootn"><span>In <b class="up">${money(inn, H)}</b></span><span>Out <b class="down">${money(out, H)}</b></span><span>Total <b class="${signCls(inn - out)}">${inn - out >= 0 ? '+' : '−'}${money(Math.abs(inn - out), H)}</b></span></div></div>`;
  return h + `</div>`;
}
/* 1.51: balances at the top of Transactions: bank accounts and cash, and what is left on each card */
let TXSHOWN = null;
/* 1.52: the bar stays at the top while you scroll, with the total of the transactions shown first */
function stickBalBar() {
  const v = view(), bb = v.querySelector(':scope > .balbar'); if (!bb) { v.style.removeProperty('--stk'); return; }
  if (TXSHOWN && state.msec === 'tx') { const T = TXSHOWN, net = T.inn - T.out;
    bb.querySelector('.balfold').insertAdjacentHTML('afterend', `<div class="balchip shown" title="The transactions shown below (filters and search)"><span class="bn">${T.n} shown</span><b class="${signCls(net)}">${net >= 0 ? '+' : '−'}${money(Math.abs(net), T.H)}</b><span class="bl">in ${money(T.inn, T.H)} · out ${money(T.out, T.H)}</span></div>`); }
  v.style.setProperty('--stk', bb.offsetHeight + 'px');
}
function balBar(accAll) {
  const H = home(), open = accAll.filter(acctOpen); if (!open.length) return '';
  const order = { chequing: 0, savings: 1, cash: 2, credit: 3 }, chips = open.slice().sort((a, b) => (order[a.type] ?? 4) - (order[b.type] ?? 4) || abc(a.name, b.name)).map(a => {
    const b = acctBalance(a.id), c = a.currency || H, cr = a.type === 'credit', share = shareOf(a);
    const v = b ? b.balance * share : null, left = cr && a.credit_limit > 0 && b ? a.credit_limit + b.balance : null;
    return `<button class="balchip${String(a.id) === String(state.txAcct || '') ? ' on' : ''}${a.color ? ' icol' : ''}" data-balacct="${a.id}"${a.color ? ` style="--ic:${a.color}"` : ''} title="Show only this account">
      <span class="bn">${esc(a.name)}</span><b class="${v != null && v < 0 ? 'down' : ''}">${v == null ? '—' : money(v, c)}</b>${left != null ? `<span class="bl ${left < 0 ? 'down' : 'up'}">${money(left, c)} left</span>` : ''}</button>`; }).join('');
  const mini = folded().has('tx:balbar');   /* 1.54: folds into one short line */
  return `<div class="balbar${mini ? ' mini' : ''}" role="list"><button class="balfold" data-balfold="1" title="${mini ? 'Show the balances in full' : 'Fold the balances into one line'}" aria-label="${mini ? 'Unfold' : 'Fold'} the balances"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>${chips}</div>`;
}
/* 1.51: duplicates: same account, same amount and direction, within 4 days, and descriptions that do not clearly differ.
   Two lines that each came from the bank (different bank references) are real and never shown. */
function dupPairs(onlyId) {
  let okL = []; try { okL = JSON.parse(getSetting('dup_ok', '[]') || '[]'); } catch (e) {}
  const ok = new Set(okL), all = q('SELECT * FROM transactions ORDER BY account_id, kind, amount, date'), out = [];
  const key = t => t.account_id + '|' + t.kind + '|' + Math.round(t.amount * 100) + '|' + (t.to_account_id || '');
  const groups = {}; for (const t of all) (groups[key(t)] = groups[key(t)] || []).push(t);
  for (const g of Object.values(groups)) { if (g.length < 2) continue; g.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id);
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const a = g[i], b = g[j], dd = dnum(b.date) - dnum(a.date); if (dd > 4) break;
      if (onlyId && a.id !== onlyId && b.id !== onlyId) continue; if (ok.has(a.id + '-' + b.id)) continue;
      if (a.import_id && b.import_id && a.import_id !== b.import_id) continue;
      if (a.recurring_id && a.recurring_id === b.recurring_id && a.date !== b.date) continue;
      const sim = a.kind === 'transfer' ? { v: 'unknown', score: 0 } : descSim(txText(a), txText(b)); if (sim.v === 'different' && dd > 0) continue;
      out.push({ a, b, dd, sim, score: (sim.score || 0) * 2 + (dd === 0 ? 2 : dd <= 1 ? 1 : 0) }); } }
  return out.sort((x, y) => y.score - x.score || (y.a.date < x.a.date ? -1 : 1));
}
/* 1.62: transactions like this one: the same payee however it is written, or the same amount in the same account */
function similarTx(id) {
  const t0 = q('SELECT * FROM transactions WHERE id=?', [id])[0]; if (!t0) return;
  const H = home(), C = cats(), A = Object.fromEntries(q('SELECT id, name, currency FROM accounts').map(a => [a.id, a])), k0 = simKey(t0.payee || '');
  const all = q('SELECT * FROM transactions WHERE id<>? ORDER BY date DESC', [id]);
  const byPayee = k0.length >= 3 ? all.filter(t => t.payee && simKey(t.payee) === k0) : [];
  const seen = new Set(byPayee.map(t => t.id));
  const byAmt = all.filter(t => !seen.has(t.id) && t.account_id === t0.account_id && t.kind === t0.kind && Math.abs(t.amount - t0.amount) <= Math.max(0.01, t0.amount * 0.01));
  const row = t => `<label class="unrow"><input type="checkbox" data-st="${t.id}" checked><span style="flex:1"><b>${esc(t.payee || C.label(t.category_id) || '—')}</b><span class="sub"> · ${fmtDate(t.date)} · ${esc(C.label(t.category_id) || 'No category')} · ${esc((A[t.account_id] || {}).name || '')}</span></span><b class="${t.kind === 'in' ? 'up' : ''}">${t.kind === 'in' ? '+' : t.kind === 'out' ? '−' : ''}${money(t.amount, (A[t.account_id] || {}).currency || H)}</b><button type="button" class="linkbtn" data-open="${t.id}">open</button></label>`;
  const sum = L => L.reduce((x, t) => x + (t.kind === 'in' ? 1 : -1) * t.amount, 0);
  openSheet(`<h2>Similar to this one</h2><p class="sub" style="margin-top:-4px"><b>${esc(t0.payee || C.label(t0.category_id) || '')}</b> · ${fmtDate(t0.date)} · ${money(t0.amount, (A[t0.account_id] || {}).currency || H)}</p>
    <h3 class="ieh">Same payee <span class="sub">${byPayee.length}${byPayee.length ? ' · ' + money(Math.abs(sum(byPayee)), H) + ' in all' : ''}</span></h3>
    ${byPayee.length ? `<div class="unlist">${byPayee.slice(0, 400).map(row).join('')}</div>` : `<p class="sub">No other transaction with this payee${t0.payee ? '' : ' (this one has none)'}.</p>`}
    <h3 class="ieh">Same amount, same account <span class="sub">${byAmt.length}</span></h3>
    ${byAmt.length ? `<div class="unlist">${byAmt.slice(0, 200).map(row).map(x => x.replace(' checked>', '>')).join('')}</div>` : '<p class="sub">None.</p>'}
    <div class="btns"><button class="btn" data-f="edit">✎ Edit the ticked ones together</button><button class="btn light" data-f="dups">Possible duplicates</button><button class="btn light" data-f="cancel">Close</button></div>`, box => {
    box.onclick = e => { const o = e.target.closest('[data-open]'); if (o) { e.preventDefault(); closeSheet(); return txForm(+o.dataset.open); }
      const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet(); if (f === 'dups') { closeSheet(); return findDups(id); }
      if (f === 'edit') { const ids = [id].concat([...box.querySelectorAll('[data-st]:checked')].map(x => +x.dataset.st)); closeSheet(); multiEditForm(ids); } };
  });
}
function findDups(onlyId) {
  const P = dupPairs(onlyId), A = Object.fromEntries(q('SELECT * FROM accounts').map(a => [a.id, a]));
  const src = t => t.import_id ? 'from the bank file' : t.bank_ok ? 'matched to the bank' : 'entered by you';
  const one = (t, k) => `<div class="dupone"><div><b>${esc(t.kind === 'transfer' ? 'Transfer' : t.payee || cats().label(t.category_id))}</b> <span class="sub">${fmtDate(t.date)} · ${esc((A[t.account_id] || {}).name || '')} · ${esc(cats().label(t.category_id))}${t.note ? ' · ' + esc(t.note) : ''}</span></div>
    <div class="dupb"><span class="sub">${src(t)}</span><button class="btn light small" data-dup="del|${t.id}|${k}">Delete this one</button></div></div>`;
  openSheet(`<h2>${onlyId ? 'Duplicates of this transaction' : 'Possible duplicates'}</h2>
    <p class="sub" style="margin-top:-4px">Same account, same amount, within 4 days, with descriptions that could be the same. Two separate lines from the bank are never shown: the bank says both are real.</p>
    ${P.length ? P.slice(0, 60).map((x, k) => `<div class="card dupcard"><div class="duph"><b>${money(x.a.amount, (A[x.a.account_id] || {}).currency || home())}</b><span class="sub">${x.dd === 0 ? 'same day' : x.dd + ' day' + (x.dd > 1 ? 's' : '') + ' apart'}${x.sim.v === 'same' ? ' · same description' : x.sim.v === 'likely' ? ' · similar description' : ''}</span></div>
      ${one(x.a, k)}${one(x.b, k)}<div class="btns"><button class="btn" data-dup="merge|${k}">Merge into one</button><button class="btn light" data-dup="keep|${k}">Not duplicates</button></div></div>`).join('') : '<p>✓ No duplicates found.</p>'}
    ${P.length > 60 ? `<p class="sub">Showing the first 60 of ${P.length}.</p>` : ''}<div class="btns"><button class="btn light" data-dup="close">Close</button></div>`, box => {
    box.onclick = async e => { const b = e.target.closest('[data-dup]'); if (!b) return; const [act, x, y] = b.dataset.dup.split('|');
      if (act === 'close') { closeSheet(); render(); return; }
      const card = b.closest('.dupcard'), pr = P[+(y != null ? y : x)];
      if (act === 'keep') { let ok = []; try { ok = JSON.parse(getSetting('dup_ok', '[]') || '[]'); } catch (e2) {} ok.push(pr.a.id + '-' + pr.b.id); setSetting('dup_ok', JSON.stringify(ok.slice(-2000))); save('auto'); card.remove(); return; }
      if (act === 'del') { if (!await ask('Delete this one? The other stays.', 'Delete')) return; run('DELETE FROM transactions WHERE id=?', [+x]); save(); card.remove(); return; }
      if (act === 'merge') {   /* keep the one the bank confirmed; take the category, payee and note from the other where it is missing */
        const conf = t => !!(t.import_id || t.bank_ok), keep = conf(pr.b) && !conf(pr.a) ? pr.b : pr.a, gone = keep === pr.a ? pr.b : pr.a;
        run("UPDATE transactions SET category_id=COALESCE(category_id,?), payee=CASE WHEN COALESCE(payee,'')='' THEN ? ELSE payee END, note=CASE WHEN COALESCE(note,'')='' THEN ? ELSE note END WHERE id=?", [gone.category_id, gone.payee, gone.note, keep.id]);
        run('DELETE FROM transactions WHERE id=?', [gone.id]);   /* 2.6: first, so its bank id is free to move */
        if (!keep.import_id && gone.import_id) run('UPDATE transactions SET import_id=? WHERE id=?', [gone.import_id, keep.id]); save(); card.remove(); toast('Merged into one'); } };
  });
}
function txRow(t, A, withDate) {
  A = A || Object.fromEntries(q('SELECT * FROM accounts').map(a => [a.id, a]));
  const a = A[t.account_id] || {}, c = a.currency || home(), to = t.to_account_id ? A[t.to_account_id] : null;
  const title = t.kind === 'transfer' ? `Transfer to ${esc(to ? to.name : '?')}` : esc(t.payee || cats().label(t.category_id));
  const sub = (withDate ? `<b class="txdate">${fmtDate(t.date)}</b> · ` : '') + (t.kind === 'transfer' ? esc(a.name || '') + (t.note ? ' · ' + esc(t.note) : '') : `${esc(cats().label(t.category_id))} · ${esc(a.name || '')}${t.note ? ' · ' + esc(t.note) : ''}`) + (isExpRent(t) ? ` <span class="nbtag exptag" title="Not in the balance until it arrives">${t.amount ? 'expected' : 'not paid'}</span>` : t.nobal ? ' <span class="nbtag" title="Added for the detail: does not change the balance">detail only</span>' : '');
  const sign = t.kind === 'in' ? '+' : t.kind === 'out' ? '−' : '';
  const pk = state.sel ? `<span class="tick${state.sel.has(t.id) ? ' on' : ''}" aria-hidden="true"></span>` : '';
  const wait = isExpRent(t) || /^(rent|coown|pitem):/.test(t.import_id || '') && !t.import_id2 && t.bank_ok !== 2 ? '' : isWaiting(t, t.account_id) ? ' <span class="badge wait" title="Entered by you, not in a bank file yet">not in bank yet</span>' : (t.import_id || t.bank_ok) ? ' <span class="bankok" title="Confirmed by the bank file">✓ bank</span>' : '';
  const cb = txColorBy(), col = cb === 'off' ? null : cb === 'acct' ? acctColor(t.account_id) : t.kind === 'transfer' ? null : catColor(t.category_id);
  const ico = t.kind === 'transfer' ? '<span class="cico" aria-hidden="true">↔️</span>' : catIco(t.category_id);
  return `<div class="txrow${state.sel && state.sel.has(t.id) ? ' picked' : ''}${col ? ' tc' : ''}" data-tx="${t.id}"${col ? ` style="--txc:${col}"` : ''}>${pk}${ico}<div class="txl"><div class="txt">${title}${wait}${t.recurring_id ? ' <span class="badge">↻</span>' : ''}${t.link ? ' <span class="badge">' + esc(linkLabel(t.link)) + '</span>' : ''}</div><div class="sub">${sub}</div></div>
    <div class="txa ${t.kind === 'in' ? 'up' : t.kind === 'out' ? 'down' : ''}">${sign}${money(t.amount, c)}</div></div>`;
}
function linkOptions(sel) {
  const o = [`<option value="">Not linked</option>`];
  const ps = q('SELECT id, name FROM properties ORDER BY abc(name)'), ms = q('SELECT id, description, metal FROM metal_holdings ORDER BY abc(description)'), os = q('SELECT id, name FROM other_assets ORDER BY abc(name)');
  for (const p of ps) o.push(`<optgroup label="${esc(p.name)}"><option value="property:${p.id}"${sel === 'property:' + p.id ? ' selected' : ''}>${esc(p.name)}: general</option><option value="property:${p.id}:rent"${sel === 'property:' + p.id + ':rent' ? ' selected' : ''}>${esc(p.name)}: rent received</option>${Object.entries(PITEMS).map(([k, [l]]) => `<option value="property:${p.id}:${k}"${sel === `property:${p.id}:${k}` ? ' selected' : ''}>${esc(p.name)} › ${esc(l)}</option>`).join('')}</optgroup>`);   /* 1.39: and what it is for */
  if (ms.length) o.push(`<optgroup label="Precious metals">${ms.map(m => `<option value="metal:${m.id}"${sel === 'metal:' + m.id ? ' selected' : ''}>${esc(m.description || METAL[m.metal].name)}</option>`).join('')}</optgroup>`);
  if (os.length) o.push(`<optgroup label="Other assets">${os.map(x => `<option value="asset:${x.id}"${sel === 'asset:' + x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`);
  return o.join('');
}
/* 1.58: split payments: each part counts as a payment of its own amount, linked to its own place; the transaction itself (amount, balance) is unchanged */
const splitParts = t => { if (!t || t.link !== 'split' || !t.link_split) return []; try { return JSON.parse(t.link_split).filter(x => x && x.l && +x.a > 0); } catch (e) { return []; } };
function linkedRows(sql0, link, extra) {   /* rows linked to `link` (or under it), with split parts turned into rows of their own */
  const like = link + ':%', rows = q(`${sql0} WHERE (t.link=? OR t.link LIKE ?)${extra || ''}`, [link, like]);
  for (const t of q(`${sql0} WHERE t.link='split' AND t.link_split LIKE ?${extra || ''}`, ['%"' + link + '%']))
    for (const x of splitParts(t)) if (x.l === link || x.l.startsWith(link + ':')) rows.push(Object.assign({}, t, { link: x.l, amount: +x.a, split_of: t.amount }));
  return rows;
}
function linkLabel(link) {
  if (link === 'split') return 'Split between several';
  const [k, id, sub] = String(link).split(':');
  if (k === 'property' && sub === 'rent') { const r0 = q('SELECT name n FROM properties WHERE id=?', [+id])[0]; return (r0 ? r0.n : 'property') + ' › Rent received'; }
  if (k === 'property' && sub && PITEMS[sub]) { const r0 = q('SELECT name n FROM properties WHERE id=?', [+id])[0]; return (r0 ? r0.n : 'property') + ' › ' + PITEMS[sub][0]; }
  const r = k === 'property' ? q('SELECT name n FROM properties WHERE id=?', [+id])[0] : k === 'metal' ? q('SELECT description n FROM metal_holdings WHERE id=?', [+id])[0] : q('SELECT name n FROM other_assets WHERE id=?', [+id])[0];
  return r ? r.n || 'linked' : 'linked';
}
function linkedTxHtml(link, title) {
  const txs = link.startsWith('property:') ? q('SELECT * FROM transactions WHERE link=? OR link LIKE ? OR (link=\'split\' AND link_split LIKE ?) ORDER BY date DESC, id DESC LIMIT 50', [link, link + ':%', '%"' + link + '%'])
    : q(`SELECT * FROM transactions WHERE link ${link.endsWith('%') ? 'LIKE' : '='} ? ORDER BY date DESC, id DESC LIMIT 50`, [link]);
  if (!txs.length) return '';
  const A = Object.fromEntries(q('SELECT * FROM accounts').map(a => [a.id, a]));
  return `<h2 class="sect">${title || 'Transactions linked to this'}</h2><div class="card"><div class="txlist">${txs.map(t => `<div class="txday small">${fmtDate(t.date)}</div>` + txRow(t, A)).join('')}</div></div>`;
}
function txForm(id, copyOf, preset) {
  const all = q('SELECT * FROM accounts ORDER BY abc(name)'); if (!all.length) return toast('First add an account under Assets › Accounts.');
  const t0 = id ? q('SELECT * FROM transactions WHERE id=?', [id])[0] : null, keep = t0 ? [t0.account_id, t0.to_account_id] : [];
  const accts = all.filter(a => acctOpen(a) || keep.includes(a.id) || (state.txAcct && a.id === +state.txAcct)); if (!accts.length) accts.push(...all);
  const defA = (() => { const v = +(getSetting('tx_acct_def', '') || getSetting('tx_acct_last', '') || 0); return accts.some(a => a.id === v) ? v : accts[0].id; })();   /* 2.6: your chosen account, or the last one used */
  const t = t0 || Object.assign({ kind: 'out', date: today(), account_id: +(state.txAcct || defA) }, copyOf || {}, preset || {});
  if (copyOf) t.date = today();
  const payees = q("SELECT DISTINCT payee FROM transactions WHERE payee IS NOT NULL AND payee<>'' ORDER BY abc(payee) LIMIT 300").map(r => r.payee);
  const rec = t.recurring_id ? q('SELECT * FROM recurring WHERE id=?', [t.recurring_id])[0] : null;
  openSheet(`<h2>${id ? 'Edit' : copyOf ? 'Copy of' : 'New'} transaction</h2>
    <div class="freqs">${Object.entries(KIND_NAME).map(([k, l]) => `<label class="freqo"><input type="radio" name="kind" value="${k}"${k === t.kind ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
    ${isExpRent(t) ? (() => { const out = t.kind === 'out', what = /^coown:/.test(t.import_id) ? (out ? "The other owner's share" : "The other owner's part of the costs") : /^pitem:/.test(t.import_id) ? (out ? 'Expected cost' : 'Expected income') : 'Expected rent';
      return `<div class="card note rentexp"><b>🔁 ${what}</b>${t.nobal ? '' : ' · confirmed'}${t.amount ? '' : ' · marked not paid'}<div class="sub">Added by itself on its due day. It counts for the property, but not in the account's balance until it really happens. Your bank file confirms it by itself; or say so here:</div>
      <div class="btns" style="margin-top:6px">${t.nobal ? `<button type="button" class="btn small" data-f="rgot">✓ ${out ? 'Paid' : 'It arrived'}</button>` : ''}${t.amount ? `${/^coown:/.test(t.import_id) && !out && t.nobal ? '<button type="button" class="btn small light" data-f="rforgive">Forgive</button>' : ''}<button type="button" class="btn small light" data-f="rnone">✗ Not paid this ${/^pitem:\d+:\d{4}$/.test(t.import_id) ? 'year' : 'month'}</button>` : ''}</div></div>`; })() : ''}
    <div class="f2">${field('amount', 'Amount', t.amount)}${field('date', 'Date', t.date, 'type="date"')}</div>
    <div id="nobal-wrap" class="nobalq" hidden><p class="nbq"></p>
      <label class="freqo nbo"><input type="radio" name="nobal" value="1"${!id || t.nobal ? ' checked' : ''}><span><b>Only add the detail</b> · the balance stays as it is<small>It is already counted in the balance (you are filling in the history)</small></span></label>
      <label class="freqo nbo"><input type="radio" name="nobal" value="0"${id && !t.nobal ? ' checked' : ''}><span><b>Change the balance too</b><small>This money is not in the balance yet</small></span></label></div>
    <div class="f2"><label class="f"><span id="acct-l">Account</span><select name="account_id">${accts.map(a => `<option value="${a.id}"${a.id === t.account_id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
    <label class="f" id="to-wrap"><span>To account</span><select name="to_account_id">${accts.map(a => `<option value="${a.id}"${a.id === t.to_account_id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label><label class="f" id="toamt-wrap"><span>Received (in the other account's currency)</span><input name="to_amount" inputmode="decimal" autocomplete="off" value="${t.to_amount != null ? fmtNum(t.to_amount) : ''}" placeholder="as on your statement"></label>${t.to_est ? '<label class="switch" style="grid-column:1/-1"><span>This amount is an estimate: tick when it is the real amount from your statement</span><input type="checkbox" name="to_confirm"></label>' : ''}</div>
    <div id="cat-wrap"><label class="f"><span>Category</span><select name="category_id"></select></label>
    ${field('payee', 'Payee (optional)', t.payee, 'autocomplete="off" list="payees"')}<datalist id="payees">${payees.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div>
    <label class="f"><span>Notes</span><textarea name="note" rows="3" placeholder="Anything to remember about this transaction (cheque number, what it was for…)">${esc(t.note || '')}</textarea></label>
    <label class="f"><span>Linked to something you own (optional)</span><select name="link">${linkOptions(t.link && t.link !== 'split' ? t.link : '').replace('</select>', '')}<option value="split"${t.link === 'split' ? ' selected' : ''}>➗ Split between several…</option></select></label>
    <div class="splitbox" hidden><p class="sub" style="margin:0 0 6px">Divide this payment between properties (or their costs). Only how it is counted changes: the amount and the balance stay as they are.</p><div class="splrows"></div>
      <div class="btns" style="margin-top:4px"><button type="button" class="btn light small" data-sp="add">+ Another part</button><button type="button" class="btn light small" data-sp="even">Divide evenly</button></div><p class="splleft sub"></p></div>
    ${id ? (rec ? `<p class="hint">Part of a repeating transaction (${esc(FREQS[rec.freq])}); change the repeat under Cash flow › Recurring.</p>` : '') : `<div class="f2"><label class="f"><span>Repeat</span><select name="freq"><option value="">Only once</option>${Object.entries(FREQS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      <label class="f" id="auto-wrap"><span>Next times</span><select name="auto"><option value="0">Remind me</option><option value="1">Add by itself</option></select></label></div>`}
    ${id && t.account_id && (q('SELECT type FROM accounts WHERE id=?', [t.account_id])[0] || {}).type !== 'cash' ? `<label class="switch"><span>Seen on the bank statement${t.bank_ok === 2 ? ' (from a bank file)' : ''}</span><input type="checkbox" name="bank_ok"${t.bank_ok ? ' checked' : ''}></label>` : ''}
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${id ? '<div class="btns"><button class="btn light" data-f="dup">Duplicate</button><button class="btn danger" data-f="delete">Delete</button></div>' : ''}`, box => {
    const sync = () => { const k = (box.querySelector('[name=kind]:checked') || {}).value || 'out';
      box.querySelector('#to-wrap').style.display = k === 'transfer' ? '' : 'none';
      { const fa = box.querySelector('[name=account_id]'), ta = box.querySelector('[name=to_account_id]'), cu = id2 => ((accts.find(a => String(a.id) === String(id2)) || {}).currency || home());
        const tw = box.querySelector('#toamt-wrap'); if (tw) tw.style.display = k === 'transfer' && fa && ta && cu(fa.value) !== cu(ta.value) ? '' : 'none'; }
      box.querySelector('#cat-wrap').style.display = k === 'transfer' ? 'none' : '';
      box.querySelector('#acct-l').textContent = k === 'transfer' ? 'From account' : 'Account';
      const cs = box.querySelector('[name=category_id]'), cur = +cs.value || t.category_id; cs.innerHTML = catOptions(k === 'in' ? 'in' : 'out', cur);
      const fr = box.querySelector('[name=freq]'); if (fr) box.querySelector('#auto-wrap').style.display = fr.value ? '' : 'none';
      nobalAsk(); };
    /* 1.57: an older transaction: ask whether it changes today's balance (usually not: the balance already has it) */
    const nobalAsk = () => { const w = box.querySelector('#nobal-wrap'), d = formData(box), k = (box.querySelector('[name=kind]:checked') || {}).value || 'out';
      const ids = [+d.account_id].concat(k === 'transfer' ? [+d.to_account_id] : []), old = d.date && dnum(today()) - dnum(d.date) > 3;
      const after = ids.some(x => { const c = q('SELECT MAX(date) d FROM account_balances WHERE account_id=? AND (compare IS NULL OR compare=0)', [x])[0].d; return !c || d.date > c; });
      const show = isExpRent(t) ? false : id ? !!t.nobal || (old && after && d.date !== t.date) : old && after;
      w.hidden = !show; if (show) { const n = dnum(today()) - dnum(d.date); w.querySelector('.nbq').innerHTML = `This is dated <b>${fmtDate(d.date)}</b>, ${n} days ago. Should it change today's balance?`; } };
    box.querySelector('[name=date]').addEventListener('change', nobalAsk); box.querySelector('[name=date]').addEventListener('input', nobalAsk);
    /* 1.58: split between several properties */
    const lsel = box.querySelector('[name=link]'), sbox = box.querySelector('.splitbox'), srows = sbox.querySelector('.splrows');
    const lopts = linkOptions('').replace('<option value="">Not linked</option>', '<option value="">Choose…</option>');
    const spRow = (l, a) => { const d0 = document.createElement('div'); d0.className = 'splrow'; d0.innerHTML = `<select>${lopts}</select><input class="spa" inputmode="decimal" placeholder="Amount" value="${a ? fmtNum(a) : ''}"><button type="button" class="iconbtn" data-sp="del" aria-label="Remove">✕</button>`; d0.querySelector('select').value = l || ''; srows.append(d0); };
    const spRead = () => [...srows.querySelectorAll('.splrow')].map(r => ({ l: r.querySelector('select').value, a: num(r.querySelector('.spa').value) }));
    const spLeft = () => { const tot = num(box.querySelector('[name=amount]').value) || 0, used = spRead().reduce((x, r) => x + (r.a || 0), 0), left = Math.round((tot - used) * 100) / 100;
      sbox.querySelector('.splleft').innerHTML = Math.abs(left) < 0.005 ? '<span class="up">✓ The parts add up to the full amount</span>' : `<span class="warn-t">${left > 0 ? 'Still to divide' : 'Too much by'}: ${fmtNum(Math.abs(left))}</span>`; return left; };
    const spShow = () => { sbox.hidden = lsel.value !== 'split'; if (!sbox.hidden && !srows.children.length) { const P = splitParts(t); if (P.length) P.forEach(x => spRow(x.l, x.a)); else { spRow('', 0); spRow('', 0); } } if (!sbox.hidden) spLeft(); };
    lsel.addEventListener('change', spShow); sbox.addEventListener('input', spLeft); box.querySelector('[name=amount]').addEventListener('input', () => { if (!sbox.hidden) spLeft(); });
    sbox.addEventListener('click', e => { const b = e.target.closest('[data-sp]'); if (!b) return; const k = b.dataset.sp;
      if (k === 'add') { const left = spLeft(); spRow('', left > 0 ? left : 0); }
      if (k === 'del') { b.closest('.splrow').remove(); }
      if (k === 'even') { const R = [...srows.querySelectorAll('.splrow')], tot = num(box.querySelector('[name=amount]').value) || 0; if (!R.length) return; const each = Math.floor(tot / R.length * 100) / 100;
        R.forEach((r, i) => r.querySelector('.spa').value = fmtNum(i === R.length - 1 ? Math.round((tot - each * (R.length - 1)) * 100) / 100 : each)); }
      spLeft(); });
    spShow();
    box.querySelectorAll('[name=kind]').forEach(r => r.onchange = sync); ['account_id', 'to_account_id'].forEach(n => { const e2 = box.querySelector(`[name=${n}]`); if (e2) e2.addEventListener('change', sync); }); const fr = box.querySelector('[name=freq]'); if (fr) fr.onchange = sync; sync();
    if (!id && !copyOf) { const am = box.querySelector('[name=amount]'); if (am && !am.value) setTimeout(() => am.focus(), 250); }
    const pe = box.querySelector('[name=payee]');   /* a payee you used before brings back its category */
    /* 1.42: a payee used before brings its usual category (the one used most often, the latest on a tie), as soon as it is picked or typed */
    if (pe && !id) { let auto = null; const fill = () => { const cs = box.querySelector('[name=category_id]'), v = pe.value.trim(); if (!v || (cs.value && cs.value !== auto)) return;
        const rl = matchRule(v), last = rl && rl.category_id ? { category_id: rl.category_id, kind: (cats().byId[rl.category_id] || {}).kind === 'in' ? 'in' : 'out' }
          : q("SELECT category_id, kind, COUNT(*) n, MAX(date) d FROM transactions WHERE lower(trim(payee))=lower(?) AND category_id IS NOT NULL AND kind<>'transfer' GROUP BY category_id, kind ORDER BY n DESC, d DESC LIMIT 1", [v])[0];
        if (!last) return; const kr = box.querySelector(`[name=kind][value="${last.kind}"]`); if (kr && !kr.checked) { kr.checked = true; sync(); }
        cs.value = String(last.category_id); auto = cs.value; cs.dispatchEvent(new Event('change', { bubbles: true })); };
      pe.addEventListener('change', fill); pe.addEventListener('input', () => { const v = pe.value.trim(); if (v.length > 1 && q('SELECT 1 FROM transactions WHERE lower(trim(payee))=lower(?) LIMIT 1', [v]).length) fill(); }); }
    if (pe && !id) { const lf = () => { const ls = box.querySelector('[name=link]'); if (!ls || (ls.value && ls.dataset.auto !== ls.value)) return; const r0 = linkRule(pe.value.trim(), num(box.querySelector('[name=amount]').value)); if (r0 && [...ls.options].some(o => o.value === r0.link)) { ls.value = r0.link; ls.dataset.auto = r0.link; } };   /* 1.57: a remembered property, by payee (and amount) */
      pe.addEventListener('change', lf); box.querySelector('[name=amount]').addEventListener('change', lf); }
    if (pe) pe.addEventListener('change', () => {   /* 1.35: a name you taught it, or one that looks like a payee you already have */
      const v = pe.value.trim(), old = box.querySelector('.didmean'); if (old) old.remove(); if (!v) return;
      const nr = matchRule(v, null, 'name'); if (nr && nr.name && nr.name !== v) { pe.value = nr.name; return; }
      if (payees.includes(v)) return; const k = simKey(v); if (k.length < 3) return;
      const hit = payees.find(x => x !== v && simKey(x) === k); if (!hit) return;
      pe.closest('label').insertAdjacentHTML('afterend', `<div class="didmean sub">Same as <button type="button" class="linkbtn" data-dm="1">${esc(hit)}</button>? <button type="button" class="linkbtn" data-dm="2">Yes, and remember</button></div>`);
      box.querySelectorAll('[data-dm]').forEach(bn => bn.onclick = () => { if (bn.dataset.dm === '2') learnName(v, hit); pe.value = hit; pe.dispatchEvent(new Event('change')); }); });
    box.onclick = async e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'dup') { const cp = Object.assign({}, t); delete cp.id; delete cp.recurring_id; return txForm(null, cp); }
      if (f === 'rgot' || f === 'rnone' || f === 'rforgive') return rentGot(id, f === 'rforgive' ? 'forgive' : f === 'rgot');
      if (f === 'similar') { closeSheet(); return similarTx(id); }
      if (f === 'delete') { ask('Delete this transaction?').then(y => { if (!y) return; run('DELETE FROM transactions WHERE id=?', [id]); save(); closeSheet(); render(); }); return; }
      const d = formData(box), amt = num(d.amount), kind = d.kind || 'out';
      if (!(amt > 0)) return bad('Enter the amount.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return bad('Enter the date.');
      if (kind === 'transfer' && d.to_account_id === d.account_id) return bad('Choose two different accounts.');
      { const [lk0, lid] = String(d.link || '').split(':'), tb = { property: 'properties', asset: 'other_assets', metal: 'metal_holdings' }[lk0];   /* 1.56: not before it was bought */
        const pd = tb && lid ? (q(`SELECT purchase_date d FROM ${tb} WHERE id=?`, [+lid])[0] || {}).d : null;
        if (pd && d.date < pd) return bad(`This is dated ${fmtDate(d.date)}, before you bought ${linkLabel(d.link).split(' › ')[0]} (${fmtDate(pd)}): it cannot belong to it. Change the date or the link.`); }
      const vals = [+d.account_id, d.date, kind, amt, kind === 'transfer' ? null : (+d.category_id || null), kind === 'transfer' ? (t.payee || null) : (d.payee || '').trim(), (d.note || '').trim(), kind === 'transfer' ? +d.to_account_id : null, d.link || null];
      /* remember this payee for next time: its category, or (an ATM withdrawal made into a transfer) the account it goes to */
      if (vals[5]) { if (kind === 'transfer') { if (t.kind !== 'transfer' && t.payee) learnRule(t.payee, null, vals[7]); } else if (vals[4] && vals[4] !== t.category_id) learnRule(vals[5], vals[4], null); }
      /* 1.27: between two currencies, what arrived (when given) */
      const cuOf = x => ((accts.find(a => a.id === x) || {}).currency || home()), ta0 = num(d.to_amount);
      /* 2.0: the amount received is always kept, so a rate change later never moves either balance */
      let toAmount = null, toEst = null; if (kind === 'transfer' && cuOf(vals[0]) !== cuOf(vals[7])) { if (ta0 > 0) { toAmount = ta0; if (t.to_est && t.to_amount > 0 && Math.abs(ta0 - t.to_amount) < 0.0005 && !box.querySelector('[name=to_confirm]')?.checked) toEst = 1; } else { const cv = conv(vals[3], cuOf(vals[0]), cuOf(vals[7]));
        if (cv == null) return bad(`There is no ${cuOf(vals[0])} to ${cuOf(vals[7])} rate yet: enter what arrived in the other account (see your statement).`);
        if (!await ask(`What arrived in the other account is not entered. Save it with ${money(cv, cuOf(vals[7]))} (today's rate) as an ESTIMATE? An estimate is not counted: the other account shows — until a bank file or you give the real amount (To check reminds you).`, 'Save with the estimate')) return;
        toAmount = Math.round(cv * 100) / 100; toEst = 1; } }
      const nbw0 = box.querySelector('#nobal-wrap'), nb0 = isExpRent(t) ? 1 : nbw0 && !nbw0.hidden && d.nobal === '1' ? 1 : null;
      let spl = null; if (d.link === 'split') { const P = spRead().filter(x => x.l || x.a);
        if (P.length < 2 || P.some(x => !x.l || !(x.a > 0))) return bad('Choose a place and an amount for each part (at least two), or choose a single link.');
        if (Math.abs(spLeft()) >= 0.005) return bad('The parts must add up to the full amount.');
        for (const x of P) { const pd = (x.l.startsWith('property:') ? q('SELECT purchase_date d FROM properties WHERE id=?', [+x.l.split(':')[1]])[0] : null) || {}; if (pd.d && d.date < pd.d) return bad(`${linkLabel(x.l).split(' › ')[0]} was bought on ${fmtDate(pd.d)}, after this payment.`); }
        if (d.freq) return bad('A repeating payment cannot be split yet: save it without repeating, or link it to one place.');
        spl = JSON.stringify(P.map(x => ({ l: x.l, a: Math.round(x.a * 100) / 100 }))); }
      if (id) { run('UPDATE transactions SET account_id=?,date=?,kind=?,amount=?,category_id=?,payee=?,note=?,to_account_id=?,link=? WHERE id=?', vals.concat([id])); run('UPDATE transactions SET to_amount=?, to_est=?, nobal=?, link_split=? WHERE id=?', [toAmount, toEst, nb0, spl, id]);
        const bo = box.querySelector('[name=bank_ok]'); if (bo) run('UPDATE transactions SET bank_ok=? WHERE id=?', [bo.checked ? (t.bank_ok || 1) : null, id]);  }
      else {
        let rid = null;
        if (d.freq) { run('INSERT INTO recurring(account_id,kind,amount,category_id,payee,note,to_account_id,link,freq,next_date,auto,active) VALUES(?,?,?,?,?,?,?,?,?,?,?,1)',
          [vals[0], kind, amt, vals[4], vals[5], vals[6], vals[7], vals[8], d.freq, nextDate(d.date, d.freq), +d.auto || 0]); rid = q('SELECT last_insert_rowid() id')[0].id; if (FREQ_MONTHS[d.freq]) run('UPDATE recurring SET day=? WHERE id=?', [+d.date.slice(8, 10), rid]); }
        run('INSERT INTO transactions(account_id,date,kind,amount,category_id,payee,note,to_account_id,link,recurring_id,created,to_amount,to_est,nobal) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', vals.concat([rid, Date.now(), toAmount, toEst, nb0])); try { setSetting('tx_acct_last', String(vals[0])); } catch (e) {} if (spl) run('UPDATE transactions SET link_split=? WHERE id=last_insert_rowid()', [spl]);
        state.txMonth = d.date.slice(0, 7);
      }
      save(); closeSheet(); render();
      /* sorting one transaction can sort the others from the same payee */
      const cat = vals[4], py = vals[5];
      if (cat && py) { const others = q("SELECT id, payee FROM transactions WHERE category_id IS NULL AND kind<>'transfer' AND payee<>'' AND id<>?", [id || -1]).filter(o => firstWord(o.payee) === firstWord(py) && firstWord(py));
        if (others.length) ask(`Put the ${others.length} other transaction${others.length > 1 ? 's' : ''} from ${py} in ${cats().label(cat)} too?`, 'Yes, sort them').then(y => {
          if (!y) return; for (const o of others) run('UPDATE transactions SET category_id=? WHERE id=?', [cat, o.id]); save(); toast(others.length + ' more sorted'); render(); }); } };
  });
}
/* ---- recurring list ---- */
function recurringMonthly() {   /* active recurring income and payments, per month, in home currency (transfers left out) */
  const H = home(), A = Object.fromEntries(q('SELECT id, currency FROM accounts').map(a => [a.id, a])); let inM = 0, outM = 0;
  const perMonth = r => r.amount * (({ weekly: 52 / 12, biweekly: 26 / 12 }[r.freq] || 1 / (FREQ_MONTHS[r.freq] || 1)));
  for (const r of q('SELECT * FROM recurring WHERE active=1')) if (r.kind !== 'transfer') { const v = conv(perMonth(r), (A[r.account_id] || {}).currency || H, H) || 0; if (r.kind === 'in') inM += v; else outM += v; }
  return { inM, outM };
}
function recurringHtml() {
  const rs = q('SELECT * FROM recurring ORDER BY active DESC, next_date'), A = Object.fromEntries(q('SELECT * FROM accounts').map(a => [a.id, a])), H = home();
  const { inM: monthlyIn, outM: monthlyOut } = recurringMonthly();
  let h = `<h2 class="sect"${rs.length ? ` data-ftot="${esc(sgnW(monthlyIn - monthlyOut, H))} a month"` : ''}>Recurring <span class="sub">bills, salary, subscriptions…</span></h2>`;
  if (rs.length) h += `<div class="card"><div class="ie3"><div class="stat"><div class="k">In a month</div><div class="v up">${whole(monthlyIn, H)}</div></div><div class="stat"><div class="k">Out a month</div><div class="v down">${whole(monthlyOut, H)}</div></div><div class="stat"><div class="k">Net</div><div class="v ${signCls(monthlyIn - monthlyOut)}">${whole(monthlyIn - monthlyOut, H)}</div></div></div></div>`;
  h += `<div class="card">` + (rs.length ? `<div class="txns" style="margin-top:0">` + rs.map(r => { const a = A[r.account_id] || {};
    return `<div class="txn ${r.kind === 'in' ? 'inc' : 'cost'}${r.active ? '' : ' off'}" data-rec="${r.id}"><div class="txn-top"><span class="txn-date">${r.active ? 'next ' + fmtDate(r.next_date) : 'ended'}</span><span class="txn-desc">${esc(r.kind === 'transfer' ? 'Transfer' : (r.payee || cats().label(r.category_id)))}</span></div>
      <div class="txn-body"><div class="sub">${esc(FREQS[r.freq])} · ${esc(a.name || '')} · ${r.auto ? 'added by itself' : 'reminder'}</div><div class="r"><div class="strongv">${r.kind === 'in' ? '+' : r.kind === 'out' ? '−' : ''}${money(r.amount, a.currency || H)}</div></div></div></div>`; }).join('') + `</div>`
    : `<p class="sub">Nothing repeats yet. When you add a transaction, choose "Repeat" (every week, 2 weeks, month or year) and whether the app adds it by itself or reminds you.</p>`) +
    `<div class="btns"><button class="btn" data-act="add-tx">+ New transaction</button><button class="btn light" data-act="find-repeat">Find repeating payments</button></div></div>`;
  return h + propRecurringHtml();
}
/* 1.64: rent, the other owner's share and costs the properties add by themselves, with their next date */
function propRecurringRows() {
  const T = today(), out = [], A = Object.fromEntries(q('SELECT * FROM accounts').map(a => [a.id, a]));
  const nextDue = (day, md) => { const y = +T.slice(0, 4), m = +T.slice(5, 7);
    const mk = (yy, mm, dd) => { const dim = new Date(Date.UTC(yy, mm, 0)).getUTCDate(); return `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(dd, dim)).padStart(2, '0')}`; };
    if (md) { let d = mk(y, +md.slice(0, 2), +md.slice(3, 5)); if (d <= T) d = mk(y + 1, +md.slice(0, 2), +md.slice(3, 5)); return d; }
    let d = mk(y, m, day || 1); if (d <= T) d = m === 12 ? mk(y + 1, 1, day || 1) : mk(y, m + 1, day || 1); return d; };
  for (const p of q('SELECT * FROM properties WHERE rent_from IS NOT NULL ORDER BY abc(name)')) {
    const k = shareOf(p), c = p.currency || home(), care = k < 1 && p.rent_mode !== 'mine', mul = k < 1 && !care ? k : 1; let rentM = 0, costM = 0;
    if (p.rent_account && A[p.rent_account] && !p.main_home) {
      const nd = nextDue(p.rent_day), rp = q('SELECT * FROM rent_periods WHERE property_id=? AND start_date<=? AND (end_date IS NULL OR end_date>=?) ORDER BY start_date DESC', [p.id, nd, nd])[0];
      if (rp && rp.monthly_rent > 0) { rentM = rp.monthly_rent;
        out.push({ pid: p.id, kind: 'in', name: 'Rent' + (rp.tenant ? ': ' + rp.tenant : ''), prop: p.name, next: nd, freq: 'Every month', acct: A[p.rent_account].name, amt: rp.monthly_rent * mul, c, m: rp.monthly_rent * mul }); } }
    for (const it of q("SELECT * FROM property_items WHERE property_id=? AND auto_account IS NOT NULL AND freq IN ('monthly','yearly') AND (end_date IS NULL OR end_date>=?)", [p.id, T])) {
      if (!A[it.auto_account]) continue; const meta = PITEMS[it.kind] || PITEMS.other_cost;
      let nd = it.freq === 'monthly' ? nextDue(it.auto_day) : nextDue(0, it.auto_due || (it.start_date || '').slice(5, 10) || '01-01');
      if (it.start_date && nd < it.start_date) nd = it.start_date; if (it.end_date && nd > it.end_date) continue;
      const perM = it.amount / (it.freq === 'yearly' ? 12 : 1); if (meta[1] === 'income') rentM += perM; else costM += perM;
      out.push({ pid: p.id, kind: meta[1] === 'income' ? 'in' : 'out', name: it.note || meta[0], prop: p.name, next: nd, freq: FREQ[it.freq] || it.freq, acct: A[it.auto_account].name, amt: it.amount * mul, c, m: perM * mul });
    }
    /* 2.0: you manage it: the other owner's share of what is left (an estimate here: the real one follows each month's figures) */
    if (care && p.rent_account && A[p.rent_account] && (rentM || costM)) { const net = rentM - costM, v = Math.abs(net) * (1 - k);
      out.push({ pid: p.id, kind: net >= 0 ? 'out' : 'in', name: net >= 0 ? "Other owner's share of what is left" + (p.coowner ? ': ' + p.coowner : '') : (p.coowner || 'Other owner') + ': their part of the costs', prop: p.name, next: nextDue(p.payout_day || 31), freq: 'Every month (about)', acct: A[p.rent_account].name, amt: v, c, m: v }); }
  }
  return out.sort((a, b) => a.next < b.next ? -1 : a.next > b.next ? 1 : 0);
}
function propRecurringHtml() {
  const rs = propRecurringRows(), H = home();
  const anyProp = q('SELECT COUNT(*) n FROM properties WHERE main_home IS NULL OR main_home=0')[0].n;
  if (!rs.length) return anyProp ? `<h2 class="sect">From your properties</h2><div class="card"><p class="sub">Rent, the other owner's share and costs (condo fees, insurance, taxes…) can be added by themselves too, as expected until the bank confirms them. Open a property and tap “Added by itself”.</p></div>` : '';
  const inM = rs.filter(r => r.kind === 'in').reduce((s, r) => s + (conv(r.m, r.c, H) || 0), 0), outM = rs.filter(r => r.kind === 'out').reduce((s, r) => s + (conv(r.m, r.c, H) || 0), 0);
  return `<h2 class="sect" data-ftot="${esc(sgnW(inM - outM, H))} a month">From your properties <span class="sub">added by itself, as expected</span></h2>
    <div class="card"><div class="ie3"><div class="stat"><div class="k">In a month</div><div class="v up">${whole(inM, H)}</div></div><div class="stat"><div class="k">Out a month</div><div class="v down">${whole(outM, H)}</div></div><div class="stat"><div class="k">Net</div><div class="v ${signCls(inM - outM)}">${whole(inM - outM, H)}</div></div></div>
    <div class="txns">${rs.map(r => `<div class="txn ${r.kind === 'in' ? 'inc' : 'cost'}" data-act="rent-auto" data-id="${r.pid}"><div class="txn-top"><span class="txn-date">next ${fmtDate(r.next)}</span><span class="txn-desc">${esc(r.name)}</span></div>
      <div class="txn-body"><div class="sub">🏠 ${esc(r.prop)} · ${esc(r.freq)} · ${esc(r.acct)}</div><div class="r"><div class="strongv">${r.kind === 'in' ? '+' : '−'}${money(r.amt, r.c)}</div></div></div></div>`).join('')}</div>
    <p class="hint">Not in the balance until it happens: your bank file confirms each one, or you tap Paid / Not paid. Tap one to change it.</p></div>`;
}
function recForm(id) {
  const r = q('SELECT * FROM recurring WHERE id=?', [id])[0]; if (!r) return;
  const a = q('SELECT * FROM accounts WHERE id=?', [r.account_id])[0] || {};
  openSheet(`<h2>Repeating: ${esc(r.payee || cats().label(r.category_id))}</h2>
    <div class="f2">${field('amount', 'Amount (' + (a.currency || home()) + ')', r.amount)}<label class="f"><span>Repeat</span><select name="freq">${Object.entries(FREQS).map(([k, l]) => `<option value="${k}"${k === r.freq ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="f2">${field('next_date', 'Next time', r.next_date, 'type="date"')}${field('end_date', 'Last time (optional)', r.end_date, 'type="date"')}</div>
    <label class="switch"><span>On the last day of each month<small class="sub" style="display:block">For monthly (or every few months): the 31st, 30th, 28th… as the month has.</small></span><input type="checkbox" name="lastday"${r.day === 31 ? ' checked' : ''}></label>
    <label class="f"><span>Next times</span><select name="auto"><option value="0"${r.auto ? '' : ' selected'}>Remind me</option><option value="1"${r.auto ? ' selected' : ''}>Add by itself</option></select></label>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    <div class="btns">${r.active ? '<button class="btn light" data-f="stop">Stop repeating</button>' : '<button class="btn light" data-f="resume">Repeat again</button>'}<button class="btn danger" data-f="delete">Delete</button></div>
    <p class="hint">Stopping or deleting keeps the transactions already added.</p>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'stop' || f === 'resume') { run('UPDATE recurring SET active=? WHERE id=?', [f === 'resume' ? 1 : 0, id]); save(); closeSheet(); render(); return; }
      if (f === 'delete') { ask('Delete this repeat? The transactions already added stay.').then(y => { if (!y) return; run('UPDATE transactions SET recurring_id=NULL WHERE recurring_id=?', [id]); run('DELETE FROM recurring WHERE id=?', [id]); save(); closeSheet(); render(); }); return; }
      const d = formData(box), amt = num(d.amount);
      if (!(amt > 0)) return bad('Enter the amount.');
      const lastDay = box.querySelector('[name=lastday]') && box.querySelector('[name=lastday]').checked;
      run('UPDATE recurring SET amount=?,freq=?,next_date=?,end_date=?,auto=?,day=? WHERE id=?', [amt, d.freq, d.next_date, d.end_date || null, +d.auto, lastDay ? 31 : +String(d.next_date).slice(8, 10) || null, id]);
      save(); closeSheet(); render(); };
  });
}
/* ---- categories ---- */
function categoriesHtml() {
  /* 1.36: sort categories like payees: your order, name, most used, largest total, most recent */
  const C = cats(), srt = state.csort || 'own', H = home(), st = {};
  for (const r of q('SELECT t.category_id c, a.currency cur, COUNT(*) n, MAX(t.date) last, SUM(t.amount) amt FROM transactions t JOIN accounts a ON a.id=t.account_id WHERE t.category_id IS NOT NULL GROUP BY t.category_id, a.currency')) {
    const o = st[r.c] || (st[r.c] = { n: 0, amt: 0, last: '' }); o.n += r.n; o.amt += conv(r.amt, r.cur || H, H) || 0; if (r.last > o.last) o.last = r.last; }
  const sum = id => { const o = { n: 0, amt: 0, last: '' }; for (const c of [C.byId[id], ...C.rows.filter(x => x.parent_id === id)]) { const z = c && st[c.id]; if (z) { o.n += z.n; o.amt += z.amt; if (z.last > o.last) o.last = z.last; } } return o; };
  const order = (list, f) => srt === 'own' ? list : list.slice().sort(srt === 'name' ? (a, b) => abc(a.name, b.name)
    : srt === 'n' ? (a, b) => f(b).n - f(a).n : srt === 'amt' ? (a, b) => f(b).amt - f(a).amt : (a, b) => (f(b).last || '') < (f(a).last || '') ? -1 : 1);
  const info = o => o.n ? `${o.n} · ${whole(o.amt, H)}${srt === 'last' && o.last ? ' · ' + fmtDate(o.last) : ''}` : '';
  /* 1.57: a clear tree: tap a main category to open its subcategories under it; ⋯ to rename, move or merge */
  const open = state.copen || (state.copen = new Set()), nSl = C.rows.filter(c => / \/ |\//.test(c.name)).length, nDup = catDups().length;
  const row = (c, isSub) => { const subs = isSub ? [] : C.rows.filter(x => x.parent_id === c.id), o = isSub ? st[c.id] || { n: 0 } : sum(c.id), op = open.has(c.id);
    return `<div class="ctr${isSub ? ' csub' : ''}" data-cname="${esc(skey(c.name))}">${isSub ? '<span class="cline"></span>' : `<button class="ctog${subs.length ? '' : ' none'}" data-ctog="${c.id}" aria-label="${op ? 'Close' : 'Open'}" ${subs.length ? '' : 'tabindex="-1"'}>${subs.length ? (op ? '▾' : '▸') : ''}</button>`}
      <button class="cname" ${!isSub && subs.length ? `data-ctog="${c.id}"` : `data-cat="${c.id}"`}>${isSub ? '' : `<span class="cdot" style="background:${catColor(c.id)}"></span>`}${catIco(c.id)}<span class="cnm">${esc(c.name)}</span>${subs.length ? `<span class="ccount">${subs.length}</span>` : ''}<small class="sub">${info(o)}</small></button>
      ${o.n ? `<button class="ctx" data-cattx="${c.id}" title="See its transactions${subs.length ? ' (with its subcategories)' : ''}">${o.n} ›</button>` : ''}<button class="cmore" data-cat="${c.id}" aria-label="Rename, move or merge ${esc(c.name)}">⋯</button></div>` +
      (!isSub && subs.length ? `<div class="csubs"${op ? '' : ' hidden'}>${order(subs, x => st[x.id] || { n: 0, amt: 0, last: '' }).map(x => row(x, true)).join('')}<button class="catadd" data-addsub="${c.id}">+ subcategory of ${esc(c.name)}</button></div>` : ''); };
  const block = (kind, title) => { const tops = order(C.rows.filter(c => !c.parent_id && c.kind === kind), c => sum(c.id));
    return `<h2 class="sect">${title} <span class="sub">${tops.length}</span></h2><div class="card"><div class="ctree">${tops.map(t => row(t)).join('')}</div>
      <div class="btns"><button class="btn light" data-addcat="${kind}">+ ${title.replace(/s$/, '')} category</button></div></div>`; };
  return `<div class="card"><div class="f2"><label class="f" style="margin:0"><span>Find</span><input id="c-find" autocomplete="off" placeholder="Type part of a name" value="${esc(state.cfind || '')}"></label>
    <label class="f" style="margin:0"><span>Sort</span><select id="c-sort">${[['own', 'Your order'], ['name', 'Name A–Z'], ['n', 'Most used'], ['amt', 'Largest total'], ['last', 'Most recent']].map(([k, l]) => `<option value="${k}"${k === srt ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="btns" style="margin-top:8px"><button class="btn light small" data-act="cat-openall">Open all</button><button class="btn light small" data-act="cat-closeall">Close all</button>${nSl ? `<button class="btn small" data-act="cat-slash">Fix ${nSl} name${nSl > 1 ? 's' : ''} with “/”</button>` : ''}${nDup ? `<button class="btn small" data-act="cat-dups">Join ${nDup} doubled name${nDup > 1 ? 's' : ''}</button>` : ''}</div></div>` +
block('out', 'Expenses') + block('in', 'Income') + block('save', 'Savings & investments') +
    `<div class="btns" style="padding:0 2px"><button class="btn" data-go="tidy">🧹 Tidy up</button><button class="btn light" data-act="cat-merge-many">Merge several categories…</button><button class="btn light" data-act="cat-clean">Remove what nothing uses</button></div>` + rulesHtml() +
    `<p class="sub" style="padding:0 6px">Tap a main category to see its subcategories; ⋯ to rename it, move it up or down, make it a subcategory (or a main one again), or merge it. Nothing is lost: every transaction follows. Savings & investments (like buying metals) are not counted as spending.</p>`;
}
function rulesHtml() {
  const rs = q('SELECT * FROM payee_rules ORDER BY pattern'), A = Object.fromEntries(q('SELECT id, name FROM accounts').map(a => [a.id, a.name]));
  return `<h2 class="sect">Remembered payees <span class="sub">used when you import and type</span></h2><div class="card">` +
    (rs.length ? `<div class="txns" style="margin-top:0">${rs.map(r => `<div class="txn" data-rule="${r.id}"><div class="txn-top"><span class="txn-desc">${esc(r.pattern.split('#')[0].toUpperCase())}${r.pattern.includes('#') ? ` <span class="sub">amount ${esc(fmtNum(+r.pattern.split('#')[1]))}</span>` : ''}</span></div>
      <div class="txn-body"><div class="sub">${r.name ? 'shown as <b>' + esc(r.name) + '</b>' : ''}${r.name && (r.category_id || r.to_account_id) ? ' · ' : ''}${r.link ? ' · linked to ' + esc(linkLabel(r.link)) + ' ' : ''}${r.to_account_id ? '→ transfer to ' + esc(A[r.to_account_id] || '?') : r.category_id ? '→ ' + esc(cats().label(r.category_id)) : ''}</div></div></div>`).join('')}</div>`
      : `<p class="sub">None yet. When you give a payee a category, the app remembers it here, and imports use it next time.</p>`) +
    `<div class="btns"><button class="btn light" data-act="add-rule">+ Add one</button><button class="btn light" data-act="p-similar">Find payees that look alike</button></div></div>`;
}
function ruleForm(id) {
  const r = id ? q('SELECT * FROM payee_rules WHERE id=?', [id])[0] : {}, accts = q('SELECT * FROM accounts ORDER BY abc(name)').filter(a => acctOpen(a) || a.id === r.to_account_id);
  openSheet(`<h2>${id ? 'Remembered payee' : 'New remembered payee'}</h2>
    ${field('pattern', 'Description contains', r.pattern ? r.pattern.toUpperCase() : '', 'autocomplete="off" placeholder="e.g. METRO or ATM"')}
    ${field('name', 'Show it as (optional)', r.name, 'autocomplete="off" placeholder="e.g. Metro"')}
    <div class="freqs" style="grid-template-columns:1fr 1fr 1fr"><label class="freqo"><input type="radio" name="what" value="cat"${r.to_account_id || (r.name && !r.category_id) ? '' : ' checked'}><span>Category</span></label><label class="freqo"><input type="radio" name="what" value="none"${r.name && !r.category_id && !r.to_account_id ? ' checked' : ''}><span>Name only</span></label><label class="freqo"><input type="radio" name="what" value="acct"${r.to_account_id ? ' checked' : ''}><span>Transfer to an account</span></label></div>
    <label class="f" id="r-cat"><span>Category</span><select name="category_id">${catOptions('any', r.category_id)}</select></label>
    <label class="f" id="r-link"><span>Link to (optional): for example a property and its condo fees or taxes</span><select name="link">${linkOptions(r.link || '')}</select></label>
    <label class="f" id="r-acct"><span>Account (for example your cash in hand)</span><select name="to_account_id">${accts.map(a => `<option value="${a.id}"${a.id === r.to_account_id ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${id ? '<div class="btns"><button class="btn danger" data-f="delete">Forget it</button></div>' : ''}`, box => {
    const sync = () => { const w = (box.querySelector('[name=what]:checked') || {}).value; box.querySelector('#r-cat').style.display = w === 'cat' ? '' : 'none'; box.querySelector('#r-acct').style.display = w === 'acct' ? '' : 'none'; };
    box.querySelectorAll('[name=what]').forEach(x => x.onchange = sync); sync();
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'delete') { run('DELETE FROM payee_rules WHERE id=?', [id]); save(); closeSheet(); render(); return; }
      const d = formData(box), pat = /^\s*=/.test(d.pattern) ? "=" + exactKey(d.pattern) : normPayee(d.pattern);   /* 1.56: "=" keeps the exact name with its numbers */
      if (!pat) return bad('Type a word from the description.');
      const cat = d.what === 'cat' ? +d.category_id || null : null, acc = d.what === 'acct' ? +d.to_account_id || null : null;
      const nm = (d.name || '').trim() || null;
      if (!cat && !acc && !(d.what === 'none' && (nm || d.link))) return bad(d.what === 'none' ? 'Type the name to show.' : d.what === 'cat' ? 'Choose a category.' : 'Choose an account.');
      if (q('SELECT id FROM payee_rules WHERE pattern=? AND id<>?', [pat, id || -1]).length) return bad('There is already one for this description.');
      const lnk = (d.link || '') || null;
      if (id) run('UPDATE payee_rules SET pattern=?, category_id=?, to_account_id=?, name=?, link=? WHERE id=?', [pat, cat, acc, nm, lnk, id]);
      else run('INSERT INTO payee_rules(pattern,category_id,to_account_id,name,link,created) VALUES(?,?,?,?,?,?)', [pat, cat, acc, nm, lnk, Date.now()]);
      save(); closeSheet(); render(); };
  });
}
function catForm(id, parentId, kind) {
  const c = id ? q('SELECT * FROM categories WHERE id=?', [id])[0] : { parent_id: parentId || null, kind: kind || (parentId ? q('SELECT kind FROM categories WHERE id=?', [parentId])[0].kind : 'out') };
  const parent = c.parent_id ? q('SELECT name FROM categories WHERE id=?', [c.parent_id])[0] : null;
  openSheet(`<h2>${id ? 'Edit' : 'New'} ${c.parent_id ? 'subcategory' : 'category'}${parent ? ' of ' + esc(parent.name) : ''}</h2>
    ${field('name', 'Name', c.name, 'autocomplete="off"')}
    <div class="f"><span class="flabel">Icon</span><div class="emojis">${['', ...CAT_EMOJI].map(e => `<label class="emo"><input type="radio" name="icon" value="${e}"${(c.icon || '') === e ? ' checked' : ''}><span>${e || '<small>auto</small>'}</span></label>`).join('')}</div>
      <input name="icon2" placeholder="or type or paste any emoji" maxlength="8" value="${esc(c.icon && !CAT_EMOJI.includes(c.icon) ? c.icon : '')}" autocomplete="off"></div>
    <div class="f"><span class="flabel">Colour${c.parent_id ? ' (empty: the main category\'s)' : ''}</span><div class="swatches">${['', ...CAT_COLORS].map(k => `<label class="swc"><input type="radio" name="color" value="${k}"${(c.color || '') === k ? ' checked' : ''}><span style="${k ? 'background:' + k : ''}">${k ? '' : 'auto'}</span></label>`).join('')}</div></div>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${id ? '<div class="btns"><button class="btn danger" data-f="delete">Delete</button></div><p class="hint">Deleting moves its transactions to ' + (c.parent_id ? 'the main category' : '"No category"; its subcategories become main categories and keep theirs') + '. To keep them sorted, merge it into another category instead.</p>' : ''}`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'delete') { ask('Delete this category?').then(y => { if (!y) return;
        for (const tb of ['transactions', 'recurring']) run(`UPDATE ${tb} SET category_id=? WHERE category_id=?`, [c.parent_id || null, id]);
        run('UPDATE categories SET parent_id=NULL WHERE parent_id=?', [id]);   /* 1.57: its subcategories stay, as main categories, with their transactions */
        run('DELETE FROM categories WHERE id=?', [id]); clearCats(); save(); closeSheet(); render(); }); return; }
      const fd = formData(box), name = (fd.name || '').trim(); if (!name) return bad('Enter a name.');
      const icon = (fd.icon2 || '').trim() || (box.querySelector('[name=icon]:checked') || {}).value || null, color = (box.querySelector('[name=color]:checked') || {}).value || null;
      if (id) run('UPDATE categories SET name=?, icon=?, color=? WHERE id=?', [name, icon, color, id]);
      else run('INSERT INTO categories(name,parent_id,kind,sort,icon,color) VALUES(?,?,?,?,?,?)', [name, c.parent_id, c.kind, 999, icon, color]);
      clearCats(); save(); closeSheet(); render(); };
  });
}
/* ---- reports: where the money goes, what changed, what is coming ---- */
const RPERIODS = [['m', 'This month'], ['pm', 'Last month'], ['3m', '3 months'], ['12m', '12 months'], ['y', 'This year']];
function periodRange(k) {
  const t = today(), y = +t.slice(0, 4), m = +t.slice(5, 7), ym = (yy, mm) => { while (mm < 1) { mm += 12; yy--; } return `${yy}-${String(mm).padStart(2, '0')}`; };
  const end = mm => dstr(dnum(ym(y, mm + 1).replace(/$/, '-01')) - 1);
  if (k === 'pm') return [ym(y, m - 1) + '-01', end(m - 1), 1];
  if (k === '3m') return [ym(y, m - 2) + '-01', t, 3];
  if (k === '12m') return [ym(y, m - 11) + '-01', t, 12];
  if (k === 'y') return [`${y}-01-01`, t, m];
  return [ym(y, m) + '-01', t, 1];
}
function spendBy(a, b) {   /* household spending by top category (in home currency), and income */
  const H = home(), A = Object.fromEntries(q('SELECT * FROM accounts').map(x => [x.id, x])), C = cats();
  const out = {}, inc = {}, payees = {}, items = {}; let total = 0, totalIn = 0, count = 0, big = [];
  const keep = (k, it) => (items[k] = items[k] || []).push(it);   /* 1.62: what each figure is made of, to look into it */
  /* 1.51: your share of the account, at the month's exchange rate: the same as Income & expenses */
  const tv = t => { const ac = A[t.account_id] || {}, c = ac.currency || H, amt = t.amount * shareOf(ac); return c === H ? amt : (convOn(amt, c, H, t.date.slice(0, 7) + '-15') || conv(amt, c, H) || 0); };
  for (const t of q("SELECT * FROM transactions WHERE kind<>'transfer' AND date>=? AND date<=? AND (nobal IS NULL OR nobal=0)", [a, b])) {
    if (t.link && t.link.startsWith('property:')) continue;
    const top = C.top(t.category_id), v = tv(t);
    if (top && top.kind === 'save') continue;
    const name = top ? top.name : 'No category';
    if (t.kind === 'in') { inc[name] = (inc[name] || 0) + v; totalIn += v; keep('in:' + name, { t, v }); }
    else { out[name] = (out[name] || 0) + v; total += v; count++; if (t.payee) payees[t.payee] = (payees[t.payee] || 0) + v; big.push([v, t]); keep('out:' + name, { t, v }); }
  }
  /* 1.23: money in / money out: every deposit and withdrawal except transfers between your own accounts and balance corrections */
  const flowIn = {}, flowOut = {}, corr = (C.rows.find(c => !c.parent_id && c.name === 'Balance corrections') || {}).id, XC0 = transferCat();
  for (const t of q("SELECT * FROM transactions WHERE kind IN ('in','out') AND date>=? AND date<=? AND (nobal IS NULL OR nobal=0)", [a, b])) {
    if (t.link && t.link.startsWith('property:')) continue;   /* in the property's figures below */
    const top = C.top(t.category_id); if (!top || top.kind !== 'save' || (corr && top.id === corr) || (XC0 && top.id === XC0)) continue;   /* income and spending are added below; 2.6: half of a transfer (other side not linked) is not money in or out */
    const v = tv(t), nm = C.label(t.category_id);
    if (t.kind === 'in') { flowIn[nm] = (flowIn[nm] || 0) + v; keep('fin:' + nm, { t, v }); } else { flowOut[nm] = (flowOut[nm] || 0) + v; keep('fout:' + nm, { t, v }); }
  }
  /* 1.23: rent, other property income and property costs (your share), and estimated interest: the same figures as Overview */
  const m = ieModel(), y0 = a.slice(0, 7), y1 = b.slice(0, 7), mname = ym => new Date(ym + '-15T12:00:00').toLocaleDateString('en-CA', { month: 'long', year: 'numeric' });
  let curYm = ''; const addIn = (k, v) => { if (v > 0.005) { inc[k] = (inc[k] || 0) + v; totalIn += v; keep('in:' + k, { label: k + ' · ' + mname(curYm), note: 'from your properties (rent received, or the rent set on the property for months without one)', v, ym: curYm }); } };
  for (const [ym, x] of Object.entries(m)) { if (ym < y0 || ym > y1) continue; curYm = ym;
    addIn('Rent', x.rent); addIn('Other property income', x.other); addIn('Interest (estimated)', x.interest); addIn('Dividends & interest', x.div || 0);
    for (const [kk, v] of Object.entries(x.byKind)) { if (v <= 0.005) continue;
      const name = kk === 'cat:Loans written off' ? 'Loans written off' : kk.startsWith('cat:') ? null : pmeta(kk)[0] + ' (property)';
      if (name) { out[name] = (out[name] || 0) + v; total += v; count++; keep('out:' + name, { label: name + ' · ' + mname(ym), note: kk === 'cat:Loans written off' ? 'loans you wrote off' : 'set on your properties, or the payments linked to them', v, ym }); } } }
  const sum = o => Object.values(o).reduce((x, y) => x + y, 0), moneyIn = totalIn - (inc['Interest (estimated)'] || 0) + sum(flowIn), moneyOut = total + sum(flowOut);
  return { out, inc, total, totalIn, count, payees, big: big.sort((x, y) => y[0] - x[0]), flowIn, flowOut, moneyIn, moneyOut, items, a, b };
}
/* 1.62: look into any figure: the list adds up to exactly the figure shown (same calculation) */
function drillSheet(S, key, title) {
  const H = home(), C = cats(), pick = pre => Object.entries(S.items).filter(([k]) => pre.some(p => k.startsWith(p))).flatMap(([, v]) => v);
  let L = key === 'IN' ? pick(['in:']) : key === 'OUT' ? pick(['out:']) : key === 'MIN' ? pick(['in:', 'fin:']).filter(x => !/^Interest \(estimated\)/.test(x.label || '')) : key === 'MOUT' ? pick(['out:', 'fout:'])
    : key.startsWith('PAY:') ? pick(['out:']).filter(x => x.t && x.t.payee === key.slice(4)) : (S.items[key] || []).slice();
  L.sort((x, y) => ((y.t ? y.t.date : y.ym + '-99') > (x.t ? x.t.date : x.ym + '-99') ? 1 : -1));
  const tot = L.reduce((x, y) => x + y.v, 0), A = Object.fromEntries(q('SELECT id, name FROM accounts').map(x => [x.id, x.name]));
  openSheet(`<h2>${esc(title)}</h2><p class="sub" style="margin-top:-4px">${fmtDate(S.a)} – ${fmtDate(S.b)} · ${L.length} item${L.length === 1 ? '' : 's'} · <b>${whole(tot, H)}</b> in ${H}, your share</p>
    <div class="txlist drl">${L.slice(0, 600).map(x => x.t ? `<div class="txrow" data-dtx="${x.t.id}"><div class="txl"><div class="txt">${esc(x.t.payee || C.label(x.t.category_id) || '—')}</div><div class="sub">${fmtDate(x.t.date)} · ${esc(C.label(x.t.category_id) || 'No category')} · ${esc(A[x.t.account_id] || '')}</div></div><div class="txa">${whole(x.v, H)}</div></div>`
      : `<div class="txrow" data-go="property"><div class="txl"><div class="txt">${esc(x.label)}</div><div class="sub">${esc(x.note || '')}</div></div><div class="txa">${whole(x.v, H)}</div></div>`).join('') || '<p class="sub">Nothing in this period.</p>'}</div>
    ${L.length > 600 ? '<p class="sub">The first 600 are shown.</p>' : ''}
    <div class="btns"><button class="btn light" data-f="out">🖨 Print, PDF or copy</button><button class="btn light" data-f="cancel">Close</button></div>`, box => {
    box.onclick = e => { if (e.target.dataset.f === 'out') { const spec = drillSpec(S, L, title); closeSheet(); return outMenu(() => spec); } const r = e.target.closest('[data-dtx]'); if (r) { closeSheet(); return txForm(+r.dataset.dtx); } if (e.target.closest('[data-go]')) return closeSheet(); if (e.target.dataset.f === 'cancel') closeSheet(); };
  });
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-drill]'); if (!t || !APP_READY) return; e.preventDefault(); e.stopPropagation();
  drillSheet(spendBy(t.dataset.d1, t.dataset.d2), t.dataset.drill, t.dataset.dt || 'What it is made of');
}, true);
function reportsHtml() {
  const H = home(); state.rp = state.rp || 'm';
  const [a, b, months] = periodRange(state.rp), len = dnum(b) - dnum(a) + 1;
  const pa = dstr(dnum(a) - len), pb = dstr(dnum(a) - 1);
  const cur = spendBy(a, b), prev = spendBy(pa, pb);
  const D = (k, t) => ` data-drill="${esc(k)}" data-d1="${a}" data-d2="${b}" data-dt="${esc(t)}"`;
  const segs = RPERIODS.map(([k, l]) => `<button class="seg${state.rp === k ? ' on' : ''}" data-rp="${k}">${l}</button>`).join('');
  /* smart notes */
  const notes = [];
  const sorted = Object.entries(cur.out).sort((x, y) => y[1] - x[1]);
  if (sorted.length) notes.push(`Most of your spending went to <b>${esc(sorted[0][0])}</b>: ${whole(sorted[0][1], H)} (${Math.round(sorted[0][1] / (cur.total || 1) * 100)}%).`);
  if (prev.total > 0 && cur.total > 0) { const ch = cur.total / prev.total - 1; notes.push(`You spent <b class="${ch > 0 ? 'down' : 'up'}">${Math.abs(Math.round(ch * 100))}% ${ch > 0 ? 'more' : 'less'}</b> than in the period before (${whole(prev.total, H)}).`); }
  let bigChange = null;
  for (const [k, v] of Object.entries(cur.out)) { const pv = prev.out[k] || 0, d = v - pv; if (Math.abs(d) > 20 && (!bigChange || Math.abs(d) > Math.abs(bigChange[1]))) bigChange = [k, d, pv]; }
  if (bigChange && prev.total > 0) notes.push(`Biggest change: <b>${esc(bigChange[0])}</b> ${bigChange[1] > 0 ? 'up' : 'down'} ${whole(Math.abs(bigChange[1]), H)}.`);
  if (cur.totalIn > 0) notes.push(`You kept <b class="${signCls(cur.totalIn - cur.total)}">${Math.round((cur.totalIn - cur.total) / cur.totalIn * 100)}%</b> of your income (household only).`);
  if (cur.count) notes.push(`On average ${whole(cur.total / len, H)} a day, ${whole(cur.total / months, H)} a month.`);
  const unsorted = q("SELECT COUNT(*) n FROM transactions WHERE category_id IS NULL AND kind<>'transfer' AND date>=? AND date<=?", [a, b])[0].n;
  if (unsorted) notes.push(`<b>${unsorted}</b> transaction${unsorted > 1 ? 's have' : ' has'} no category yet: tap one under Transactions to choose; the others from the same payee follow, and future imports remember it.`);
  if (cur.big.length) { const [v, t] = cur.big[0]; notes.push(`Largest expense: ${whole(v, H)}${t.payee ? ' to ' + esc(t.payee) : ''} on ${fmtDate(t.date)}.`); }
  const due = reminders(30).filter(r => r.kind === 'out');
  if (due.length) { let s = 0; for (const r of due) s += r.amount; notes.push(`Coming in the next 30 days: <b>${due.length}</b> bill${due.length > 1 ? 's' : ''}, about ${whole(s, H)}.`); }
  for (const l of q('SELECT * FROM loans WHERE closed=0 AND due_date<?', [today()])) { const s = loanStats(l); if (s.owed > 0.005) notes.push(`<span class="down">${esc(l.person)} is late repaying ${money(s.owed, l.currency || H)} (due ${fmtDate(l.due_date)}).</span>`); }
  for (const c of q("SELECT * FROM accounts WHERE type='credit' AND credit_limit>0")) { const bl = acctBalance(c.id); if (bl && -bl.balance / c.credit_limit > 0.7) notes.push(`<span class="down">${esc(c.name)} is at ${Math.round(-bl.balance / c.credit_limit * 100)}% of its limit.</span>`); }
  const max = sorted.length ? sorted[0][1] : 1;
  let h = `<h2 class="sect" data-ftot="${esc(sgnW(cur.totalIn - cur.total, H))} left">Reports</h2><div class="btns" style="margin:0 0 8px"><button class="btn light" data-act="rep-out" data-d1="${a}" data-d2="${b}">🖨 Print, PDF or copy</button><button class="btn light" data-act="asset-report">📊 Properties and assets: money report</button></div><div class="card"><div class="segs">${segs}</div>
    <div class="ie3"><div class="stat tap"${D('IN', 'Income')}><div class="k">Income</div><div class="v up">${whole(cur.totalIn, H)}</div></div><div class="stat tap"${D('OUT', 'Spending')}><div class="k">Spending</div><div class="v down">${whole(cur.total, H)}</div></div><div class="stat"><div class="k">Left over <small class="sub">(property rent and costs included)</small></div><div class="v ${signCls(cur.totalIn - cur.total)}">${whole(cur.totalIn - cur.total, H)}</div></div></div>
    <div class="flowbox"><div class="flowh">Money in and out <small class="sub">every deposit and payment, except moves between your own accounts</small></div>
      <div class="ie3"><div class="stat tap"${D('MIN', 'Money in')}><div class="k">Money in</div><div class="v up">${whole(cur.moneyIn, H)}</div></div><div class="stat tap"${D('MOUT', 'Money out')}><div class="k">Money out</div><div class="v down">${whole(cur.moneyOut, H)}</div></div><div class="stat"><div class="k">Net</div><div class="v ${signCls(cur.moneyIn - cur.moneyOut)}">${whole(cur.moneyIn - cur.moneyOut, H)}</div></div></div>
      ${Object.keys(cur.flowIn).length || Object.keys(cur.flowOut).length ? `<div class="alloc">${Object.entries(cur.flowIn).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<div class="arow ie tap"${D('fin:' + k, 'In: ' + k)}><span class="al">In: ${esc(k)}</span><span class="av up">${whole(v, H)}</span><span class="ap"></span></div>`).join('')}${Object.entries(cur.flowOut).sort((x, y) => y[1] - x[1]).map(([k, v]) => `<div class="arow ie tap"${D('fout:' + k, 'Out: ' + k)}><span class="al">Out: ${esc(k)}</span><span class="av down">${whole(v, H)}</span><span class="ap"></span></div>`).join('')}</div><p class="sub" style="margin:6px 0 0">These lines are money in and out, but not income or spending: savings, loans repaid or lent, and moves to accounts not in the app.</p>` : ''}</div>
    ${notes.length ? `<ul class="notes">${notes.map(n => `<li>${n}</li>`).join('')}</ul>` : '<p class="sub">Add transactions to see your reports.</p>'}</div>`;
  h += breakdownHtml(a, b);
  if (sorted.length) h += `<h2 class="sect" data-ftot="${esc(whole(cur.total, H))}">Where the money goes</h2><div class="card"><div class="catbars">${sorted.map(([k, v]) => { const pv = prev.out[k] || 0, ch = pv ? v / pv - 1 : null;
    const cid = (cats().rows.find(c => !c.parent_id && c.name === k) || {}).id;
    return `<div class="cb tap"${D('out:' + k, k)}${cid ? ` style="--c1:${catColor(cid)}"` : ''}><div class="cbt"><span>${cid ? catIco(cid) : ''}${esc(k)}</span><span><b>${whole(v, H)}</b> <small class="sub">${Math.round(v / (cur.total || 1) * 100)}%${ch != null ? ` · <span class="${ch > 0 ? 'down' : 'up'}">${ch > 0 ? '+' : ''}${Math.round(ch * 100)}%</span>` : ''}</small></span></div><div class="cbb"><i style="width:${(v / max * 100).toFixed(1)}%"></i></div></div>`; }).join('')}</div>
    <p class="sub" style="margin:8px 0 0">The % after each one compares with the period before.</p></div>`;
  const inc = Object.entries(cur.inc).sort((x, y) => y[1] - x[1]);
  if (inc.length) h += `<h2 class="sect" data-ftot="${esc(whole(inc.reduce((t, x) => t + x[1], 0), H))}">Where the money comes from</h2><div class="card"><div class="alloc">${inc.map(([k, v]) => `<div class="arow ie tap"${D('in:' + k, k)}><span class="al">${esc(k)}</span><span class="av">${whole(v, H)}</span><span class="ap">${Math.round(v / (cur.totalIn || 1) * 100)}%</span></div>`).join('')}</div></div>`;
  const pay = Object.entries(cur.payees).sort((x, y) => y[1] - x[1]).slice(0, 6);
  if (pay.length) h += `<h2 class="sect">Paid to most</h2><div class="card"><div class="alloc">${pay.map(([k, v]) => `<div class="arow ie tap"${D('PAY:' + k, k)}><span class="al">${esc(k)}</span><span class="av">${whole(v, H)}</span><span class="ap"></span></div>`).join('')}</div></div>`;
  h += `<button class="btn wide light" data-act="print-menu">Print or save as PDF: one-page summary or full report</button>`;
  h += `<p class="sub" style="padding:0 6px">Your transactions, plus your properties' rent, income and costs (your share) and estimated interest: the same figures as Overview. Savings and transfers between your accounts are left out.</p>`;
  return h;
}
/* ---- CSV for spreadsheets ---- */
function csvCell(v) { if (v == null) return ''; const s = String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function toCsv(rows) { return '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n'; }
async function exportCsv(which) {
  const H = home(); let rows, name;
  if (which === 'tx') {
    const A = Object.fromEntries(q('SELECT * FROM accounts').map(a => [a.id, a]));
    rows = [['Date', 'Type', 'Amount', 'Currency', 'Account', 'To account', 'Category', 'Payee', 'Note', 'Linked to']].concat(
      q('SELECT * FROM transactions ORDER BY date, id').map(t => [t.date, KIND_NAME[t.kind], t.amount, (A[t.account_id] || {}).currency || H, (A[t.account_id] || {}).name, t.to_account_id ? (A[t.to_account_id] || {}).name : '', t.kind === 'transfer' ? '' : cats().label(t.category_id), t.payee, t.note, t.link ? linkLabel(t.link) : '']));
    name = 'kjt-finance-transactions-' + today() + '.csv';
  } else if (which === 'assets') {
    rows = [['Kind', 'Name', 'Detail', 'Currency', 'Paid', 'Value now', 'Your share %', 'Your value in ' + H]];
    for (const h of q('SELECT * FROM metal_holdings')) { const s = holdingStats(h); rows.push(['Precious metal', h.description || METAL[h.metal].name, `${METAL[h.metal].name}, ${FORMS[h.form] || 'Coin'}, ${s.oz.toFixed(4)} oz pure, bought ${h.purchase_date || ''}`, h.currency, s.cost != null ? s.cost.toFixed(2) : '', s.value != null ? s.value.toFixed(2) : '', 100, s.valueHome != null ? s.valueHome.toFixed(2) : '']); }
    for (const p of q('SELECT * FROM properties')) { const s = propertyStats(p); rows.push(['Property', p.name, (PROP_TYPES[p.type] || PROP_TYPES.house)[0] + (p.address ? ', ' + p.address : ''), p.currency, s.invested.toFixed(2), s.value.toFixed(2), (s.share * 100).toFixed(2), (conv(s.value * s.share, p.currency, H) || 0).toFixed(2)]); }
    for (const a of q('SELECT * FROM accounts')) { const b = acctBalance(a.id), k = shareOf(a); rows.push([a.type === 'credit' ? 'Credit card' : 'Account', a.name, (ACCT_TYPES[a.type] || '') + (a.institution ? ', ' + a.institution : ''), a.currency, '', b ? b.balance.toFixed(2) : '', (k * 100).toFixed(2), b ? (conv(b.balance * k, a.currency, H) || 0).toFixed(2) : '']); }
    for (const o of q('SELECT * FROM other_assets')) { const v = assetValue(o.id), k = shareOf(o); rows.push(['Other asset', o.name, (ASSET_TYPES[o.type] || ASSET_TYPES.other)[0], o.currency, o.purchase_price, v ? v.value : '', (k * 100).toFixed(2), v ? (conv(v.value * k, o.currency, H) || 0).toFixed(2) : '']); }
    for (const l of q('SELECT * FROM loans')) { const s = loanStats(l); rows.push(['Loan you made', l.person, 'lent ' + l.date + (l.due_date ? ', due ' + l.due_date : '') + (l.closed ? ', repaid' : ''), l.currency, l.amount, s.owed.toFixed(2), 100, (conv(s.owed, l.currency || H, H) || 0).toFixed(2)]); }
    name = 'kjt-finance-assets-' + today() + '.csv';
  } else {
    rows = [['Property', 'Month', 'Rent', 'Other income', 'Costs', 'Net', 'Months empty', 'Your share %', 'Currency']];
    for (const p of q('SELECT * FROM properties')) { const s = propertyStats(p);
      for (const yr of s.rows) for (const f of yr.months) if (f.owned && !f.future) rows.push([p.name, `${f.y}-${String(f.m + 1).padStart(2, '0')}`, f.rent.toFixed(2), f.income.toFixed(2), f.costs.toFixed(2), f.net.toFixed(2), f.empty.toFixed(2), (s.share * 100).toFixed(2), p.currency]); }
    name = 'kjt-finance-property-cashflow-' + today() + '.csv';
  }
  const bytes = new TextEncoder().encode(toCsv(rows));
  const r = await native('exportDb', { b64: bytesToB64(bytes), name });
  if (r.ok) toast('Saved' + (r.where ? ' to ' + r.where : '')); else if (r.error) toast('Not saved: ' + r.error);
}

/* ---------------- printable report (print it, or save it as a PDF) ----------------
   A clean black-on-white summary of everything, made for paper. It is separate from the database export:
   it is for reading, filing or giving to an accountant, not for moving your data. */
/* 1.35: where you stand: value, what was paid, profit or loss, per kind of asset (printed report and one-page summary) */
function standTable(t, H, out) {
  const m = v => v == null ? '—' : whole(v, H), td = (v, cls) => `<td class="n${cls ? ' ' + cls : ''}">${v}</td>`, sgn = v => v == null ? '' : v >= 0 ? 'up' : 'down';
  { const pr = []; let pv = 0, pp = 0; let mv = 0, mc = 0, mvAll = 0;
    for (const x of q('SELECT * FROM metal_holdings')) { const s2 = holdingStats(x); if (s2.valueHome == null) continue; mvAll += s2.valueHome; if (s2.costHome != null) { mv += s2.valueHome; mc += s2.costHome; } }
    let lv = 0, ll = 0; for (const l of q('SELECT * FROM loans WHERE closed=0 OR closed IS NULL')) { const s2 = loanStats(l), c = l.currency || H; lv += conv(s2.owed, c, H) || 0; ll += conv(l.amount, c, H) || 0; }
    let pnet = 0; for (const p of q('SELECT * FROM properties')) { const s2 = propertyStats(p); pnet += conv((s2.sumNet || 0) * s2.share, p.currency || H, H) || 0; }
    const row = (l, v, paid, note, noCh) => { const ch = !noCh && paid != null && v != null ? v - paid : null; if (ch != null) { pv += v; pp += paid; } pr.push(`<tr><td>${l}${note ? `<div class="psub">${note}</div>` : ''}</td>${td(v < 0 ? '−' + m(-v) : m(v), v < 0 ? 'down' : '')}${td(paid != null ? m(paid) : '')}${td(ch != null ? (ch >= 0 ? '+' : '−') + m(Math.abs(ch)) : '', sgn(ch))}${td(ch != null && paid ? pct(ch / paid) : '', sgn(ch))}</tr>`); };
    row('Bank accounts & cash', t.cash + (t.debt || 0));
    if (t.inv) row('Investments', t.inv, t.invCost, 'value and book cost of what you hold now; dividends and sales are in Investments');
    if (t.debt > 0.005) row('Owed (cards, overdrafts, credit lines)', -t.debt);
    if (t.re) row('Real estate', t.re, t.reInvested, `value change only; rent less costs since bought: ${pnet >= 0 ? '+' : '−'}${m(Math.abs(pnet))}`);
    if (mvAll) row('Precious metals', mvAll, mc || null, mvAll - mv > 0.5 ? `change counted on holdings with a price paid (${m(mv)} of ${m(mvAll)})` : '');
    if (t.loans) row('Loans you made, still owed', lv, ll, 'still owed, and what you lent, on open loans', true);
    if (t.other) row('Other assets', t.other, t.otherCost || null);
    if (out) { out.pv = pv; out.pp = pp; }
    return `<h2>Where you stand</h2><table><thead><tr><th></th><th class="n">Value today</th><th class="n">Paid</th><th class="n">Profit / loss</th><th class="n">%</th></tr></thead><tbody>${pr.join('')}
      <tr class="tot"><td>Net worth</td>${td(m(t.total))}<td class="n">${pp ? m(pp) : ''}</td>${td(pp ? (pv - pp >= 0 ? '+' : '−') + m(Math.abs(pv - pp)) : '', sgn(pv - pp))}${td(pp ? pct((pv - pp) / pp) : '', sgn(pv - pp))}</tr></tbody></table>${pp ? '<p class="pnote">Total profit / loss is on what has a price paid: investments, real estate, metals with a price paid, other assets.</p>' : ''}`; }
}
/* 1.37: a one-page summary: where you stand, the largest holdings, how it has done, and what the coming year looks like */
function printSummary() {
  const H = home(), t = totals(), now = today(), m = v => v == null ? '—' : whole(v, H), sg = v => (v >= 0 ? '+' : '−') + m(Math.abs(v)), cls = v => v >= 0 ? 'up' : 'down';
  let h = `<div class="p1"><header class="ph"><div><h1>Summary</h1><div class="pmeta">${new Date(now + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })} · amounts in ${H}, your share</div></div><div class="plogo">KJT Finance<div class="pmeta">Net worth <b>${m(t.total)}</b></div></div></header>`;
  h += standTable(t, H);
  /* largest holdings */
  const items = [];
  for (const a of q('SELECT * FROM accounts')) { if (!acctOpen(a) || a.no_total) continue; const b = acctBalance(a.id); if (!b) continue; const v = conv(b.balance * shareOf(a), a.currency || H, H); if (v != null && Math.abs(v) >= 0.5) items.push([a.name, a.type === 'credit' ? 'Credit card' : 'Account', v]); }
  for (const p of q('SELECT * FROM properties')) { const st = propertyStats(p), v = conv(st.value * st.share, p.currency || H, H); if (v != null) items.push([p.name, p.main_home ? 'Main home' : 'Property', v]); }
  for (const iv of q('SELECT * FROM investments')) { const s3 = invStats(iv); if (s3.qty > 0 && s3.valueH != null) items.push([iv.name, (iv.symbol ? iv.symbol + ' · ' : '') + invAcctName(iv.account), s3.valueH]); }
  const byMetal = {}; for (const x of q('SELECT * FROM metal_holdings')) { const s2 = holdingStats(x); if (s2.valueHome != null) byMetal[x.metal] = (byMetal[x.metal] || 0) + s2.valueHome; }
  for (const [k, v] of Object.entries(byMetal)) items.push([(METALS.find(z => z.sym === k) || {}).name || k, 'Metal', v]);
  for (const o of q('SELECT * FROM other_assets')) { const av = assetValue(o.id); if (!av) continue; const v = conv(av.value * shareOf(o), o.currency || H, H); if (v != null) items.push([o.name, 'Other asset', v]); }
  for (const l of q('SELECT * FROM loans WHERE closed=0 OR closed IS NULL')) { const v = conv(loanStats(l).owed, l.currency || H, H); if (v > 0.5) items.push(['Loan to ' + l.person, 'Loan', v]); }
  items.sort((a, b) => Math.abs(b[2]) - Math.abs(a[2]));
  const top = items.slice(0, 8);
  h += `<div class="pcols"><div><h2>Largest holdings</h2><table><tbody>${top.map(([n, k, v]) => `<tr><td>${esc(n)}<div class="psub">${k}</div></td><td class="n${v < 0 ? ' down' : ''}">${v < 0 ? '−' + m(-v) : m(v)}</td><td class="n psub">${t.total ? (v / t.total * 100).toFixed(1) + '%' : ''}</td></tr>`).join('')}</tbody></table>${items.length > 8 ? `<p class="pnote">and ${items.length - 8} more</p>` : ''}</div>`;
  /* how it has done: cash flow */
  const rowsCF = [[1, 'This month'], [3, '3 months'], [12, '12 months']].map(([n, l]) => { const [a, b] = cfPeriod(n), r = spendBy(a, b), net = r.totalIn - r.total;
    return `<tr><td>${l}</td><td class="n up">${m(r.totalIn)}</td><td class="n down">${m(r.total)}</td><td class="n ${cls(net)}">${sg(net)}</td><td class="n">${r.totalIn > 0 ? pct(net / r.totalIn) : ''}</td></tr>`; }).join('');
  h += `<div><h2>Money in and out</h2><table><thead><tr><th></th><th class="n">In</th><th class="n">Out</th><th class="n">Left</th><th class="n">Saved</th></tr></thead><tbody>${rowsCF}</tbody></table>
    <p class="pnote">Income and spending as in Reports: your accounts plus your share of rent and property costs. Transfers between your accounts are not counted.</p></div></div>`;
  /* the coming year */
  const ps = q('SELECT * FROM properties'); let pr = 0, pc = 0, pvNow = 0, pvThen = 0;
  for (const p of ps) { const st = propertyStats(p), n = propNext12(p, st, 12), k = st.share, c = p.currency || H;
    pr += conv((n.rent + n.income) * k, c, H) || 0; pc += conv(n.costs * k, c, H) || 0; pvNow += conv(st.value * k, c, H) || 0; pvThen += conv(n.value * k, c, H) || 0; }
  const rm = recurringMonthly(), due = reminders(30);
  h += `<h2>The next 12 months <small>an estimate from what you entered</small></h2><table><tbody>
    ${ps.length ? `<tr><td>Properties: rent and income</td><td class="n up">${m(pr)}</td></tr><tr><td>Properties: costs</td><td class="n down">${m(pc)}</td></tr><tr class="tot"><td>Properties: net</td><td class="n ${cls(pr - pc)}">${sg(pr - pc)}</td></tr>
    <tr><td>Property value in a year<div class="psub">by the yearly % you set, or the rate from the price paid to your latest value</div></td><td class="n">${m(pvThen)} <span class="psub ${cls(pvThen - pvNow)}">${sg(pvThen - pvNow)}</span></td></tr>` : ''}
    ${rm.inM || rm.outM ? `<tr><td>Recurring income, 12 months<div class="psub">salary and other income set up in Recurring</div></td><td class="n up">${m(rm.inM * 12)}</td></tr><tr><td>Recurring payments, 12 months<div class="psub">bills and subscriptions set up in Recurring</div></td><td class="n down">${m(rm.outM * 12)}</td></tr>` : ''}
    ${due.length ? `<tr><td>Coming in the next 30 days<div class="psub">${due.length} scheduled payment${due.length > 1 ? 's' : ''} and income</div></td><td class="n"></td></tr>` : ''}
  </tbody></table><p class="pnote">Rent and costs as entered, with no increases; a rent with no end date is taken to go on. Recurring items are listed apart: a rent you also set up in Recurring would be counted twice if you added them.</p>`;
  if (t.missing) h += '<p class="pnote">Some items have no price or exchange rate yet and are left out.</p>';
  h += `<footer class="pf">Made with KJT Finance ${APP_VERSION} · printed from your own device; nothing was sent anywhere.</footer></div>`;
  document.getElementById('print').innerHTML = h;
  native('print', { title: 'KJT Finance summary ' + now }).then(r => { if (r && r.error === 'unknown command') window.print(); else if (r && r.error) toast('Could not print: ' + r.error); });
}
/* ================= 1.63: print, save as PDF, spreadsheet or copy any list or report =================
   spec: { title, sub, name (file name without extension), tables: [{ h, cols: [...], rows: [[...]], num: [column indexes with amounts], tot: [...] }], note } */
function outPrint(spec) {
  const now = today(), esc2 = v => esc(v == null ? '' : String(v));
  let h = `<div class="ph"><div><h1>${esc2(spec.title)}</h1><div class="pmeta">${esc2(spec.sub || '')}</div></div><div class="plogo">KJT Finance</div></div>`;
  for (const t of spec.tables) {
    if (t.h) h += `<h2>${esc2(t.h)}${t.small ? ` <small>${esc2(t.small)}</small>` : ''}</h2>`;
    h += `<table><thead><tr>${t.cols.map((c, i) => `<th${(t.num || []).includes(i) ? ' class="n"' : ''}>${esc2(c)}</th>`).join('')}</tr></thead><tbody>${t.rows.map(r => `<tr${r.grp ? ' class="grp"' : ''}>${r.map((v, i) => `<td${(t.num || []).includes(i) ? ' class="n"' : ''}>${esc2(v)}</td>`).join('')}</tr>`).join('')}
      ${t.tot ? `<tr class="tot">${t.tot.map((v, i) => `<td${(t.num || []).includes(i) ? ' class="n"' : ''}>${esc2(v)}</td>`).join('')}</tr>` : ''}</tbody></table>`;
  }
  if (spec.note) h += `<p class="pnote">${esc2(spec.note)}</p>`;
  h += `<footer class="pf">Made with KJT Finance ${APP_VERSION} on ${fmtDate(now)} · printed from your own device; nothing was sent anywhere.</footer>`;
  printHtml(spec.title, h);
}
function printHtml(title, inner) {
  document.getElementById('print').innerHTML = inner;
  native('print', { title: 'KJT Finance - ' + title }).then(r => { if (r && r.error === 'unknown command') window.print(); else if (r && r.error) toast('Could not print: ' + r.error); });
}
const outText = (spec, sep) => spec.tables.map(t => [t.h ? [t.h] : null, t.cols, ...t.rows, t.tot || null].filter(Boolean).map(r => r.map(v => sep === '\t' ? String(v == null ? '' : v).replace(/[\t\n]/g, ' ') : v))).flat();
async function outCopy(spec) {
  const txt = [spec.title, spec.sub || ''].concat(outText(spec, '\t').map(r => r.join('\t'))).join('\n');
  let ok = false; try { await navigator.clipboard.writeText(txt); ok = true; } catch (e) {}
  if (!ok) { try { const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.append(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (e) {} }
  if (ok) return toast('Copied: paste it into an email, a document or a spreadsheet');
  openSheet(`<h2>Copy</h2><p class="sub">Select all of it and copy:</p><textarea style="width:100%;height:50vh;font:12px monospace" readonly>${esc(txt)}</textarea><div class="btns"><button class="btn light" data-f="cancel">Close</button></div>`, box => { const ta = box.querySelector('textarea'); ta.focus(); ta.select(); box.onclick = e => { if (e.target.dataset.f === 'cancel') closeSheet(); }; });
}
async function outCsv(spec) {
  const rows = outText(spec, ',').reduce((acc, r, i, all) => acc.concat([r]), []);
  const bytes = new TextEncoder().encode('﻿' + toCsv([[spec.title], [spec.sub || '']].concat(rows)));
  const r = await native('exportDb', { b64: bytesToB64(bytes), name: (spec.name || 'kjt-finance') + '-' + today() + '.csv' });
  if (r.ok) toast('Saved' + (r.where ? ' to ' + r.where : '')); else if (r.error) toast('Not saved: ' + r.error);
}
function outMenu(make) {   /* make(): builds the spec when asked, so it is always what is on the screen now */
  const spec = make(); const n = spec.tables.reduce((x, t) => x + t.rows.length, 0);
  openSheet(`<h2>🖨 Print, save or copy</h2><p class="sub" style="margin-top:-4px"><b>${esc(spec.title)}</b>${spec.sub ? ' · ' + esc(spec.sub) : ''} · ${n} line${n === 1 ? '' : 's'}</p>
    <div class="btns" style="flex-direction:column">
      <button class="btn" data-f="print">🖨 Print, or save as PDF</button>
      <button class="btn light" data-f="csv">📊 Save for a spreadsheet (CSV: LibreOffice, Excel)</button>
      <button class="btn light" data-f="copy">📋 Copy (paste into an email, a document or a spreadsheet)</button>
      <button class="btn light" data-f="cancel">Cancel</button></div>
    <p class="hint">To save a PDF, choose “Save as PDF” (or “Print to file”) as the printer.</p>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; closeSheet(); if (f === 'print') outPrint(spec); if (f === 'csv') outCsv(spec); if (f === 'copy') outCopy(spec); };
  });
}
/* the Reports page for a period, as tables */
function reportSpec(a, b) {
  const S = spendBy(a, b), H = home(), m = v => (Math.round(v * 100) / 100).toFixed(2), pc = (v, t) => t ? Math.round(v / t * 100) + '%' : '';
  const srt = o => Object.entries(o).sort((x, y) => y[1] - x[1]);
  const T = [{ h: 'Summary', small: 'in ' + H + ', your share', cols: ['', 'Amount'], num: [1], rows: [['Income', m(S.totalIn)], ['Spending', m(S.total)], ['Left over', m(S.totalIn - S.total)], ['Money in (all of it)', m(S.moneyIn)], ['Money out (all of it)', m(S.moneyOut)]] }];
  const out = srt(S.out); if (out.length) T.push({ h: 'Where the money goes', cols: ['Category', 'Amount', 'Share'], num: [1, 2], rows: out.map(([k, v]) => [k, m(v), pc(v, S.total)]), tot: ['Spending', m(S.total), '100%'] });
  const inc = srt(S.inc); if (inc.length) T.push({ h: 'Where the money comes from', cols: ['Category', 'Amount', 'Share'], num: [1, 2], rows: inc.map(([k, v]) => [k, m(v), pc(v, S.totalIn)]), tot: ['Income', m(S.totalIn), '100%'] });
  const fi = srt(S.flowIn), fo = srt(S.flowOut);
  if (fi.length || fo.length) T.push({ h: 'Other money in and out', small: 'not income or spending: loans, assets bought or sold, savings', cols: ['', 'Amount'], num: [1], rows: fi.map(([k, v]) => ['In: ' + k, m(v)]).concat(fo.map(([k, v]) => ['Out: ' + k, m(v)])) });
  const pay = srt(S.payees).slice(0, 25); if (pay.length) T.push({ h: 'Paid to most', cols: ['Paid to', 'Amount'], num: [1], rows: pay.map(([k, v]) => [k, m(v)]) });
  return { title: 'Report', sub: `${fmtDate(a)} – ${fmtDate(b)} · amounts in ${H}, your share`, name: 'kjt-finance-report', tables: T,
    note: 'Income and spending include the rent and costs set on your properties for months without linked transactions, as on the Reports page.' };
}
/* a "what it is made of" list, as a table */
function drillSpec(S, L, title) {
  const C = cats(), A = Object.fromEntries(q('SELECT id, name FROM accounts').map(x => [x.id, x.name])), tot = L.reduce((x, y) => x + y.v, 0);
  return { title, sub: `${fmtDate(S.a)} – ${fmtDate(S.b)} · in ${home()}, your share`, name: 'kjt-finance-detail',
    tables: [{ cols: ['Date', 'Payee', 'Category', 'Account', 'Amount'], num: [4], rows: L.map(x => x.t ? [x.t.date, x.t.payee || '', C.label(x.t.category_id) || 'No category', A[x.t.account_id] || '', x.v.toFixed(2)] : [x.ym || '', x.label, x.note || '', '', x.v.toFixed(2)]), tot: ['', '', '', 'Total', tot.toFixed(2)] }] };
}
/* the transactions list exactly as filtered and sorted on the screen (all of it, not only what is scrolled into view) */
let TXOUT = null;
function txOutSpec() {
  const o = TXOUT; if (!o) return { title: 'Transactions', tables: [] }; const C = cats(), H = o.H;
  const rows = o.txs.map(t => { const a = o.A[t.account_id] || {}, cur = a.currency || H, sg = t.kind === 'in' ? 1 : t.kind === 'out' ? -1 : -1;
    return [t.date, a.name || '', t.kind === 'transfer' ? '→ ' + ((o.A[t.to_account_id] || {}).name || '') : t.payee || '', t.kind === 'transfer' ? 'Transfer' : C.label(t.category_id) || 'No category', t.note || '', (sg * t.amount).toFixed(2), cur, t.nobal ? (isExpRent(t) ? 'expected' : 'detail only') : ''];
  });
  if (o.head && o.gtot) {   /* 1.64: the headings (day, category or payee) with their totals, as on the screen */
    const out2 = []; let cur = null;
    o.txs.forEach((t, i) => { const k = o.head(t); if (k != null && k !== cur) { cur = k; const g = o.gtot[k] || { v: 0, n: 0 };
      const r = [o.byDate ? fmtDate(k) : k, '', g.n + ' transaction' + (g.n > 1 ? 's' : ''), '', g.e ? 'expected ' + (g.e > 0 ? '+' : '−') + Math.abs(g.e).toFixed(2) : '', (Math.round(g.v * 100) / 100).toFixed(2), o.oac || H, 'total']; r.grp = 1; out2.push(r); }
      out2.push(rows[i]); });
    rows.length = 0; rows.push(...out2);
  }
  return { title: 'Transactions' + (o.what ? ': ' + o.what : ''), sub: o.period + ` · ${o.txs.length} transactions · in ${money(o.inn, H)}, out ${money(o.out, H)}, net ${money(o.inn - o.out, H)} (${H})`, name: 'kjt-finance-transactions',
    tables: [{ cols: ['Date', 'Account', 'Payee', 'Category', 'Note', 'Amount', 'Currency', ''], rows, num: [5] }] };
}
function printMenu() {
  openSheet(`<h2>Print or save as PDF</h2>
    <div class="btns" style="flex-direction:column"><button class="btn" data-f="one">One-page summary</button><button class="btn light" data-f="full">Full report (every account, property and holding)</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; closeSheet(); if (f === 'one') printSummary(); if (f === 'full') printReport(); }; });
}
function printReport() {
  const H = home(), t = totals(), now = today(), M = mcur();
  const m = v => v == null ? '—' : whole(v, H), td = (v, cls) => `<td class="n${cls ? ' ' + cls : ''}">${v}</td>`;
  const sgn = v => v == null ? '' : v >= 0 ? 'up' : 'down';
  let h = `<header class="ph"><div><h1>Financial report</h1><div class="pmeta">${new Date(now + 'T12:00:00').toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })} · amounts in ${H}, your share</div></div>
    <div class="plogo">KJT Finance</div></header>`;
  h += standTable(t, H);

  if (t.missing) h += '<p class="pnote">Some items have no price or exchange rate yet and are left out.</p>';
  /* accounts */
  const as = q('SELECT * FROM accounts ORDER BY type, abc(name)');
  if (as.length) {
    h += `<h2>Bank accounts, cash & credit cards</h2><table><thead><tr><th>Account</th><th>As of</th><th class="n">Share</th><th class="n">Balance</th></tr></thead><tbody>` +
      as.map(a => { const b = acctBalance(a.id), v = b ? conv(b.balance * shareOf(a), a.currency || H, H) : null, cr = a.type === 'credit';
        return `<tr><td>${esc(a.name)}<div class="psub">${a.no_total ? '⊘ not in totals · ' : ''}${ACCT_TYPES[a.type] || ''}${a.institution ? ' · ' + esc(a.institution) : ''}${cr && a.credit_limit ? ' · limit ' + money(a.credit_limit, a.currency || H, { dec: 0 }) : ''}${(a.currency || H) !== H && b ? ' · ' + money(b.balance, a.currency) : ''}</div></td>
          <td>${b ? fmtDate(b.date) : ''}</td>${td(shareLbl(a))}${td(m(v), v < 0 ? 'down' : '')}</tr>`; }).join('') + `</tbody></table>`;
  }
  /* property */
  const ps = q('SELECT * FROM properties ORDER BY abc(name)');
  if (ps.length) {
    h += `<h2>Real estate</h2><table><thead><tr><th>Property</th><th class="n">Share</th><th class="n">Invested</th><th class="n">Value</th><th class="n">Net cashflow, last 12 months</th><th class="n">Next 12 months, est.</th></tr></thead><tbody>` +
      ps.map(p => { const s = propertyStats(p), k = s.share, c = p.currency || H, cv = v => conv(v * k, c, H);
        let l12 = 0; const fl = []; for (const yr of s.rows) for (const f of yr.months) if (!f.future && f.owned) fl.push(f); for (const f of fl.slice(-12)) l12 += f.net;
        const n12 = propNext12(p, s), rn = rentNow(p, s.periods);
        return `<tr><td>${esc(p.name)}<div class="psub">${p.main_home ? 'Main home' : rn.on ? 'Rented' : 'Not rented'} · ${(PROP_TYPES[p.type] || PROP_TYPES.house)[0]}${p.address ? ' · ' + esc(p.address) : ''}${p.co_owners ? ' · with ' + esc(p.co_owners) : ''}</div></td>
          ${td(shareLbl(p))}${td(m(cv(s.invested)))}${td(m(cv(s.value)))}${td(m(cv(l12)), sgn(l12))}${td(m(cv(n12.net)) + `<div class="psub">rent ${m(cv(n12.rent + n12.income))} · costs ${m(cv(n12.costs))}</div>`, sgn(n12.net))}</tr>`; }).join('') + `</tbody></table>`;
  }
  /* metals */
  const hs = q('SELECT * FROM metal_holdings ORDER BY metal, description');
  if (hs.length) {
    let tv = 0, tc = 0, tvp = 0;
    h += `<h2>Precious metals <small>${M} per troy ounce: ${METALS.map(x => { const p = spotIn(x.sym, M); return p == null ? '' : x.name + ' ' + money(p, M); }).filter(Boolean).join(' · ')}</small></h2>
      <table><thead><tr><th>Holding</th><th>Bought</th><th class="n">Pure oz</th><th class="n">Paid</th><th class="n">Value</th><th class="n">Gain</th></tr></thead><tbody>` +
      hs.map(x => { const s = holdingStats(x); if (s.valueHome != null) tv += s.valueHome; if (s.costHome != null) { tc += s.costHome; if (s.valueHome != null) tvp += s.valueHome; }
        return `<tr><td>${esc(x.description || METAL[x.metal].name)}<div class="psub">${METAL[x.metal].name} · ${FORMS[x.form] || 'Coin'}${x.quantity > 1 ? ' · ' + x.quantity + ' pieces' : ''}</div></td><td>${x.purchase_date ? fmtDate(x.purchase_date) : ''}</td>
          ${td(s.oz.toFixed(3))}${td(m(s.costHome))}${td(m(s.valueHome))}${td(s.costHome ? pct((s.valueHome - s.costHome) / s.costHome) : '', sgn(s.valueHome - s.costHome))}</tr>`; }).join('') +
      `<tr class="tot"><td>Total</td><td></td><td></td>${td(m(tc))}${td(m(tv))}${td(tc ? pct((tvp - tc) / tc) : '', sgn(tvp - tc))}</tr></tbody></table>`;
  }
  /* loans */
  const lns = q('SELECT * FROM loans ORDER BY closed, person');
  if (lns.length) {
    h += `<h2>Loans you made</h2><table><thead><tr><th>Lent to</th><th>Lent on</th><th>Due</th><th class="n">Lent</th><th class="n">Repaid</th><th class="n">Still owed</th></tr></thead><tbody>` +
      lns.map(l => { const s = loanStats(l), c = l.currency || H;
        return `<tr><td>${esc(l.person)}${l.rate ? `<div class="psub">${l.rate}% a year</div>` : ''}</td><td>${fmtDate(l.date)}</td><td class="${s.overdue || s.off ? 'down' : ''}">${s.off ? 'written off' : l.closed ? 'repaid' : l.due_date ? fmtDate(l.due_date) : ''}</td>${td(money(l.amount, c, { dec: 0 }))}${td(money(s.repaid, c, { dec: 0 }))}${td(money(s.owed, c, { dec: 0 }))}</tr>`; }).join('') + `</tbody></table>`;
  }
  /* other assets */
  const os = q('SELECT * FROM other_assets ORDER BY abc(name)');
  if (os.length) {
    h += `<h2>Other assets</h2><table><thead><tr><th>Asset</th><th class="n">Share</th><th class="n">Paid</th><th class="n">Value</th></tr></thead><tbody>` +
      os.map(o => { const v = assetValue(o.id), k = shareOf(o), c = o.currency || H;
        return `<tr><td>${esc(o.name)}<div class="psub">${(ASSET_TYPES[o.type] || ASSET_TYPES.other)[0]}${o.purchase_date ? ' · bought ' + fmtDate(o.purchase_date) : ''}</div></td>
          ${td(shareLbl(o))}${td(m(o.purchase_price != null ? conv(o.purchase_price * k, c, H) : null))}${td(m(v ? conv(v.value * k, c, H) : null))}</tr>`; }).join('') + `</tbody></table>`;
  }
  /* income & expenses, last 12 months */
  const model = ieModel();
  if (Object.keys(model).length) {
    const r = ieRange(model, 'L12');
    const inc = [['Your income (transactions)', r.hin], ['Rent', r.rent], ['Other property income', r.other], ['Dividends & interest', r.div || 0], ['Interest (estimated)', r.interest]].filter(x => x[1] > 0.5);
    const exp = Object.entries(r.byKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k.startsWith('cat:') ? k.slice(4) : pmeta(k)[0] + ' (property)', v]);
    h += `<h2>Income & expenses <small>last 12 months</small></h2><div class="pcols"><table><thead><tr><th>Income</th><th class="n"></th><th class="n">%</th></tr></thead><tbody>` +
      inc.map(([l, v]) => `<tr><td>${esc(l)}</td>${td(m(v))}${td(Math.round(v / (r.income || 1) * 100) + '%')}</tr>`).join('') + `<tr class="tot"><td>Total</td>${td(m(r.income))}<td></td></tr></tbody></table>
      <table><thead><tr><th>Expenses</th><th class="n"></th><th class="n">%</th></tr></thead><tbody>` +
      exp.map(([l, v]) => `<tr><td>${esc(l)}</td>${td(m(v))}${td(Math.round(v / (r.costs || 1) * 100) + '%')}</tr>`).join('') + `<tr class="tot"><td>Total</td>${td(m(r.costs))}<td></td></tr></tbody></table></div>
      <table><tbody><tr class="tot"><td>Net (income less expenses)</td>${td(m(r.net), sgn(r.net))}</tr>
      <tr><td>A month on average</td>${td(m(r.income / (r.months.length || 1)) + ' in · ' + m(r.costs / (r.months.length || 1)) + ' out')}</tr>
      ${r.income ? `<tr><td>Share of income kept</td>${td(Math.round(r.net / r.income * 100) + '%', sgn(r.net))}</tr>` : ''}</tbody></table>`;
    /* month by month */
    h += `<table class="pmonths"><thead><tr><th>Month</th>${r.months.map(x => `<th class="n">${MONTHS[+x.key.slice(5, 7) - 1]}</th>`).join('')}</tr></thead><tbody>
      <tr><td>In</td>${r.months.map(x => td(fmtNum(Math.round(x.inc)))).join('')}</tr><tr><td>Out</td>${r.months.map(x => td(fmtNum(Math.round(x.out)))).join('')}</tr>
      <tr class="tot"><td>Net</td>${r.months.map(x => td(fmtNum(Math.round(x.inc - x.out)), sgn(x.inc - x.out))).join('')}</tr></tbody></table>`;
  }
  /* bills coming */
  const due = reminders(30);
  if (due.length) {
    const A = Object.fromEntries(q('SELECT * FROM accounts').map(x => [x.id, x]));
    h += `<h2>Coming in the next 30 days</h2><table><thead><tr><th>Date</th><th>What</th><th>Account</th><th class="n">Amount</th></tr></thead><tbody>` +
      due.map(r => `<tr><td>${fmtDate(r.next_date)}</td><td>${esc(r.kind === 'transfer' ? 'Transfer' : (r.payee || cats().label(r.category_id)))}<div class="psub">${esc(FREQS[r.freq] || '')}</div></td><td>${esc((A[r.account_id] || {}).name || '')}</td>${td((r.kind === 'in' ? '+' : r.kind === 'out' ? '−' : '') + money(r.amount, (A[r.account_id] || {}).currency || H), r.kind === 'in' ? 'up' : '')}</tr>`).join('') + `</tbody></table>`;
  }
  h += `<footer class="pf">Made with KJT Finance ${APP_VERSION} · knowingjesus.today · printed from your own device; nothing was sent anywhere.</footer>`;
  document.getElementById('print').innerHTML = h;
  native('print', { title: 'KJT Finance report ' + now }).then(r => {
    if (r && r.error === 'unknown command') window.print();
    else if (r && r.error) toast('Could not print: ' + r.error);
  });
}

/* ---------------- Loans you make to people ----------------
   Each loan: who, how much, when, an optional due date and interest rate. Repayments lower what is still owed;
   interest received is income. A loan can take the money from one of your accounts, and a repayment can go into one:
   those movements are recorded as transactions in the "Loans" category, which is not counted as spending or income. */
function loanCat(sub) {
  const C = cats(), top = C.rows.find(c => !c.parent_id && c.name === 'Loans');
  if (!top) return null; const s = C.rows.find(c => c.parent_id === top.id && c.name === sub); return s ? s.id : top.id;
}
function interestCat() { const r = cats().rows.find(c => !c.parent_id && c.kind === 'in' && c.name === 'Interest'); return r ? r.id : null; }
function loanStats(l, onDate) {
  const d = onDate || today();
  const pays = q('SELECT * FROM loan_payments WHERE loan_id=? ORDER BY date DESC, id DESC', [l.id]);
  let repaid = 0, interest = 0;
  for (const p of pays) if (p.date <= d) { repaid += p.principal || 0; interest += p.interest || 0; }
  const off = l.written_off && l.written_off <= d, left = Math.max(0, l.amount - repaid);
  if (l.closed && !l.written_off && repaid < l.amount) repaid = l.amount;   /* 1.56: a loan marked repaid in full is repaid, even without each repayment entered */
  const owed = l.date > d || off || (l.closed && !l.written_off) ? 0 : left, lost = l.written_off ? Math.max(0, l.amount - pays.reduce((s, p) => s + (p.principal || 0), 0)) : 0;
  const overdue = !l.closed && owed > 0.005 && l.due_date && l.due_date < today();
  const profit = l.profit || 0, profitLeft = profit && !off ? Math.max(0, profit - interest) : 0;   /* 1.51: interest and profit both come in as "interest or profit" on repayments */
  return { pays, repaid, interest, owed, overdue, lost, off: !!l.written_off, paidPct: l.amount ? Math.min(1, repaid / l.amount) : 0, profit, profitLeft };
}
function loansTotal() {   /* what people owe you, in your home currency */
  const H = home(); let total = 0, missing = false;
  for (const l of q('SELECT * FROM loans WHERE closed=0')) { const v = conv(loanStats(l).owed * shareOf(l), l.currency || H, H); if (v == null) missing = true; else total += v; }
  return { total, missing };
}
const loanIcon = (size) => `<svg class="picon" viewBox="0 0 24 24" width="${size || 26}" height="${size || 26}" aria-hidden="true"><path d="M3 15.5l3.5-.5 4 2.5h4a1.5 1.5 0 0 0 0-3h-3"/><path d="M6.5 15l4.2-3.2a2 2 0 0 1 2.3-.1L16 13.5l4-1.5"/><circle cx="15.5" cy="6" r="2.6"/></svg>`;
function renderLoans() {
  setTitle('Assets');
  const H = home(), ls = q('SELECT * FROM loans ORDER BY closed, COALESCE(due_date, "9999"), person');
  let h = missingWarn(), open = 0, n = 0;
  const rows = ls.map(l => { const s = loanStats(l), c = l.currency || H; if (!l.closed) { open += conv(s.owed, c, H) || 0; n++; }
    return `<div class="txn${l.closed ? ' off' : s.overdue ? ' cost od' : ' inc'}${l.color ? ' icol' : ''}" data-loan="${l.id}"${l.color ? ` style="--ic:${l.color}"` : ''}><div class="txn-top"><span class="txn-date${s.overdue ? ' warn-t' : ''}">${l.written_off ? 'written off ' + fmtDate(l.written_off) : l.closed ? 'repaid' : l.due_date ? (s.overdue ? 'overdue since ' : 'due ') + fmtDate(l.due_date) : 'lent ' + fmtDate(l.date)}</span><span class="txn-desc">${esc(l.person)}</span></div>
      <div class="txn-body"><div class="sub">lent ${money(l.amount, c, { dec: 0 })}${l.rate ? ' · ' + l.rate + '% a year' : ''}${l.profit ? ' · profit ' + money(l.profit, c) : ''}${s.repaid ? ' · repaid ' + money(s.repaid, c, { dec: 0 }) : ''}</div>
      <div class="r">${s.off ? `<div class="strongv down">−${money(s.lost, c)}</div><div class="sub">written off</div>` : `<div class="strongv">${homeVal(s.owed * shareOf(l), c)}</div><div class="sub">still owed${shareOf(l) < 0.9999 ? ' (your share)' : ''}</div>`}</div></div>${limitBar(s.paidPct).replace('limitbar', 'limitbar paid')}</div>`; });
  { /* 1.30: summary */
    let lent = 0, repaid = 0, interest = 0, lost = 0, over = 0, overN = 0, soon = 0, soonN = 0; const in30 = dstr(dnum(today()) + 30);
    for (const l of ls) { const s2 = loanStats(l), c = l.currency || H, cv = v => conv(v, c, H) || 0;
      lent += cv(l.amount); repaid += cv(s2.repaid); interest += cv(s2.interest || 0); if (s2.off) lost += cv(s2.lost);
      if (!l.closed && s2.overdue) { over += cv(s2.owed); overN++; } else if (!l.closed && l.due_date && l.due_date <= in30) { soon += cv(s2.owed); soonN++; } }
    h += ls.length ? secSummary({ label: `Owed to you (${H})`, big: whole(open, H), sub: [`${n} open loan${n === 1 ? '' : 's'} · ${ls.length - n} closed`],
      stats: [['Lent in all', whole(lent, H)], ['Repaid so far', whole(repaid, H), 'up'], ['Interest received', whole(interest, H), interest ? 'up' : '']],
      rows: [overN ? [`<span class="warn-t">Overdue</span>`, whole(over, H), 'down', `${overN} loan${overN > 1 ? 's' : ''}`] : null, soonN ? ['Due in the next 30 days', whole(soon, H), '', `${soonN} loan${soonN > 1 ? 's' : ''}`] : null, lost ? ['Written off', '−' + whole(lost, H), 'down', 'lent and not coming back'] : null].filter(Boolean),
      foot: [lent ? `${Math.round(repaid / lent * 100)}% of all you lent has come back` : ''] }) : '';
  }
  h += `<h2 class="sect"${ls.length ? ` data-ftot="${esc(whole(open, H))} owed"` : ''}>Your loans <span class="sub">money you lent</span></h2>` + (ls.length ? `<div class="card"><div class="txns" style="margin-top:0">${rows.join('')}</div></div>` : `<div class="card empty">No loans yet. Add money you lent to someone: the app keeps track of what is repaid and what is still owed.</div>`);
  h += `<button class="btn wide" data-act="add-loan">+ Add a loan</button>`;
  view().innerHTML = h;
}
function renderLoan(id) {
  const l = q('SELECT * FROM loans WHERE id=?', [id])[0];
  if (!l) { state.loanId = null; return renderLoans(); }
  setTitle(l.person, true);
  const c = l.currency || home(), s = loanStats(l);
  let h = `<div class="card hero"><div class="label">Lent to ${esc(l.person)} · ${fmtDate(l.date)}</div>
    <div class="big ${s.overdue || s.off ? 'down' : ''}">${s.off ? '−' + money(s.lost, c) : money(s.owed, c)}</div><div class="sub">${s.off ? 'written off on ' + fmtDate(l.written_off) + ': not counted in your total any more' : l.closed ? 'repaid in full' : 'still owed'}${l.due_date ? ' · due ' + fmtDate(l.due_date) : ''}${s.overdue ? ' · <b class="down">overdue</b>' : ''}</div>
    ${limitBar(s.paidPct).replace('limitbar', 'limitbar paid')}
    <div class="ie3" style="margin-top:10px"><div class="stat"><div class="k">Lent</div><div class="v">${money(l.amount, c, { dec: 0 })}</div></div><div class="stat"><div class="k">Repaid</div><div class="v up">${money(s.repaid, c, { dec: 0 })}</div></div><div class="stat"><div class="k">${l.profit ? 'Interest / profit' : 'Interest'}</div><div class="v up">${money(s.interest, c, { dec: 0 })}</div></div></div>
    ${l.rate ? `<p class="sub" style="margin:8px 0 0">${l.rate}% a year: about ${money(s.owed * l.rate / 100 / 12, c)} interest a month on what is owed now.</p>` : ''}
    ${l.profit ? `<p class="sub" style="margin:6px 0 0">Agreed profit: <b>${money(l.profit, c)}</b> on top of the ${money(l.amount, c)} lent, so ${money(l.amount + l.profit, c)} back in all.${s.profitLeft > 0.005 ? ` ${money(s.profitLeft, c)} of the profit still to come.` : s.interest ? ' Profit received ✓' : ''}</p>` : ''}
    ${l.notes ? `<div class="note" style="margin-top:10px;text-align:left">${esc(l.notes)}</div>` : ''}
    <div class="btns">${l.closed ? '' : `<button class="btn" data-act="add-loanpay" data-id="${l.id}">+ Repayment</button>`}<button class="btn light" data-act="edit-loan" data-id="${l.id}">Edit</button></div></div>`;
  h += `<h2 class="sect"${s.pays.length ? ` data-ftot="${esc(money(s.repaid, c))}"` : ''}>Repayments</h2><div class="card">` + (s.pays.length ? `<div class="txns" style="margin-top:0">` + s.pays.map(p => `<div class="txn inc" data-lpay="${p.id}"><div class="txn-top"><span class="txn-date">${fmtDate(p.date)}</span><span class="txn-desc">${esc(p.note || 'Repayment')}</span></div>
      <div class="txn-body"><div class="sub">${p.interest ? 'interest ' + money(p.interest, c) : ''}${p.account_id ? (p.interest ? ' · ' : '') + 'into ' + esc((q('SELECT name FROM accounts WHERE id=?', [p.account_id])[0] || {}).name || '') : ''}</div><div class="r"><div class="strongv">${money((p.principal || 0) + (p.interest || 0), c)}</div></div></div></div>`).join('') + `</div>` : '<p class="sub">No repayments yet.</p>') + `</div>`;
  view().innerHTML = h;
}
function loanForm(id) {
  const l = id ? q('SELECT * FROM loans WHERE id=?', [id])[0] : { date: today(), currency: home() };
  const accts = q("SELECT * FROM accounts WHERE type<>'credit' ORDER BY abc(name)").filter(acctOpen);
  const people = q('SELECT DISTINCT person FROM loans ORDER BY person').map(r => r.person);
  openSheet(`<h2>${id ? 'Edit' : 'New'} loan</h2>
    ${field('person', 'Lent to', l.person, 'autocomplete="off" list="lpeople" placeholder="name"')}<datalist id="lpeople">${people.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
    <div class="f2">${field('amount', 'Amount lent', l.amount)}<label class="f"><span>Currency</span><select name="currency">${curOptions(l.currency || home())}</select></label></div>
    <div class="f2">${field('date', 'Date lent', l.date, 'type="date"')}${field('due_date', 'Due date (optional)', l.due_date, 'type="date"')}</div>
    <div class="f2">${field('rate', 'Interest % a year (optional)', l.rate)}${field('profit', 'Or a fixed profit (optional)', l.profit)}</div>
    <p class="hint">A fixed profit is an agreed amount on top of what you lent (for example 500 on a 10,000 loan). You can have interest, a fixed profit, or both. Record what you receive of it as "interest or profit" on a repayment.</p>
    ${id ? '' : `<label class="f"><span>The money came from (optional)</span><select name="account_id"><option value="">Not from an account here</option>${accts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label>`}
    ${shareFields(l)}
    <label class="f"><span>Notes</span><textarea name="notes">${esc(l.notes)}</textarea></label>
    ${id ? `<label class="switch"><span>Repaid in full / closed</span><input type="checkbox" name="closed"${l.closed ? ' checked' : ''}></label>` : ''}
    ${id ? colorField('loans', id, l.color) : ''}
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${id ? `<div class="btns">${l.written_off ? '<button class="btn light" data-f="unwrite">Undo the write-off</button>' : (l.closed ? '' : '<button class="btn light" data-f="writeoff">Write off: I don\'t expect it back</button>')}<button class="btn danger" data-f="delete">Delete loan</button></div>
      <p class="hint">Writing off keeps the loan in your records but stops counting it in your total; what was not repaid shows as a loss in Income & expenses.</p>` : ''}`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'writeoff') { ask(`Write off what ${l.person} still owes? You can undo this later.`, 'Write it off').then(y => { if (!y) return;
        run('UPDATE loans SET written_off=?, closed=1 WHERE id=?', [today(), id]); save(); closeSheet(); render(); }); return; }
      if (f === 'unwrite') { run('UPDATE loans SET written_off=NULL, closed=0 WHERE id=?', [id]); save(); closeSheet(); render(); return; }
      if (f === 'delete') { ask('Delete this loan and its repayments? Transactions already in your accounts stay.').then(y => { if (!y) return;
        run('DELETE FROM loan_payments WHERE loan_id=?', [id]); run('DELETE FROM loans WHERE id=?', [id]); run('UPDATE transactions SET link=NULL WHERE link=?', ['loan:' + id]);
        state.loanId = null; save(); closeSheet(); render(); }); return; }
      const d = formData(box), amt = num(d.amount), rate = num(d.rate), profit = num(d.profit);
      if (Number.isNaN(profit) || profit < 0) return bad('Check the profit.');
      const sh = readShare(d); if (!sh) return bad('Your share is a percentage from 1 to 100.');
      if (!(d.person || '').trim()) return bad('Who did you lend to?');
      if (!(amt > 0)) return bad('Enter the amount lent.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return bad('Enter the date.');
      if (Number.isNaN(rate)) return bad('Check the interest rate.');
      const closed = box.querySelector('[name=closed]') && box.querySelector('[name=closed]').checked ? 1 : 0;
      const vals = [d.person.trim(), amt, d.currency, d.date, d.due_date || null, rate, (d.notes || '').trim()];
      if (id) { run('UPDATE loans SET person=?,amount=?,currency=?,date=?,due_date=?,rate=?,notes=?,closed=? WHERE id=?', vals.concat([closed, id])); run('UPDATE loans SET profit=?,share_pct=?,owners=?,co_owners=? WHERE id=?', [profit || null, sh[0], sh[1], sh[2], id]); }
      else {
        run('INSERT INTO loans(person,amount,currency,date,due_date,rate,notes,closed) VALUES(?,?,?,?,?,?,?,0)', vals);
        const nid = q('SELECT last_insert_rowid() id')[0].id; run('UPDATE loans SET profit=?,share_pct=?,owners=?,co_owners=? WHERE id=?', [profit || null, sh[0], sh[1], sh[2], nid]);
        if (d.account_id) run('INSERT INTO transactions(account_id,date,kind,amount,category_id,payee,note,to_account_id,link,recurring_id,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
          [+d.account_id, d.date, 'out', amt, loanCat('Lent'), d.person.trim(), 'Loan', null, 'loan:' + nid, null, Date.now()]);
        state.tab = 'loans'; state.loanId = nid;
      }
      save(); closeSheet(); render(); };
  });
}
function loanPayForm(loanId, payId) {
  const l = q('SELECT * FROM loans WHERE id=?', [loanId])[0]; if (!l) return;
  const p = payId ? q('SELECT * FROM loan_payments WHERE id=?', [payId])[0] : { date: today() };
  const s = loanStats(l), c = l.currency || home(), accts = q("SELECT * FROM accounts WHERE type<>'credit' ORDER BY abc(name)").filter(acctOpen);
  openSheet(`<h2>${esc(l.person)}: ${payId ? 'edit' : 'new'} repayment</h2>
    <p class="sub">Still owed: <b>${money(s.owed, c)}</b></p>
    <div class="f2">${field('principal', 'Repaid (' + c + ')', p.principal)}${field('interest', l.profit ? 'Interest or profit received (optional)' : 'Interest received (optional)', p.interest)}</div>
    ${field('date', 'Date', p.date, 'type="date"')}
    ${payId ? '' : `<label class="f"><span>Paid into (optional)</span><select name="account_id"><option value="">Not into an account here (cash in hand…)</option>${accts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label>`}
    ${field('note', 'Note (optional)', p.note, 'autocomplete="off"')}
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${payId ? '<div class="btns"><button class="btn danger" data-f="delete">Delete</button></div>' : `<div class="btns"><button class="btn light" data-f="all">All of it (${money(s.owed, c)})</button></div>`}`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'all') { box.querySelector('[name=principal]').value = fmtNum(+s.owed.toFixed(2)); return; }
      if (f === 'delete') { ask('Delete this repayment? A transaction already in your account stays.').then(y => { if (!y) return; run('DELETE FROM loan_payments WHERE id=?', [payId]); run('UPDATE loans SET closed=0 WHERE id=?', [loanId]); save(); closeSheet(); render(); }); return; }
      const d = formData(box), pr = num(d.principal) || 0, it = num(d.interest) || 0;
      if (Number.isNaN(pr) || Number.isNaN(it) || !(pr + it > 0)) return bad('Enter the amount repaid.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return bad('Enter the date.');
      if (payId) run('UPDATE loan_payments SET date=?,principal=?,interest=?,note=? WHERE id=?', [d.date, pr, it, (d.note || '').trim(), payId]);
      else {
        run('INSERT INTO loan_payments(loan_id,date,principal,interest,account_id,note) VALUES(?,?,?,?,?,?)', [loanId, d.date, pr, it, +d.account_id || null, (d.note || '').trim()]);
        if (d.account_id) {
          const ins = (amt, cat, note) => run('INSERT INTO transactions(account_id,date,kind,amount,category_id,payee,note,to_account_id,link,recurring_id,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
            [+d.account_id, d.date, 'in', amt, cat, l.person, note, null, 'loan:' + loanId, null, Date.now()]);
          if (pr > 0) ins(pr, loanCat('Repaid'), 'Loan repayment');
          if (it > 0) ins(it, interestCat(), 'Loan interest');
        }
      }
      const st = loanStats(l); if (st.owed <= 0.005) { run('UPDATE loans SET closed=1 WHERE id=?', [loanId]); toast(l.person + ' has repaid everything'); }
      save(); closeSheet(); render(); };
  });
}

/* ---------------- Bank files: OFX / QFX / QIF / CSV downloaded from online banking ----------------
   Fully private: you download the file from your bank yourself; the app reads it on this device.
   No bank password is ever asked for and nothing is sent anywhere.
   - Transactions already in the app are skipped (bank reference number, or same date + amount + description,
     or one you typed in yourself with the same amount within 3 days).
   - Categories are guessed from what you chose before for the same payee.
   - The balance in the file (OFX, or a CSV balance column) becomes a balance check. */
function bankText(bytes) {
  let t = new TextDecoder('utf-8').decode(bytes);
  if (t.includes('�')) t = new TextDecoder('windows-1252').decode(bytes);
  return t.replace(/^﻿/, '');
}
function ofxDate(s) { const m = /^(\d{4})(\d{2})(\d{2})/.exec(s || ''); return m ? toIso(`${m[1]}-${m[2]}-${m[3]}`, false) : null; }   /* 2.3: a day the month does not have is refused */
function ofxTag(block, tag) { const m = new RegExp('<' + tag + '>\\s*([^<\\r\\n]*)', 'i').exec(block); return m ? m[1].trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>') : null; }
function parseOfx(t) {
  const credit = /<CCSTMTRS>/i.test(t), out = { format: 'OFX', credit, txs: [] };
  out.acctId = ofxTag(t, 'ACCTID'); out.currency = ofxTag(t, 'CURDEF'); out.inst = ofxTag(t, 'BANKID') || ofxTag(t, 'ORG') || ofxTag(t, 'FID') || ''; out.rejected = [];   /* 2.3: the bank too, not only the account number */
  const lb = /<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|<\/CCSTMTRS>)/i.exec(t);
  if (lb) { const v = num(ofxTag(lb[1], 'BALAMT')); if (v != null && !Number.isNaN(v)) { out.balance = v; out.balDate = ofxDate(ofxTag(lb[1], 'DTASOF')); } }
  const re = /<STMTTRN>([\s\S]*?)(<\/STMTTRN>|(?=<STMTTRN>)|<\/BANKTRANLIST>)/gi; let m;
  while ((m = re.exec(t))) {
    const b = m[1], amt = num(ofxTag(b, 'TRNAMT')), date = ofxDate(ofxTag(b, 'DTPOSTED') || ofxTag(b, 'DTUSER'));
    const name = ofxTag(b, 'NAME') || '', memo = ofxTag(b, 'MEMO') || '';
    if (amt == null || Number.isNaN(amt) || !date) { out.rejected.push({ date: ofxTag(b, 'DTPOSTED') || ofxTag(b, 'DTUSER') || '', amount: ofxTag(b, 'TRNAMT') || '', payee: name || memo, why: !date ? 'date not valid' : 'amount not valid' }); continue; }   /* 2.3: never dropped silently */
    out.txs.push({ date, amount: amt, payee: name || memo, memo: name && memo && memo !== name ? memo : '', ref: ofxTag(b, 'FITID'), line: m[0].slice(0, 2000), row: out.txs.length + out.rejected.length });
  }
  return out;
}
/* dates written as 2026-11-26, 11/26/2026, 26/11/2026, 26-Nov-2026, Nov 26, 2026, 20261126 … */
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function dateParts(s) {
  s = String(s || '').trim().replace(/'/g, '/'); let m;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s))) return { y: +m[1], a: +m[2], b: +m[3], iso: true };
  if ((m = /^(\d{4})(\d{2})(\d{2})$/.exec(s))) return { y: +m[1], a: +m[2], b: +m[3], iso: true };
  if ((m = /^(\d{1,2})[-/. ]([A-Za-z]{3})[A-Za-z]*\.?[-/. ,]+(\d{2,4})/.exec(s)) && MON[m[2].toLowerCase()]) return { y: +m[3] < 100 ? 2000 + +m[3] : +m[3], a: MON[m[2].toLowerCase()], b: +m[1], iso: true };
  if ((m = /^([A-Za-z]{3})[A-Za-z]*\.? (\d{1,2}),? (\d{4})/.exec(s)) && MON[m[1].toLowerCase()]) return { y: +m[3], a: MON[m[1].toLowerCase()], b: +m[2], iso: true };
  if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s))) return { y: +m[3] < 100 ? 2000 + +m[3] : +m[3], a: +m[1], b: +m[2], iso: false };
  return null;
}
function guessDayFirst(values) { for (const v of values) { const p = dateParts(v); if (p && !p.iso) { if (p.a > 12) return true; if (p.b > 12) return false; } } return null; }
function toIso(v, dayFirst) {
  const p = dateParts(v); if (!p) return null;
  const mo = p.iso ? p.a : dayFirst ? p.b : p.a, d = p.iso ? p.b : dayFirst ? p.a : p.b;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || p.y < 1900 || p.y > 2200) return null;
  if (d > new Date(Date.UTC(p.y, mo, 0)).getUTCDate()) return null;   /* 2.2: a day the month does not have (Feb 31) is refused */
  return `${p.y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function moneyNum(s) {   /* 2.2: 1,234.56 · 1.234,56 · 1 234,56 · 12,50 · (12.50) · 12.50- · 12.50 DR. Not a number, or two meanings: null */
  if (s == null) return null; let t = String(s).trim(); if (!t) return null;
  const neg = /^\(.*\)$/.test(t) || /-$/.test(t) || /^-/.test(t.replace(/^[^\d-]*/, '')) || /\bDR\b/i.test(t);
  /* 2.4: only a currency sign or code, CR/DR, brackets and a sign may be around the number: "12x34" is not a number */
  const bare = t.replace(/[()]/g, '').replace(/\b(CR|DR)\b/ig, '').replace(/^\s*[A-Z]{3}\s*|\s*[A-Z]{3}\s*$/g, '').replace(/[$€£¥₹₩\u00a0\u202f\s'+-]/g, '');
  if (/[^\d.,]/.test(bare) || (t.match(/-/g) || []).length > 1) return null;
  t = t.replace(/[()]/g, '').replace(/\bCR\b|\bDR\b/ig, '').replace(/[\s  ']/g, '').replace(/[^\d.,-]/g, '').replace(/-/g, '');
  if (!t || !/\d/.test(t)) return null;
  const lc = t.lastIndexOf(','), ld = t.lastIndexOf('.');
  if (lc >= 0 && ld >= 0) {   /* both: the last one is the decimal mark, the other groups thousands */
    const dec = lc > ld ? ',' : '.', grp = dec === ',' ? '.' : ',';
    const [ip, fp] = t.split(dec); if (t.split(dec).length !== 2 || !new RegExp('^\\d{1,3}(\\' + grp + '\\d{3})*$').test(ip) || !/^\d+$/.test(fp)) return null;
    t = ip.split(grp).join('') + '.' + fp;
  } else if (lc >= 0) {   /* only commas: 1,234 / 1,234,567 = thousands; 12,5 / 12,50 = decimals */
    if (/^\d{1,3}(,\d{3})+$/.test(t)) t = t.replace(/,/g, ''); else if (/^\d+,\d{1,2}$/.test(t) || /^\d+,\d{4,}$/.test(t)) t = t.replace(',', '.'); else return null;
  } else if (ld >= 0) {   /* only dots: 1.234.567 = thousands; 12.5 / 1.234 = decimals */
    if (/^\d{1,3}(\.\d{3}){2,}$/.test(t)) t = t.replace(/\./g, ''); else if (!/^\d*\.\d+$/.test(t)) return null;
  }
  const n = Number(t); return isFinite(n) ? (neg ? -n : n) : null;
}
function parseQif(t) {
  const out = { format: 'QIF', txs: [], credit: /!Type:(CCard)/i.test(t) }, raw = [];
  let cur = {};
  for (const line of t.split(/\r?\n/)) {
    const k = line[0], v = line.slice(1).trim();
    if (k === '^') { if (cur.D && cur.T != null) raw.push(cur); cur = {}; }
    else if (k === 'D') cur.D = v; else if (k === 'T' || k === 'U') cur.T = v; else if (k === 'P') cur.P = v; else if (k === 'M') cur.M = v; else if (k === 'N') cur.N = v;
  }
  const df = guessDayFirst(raw.map(r => r.D));
  out.rejected = [];
  for (const r of raw) { const date = toIso(r.D, df), amount = moneyNum(r.T); if (!date || amount == null) out.rejected.push({ date: r.D, amount: r.T, payee: r.P || r.M || '', why: !date ? 'date not valid' : 'amount not valid' }); if (date && amount != null) out.txs.push({ date, amount, payee: r.P || r.M || '', memo: [r.P && r.M ? r.M : '', r.N ? 'No. ' + r.N : ''].filter(Boolean).join(' · '), num: r.N || null }); }   /* 2.2: a cheque number can come back: it is not the bank's id */
  return out;
}
function csvRows(t) {
  const first = t.split(/\r?\n/, 1)[0], delim = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = '', inQ = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (inQ) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else inQ = false; } else cell += ch; }
    else if (ch === '"') inQ = true;
    else if (ch === delim) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell.trim()); if (row.some(x => x !== '')) rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell.trim()); if (row.some(x => x !== '')) rows.push(row);
  return rows;
}
function guessCsv(rows) {   /* which column is which, from the header words and the values */
  const hasHeader = rows.length > 1 && !rows[0].some(c => dateParts(c)) ; const head = hasHeader ? rows[0].map(h => h.toLowerCase()) : [];
  const body = hasHeader ? rows.slice(1) : rows, n = Math.max(...rows.map(r => r.length));
  const find = re => head.findIndex(h => re.test(h));
  const score = (i, f) => body.slice(0, 40).filter(r => f(r[i])).length;
  const isNum = v => v != null && v !== '' && moneyNum(v) != null && /\d/.test(v);
  let date = find(/date|posted/); if (date < 0) { let best = -1, bs = 0; for (let i = 0; i < n; i++) { const s = score(i, v => dateParts(v)); if (s > bs) { bs = s; best = i; } } date = best; }
  let out = find(/debit|withdraw|paid out|money out|^out|charge/), inn = find(/credit|deposit|paid in|money in|^in$|payment/);
  let amount = find(/amount|cad\$|montant|value/);
  let bal = find(/balance|solde/);
  let desc = [/^desc|description( 1)?$|payee|^name|merchant|libell/, /detail|memo|narrative/, /transaction(?! date)/].reduce((f, re) => f >= 0 ? f : head.findIndex((h, i) => i !== date && re.test(h)), -1);
  let desc2 = head.findIndex((h, i) => i !== desc && /description 2|desc.*2|memo|detail/.test(h));
  const numericCols = []; for (let i = 0; i < n; i++) { if (i === date) continue; const vals = body.slice(0, 40).map(r => r[i]).filter(v => v != null && v !== '');
    if (vals.length && vals.every(isNum) && !vals.every(v => /^\d{4,}[-\d]*$/.test(v.replace(/\s/g, '')))) numericCols.push(i); }
  if (amount < 0 && out < 0 && inn < 0) {
    if (!hasHeader && numericCols.length >= 2) { out = numericCols[0]; inn = numericCols[1]; if (numericCols.length >= 3 && bal < 0) bal = numericCols[2]; }   /* TD style: date, description, out, in, balance */
    else if (numericCols.length) amount = numericCols[0];
  }
  if (desc < 0) { let best = -1, bl = 0; for (let i = 0; i < n; i++) { if (i === date || numericCols.includes(i)) continue; const l = body.slice(0, 20).reduce((s, r) => s + String(r[i] || '').length, 0); if (l > bl) { bl = l; best = i; } } desc = best; }
  return { hasHeader, date, desc, desc2, amount: out >= 0 || inn >= 0 ? -1 : amount, out, inn, bal, dayFirst: guessDayFirst(body.map(r => r[date])) };
}
function csvToTxs(rows, map) {
  const body = map.hasHeader ? rows.slice(1) : rows, txs = [], rejected = []; let balance = null, balDate = null;
  const rej = (r, why) => rejected.push({ date: r[map.date] || '', amount: map.amount >= 0 ? r[map.amount] : [r[map.out], r[map.inn]].filter(Boolean).join(' / '), payee: r[map.desc] || '', why });
  for (const r of body) {   /* 2.3: a line that cannot be read is listed (never dropped silently) */
    const date = toIso(r[map.date], map.dayFirst); if (!date) { if (r.some(c => String(c || '').trim())) rej(r, 'date not valid'); continue; }
    let amt = null;
    if (map.amount >= 0) { const raw = String(r[map.amount] || '').trim(); amt = moneyNum(raw); if (amt == null) { rej(r, raw ? 'amount not valid' : 'no amount'); continue; } }
    else { const ro = String(map.out >= 0 ? r[map.out] || '' : '').trim(), ri = String(map.inn >= 0 ? r[map.inn] || '' : '').trim(), o = ro ? moneyNum(ro) : null, i = ri ? moneyNum(ri) : null;
      if ((ro && o == null) || (ri && i == null)) { rej(r, 'amount not valid'); continue; } if (o == null && i == null) { rej(r, 'no amount'); continue; } amt = (i ? Math.abs(i) : 0) - (o ? Math.abs(o) : 0); }
    if (amt == null || amt === 0) continue;
    if (map.flip) amt = -amt;
    const extra = (map.desc2 >= 0 && r[map.desc2]) ? r[map.desc2] : '';
    txs.push({ date, amount: amt, payee: r[map.desc] || extra || '', memo: r[map.desc] && extra ? extra : '', line: r.join(' | ').slice(0, 2000), row: body.indexOf(r) + (map.hasHeader ? 2 : 1) });
    if (map.bal >= 0) { const b = moneyNum(r[map.bal]); if (b != null) txs[txs.length - 1].bal = b; }
  }
  /* 2.2: the closing balance is on the LAST line of the newest day, whichever way the file is sorted: found by the running
     balances (balance before = balance - amount), not by the line's place. If it cannot be told, no closing balance is taken. */
  const wb = txs.filter(x => x.bal != null);
  if (wb.length) { balDate = wb.reduce((m, x) => x.date > m ? x.date : m, wb[0].date);
    const day = wb.filter(x => x.date === balDate), c2 = v => Math.round(v * 100);
    const ends = day.length === 1 ? day : day.filter(x => !day.some(y => y !== x && c2(y.bal - y.amount) === c2(x.bal)));
    if (ends.length === 1) balance = ends[0].bal; else balDate = null; }
  for (const x of txs) delete x.bal;
  return { format: 'CSV', txs, balance, balDate, rejected };
}
/* ---- matching and guessing ---- */
const normPayee = s => String(s || '').toLowerCase().replace(/[#*]\s*\d+|\d{3,}|\s+/g, ' ').replace(/[^a-z& ]/g, '').trim();
/* 1.57: a remembered link, by name, and (when one payee serves several properties) by name and amount: "=name#1250.00" */
function linkRule(raw, amount, rules) {
  const n0 = normPayee(raw), ek = exactKey(raw), a = Math.abs(+amount || 0), hit = r0 => { const [pt, am] = r0.pattern.split('#');
    if (am != null && Math.abs(a - +am) > 0.005) return false; return pt[0] === '=' ? ek === pt.slice(1) : (n0 === pt || (pt.length >= 4 && n0.includes(pt))); };
  const L = (rules || payeeRules()).filter(r0 => r0.link); return L.find(r0 => r0.pattern.includes('#') && hit(r0)) || L.find(r0 => !r0.pattern.includes('#') && hit(r0)) || null;
}
const exactKey = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');   /* 1.56: the name with its numbers, without spaces or dashes: "Maple 1 - 112" = "Maple 1-112" ≠ "Maple 1-314" */
const firstWord = s => (normPayee(s).split(' ').find(w => w.length >= 4) || '');
function payeeMemory() {   /* the category you chose most recently for each payee (or, failing that, its first word: "METRO #456" like "METRO #123") */
  const full = {}, first = {};
  for (const t of q("SELECT payee, category_id FROM transactions WHERE payee IS NOT NULL AND payee<>'' AND category_id IS NOT NULL ORDER BY date, id")) {
    full[normPayee(t.payee)] = t.category_id; const w = firstWord(t.payee); if (w) first[w] = t.category_id; }
  return { get: p => full[normPayee(p)] || first[firstWord(p)] || null };
}
/* 1.42: do two descriptions speak of the same thing? Words (3+ letters, not the bank's usual ones) and reference numbers
   (4+ digits: cheque, invoice, card or store numbers) are compared. A shared number = surely the same; shared words = likely;
   both say something and share nothing (CHRISTIAN BOOK against PAYMENT BELL) = different. */
const DESC_STOP = new Set('the and for with from your you des les par pour avec sur aux du de la le payment paiement purchase achat debit credit pos interac etransfer transfer virement retrait withdrawal depot deposit card carte visa mastercard amex inc ltd ltee corp com www http https online web bill bills fee fees frais service services canada qc ont on bc ab can usa store magasin branch'.split(' '));
function descTokens(t) {
  const s0 = String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const words = new Set((s0.match(/[a-z]{3,}/g) || []).filter(w => !DESC_STOP.has(w))), nums = new Set((s0.match(/\d{4,}/g) || []).map(n => n.replace(/^0+/, '')).filter(n => n.length >= 4));
  return { words, nums };
}
function descSim(a, b) {   /* { v: 'same'|'likely'|'unknown'|'different', score } */
  const A = descTokens(a), B = descTokens(b);
  for (const n of A.nums) if (B.nums.has(n)) return { v: 'same', score: 3 };
  let w = 0; for (const x of A.words) if (B.words.has(x) || [...B.words].some(y => y.length >= 5 && x.length >= 5 && (y.startsWith(x.slice(0, 5)) || x.startsWith(y.slice(0, 5))))) w++;
  if (w >= 2) return { v: 'same', score: 2 }; if (w === 1) return { v: 'likely', score: 1 };
  if ((A.words.size || A.nums.size) && (B.words.size || B.nums.size)) return { v: 'different', score: -1 };
  return { v: 'unknown', score: 0 };
}
const txText = t => [t.payee, t.note, t.memo].filter(Boolean).join(' ');
function prepareImport(parsed, accountId, opts) {
  opts = opts || {};
  const a = q('SELECT * FROM accounts WHERE id=?', [accountId])[0], credit = a && a.type === 'credit';
  const have = q('SELECT * FROM transactions WHERE account_id=? OR to_account_id=?', [accountId, accountId]);
  /* 2.3: a bank id belongs to ONE leg of ONE account: this account's own lines (import_id), and the arriving side of transfers into it (import_id2) */
  const legOf = new Map(); for (const t of have) { const inLeg = t.kind === 'transfer' && t.to_account_id === accountId && t.account_id !== accountId;
    for (const e of inLeg ? [t.import_id2] : t.kind === 'transfer' ? [t.import_id] : [t.import_id, t.import_id2]) if (e) legOf.set(e, t); }
  const refs = new Set(legOf.keys()), used = new Set(), mem = payeeMemory(), cardPay = transferCat(), rules = payeeRules(), cash = cashAccount(accountId);
  const seen = {}, rows = [];
  /* 1.19: the same amount going the other way in another of your accounts within 3 days = a transfer */
  const ds = parsed.txs.map(x => x.date).sort(), pairUsed = new Set(), acur = (a && a.currency) || home();
  const others = ds.length ? q("SELECT t.*, COALESCE(o.currency, ?) acur FROM transactions t JOIN accounts o ON o.id=t.account_id WHERE t.account_id<>? AND t.kind IN ('in','out') AND t.date>=? AND t.date<=?",
    [home(), accountId, dstr(dnum(ds[0]) - 6), dstr(dnum(ds[ds.length - 1]) + 6)]) : [];
  const xlike = t => XFER_RE.test((t.payee || '') + ' ' + (t.note || t.memo || '')) && !ETR_RE.test((t.payee || '') + ' ' + (t.note || t.memo || ''));
  const inFile = new Map(), lastOwn = lastOwnDate(accountId);
  /* 2.2: a leg already confirmed by a bank line (its own id) is a different bank record: never matched with another one */
  const legEvid = t => t.kind === 'transfer' && t.to_account_id === accountId && t.account_id !== accountId ? t.import_id2 : t.import_id;
  const isBankId = e => !!e && /^(ref|f|h):/.test(String(e));
  /* 2.4: an entry already confirmed by a bank line (a bank id on this leg, or marked confirmed) is never matched with another bank line */
  const ownLeg = t => { const inLeg = t.kind === 'transfer' && t.to_account_id === accountId && t.account_id !== accountId;
    if (inLeg) return !isBankId(t.import_id2); if (t.bank_ok === 2 || isBankId(t.import_id) || isBankId(t.import_id2)) return false; return true; };
  const legSigned = t => { const inLeg = t.kind === 'transfer' && t.to_account_id === accountId && t.account_id !== accountId; const v = legAmt(t); return v == null ? null : (inLeg || t.kind === 'in' ? v : -v); };
  const legAmt = t => { if (t.kind === 'transfer' && t.to_account_id === accountId && t.account_id !== accountId) { if (t.to_amount > 0) return t.to_amount; const fc = (q('SELECT currency FROM accounts WHERE id=?', [t.account_id])[0] || {}).currency || home(); return fc === acur ? t.amount : conv(t.amount, fc, acur); } return t.amount; };
  for (const x0 of parsed.txs) {
    const x = Object.assign({}, x0, { payee0: x0.payee });   /* 2.2: the file's lines are never changed (preview after preview gives the same answer) */
    /* 2.3: the bank's own id, scoped by the bank (institution) and the account; without one, a fingerprint that keeps the name's
       numbers (Shop #123 is not Shop #456). Ids made before 2.3 are still recognised. */
    const base = `${x.date}|${x.amount.toFixed(3)}|${exactKey(x.payee)}${x.num ? '|' + x.num : ''}`, base0 = `${x.date}|${x.amount.toFixed(2)}|${normPayee(x.payee)}${x.num ? '|' + x.num : ''}`;
    seen[base] = (seen[base] || 0) + 1; seen['0' + base0] = (seen['0' + base0] || 0) + 1;
    const iid = x.ref ? `ref:${parsed.inst ? parsed.inst + '/' : ''}${parsed.acctId || ''}:${x.ref}` : `f:${base}|${seen[base]}`;
    const olds = x.ref ? [iid, `ref:${parsed.acctId || ''}:${x.ref}`] : [iid, `h:${base0}|${seen['0' + base0]}`];
    /* every line already here under this id (or a second real one you kept: id~2, ~3…): the one that agrees, if any */
    const same = ls0 => ls0 != null && Math.abs(ls0 - x.amount) < 0.0005;
    const hits = []; for (const [k, t] of legOf) if (olds.includes(k) || olds.some(o => k.startsWith(o + '~'))) hits.push(t);
    const hit = hits.find(t => !used.has(t.id) && same(legSigned(t)) && (Math.abs(dnum(txDay(t, accountId)) - dnum(x.date)) <= 3 || t.plan_date === x.date)) || hits.find(t => !used.has(t.id)) || null;
    let dup = false;
    if (inFile.has(iid)) {   /* the same bank id twice in one file: one transaction, unless the two lines disagree (then you are asked) */
      const f0 = inFile.get(iid); if (f0.date === x.date && Math.abs(f0.amount - x.amount) < 0.0005) dup = 'dup';
      else { dup = 'maybe'; x.conflict = true; x.inFileConflict = true; x.maybe = null; x.why = `the file has this bank id twice, with ${money(f0.amount, acur)} on ${fmtDate(f0.date)} and ${money(x.amount, acur)} on ${fmtDate(x.date)}: one line, or two real ones?`; } }
    else if (hit && !used.has(hit.id)) { used.add(hit.id);
      /* 2.4: compared WITH its sign: -100 and +100 under the same bank id are not the same line */
      const ls = legSigned(hit), near = Math.abs(dnum(txDay(hit, accountId)) - dnum(x.date)) <= 3 || hit.plan_date === x.date;
      if (x.ref && ls != null && Math.abs(ls - x.amount) < 0.0005 && near) dup = 'dup';   /* already imported, unchanged */
      else if (x.ref) { dup = 'maybe'; x.maybe = hit; x.conflict = true; x.signFlip = ls != null && Math.sign(ls) !== Math.sign(x.amount);
        x.why = `this bank id was imported before as ${ls == null ? '?' : (ls < 0 ? '−' : '+') + money(Math.abs(ls), acur)} on ${fmtDate(txDay(hit, accountId))}; the file now says ${(x.amount < 0 ? '−' : '+') + money(Math.abs(x.amount), acur)} on ${fmtDate(x.date)}${x.signFlip ? ' (the other way round)' : ''}. The same (use the file's version), or both real?`; }
      else if (ls != null && Math.abs(ls - x.amount) < 0.0005) { dup = 'maybe'; x.maybe = hit; x.fp = true; x.why = 'a line with the same date, amount and name came in before from a file without bank ids: the same line again, or a second real one?'; } }
    if (!inFile.has(iid)) inFile.set(iid, x);
    if (lastOwn && x.date <= lastOwn) x.older = true;
    if (!dup && x.amount) {   /* 1.62: the expected rent (1.64: or cost, or the other owner's share) this line confirms (amount within 2%, within 20 days) */
      const xk = x.amount > 0 ? 'in' : 'out', xa = Math.abs(x.amount);
      const er = have.filter(t => !used.has(t.id) && isExpRent(t) && !t.import_id2 && t.kind === xk && t.account_id === accountId && t.amount > 0 && Math.abs(t.amount - xa) <= Math.max(1, t.amount * 0.02) && Math.abs(dnum(t.date) - dnum(x.date)) <= 20)
        .sort((p1, p2) => Math.abs(dnum(p1.date) - dnum(x.date)) - Math.abs(dnum(p2.date) - dnum(x.date)))[0];
      if (er) { used.add(er.id); dup = 'match'; x.matchId = er.id; x.rentExp = true; } }
    if (!dup) {   /* 2.0: something already here with the same (or a very close) amount, the same way, within a week: names are not
       trusted (banks shorten them). The same amount within 3 days with a description that fits is taken as the same; anything
       else is asked about (you choose: same, or both are real). */
      const kind = x.amount >= 0 ? 'in' : 'out', abs = Math.abs(x.amount), own = ownLeg;
      const way = t => (t.kind === kind && t.account_id === accountId) || (t.kind === 'transfer' && ((kind === 'out' && t.account_id === accountId) || (kind === 'in' && t.to_account_id === accountId)));
      const cands = have.filter(t => { if (used.has(t.id) || !way(t) || (t.nobal && isExpRent(t)) || !ownLeg(t)) return false; const la = legAmt(t);
          return la != null && la > 0 && Math.abs(la - abs) <= Math.max(0.005, abs * 0.02) && Math.abs(dnum(txDay(t, accountId)) - dnum(x.date)) <= 7; })
        .map(t => [t, descSim(txText(x), txText(t)), Math.abs(dnum(txDay(t, accountId)) - dnum(x.date)), Math.abs(legAmt(t) - abs) < 0.005])
        .sort((p1, p2) => (p2[3] - p1[3]) || p1[2] - p2[2] || p2[1].score - p1[1].score);
      const best = cands[0];
      if (best) { const [t, d, days, exact] = best; used.add(t.id);
        if (own(t) && exact && days <= 3 && d.v !== 'different') { dup = 'match'; x.matchId = t.id; }
        else { dup = 'maybe'; x.maybe = t; x.why = (exact ? 'same amount' : 'nearly the same amount (' + money(t.amount, acur) + ')') + (days ? `, ${days} day${days > 1 ? 's' : ''} apart` : ', same day') + (own(t) ? (d.v === 'different' ? ', different description' : '') : ', already from another bank file'); } }
    }
    const nr = matchRule(x.payee, rules, 'name'); if (nr && nr.name && nr.name !== x.payee) { if (!x.memo) x.memo = x.payee; x.payee = nr.name; }   /* 1.35: a name you taught it */
    const kind = x.amount >= 0 ? 'in' : 'out', rule = matchRule(x.payee, rules) || (nr && (nr.category_id || nr.to_account_id) ? nr : null);
    let cat = null, transferTo = null;
    if (rule && rule.to_account_id && rule.to_account_id !== accountId && q('SELECT id FROM accounts WHERE id=?', [rule.to_account_id]).length) transferTo = rule.to_account_id;
    else if (rule && rule.category_id) cat = rule.category_id;
    /* cash taken out at an ATM goes into your cash account: it is not spending */
    /* 1.15: ATM withdrawals are no longer moved to a cash account by themselves (only when you made a remembered payee for it) */
    if (!cat && !transferTo) cat = mem.get(x.payee);
    if (!cat && credit && kind === 'in') cat = cardPay;   /* a payment to the card is not income */
    if (!cat && !credit && kind === 'out' && /\b(visa|master ?card|amex|american express|credit card|card payment)\b/i.test(x.payee + ' ' + (x.memo || ''))) cat = cardPay;   /* paying your card from the bank */
    if (!cat && kind === 'in' && /\binter[eê]ts?\b|\binterest\b/i.test(x.payee + ' ' + (x.memo || ''))) cat = interestCat();
    if (!cat && !transferTo && xlike(x)) cat = cardPay;   /* 2.6: the bank says "transfer": between your accounts, never spending or income (its other side is linked when found) */
    let pair = null;
    if (!dup && !transferTo && !opts.noPairs) {
      const want = x.amount < 0 ? 'in' : 'out', abs = Math.abs(x.amount);
      const xc1 = transferCat(), sign1 = t => xlike(x) || xlike(t) || (xc1 && (t.category_id === xc1 || cat === xc1)), dd = t => Math.abs(dnum(t.date) - dnum(x.date));
      pair = others.filter(t => !pairUsed.has(t.id) && t.kind === want && t.acur === acur && Math.abs(t.amount - abs) < 0.005 && (dd(t) <= 3 || (dd(t) <= 6 && sign1(t))))
        .sort((p1, p2) => dd(p1) - dd(p2))[0] || null;
      if (!pair) pair = others.filter(t => !pairUsed.has(t.id) && t.kind === want && t.acur !== acur && dd(t) <= 6 && sign1(t) && xferRateOk(abs, acur, t.amount, t.acur, x.date))   /* 2.6: between currencies: a transfer sign and about the day's rate */
        .sort((p1, p2) => dd(p1) - dd(p2))[0] || null;
      if (pair) pairUsed.add(pair.id);
    }
    const xc = transferCat(), likely = !!pair && (xlike(x) || xlike(pair) || (xc && (pair.category_id === xc || cat === xc)));   /* 2.2: only with a sign it is a transfer; the same amount alone is not enough */
    const lr = transferTo ? null : [x.payee, nr ? x.memo : null].filter(Boolean).map(raw => linkRule(raw, x.amount, rules)).find(Boolean);   /* 1.56: "=" rules match the exact name, numbers included (unit 112 is not unit 314) */   /* 1.39: a remembered link (a property's condo fees, its taxes…) */
    if (!dup && x.ref && parsed.acctId) {   /* 2.8: this bank account's line is already in ANOTHER account of yours (the file imported there before): skipped unless you say */
      const w = q("SELECT a.name FROM transactions o JOIN accounts a ON a.id = (CASE WHEN o.import_id IN (?,?) THEN o.account_id WHEN o.kind='transfer' THEN o.to_account_id ELSE o.account_id END) WHERE (o.import_id IN (?,?) OR o.import_id2 IN (?,?)) AND a.id<>? LIMIT 1", [iid, olds[1], iid, olds[1], iid, olds[1], accountId])[0];
      if (w) dup = 'elsewhere', x.where = w.name; }
    rows.push(Object.assign({}, x, { iid, dup, kind: transferTo ? 'transfer' : kind, cat: transferTo ? null : cat, transferTo, pair, linkPair: likely, xlike: !pair && !transferTo && xlike(x), link: lr ? lr.link : null }));
  }
  return { rows, account: a };
}
/* writes one statement into one account; the caller wraps it in BEGIN / COMMIT */
function commitImport(parsed, id, prep) {
  prep = prep || prepareImport(parsed, id, {});
  const a = prep.account, now = Date.now(), dates = parsed.txs.map(x => x.date).sort(); let n = 0, newCash = null;
  /* 2.2/2.3: every row this import adds, changes or removes is written down, with its stable id (uid) and how it looked right
     after the import, so "Undo" can put back exactly what was there, and leaves alone anything changed since. */
  const LOG = { ins: [], upd: {}, del: [], bal: [], grp: {} }, run0 = run, lines = []; let curGrp = null;   /* 2.4: changes that belong together (a joined transfer) are undone together or not at all */
  const runL = (sql, params) => { const m = /^\s*(UPDATE|DELETE FROM) transactions SET?[\s\S]*WHERE id=\?/i.exec(sql) || /^\s*DELETE FROM transactions WHERE id=\?/i.exec(sql);
    if (m && params && params.length) { const tid = params[params.length - 1], old = q('SELECT * FROM transactions WHERE id=?', [tid])[0];
      if (old) { if (/^\s*DELETE/i.test(sql)) { if (!LOG.ins.includes(tid)) { LOG.del.push(old); if (curGrp) LOG.grp['d' + old.uid] = curGrp; } } else if (!(tid in LOG.upd) && !LOG.ins.includes(tid)) { LOG.upd[tid] = old; if (curGrp) LOG.grp['u' + old.uid] = curGrp; } } }
    const r = run0(sql, params);
    if (/^\s*INSERT INTO transactions/i.test(sql)) { const nid = q('SELECT last_insert_rowid() id')[0].id; LOG.ins.push(nid); if (curGrp) LOG.grp['i' + nid] = curGrp; }
    if (/^\s*INSERT INTO account_balances/i.test(sql)) LOG.bal.push(q('SELECT last_insert_rowid() id')[0].id);
    return r; };
  /* 2.3: a bank line confirms one leg: that leg takes the bank's day (your typed day is kept in plan_date) and, when you said
     it is the same, the bank's amount. A transfer's arriving leg: its own day (to_date), amount (to_amount) and bank id (import_id2). */
  const confirmLeg = (t, r, takeAmount) => { const abs = Math.abs(r.amount), C = (a && a.currency) || home();
    if (t.kind === 'transfer' && t.to_account_id === id && t.account_id !== id) {
      const cur0 = t.to_amount > 0 ? t.to_amount : null;
      runL('UPDATE transactions SET import_id2=?, to_date=?, to_amount=?, to_est=NULL WHERE id=?', [r.iid, r.date !== t.date ? r.date : null, takeAmount || cur0 == null || Math.abs(cur0 - abs) >= 0.0005 ? abs : cur0, t.id]); return; }
    const notes = [], kind = t.kind === 'transfer' ? t.kind : takeAmount ? (r.amount < 0 ? 'out' : 'in') : t.kind;   /* 2.4: the bank's direction too */
    if (takeAmount && Math.abs(t.amount - abs) >= 0.0005) notes.push('amount from the bank (you had ' + money(t.amount, C) + ')');
    if (kind !== t.kind) notes.push('direction from the bank (you had ' + (t.kind === 'in' ? 'money in' : 'money out') + ')');
    /* the bank id is always kept: in import_id, or beside an MMEX / expected-entry id in import_id2 */
    const idCol = !t.import_id ? 'import_id' : (t.kind !== 'transfer' && !t.import_id2 ? 'import_id2' : null);
    runL(`UPDATE transactions SET ${idCol ? idCol + '=?, ' : ''}bank_ok=2, kind=?, date=?, plan_date=?, amount=?, note=? WHERE id=?`,
      (idCol ? [r.iidUsed || r.iid] : []).concat([kind, r.date, r.date !== t.date ? (t.plan_date || t.date) : t.plan_date, takeAmount ? abs : t.amount, notes.length ? ((t.note ? t.note + ' · ' : '') + notes.join(' · ')).slice(0, 200) : t.note, t.id])); };
  if (!+getSetting('sim_since', '0')) setSetting('sim_since', String(now));   /* 1.35: then ask about look-alike payee names */
  let impSkip = 0; const SKIPPED = [];
  for (const r of prep.rows) {
    if (r.dup === 'elsewhere' && prep.elsewhereOk) r.dup = false;   /* you said: add them here too */
    if (r.dup === 'elsewhere') { lines.push([{ date: r.date, amount: r.amount, payee: r.payee0 || r.payee, memo: r.memo || '', ref: r.ref || null, text: r.line || null, row: r.row != null ? r.row : null, file: parsed.digest || null, format: parsed.format || null }, 'already in ' + r.where, null, r.iid]); continue; }
    const SN = { ins: LOG.ins.length, del: LOG.del.length, bal: LOG.bal.length, upd: Object.keys(LOG.upd), grp: Object.keys(LOG.grp), lines: lines.length, n };
    db.exec('SAVEPOINT impline');
    try {
    const rawLine = { date: r.date, amount: r.amount, payee: r.payee0 || r.payee, memo: r.memo || '', ref: r.ref || null, num: r.num || null, text: r.line || null, row: r.row != null ? r.row : null, file: parsed.digest || null, format: parsed.format || null }; let status = '', tid = null;
    if (r.dup === 'match' && r.rentExp) {   /* 1.62: the expected rent arrived: it becomes the real one, with the bank's date and amount */
      const t = q('SELECT note FROM transactions WHERE id=?', [r.matchId])[0] || {};
      runL('UPDATE transactions SET nobal=NULL, bank_ok=2, import_id2=?, date=?, amount=?, note=? WHERE id=?', [r.iid, r.date, Math.abs(r.amount), String(t.note || '').replace(/^Expected:? ?/, '').replace(/^\w/, ch => ch.toUpperCase()), r.matchId]);
      lines.push([rawLine, 'confirmed expected', r.matchId, r.iid]); continue; }
    if (r.dup === 'match') {   /* your own entry, now confirmed by the bank */
      const t = q('SELECT * FROM transactions WHERE id=?', [r.matchId])[0]; if (t) confirmLeg(t, r, false);
      lines.push([rawLine, 'confirmed yours', r.matchId, r.iid]); continue; }
    if (r.dup === 'maybe' && r.same === true && r.inFileConflict) { lines.push([rawLine, 'one line (you said): the other line with this bank id was used', null, r.iid]); continue; }
    if (r.dup === 'maybe' && r.same === true && r.maybe && r.signFlip && r.maybe.kind === 'transfer') r.same = false;   /* a transfer cannot turn the other way: kept as its own line */
    if (r.dup === 'maybe' && r.same === true && r.maybe) {   /* only when YOU said it is the same */
      const t = q('SELECT * FROM transactions WHERE id=?', [r.maybe.id])[0];
      if (t && !r.fp) confirmLeg(t, r, true);   /* yours, or a bank line whose bank now gives another version: the file's version */
      lines.push([rawLine, r.fp ? 'same as before (no bank id)' : r.conflict ? 'new version of a bank line' : 'same as yours', r.maybe.id, r.iid]); continue; }
    if (r.dup && r.dup !== 'maybe') { lines.push([rawLine, 'already imported', null, r.iid]); continue; }
    /* a possible duplicate you did not call "the same" is kept: a bank line is never dropped without your say */
    /* 2.4: a second real line gets the next free occurrence of the same id (stable: the same file later finds both), and the choice is recorded */
    const taken = k => q('SELECT 1 FROM transactions WHERE (account_id=? OR to_account_id=?) AND (import_id=? OR import_id2=?)', [id, id, k, k]).length || prep.rows.some(o => o !== r && o.iidUsed === k);
    let iid = r.iid;
    if (r.dup === 'maybe' && r.fp) { const m = /^(.*\|)(\d+)$/.exec(r.iid); let k = m ? +m[2] : 1; while (taken(m ? m[1] + k : r.iid + '|' + k)) k++; iid = m ? m[1] + k : r.iid + '|' + k; }
    else if (r.dup === 'maybe' && r.conflict) { let k = 2; while (taken(r.iid + '~' + k)) k++; iid = r.iid + '~' + k; }
    r.iidUsed = iid;
    let from = id, to = null;
    if (r.transferTo) {
      const dest = r.transferTo;
      const dc = dest && dest !== 'new' ? (q('SELECT currency FROM accounts WHERE id=?', [dest])[0] || {}).currency || home() : null;
      if (!dest || dest === 'new') { r.kind = r.amount < 0 ? 'out' : 'in'; r.transferTo = null; }   /* 1.15: never makes a cash account by itself */
      else if (dc !== ((a && a.currency) || home())) {   /* 2.4: another currency: only THIS side is known (the bank's line, its real amount); the other side is linked when it shows up */
        r.kind = r.amount < 0 ? 'out' : 'in'; r.cat = transferCat(); r.memo = ((r.memo ? r.memo + ' · ' : '') + `transfer ${r.amount < 0 ? 'to' : 'from'} ${(q('SELECT name FROM accounts WHERE id=?', [dest])[0] || {}).name || 'another account'}: the other side is not linked yet`).slice(0, 200); r.transferTo = null; }
      else if (r.amount < 0) { from = id; to = dest; } else { from = dest; to = id; }
    }
    if (r.pair && r.linkPair) {   /* 1.19: one transfer instead of two entries */
      curGrp = 'g' + r.iid;
      const note = [r.payee, r.pair.payee].filter(Boolean).filter((v, k, arr) => arr.indexOf(v) === k).join(' · ').slice(0, 200);
      /* each side keeps its own day and its own bank evidence (to_date, import_id2); the joined entry is kept as it was (tx_sources) */
      if (r.amount < 0) {
        const pr = q('SELECT * FROM transactions WHERE id=?', [r.pair.id])[0];
        runL('DELETE FROM transactions WHERE id=?', [r.pair.id]);   /* 2.6: first, so its bank id moves into the transfer */
        runL("INSERT INTO transactions(account_id,date,kind,amount,category_id,payee,note,to_account_id,to_date,to_amount,created,import_id,import_id2,bank_ok) VALUES(?,?,'transfer',?,NULL,?,?,?,?,?,?,?,?,2)",
          [id, r.date, Math.abs(r.amount), String(r.payee || '').slice(0, 120), note, r.pair.account_id, r.pair.date !== r.date ? r.pair.date : null, Math.abs(r.pair.amount - Math.abs(r.amount)) >= 0.0005 ? r.pair.amount : null, now, iid, r.pair.import_id || null]);
        tid = q('SELECT last_insert_rowid() id')[0].id;
        if (pr) run0('INSERT INTO tx_sources(tx_uid,raw,why,created) VALUES((SELECT uid FROM transactions WHERE id=?),?,?,?)', [tid, JSON.stringify(pr), 'joined into a transfer by a bank import', now]);
      } else { runL("UPDATE transactions SET kind='transfer', to_account_id=?, to_date=?, to_amount=?, category_id=NULL, note=?, import_id2=? WHERE id=?", [id, r.date !== r.pair.date ? r.date : null, Math.abs(r.pair.amount - Math.abs(r.amount)) >= 0.0005 ? Math.abs(r.amount) : null, note, iid, r.pair.id]); tid = r.pair.id; }
      curGrp = null; lines.push([rawLine, 'transfer joined', tid, iid]); n++; continue;
    }
    const toSide = to === id;   /* money came in from a remembered account: the bank line belongs to the receiving side */
    runL('INSERT INTO transactions(account_id,date,kind,amount,category_id,payee,note,to_account_id,link,recurring_id,created,import_id,import_id2,bank_ok) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [from, r.date, r.kind, Math.abs(r.amount), r.cat, String(r.payee || '').slice(0, 120), (r.memo || '').slice(0, 200), to, r.kind === 'transfer' ? null : r.link || null, null, now, toSide ? null : iid, toSide ? iid : null, toSide ? null : 2]); n++;
    lines.push([rawLine, 'added', q('SELECT last_insert_rowid() id')[0].id, iid]);
    } catch (e) {   /* 2.8: this one line is put back as it was; the rest of the file is imported */
      db.exec('ROLLBACK TO impline'); LOG.ins.length = SN.ins; LOG.del.length = SN.del; LOG.bal.length = SN.bal; lines.length = SN.lines; n = SN.n;
      for (const k of Object.keys(LOG.upd)) if (!SN.upd.includes(k)) delete LOG.upd[k]; for (const k of Object.keys(LOG.grp)) if (!SN.grp.includes(k)) delete LOG.grp[k];
      impSkip++; SKIPPED.push((r.payee0 || r.payee || '') + ' ' + r.date + ': ' + e.message);
      lines.push([{ date: r.date, amount: r.amount, payee: r.payee0 || r.payee, text: r.line || null, file: parsed.digest || null }, 'not saved: ' + e.message, null, r.iid]);
    } finally { db.exec('RELEASE impline'); }
  }
  if (newCash) toastLater = 'A "Cash in hand" account was made for your ATM withdrawals.';
  if (impSkip) toastLater = `${impSkip} line${impSkip > 1 ? 's were' : ' was'} not saved (already in the app); the rest is imported.`;
  /* 2.3: the file's OPENING balance starts a new account (or one with nothing before the file): never a guessed 0. If the account
     already has a starting balance or older entries, it is not used (no double counting). */
  if (parsed.opening != null && (dates.length || parsed.openDate)) {   /* 2.4: also a file with only balances */
    const first = dates[0] || dstr(dnum(parsed.openDate) + 1), od = parsed.openDate && parsed.openDate < first ? parsed.openDate : dstr(dnum(first) - 1);
    const older = q('SELECT COUNT(*) n FROM transactions WHERE (account_id=? OR to_account_id=?) AND date<? AND created<>?', [id, id, first, now])[0].n;
    const start = q('SELECT COUNT(*) n FROM account_balances WHERE account_id=? AND (compare IS NULL OR compare=0) AND date<=?', [id, first])[0].n;
    if (!older && !start) runL('INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(?,?,?,?,?)', [id, od, a.type === 'credit' ? -parsed.opening : parsed.opening, 'Opening balance (from the bank file)', now - 1]);
  }
  if (parsed.balance != null) {
    /* signed as the bank gives it (minus = owed on a card): a card's check holds what is owed, so a card in credit (+) is kept as credit */
    const bd = parsed.balDate || dates[dates.length - 1] || today(), bv = a.type === 'credit' ? (parsed.balance ? -parsed.balance : 0) : parsed.balance;
    if (!q('SELECT id FROM account_balances WHERE account_id=? AND date=? AND ABS(balance-?)<0.0005', [id, bd, bv]).length)
      runL('INSERT INTO account_balances(account_id,date,balance,note,created,compare,cov_from) VALUES(?,?,?,?,?,1,?)', [id, bd, bv, 'From the bank file', now + 1, dates[0] || parsed.openDate || bd]);   /* compared only, never resets your balance */
  }
  for (const rj of parsed.rejected || []) lines.push([rj, 'could not be read: ' + (rj.why || ''), null, null]);
  const snapRow = i => q('SELECT * FROM transactions WHERE id=?', [i])[0] || null;
  const ins = LOG.ins.map(i => ({ id: i, after: snapRow(i) })).filter(x => x.after).map(x => Object.assign(x, { g: LOG.grp['i' + x.id] || null }));
  const upd = Object.values(LOG.upd).map(o => ({ before: o, after: snapRow(o.id), g: LOG.grp['u' + o.uid] || null }));
  const del = LOG.del.map(o => Object.assign({}, o, { __g: LOG.grp['d' + o.uid] || null }));
  const bal = LOG.bal.map(i => q('SELECT * FROM account_balances WHERE id=?', [i])[0]).filter(Boolean);   /* 2.4: balance checks by uid, with how they looked */
  const accts = [...new Set([id].concat(ins.map(x => x.after.to_account_id), ins.map(x => x.after.account_id), upd.map(x => x.before.account_id), upd.map(x => x.before.to_account_id), del.map(o => o.account_id), del.map(o => o.to_account_id)).filter(Boolean))];
  try { keepBankFile(parsed); } catch (e) {}
  run0('INSERT INTO import_batches(created,account_id,file,n,a,b,changes,gen) VALUES(?,?,?,?,?,?,?,?)', [now, id, parsed.format || '', n, dates[0] || null, dates[dates.length - 1] || null, JSON.stringify({ v: 4, ins, upd, del, bal, accts, digest: parsed.digest || null }), getSetting('dbgen', '')]);
  const bid = q('SELECT last_insert_rowid() id')[0].id;
  for (const [raw, st, txid, iid] of lines) run0('INSERT INTO bank_lines(batch_id,account_id,iid,raw,status,tx_uid,created) VALUES(?,?,?,?,?,(SELECT uid FROM transactions WHERE id=?),?)', [bid, id, iid, JSON.stringify(raw), st, txid, now]);
  return n;
}
/* a file with several accounts (chequing, savings, credit cards): each part goes to its own account */
function parseOfxAll(t) {
  const parts = [], re = /<(CC)?STMTRS>([\s\S]*?)(?:<\/(?:CC)?STMTRS>|(?=<(?:CC)?STMTRS>)|$)/gi; let m;
  while ((m = re.exec(t))) { const p = parseOfx((m[1] ? '<CCSTMTRS>' : '<STMTRS>') + m[2]); p.kindHint = (ofxTag(m[2], 'ACCTTYPE') || '').toUpperCase(); parts.push(p); }
  return parts.length ? parts : [parseOfx(t)];
}
let toastLater = '';
const tail4 = s => s ? '…' + String(s).replace(/\s/g, '').slice(-4) : '';
function multiReview(parts) {
  let map = {}; try { map = JSON.parse(getSetting('import_map', '{}')) || {}; } catch (e) { map = {}; }
  const accts = () => q('SELECT * FROM accounts ORDER BY abc(name)').filter(a => acctOpen(a) || Object.values(map).includes(a.id));
  /* 2.2: a part only goes where it fits: same currency, a card to a card; the remembered place is checked again each time */
  const mkey = p => (p.inst || '') + '/' + (p.acctId || '') + '|' + (p.currency || '') + '|' + (p.credit ? 'cc' : 'bank');
  const fits = (p, a) => a && (!p.currency || !a.currency || p.currency === a.currency) && (!!p.credit === (a.type === 'credit'));
  const guess = p => { const m = map[mkey(p)] || map[(p.acctId || '') + '|' + (p.currency || '') + '|' + (p.credit ? 'cc' : 'bank')] || (!p.inst && map[p.acctId]), a = m && accts().find(x => x.id === m); return a && fits(p, a) ? String(m) : 'new'; };
  const label = p => (p.credit ? 'Credit card' : p.kindHint === 'SAVINGS' ? 'Savings' : p.kindHint === 'CREDITLINE' ? 'Line of credit' : 'Chequing') + ' ' + tail4(p.acctId);
  openSheet(`<h2>Import ${parts.length} accounts</h2><p class="sub">Your bank put several accounts in this file. Choose where each one goes; the app remembers it for next time.</p>
    ${parts.map((p, i) => `<div class="mpart"><div class="mph"><b>${esc(label(p))}</b> <span class="sub">${p.txs.length} transaction${p.txs.length === 1 ? '' : 's'}${p.balance != null ? ' · balance ' + money(p.credit ? Math.abs(p.balance) : p.balance, p.currency || home()) + (p.credit ? (p.balance > 0 ? ' in credit' : ' owed') : '') : ''}</span></div>
      <select name="to${i}"><option value="new">New account: ${esc(label(p))}</option><option value="skip">Skip this one</option>${accts().map(a => `<option value="${a.id}">${esc(a.name)}${a.type === 'credit' ? ' (credit card)' : ''}</option>`).join('')}</select>
      <div class="sub mps" id="mps${i}"></div></div>`).join('')}
    <div class="btns"><button class="btn" data-f="go">Import all</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    parts.forEach((p, i) => { box.querySelector(`[name=to${i}]`).value = guess(p); });
    const show = () => parts.forEach((p, i) => { const v = box.querySelector(`[name=to${i}]`).value, el = box.querySelector('#mps' + i);
      if (v === 'skip') el.textContent = 'Not imported.';
      else if (v === 'new') el.textContent = `A new account is made with all ${p.txs.length}.`;
      else { const a = q('SELECT * FROM accounts WHERE id=?', [+v])[0], used2 = parts.filter((p2, k) => k !== i && box.querySelector(`[name=to${k}]`).value === v).length;
        if (!fits(p, a)) { el.innerHTML = `<b class="down">Does not fit: ${p.currency && a.currency && p.currency !== a.currency ? `the file is in ${esc(p.currency)}, the account in ${esc(a.currency)}` : p.credit ? 'this is a credit card, the account is not' : 'this is not a credit card, the account is'}. Choose another.</b>`; return; }
        if (used2) { el.innerHTML = '<b class="down">Two parts of the file cannot go into the same account. Choose another.</b>'; return; }
        const pr = prepareImport(p, +v, {}), fresh = pr.rows.filter(r => !r.dup).length, mb = pr.rows.filter(r => r.dup === 'maybe').length, els = pr.rows.filter(r => r.dup === 'elsewhere'), ew = els.length ? ` <b class="down">${els.length} already in ${esc(els[0].where)}: skipped. Is ${esc(els[0].where)} the right account for it?</b>` : '';
        el.innerHTML = mb ? `${fresh} new, ${pr.rows.length - fresh - mb - els.length} already there. <b>${mb} may already be in the app:</b> after “Import all”, you see ${mb > 1 ? 'them' : 'it'} and choose: the same, or new.` + ew : `${fresh} new, ${pr.rows.length - fresh - els.length} already there.` + ew; } });
    box.onchange = show; show();
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      let n = 0, accN = 0; const done = [];
      db.exec('BEGIN');
      try {
        const bads = parts.map((p, i) => { const v = box.querySelector(`[name=to${i}]`).value; if (v === 'skip' || v === 'new') return null; const a = q('SELECT * FROM accounts WHERE id=?', [+v])[0];
          if (!fits(p, a) || parts.some((p2, k) => k !== i && box.querySelector(`[name=to${k}]`).value === v)) return 'fit'; return prepareImport(p, +v, {}).rows.some(r => r.dup === 'maybe') ? 'maybe' : null; });
        if (bads.includes('fit')) { db.exec('ROLLBACK'); return bad('One part does not fit the account chosen for it (see the red line). Nothing was imported.'); }
        PENDING_PARTS = []; PENDING_ASK = [];
        parts.forEach((p, i) => { let v = box.querySelector(`[name=to${i}]`).value; if (v === 'skip') return; if (bads[i] === 'maybe') { PENDING_PARTS.push({ p, v: +v }); return; }   /* 2.7: asked line by line right after */
          if (v === 'new') { run('INSERT INTO accounts(name,type,currency,owners,share_pct) VALUES(?,?,?,1,100)', [label(p), p.credit ? 'credit' : p.kindHint === 'SAVINGS' ? 'savings' : 'chequing', p.currency || home()]); v = q('SELECT last_insert_rowid() id')[0].id; }
          n += commitImport(p, +v); accN++; done.push(+v); if (p.acctId) map[mkey(p)] = +v; });
        db.exec('COMMIT');
      } catch (err) { db.exec('ROLLBACK'); return bad('Import failed: ' + err.message); }
      setSetting('import_map', JSON.stringify(map)); save(); closeSheet(); offerTransfersSoon();
      const diffs = done.map(id => lastReconText(id)).filter(s => s.includes('differs')).length;
      toast(`${n} transaction${n === 1 ? '' : 's'} imported into ${accN} account${accN === 1 ? '' : 's'}`);
      state.tab = 'accounts'; state.accountId = null; render(); view().scrollTop = 0;
      if (PENDING_PARTS.length) { PENDING_ASK = done.slice(); const x = PENDING_PARTS.shift(); setTimeout(() => importReview(x.p, x.v), 500); } else setTimeout(() => bankBalanceAsk(done), 500); };
  });
}
/* ---- remembered payees ----
   Every time you give a payee a category (one transaction or several), the app remembers it as a rule;
   turning a withdrawal into a transfer to an account (ATM -> Cash in hand) is remembered too.
   Imports use the rules first. You can see, change and delete them under Cash flow > Categories. */
const ATM_RE = /\b(atm|abm|gab|retrait|guichet|withdrawal|cash withdrawal|wdl)\b/i;
function payeeRules() { return q('SELECT * FROM payee_rules ORDER BY LENGTH(pattern) DESC'); }
function matchRule(payee, rules, want) {   /* want: 'name' = a rule that renames; otherwise one that gives a category or an account */
  const n = normPayee(payee); if (!n) return null;
  if (want === 'name') return (rules || payeeRules()).find(r => r.name && (n === r.pattern || n.startsWith(r.pattern + ' '))) || null;   /* a name: the same words, or those words first */
  return (rules || payeeRules()).find(r => (r.category_id || r.to_account_id) && (n === r.pattern || (r.pattern.length >= 4 && n.includes(r.pattern)))) || null;
}
/* 1.35: remember that a bank description is shown under a cleaner name */
function learnName(raw, name) {
  const pat = normPayee(raw); if (!pat || pat.length < 2 || !name) return;
  const ex = q('SELECT id FROM payee_rules WHERE pattern=?', [pat])[0];
  if (ex) run('UPDATE payee_rules SET name=? WHERE id=?', [name, ex.id]); else run('INSERT INTO payee_rules(pattern,name,created) VALUES(?,?,?)', [pat, name, Date.now()]);
}
function learnRule(payee, catId, toAcct) {
  const pat = normPayee(payee); if (!pat || pat.length < 2 || (!catId && !toAcct)) return;
  const ex = q('SELECT id FROM payee_rules WHERE pattern=?', [pat])[0];
  if (ex) run('UPDATE payee_rules SET category_id=?, to_account_id=? WHERE id=?', [catId || null, toAcct || null, ex.id]);
  else run('INSERT INTO payee_rules(pattern,category_id,to_account_id,created) VALUES(?,?,?,?)', [pat, catId || null, toAcct || null, Date.now()]);
}
function cashAccount(exceptId) { return q("SELECT * FROM accounts WHERE type='cash' AND id<>? ORDER BY id LIMIT 1", [exceptId || -1])[0] || null; }
/* the last day of what you entered yourself or brought from MMEX: bank lines up to that day are already there */
function lastOwnDate(accountId) { const r = q("SELECT MAX(date) d FROM transactions WHERE (account_id=? OR to_account_id=?) AND (import_id IS NULL OR import_id LIKE 'mmex:%')", [accountId, accountId])[0]; return r && r.d; }
function transferCat() { const r = cats().rows.find(c => !c.parent_id && c.name === 'Transfers & card payments'); return r ? r.id : null; }
/* ---- the screens ---- */
let LAST_FILE = null;
function keepBankFile(parsed) {   /* 2.6: the original file, byte for byte, with its fingerprint; the same file twice is kept once */
  const F = LAST_FILE; if (!F || Date.now() - F.at > 6 * 3600e3 || (parsed.digest && parsed.digest !== F.digest)) return null;
  parsed.digest = F.digest;
  run('INSERT OR IGNORE INTO bank_files(digest,name,fmt,size,b64,created) VALUES(?,?,?,?,?,?)', [F.digest, F.name || null, parsed.format || null, F.size, F.b64, Date.now()]);
  return F.digest;
}
async function saveBankFile(digest) {
  const f = q('SELECT * FROM bank_files WHERE digest=?', [digest])[0]; if (!f) return toast('This import has no file kept (imported before 2.6)');
  const r = await native('exportDb', { b64: f.b64, name: f.name || ('bank-file-' + new Date(f.created).toISOString().slice(0, 10) + '.' + ({ OFX: 'ofx', QFX: 'qfx', CSV: 'csv', QIF: 'qif', MT940: 'sta', CAMT: 'xml' }[(f.fmt || '').toUpperCase()] || 'txt')) });
  if (r && r.error) bad('Could not save: ' + r.error); else if (r && (r.ok || r.path)) toast('Saved: the file exactly as your bank gave it');
}
async function bankImport(accountId) {
  if (!q('SELECT COUNT(*) n FROM accounts')[0].n) return toast('First add the account (Assets › Accounts), then import its bank file.');
  const r = await native('importDb', { title: 'Choose the file from your bank', filter: 'bank' });
  if (!r.b64) { if (r.error) toast('Could not open the file: ' + r.error); return; }
  const bytes = b64ToBytes(r.b64);
  LAST_FILE = null; try { const d = await crypto.subtle.digest('SHA-256', bytes); LAST_FILE = { digest: [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join(''), b64: r.b64, name: r.name || '', size: bytes.length, at: Date.now() }; } catch (e) {}   /* 2.6: the file as it came, kept when you import it */
  if (isZip(bytes)) { let rows; try { rows = await sheetRows(bytes); } catch (e) { return bad('Could not read this spreadsheet: ' + e.message); }   /* 1.60: Excel (.xlsx) and LibreOffice (.ods) */
    if (rows.length < 2) return toast('No rows found in this spreadsheet.'); return csvMapForm(rows.map(r => r.map(x => String(x == null ? '' : x))), accountId, bytes[30] === 0x6d && new TextDecoder().decode(bytes.slice(30, 38)) === 'mimetype' ? 'LibreOffice' : 'Excel'); }
  const t = bankText(bytes);
  let parsed;
  if (/camt\.05[234]|<BkToCstmrStmt|<BkToCstmrAcctRpt/i.test(t)) { let parts; try { parts = parseCamt(t); } catch (e) { return bad('Could not read this CAMT file: ' + e.message); }   /* 1.60: CAMT.053 */
    parts = parts.filter(p => p.txs.length || p.balance != null); if (!parts.length) return toast('No transactions found in this file.'); if (parts.length > 1) return multiReview(parts); parsed = parts[0]; }
  else if (/^:20:/m.test(t) && /^:6[012]/m.test(t)) { const parts = parseMt940(t); if (!parts.length) return toast('No transactions found in this file.'); if (parts.length > 1) return multiReview(parts); parsed = parts[0]; }   /* 1.60: MT940 */
  else if (/<OFX>|OFXHEADER/i.test(t)) { const parts = parseOfxAll(t).filter(p => p.txs.length || p.balance != null); if (parts.length > 1) return multiReview(parts); parsed = parts[0] || parseOfx(t); }
  else if (/^\s*!Type:/i.test(t)) parsed = parseQif(t);
  else { const rows = csvRows(t); if (rows.length < 1) return toast('This file has no transactions in it.'); return csvMapForm(rows, accountId); }
  if (!parsed.txs.length && parsed.balance == null && parsed.opening == null && !(parsed.rejected || []).length) return toast('No transactions found in this file.');   /* 2.4: a file with only a balance is fine */
  try { const d = await crypto.subtle.digest('SHA-256', bytes); parsed.digest = [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join(''); } catch (e) {}   /* 2.4: the file's own fingerprint, kept with the import */
  importReview(parsed, accountId);
}
function csvMapForm(rows, accountId, fmt) {
  const g0 = guessCsv(rows), sig = 'csvmap:' + (g0.hasHeader ? rows[0].join('|').toLowerCase() : 'cols' + Math.max(...rows.map(r => r.length)));
  let saved = null; try { saved = JSON.parse(getSetting(sig, 'null')); } catch (e) { saved = null; }
  const g = Object.assign(g0, saved || {}), head = g.hasHeader ? rows[0] : rows[0].map((_, i) => 'Column ' + (i + 1));
  const opt = (sel, none) => (none ? `<option value="-1">${none}</option>` : '') + head.map((h, i) => `<option value="${i}"${i === sel ? ' selected' : ''}>${esc(h || 'Column ' + (i + 1))}${g.hasHeader ? '' : ' (' + esc(String(rows[0][i] || '').slice(0, 18)) + ')'}</option>`).join('');
  const two = g.amount < 0;
  openSheet(`<h2>Which column is which?</h2><p class="sub">The app guessed from your file; correct anything that is wrong. It is remembered for next time.</p>
    <div class="f2"><label class="f"><span>Date</span><select name="date">${opt(g.date)}</select></label><label class="f"><span>Date written as</span><select name="df"><option value="0"${g.dayFirst ? '' : ' selected'}>month / day</option><option value="1"${g.dayFirst ? ' selected' : ''}>day / month</option></select></label></div>
    <div class="f2"><label class="f"><span>Description</span><select name="desc">${opt(g.desc)}</select></label><label class="f"><span>More description</span><select name="desc2">${opt(g.desc2 == null ? -1 : g.desc2, 'none')}</select></label></div>
    <div class="freqs" style="grid-template-columns:1fr 1fr"><label class="freqo"><input type="radio" name="mode" value="one"${two ? '' : ' checked'}><span>One amount column</span></label><label class="freqo"><input type="radio" name="mode" value="two"${two ? ' checked' : ''}><span>Money out / in</span></label></div>
    <div id="m-one"><label class="f"><span>Amount</span><select name="amount">${opt(Math.max(0, g.amount))}</select></label>
      <label class="switch"><span>Spending is shown as a positive number</span><input type="checkbox" name="flip"${g.flip ? ' checked' : ''}></label></div>
    <div id="m-two" class="f2"><label class="f"><span>Money out</span><select name="out">${opt(g.out, 'none')}</select></label><label class="f"><span>Money in</span><select name="inn">${opt(g.inn, 'none')}</select></label></div>
    <label class="f"><span>Balance (optional)</span><select name="bal">${opt(g.bal, 'none')}</select></label>
    <div id="csv-prev" class="preview"></div>
    <div class="btns"><button class="btn" data-f="next">Next</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    const read = () => { const d = formData(box), m = (box.querySelector('[name=mode]:checked') || {}).value;
      return { hasHeader: g.hasHeader, date: +d.date, desc: +d.desc, desc2: +d.desc2, dayFirst: d.df === '1', amount: m === 'one' ? +d.amount : -1, out: m === 'two' ? +d.out : -1, inn: m === 'two' ? +d.inn : -1, bal: +d.bal, flip: m === 'one' && box.querySelector('[name=flip]').checked }; };
    const show = () => { const m = (box.querySelector('[name=mode]:checked') || {}).value;
      box.querySelector('#m-one').style.display = m === 'one' ? '' : 'none'; box.querySelector('#m-two').style.display = m === 'two' ? '' : 'none';
      const p = csvToTxs(rows, read()), H = home();
      box.querySelector('#csv-prev').innerHTML = p.txs.length ? `<b>${p.txs.length}</b> transactions found. First ones:<br>` + p.txs.slice(0, 4).map(x => `${fmtDate(x.date)} · ${esc(x.payee.slice(0, 28))} · <span class="${x.amount < 0 ? 'down' : 'up'}">${x.amount < 0 ? '−' : '+'}${money(Math.abs(x.amount), H)}</span>`).join('<br>') : '<span class="down">No transactions with these columns.</span>'; };
    box.oninput = show; box.onchange = show; show();
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      const mp = read(), p = csvToTxs(rows, mp); if (!p.txs.length) return bad('No transactions with these columns.');
      setSetting(sig, JSON.stringify(mp)); if (fmt) p.format = fmt;
      importReview(p, accountId); };
  });
}
let PENDING_PARTS = [], PENDING_ASK = [];   /* 2.7: accounts of a several-account file with lines to ask about, one after the other */
function importReview(parsed, accountId) {
  let map0 = {}; try { map0 = JSON.parse(getSetting('import_map', '{}')) || {}; } catch (e) { map0 = {}; }
  const accts = q('SELECT * FROM accounts ORDER BY abc(name)').filter(a => acctOpen(a) || a.id === +accountId || a.id === (parsed.acctId && map0[parsed.acctId]));
  let map = {}; try { map = JSON.parse(getSetting('import_map', '{}')) || {}; } catch (e) { map = {}; }
  let acc = accountId || (parsed.acctId && (map[(parsed.inst || '') + '/' + parsed.acctId] || (!parsed.inst && map[parsed.acctId]))) || (accts.find(a => parsed.credit ? a.type === 'credit' : a.type !== 'credit') || accts[0]).id;
  if (!accts.some(a => a.id === +acc)) acc = accts[0].id;
  const dates = parsed.txs.map(x => x.date).sort();
  openSheet(`<h2>Import ${parsed.format} file</h2>
    <label class="f"><span>Into which account?</span><select name="acct">${accts.map(a => `<option value="${a.id}"${a.id === +acc ? ' selected' : ''}>${esc(a.name)}${a.type === 'credit' ? ' (credit card)' : ''}</option>`).join('')}</select></label>
    <div id="imp-sum"></div>
    <div class="btns"><button class="btn" data-f="go">Import</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    let prep = null, lastAcct = null, pairChoice = {}, mbChoice = {}, elseOk = false;
    const show = () => {
      const id = +box.querySelector('[name=acct]').value;
      if (id !== lastAcct) { lastAcct = id; pairChoice = {}; mbChoice = {}; box.querySelectorAll('[data-pairx]').forEach(x => x.remove()); }
      box.querySelectorAll('[data-mbx]:checked').forEach(x => { mbChoice[+x.dataset.mbx] = x.value; });
      prep = prepareImport(parsed, id, {});
      box.querySelectorAll('[data-pairx]').forEach(x => { pairChoice[+x.dataset.pairx] = x.checked; });
      prep.rows.forEach((r, i) => { if (r.pair && i in pairChoice) r.linkPair = pairChoice[i]; });
      prep.rows.forEach((r, i) => { if (r.dup === 'maybe' && mbChoice[i]) { r.same = mbChoice[i] === 'same'; r.include = mbChoice[i] === 'new'; } });
      const maybes = prep.rows.map((r, i) => [r, i]).filter(([r]) => r.dup === 'maybe'), before = 0, open = maybes.filter(([r]) => !r.same && !r.include).length, older = prep.rows.filter(r => !r.dup && r.older).length;
      { const ek = box.querySelector('[data-elseok]'); if (ek) elseOk = ek.checked; } prep.elsewhereOk = elseOk;
      const els = prep.rows.filter(r => r.dup === 'elsewhere'), elsAt = [...new Set(els.map(r => r.where))];
      const a = prep.account, c = a.currency || home(), fresh = prep.rows.filter(r => !r.dup), dup = prep.rows.length - fresh.length - maybes.length - before - els.length;
      const guessed = fresh.filter(r => r.cat || r.transferTo).length, atm = fresh.filter(r => r.transferTo).length, cashA = cashAccount(id);
      box.querySelector('#imp-sum').innerHTML = `<div class="ie3"><div class="stat"><div class="k">New</div><div class="v">${fresh.length}</div></div><div class="stat"><div class="k">Already here</div><div class="v">${dup}</div></div><div class="stat"><div class="k">Categorised</div><div class="v">${guessed}</div></div></div>
        <p class="sub" style="margin:8px 0">${fmtDate(dates[0])} to ${fmtDate(dates[dates.length - 1])}${parsed.balance != null ? ` · balance in the file: <b>${money(a.type === 'credit' ? Math.abs(parsed.balance) : parsed.balance, c)}</b>${a.type === 'credit' ? (parsed.balance > 0 ? ' in credit (as the file gives it)' : ' owed') : ''} on ${fmtDate(parsed.balDate || dates[dates.length - 1])}` : ''}</p>
        ${els.length ? `<div class="warn"><b>${els.length} line${els.length > 1 ? 's of this file are' : ' of this file is'} already in ${elsAt.map(esc).join(', ')}</b>: this bank account was imported there before. Is it the right account? If so, choose ${esc(elsAt[0])} above. Otherwise ${els.length > 1 ? 'they are' : 'it is'} skipped here, so nothing is counted twice.<label class="switch" style="padding:6px 0 0"><span>Add ${els.length > 1 ? 'them' : 'it'} here anyway</span><input type="checkbox" data-elseok="1"${elseOk ? ' checked' : ''}></label></div>` : ''}
        ${parsed.currency && a.currency && parsed.currency !== a.currency ? `<div class="warn">The file is in ${esc(parsed.currency)} but this account is in ${esc(a.currency)}.</div>` : ''}
        ${(parsed.rejected || []).length ? `<div class="warn"><b>${parsed.rejected.length} line${parsed.rejected.length > 1 ? 's' : ''} of the file could not be read</b> and ${parsed.rejected.length > 1 ? 'are' : 'is'} not imported: ${parsed.rejected.slice(0, 5).map(r => esc(`${r.date} ${r.payee} ${r.amount} (${r.why})`)).join('; ')}${parsed.rejected.length > 5 ? '…' : ''}. Check ${parsed.rejected.length > 1 ? 'them' : 'it'} against your statement; ${parsed.rejected.length > 1 ? 'they are' : 'it is'} kept in the import's record.</div>` : ''}
        ${parsed.stmtGap != null ? `<div class="warn">The file does not add up: its opening balance plus its lines is ${money(Math.abs(parsed.stmtGap), c)} ${parsed.stmtGap > 0 ? 'less' : 'more'} than its closing balance. Some lines may be missing from it, so its balance is not used. Its lines are still checked one by one.</div>` : ''}
        ${(n => n ? `<p class="up" style="margin:4px 0">🔁 ${n} line${n > 1 ? 's confirm' : ' confirms'} an expected entry (rent, a cost or the other owner's share): ${n > 1 ? 'they become' : 'it becomes'} the real one, with the bank's date and amount (not added twice).</p>` : '')(prep.rows.filter(r => r.rentExp).length)}${fresh.length ? `<div class="preview">${fresh.slice(0, 6).map(r => `${fmtDate(r.date)} · ${esc((r.payee || '').slice(0, 26))} · <span class="${r.amount < 0 ? 'down' : 'up'}">${r.amount < 0 ? '−' : '+'}${money(Math.abs(r.amount), c)}</span>${r.cat ? ' · <i>' + esc(cats().label(r.cat)) + '</i>' : ''}`).join('<br>')}${fresh.length > 6 ? '<br>…and ' + (fresh.length - 6) + ' more' : ''}</div>` : '<p class="sub">Everything in this file is already in the app.</p>'}
        ${(() => { const ps = prep.rows.map((r, i) => [r, i]).filter(([r]) => !r.dup && r.pair), A2 = Object.fromEntries(q('SELECT id, name FROM accounts').map(x => [x.id, x.name])), lo = prep.rows.filter(r => !r.dup && r.xlike).length;
          return (ps.length ? `<h3 class="ieh">Transfers between your accounts: ticked ones become one transfer</h3><div class="maybes">${ps.map(([r, i]) => `<label class="maybe"><input type="checkbox" data-pairx="${i}"${r.linkPair ? ' checked' : ''}>
            <span><b>${money(Math.abs(r.amount), c)} ${r.amount < 0 ? '→ ' + esc(A2[r.pair.account_id] || '?') : '← ' + esc(A2[r.pair.account_id] || '?')}</b><br><small>${fmtDate(r.date)} ${esc((r.payee || '').slice(0, 26))} · there: ${fmtDate(r.pair.date)} ${esc((r.pair.payee || '').slice(0, 22))}</small></span></label>`).join('')}</div>` : '')
            + (lo ? `<p class="sub" style="margin:0 0 8px">🔁 <b>${lo}</b> look${lo === 1 ? 's' : ''} like a transfer with no other side yet (BR TO BR…). After the import, say where ${lo === 1 ? 'it' : 'each'} went under Reconcile.</p>` : ''); })()}
        ${atm ? `<p class="sub" style="margin:0 0 8px">💵 <b>${atm}</b> cash withdrawal${atm > 1 ? 's go' : ' goes'} to ${cashA ? esc(cashA.name) : 'a new "Cash in hand" account'}: moving money to your wallet is not spending.</p>` : ''}
        ${older ? `<p class="sub" style="margin:0 0 8px"><b>${older}</b> new line${older > 1 ? 's are' : ' is'} older than your newest entry typed by hand: nothing in the app matches ${older > 1 ? 'them' : 'it'}, so ${older > 1 ? 'they are' : 'it is'} added. Look at the preview if that is not right.</p>` : ''}
        ${maybes.length ? `<h3 class="ieh">Same as yours, or both real? Choose for each (${open ? open + ' left' : 'all chosen'})</h3>${maybes.length > 2 ? '<div class="btns" style="margin:0 0 6px"><button type="button" class="btn light small" data-f="mball" data-v="same">All: the same</button><button type="button" class="btn light small" data-f="mball" data-v="new">All: both real</button></div>' : ''}<div class="maybes">${maybes.map(([r, i]) => `<div class="maybe mbq"><span style="display:block;margin-bottom:4px"><b>${fmtDate(r.date)} ${esc((r.payee || '').slice(0, 24))} ${money(Math.abs(r.amount), c)}</b><br><small>looks like ${fmtDate(r.maybe.date)} ${esc(r.maybe.payee || cats().label(r.maybe.category_id))}${r.maybe.note ? ' · ' + esc(String(r.maybe.note).slice(0, 40)) : ''}${r.memo ? `<br>bank says: ${esc(String(r.memo).slice(0, 50))}` : ''}${r.why ? `<br><i>${esc(r.why)}</i>` : ''}</small></span>
          <label class="mbch"><input type="radio" name="mb${i}" data-mbx="${i}" value="same"${r.same ? ' checked' : ''}> ${r.fp ? 'The same line again: add nothing' : r.conflict ? 'The same: use the file\'s version' : `The same: keep mine (the bank confirms it${Math.abs(r.maybe.amount - Math.abs(r.amount)) >= 0.005 ? ', with the bank\'s amount' : ''})`}</label>
          <label class="mbch"><input type="radio" name="mb${i}" data-mbx="${i}" value="new"${r.include ? ' checked' : ''}> Both are real: add the bank's line</label></div>`).join('')}</div>` : ''}
        <p class="hint">Transactions without a category can be sorted later: tap one under Cash flow. Next time, the same payee gets the same category by itself.</p>`;
      const nIn = fresh.length + maybes.filter(([r]) => r.include).length + (elseOk ? els.length : 0), go = box.querySelector('[data-f=go]');
      go.textContent = open ? `Choose for ${open} line${open > 1 ? 's' : ''} first` : nIn ? `Import ${nIn}` : 'Update the balance only'; go.disabled = !!open;
    };
    box.onchange = show; show();
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') { const left = PENDING_PARTS.length; PENDING_PARTS = []; PENDING_ASK = []; closeSheet(); if (left) toast('Stopped: the other accounts of the file with questions were not imported'); return; }
      if (f === 'mball') { box.querySelectorAll(`[data-mbx][value="${e.target.dataset.v}"]`).forEach(x => { x.checked = true; }); return show(); }
      const id = +box.querySelector('[name=acct]').value; let n = 0;
      if (prep.rows.some(r => r.dup === 'maybe' && !r.same && !r.include)) return bad('Choose for each possible duplicate: the same, or both real.');
      { const a0 = q('SELECT * FROM accounts WHERE id=?', [id])[0]; if (parsed.currency && a0 && a0.currency && parsed.currency !== a0.currency) return bad(`The file is in ${parsed.currency} and this account is in ${a0.currency}: choose the ${parsed.currency} account.`); }
      db.exec('BEGIN');
      try { n = commitImport(parsed, id, prep); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); return bad('Import failed: ' + err.message); }
      if (parsed.acctId) { map[(parsed.inst || '') + '/' + parsed.acctId] = id; setSetting('import_map', JSON.stringify(map)); }
      save(); closeSheet(); offerTransfersSoon(); toast(n ? n + ' transaction' + (n > 1 ? 's' : '') + ' imported' : 'Nothing new to add'); setTimeout(() => { if (PENDING_PARTS.length) { PENDING_ASK.push(id); const x = PENDING_PARTS.shift(); importReview(x.p, x.v); } else { const all = PENDING_ASK.concat([id]); PENDING_ASK = []; bankBalanceAsk(all); } }, 500); if (toastLater) { const m = toastLater; toastLater = ''; setTimeout(() => toast(m), 2600); }
      state.tab = 'accounts'; state.accountId = id; render(); view().scrollTop = 0; };
  });
}

/* ---------------- 1.24: the breakdown report ----------------
   Deposits and payments side by side, grouped by category, subcategory, payee, account or month, or every transaction,
   as a table (totals at the bottom), as bars, or as a pie. All accounts: moves between your own accounts are left out
   (they cancel out). One account: everything in and out of it, like a bank statement, in its own currency. */
const BD_BY = [['cat', 'Category'], ['sub', 'Subcategory'], ['payee', 'Payee'], ['acct', 'Account'], ['month', 'Month'], ['tx', 'Every transaction']];
const BD_VIEW = [['table', 'Table'], ['bars', 'Bars'], ['pie', 'Pie']];
function breakdownData(a, b) {
  const H = home(), C = cats(), A = Object.fromEntries(q('SELECT * FROM accounts').map(x => [x.id, x]));
  const one = state.bdAcct ? +state.bdAcct : null, cur = one ? ((A[one] || {}).currency || H) : H, what = state.bdWhat || 'all', by = state.bdBy || 'cat';
  /* 2.2: money that really moved only: expected entries (not confirmed yet) are left out of the report */
  /* 2.3: in one account, each transaction on the day it counts THERE (a transfer arrives on its own day) */
  const txs = one ? q("SELECT * FROM transactions WHERE ((account_id=? AND date>=? AND date<=?) OR (to_account_id=? AND account_id<>? AND COALESCE(to_date,date)>=? AND COALESCE(to_date,date)<=?)) AND (nobal IS NULL OR nobal=0) ORDER BY date DESC, id DESC", [one, a, b, one, one, a, b])
    : q("SELECT * FROM transactions WHERE kind IN ('in','out') AND date>=? AND date<=? AND (nobal IS NULL OR nobal=0) ORDER BY date DESC, id DESC", [a, b]);
  const groups = new Map(), rows = []; let dep = 0, pay = 0, unknownN = 0;
  for (const t of txs) {
    let v;   /* + deposit, − payment */
    if (one) { v = txEffect(t, one, cur); if (v == null) { unknownN++; continue; } }
    else { const c = (A[t.account_id] || {}).currency || H; v = (c === H ? t.amount : conv(t.amount, c, H) || 0) * (t.kind === 'in' ? 1 : -1); }
    if (!v) continue;
    const top = C.top(t.category_id);
    if (what === 'ie' && (t.kind === 'transfer' || (top && top.kind === 'save'))) continue;
    if (v > 0) dep += v; else pay -= v;
    if (by === 'tx') { rows.push({ k: t.payee || (t.kind === 'transfer' ? 'Transfer' : C.label(t.category_id)), date: t.date, sub: t.kind === 'transfer' ? (t.account_id === one ? 'to ' + ((A[t.to_account_id] || {}).name || '') : 'from ' + ((A[t.account_id] || {}).name || '')) : C.label(t.category_id), dep: v > 0 ? v : 0, pay: v < 0 ? -v : 0, id: t.id }); continue; }
    const key = by === 'cat' ? (t.kind === 'transfer' ? 'Transfers between your accounts' : top ? top.name : 'No category')
      : by === 'sub' ? (t.kind === 'transfer' ? 'Transfers between your accounts' : t.category_id ? C.label(t.category_id) : 'No category')
      : by === 'payee' ? (t.payee ? nicePayee(t.payee) : '(no payee)')
      : by === 'acct' ? ((A[t.account_id] || {}).name || '?')
      : t.date.slice(0, 7);
    const g = groups.get(key) || { k: key, dep: 0, pay: 0, n: 0 }; if (v > 0) g.dep += v; else g.pay -= v; g.n++; groups.set(key, g);
  }
  const list = by === 'tx' ? rows : [...groups.values()].sort(by === 'month' ? (x, y) => (x.k < y.k ? 1 : -1) : (x, y) => (y.pay - x.pay) || (y.dep - x.dep));
  return { list, dep, pay, cur, one, by, unknownN };
}
function breakdownHtml(a, b) {
  state.bdBy = state.bdBy || 'cat'; state.bdView = state.bdView || 'table'; state.bdMeasure = state.bdMeasure || 'pay';
  const D = breakdownData(a, b), c = D.cur, accts = q('SELECT id, name FROM accounts ORDER BY abc(name)');
  const sel = (key, opts, val) => `<select data-bd="${key}">${opts.map(([k, l]) => `<option value="${k}"${String(val) === String(k) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  let h = `<h2 class="sect" data-ftot="${esc((D.dep - D.pay >= 0 ? '+' : '−') + money(Math.abs(D.dep - D.pay), c))}">Breakdown <span class="sub">deposits and payments</span></h2><div class="card">
    <div class="f2"><label class="f"><span>Group by</span>${sel('bdBy', BD_BY, state.bdBy)}</label><label class="f"><span>Account</span>${sel('bdAcct', [['', 'All accounts']].concat(accts.map(x => [x.id, x.name])), state.bdAcct || '')}</label></div>
    <div class="f2"><label class="f"><span>Include</span>${sel('bdWhat', [['all', 'Everything'], ['ie', 'Income and spending only']], state.bdWhat || 'all')}</label>
      <div class="f"><span>Show as</span><div class="segs" style="margin-top:4px">${BD_VIEW.map(([k, l]) => `<button class="seg${state.bdView === k ? ' on' : ''}" data-act="bd-view" data-v="${k}">${l}</button>`).join('')}</div></div></div>`;
  if (D.unknownN) h += `<div class="warn">${D.unknownN} transfer${D.unknownN > 1 ? 's' : ''} between currencies ${D.unknownN > 1 ? 'have' : 'has'} no amount received yet: not in these totals (see 🔔 To check).</div>`;
  if (!D.list.length) return h + '<p class="sub">Nothing in this period.</p></div>';
  if (state.bdView === 'table' || D.by === 'tx') {
    const cap = 400, shown = D.list.slice(0, cap), tx = D.by === 'tx';
    h += `<div class="dpwrap"><table class="dptab"><thead><tr>${tx ? '<th>Date</th>' : ''}<th>${tx ? 'Description' : esc((BD_BY.find(x => x[0] === D.by) || [])[1] || '')}</th><th class="n">Deposits</th><th class="n">Payments</th></tr></thead><tbody>
      ${shown.map(r => `<tr${tx ? ` data-tx="${r.id}" class="tap"` : ''}>${tx ? `<td class="dd">${fmtDate(r.date)}</td>` : ''}<td>${esc(D.by === 'month' ? new Date(r.k + '-15T12:00:00').toLocaleDateString('en-CA', { month: 'long', year: 'numeric' }) : r.k)}${tx && r.sub ? `<br><small class="sub">${esc(r.sub)}</small>` : !tx ? ` <small class="sub">${r.n}</small>` : ''}</td>
        <td class="n up">${r.dep ? money(r.dep, c) : ''}</td><td class="n down">${r.pay ? money(r.pay, c) : ''}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td${tx ? ' colspan="2"' : ''}><b>Total</b></td><td class="n up"><b>${money(D.dep, c)}</b></td><td class="n down"><b>${money(D.pay, c)}</b></td></tr>
      <tr><td${tx ? ' colspan="2"' : ''}>Deposits − payments</td><td class="n ${signCls(D.dep - D.pay)}" colspan="2"><b>${(D.dep - D.pay >= 0 ? '+' : '−') + money(Math.abs(D.dep - D.pay), c)}</b></td></tr></tfoot></table></div>
      ${D.list.length > cap ? `<p class="sub">The first ${cap} of ${D.list.length} are listed; the totals count all of them.</p>` : ''}`;
    if (tx && state.bdView !== 'table') h += '<p class="sub">Bars and pie group the transactions: choose a grouping other than "Every transaction".</p>';
  } else if (state.bdView === 'bars') {
    const top = D.list.slice(0, 12), rest = D.list.slice(12), other = rest.reduce((x, r) => ({ k: 'Everything else (' + rest.length + ')', dep: x.dep + r.dep, pay: x.pay + r.pay }), { dep: 0, pay: 0 });
    const show = rest.length ? top.concat([other]) : top, max = Math.max(1, ...show.map(r => Math.max(r.dep, r.pay)));
    h += `<div class="legend"><span><i class="lin"></i>Deposits</span><span><i class="lout"></i>Payments</span></div><div class="bdbars">${show.map(r => `<div class="bdb" title="${esc(r.k)}: deposits ${money(r.dep, c)}, payments ${money(r.pay, c)}">
      <div class="bdl">${esc(D.by === 'month' ? new Date(r.k + '-15T12:00:00').toLocaleDateString('en-CA', { month: 'short', year: 'numeric' }) : r.k)}</div>
      ${r.dep ? `<div class="bdt"><i class="in" style="width:${(r.dep / max * 100).toFixed(1)}%"></i><span>${whole(r.dep, c)}</span></div>` : ''}
      ${r.pay ? `<div class="bdt"><i class="out" style="width:${(r.pay / max * 100).toFixed(1)}%"></i><span>${whole(r.pay, c)}</span></div>` : ''}</div>`).join('')}</div>
      <div class="bdtot"><span>Total deposits <b class="up">${money(D.dep, c)}</b></span><span>Total payments <b class="down">${money(D.pay, c)}</b></span></div>`;
  } else {
    const m = state.bdMeasure, vals = D.list.map(r => ({ k: r.k, v: m === 'dep' ? r.dep : r.pay })).filter(r => r.v > 0).sort((x, y) => y.v - x.v);
    const top = vals.slice(0, 7), rest = vals.slice(7), tot = vals.reduce((x, r) => x + r.v, 0);
    if (rest.length) top.push({ k: 'Everything else (' + rest.length + ')', v: rest.reduce((x, r) => x + r.v, 0), other: true });
    h += `<div class="segs" style="margin:8px 0">${[['pay', 'Payments'], ['dep', 'Deposits']].map(([k, l]) => `<button class="seg${m === k ? ' on' : ''}" data-act="bd-measure" data-v="${k}">${l}</button>`).join('')}</div>`;
    if (!tot) h += `<p class="sub">No ${m === 'dep' ? 'deposits' : 'payments'} in this period.</p>`;
    else {
      let ang = -Math.PI / 2; const R = 80, r0 = 50, cx = 100, cy = 100, arc = (a0, a1) => { const big = a1 - a0 > Math.PI ? 1 : 0, p = (r, a) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
        return `M${p(R, a0)} A${R} ${R} 0 ${big} 1 ${p(R, a1)} L${p(r0, a1)} A${r0} ${r0} 0 ${big} 0 ${p(r0, a0)}Z`; };
      const slices = top.map((r, i) => { const a0 = ang, a1 = ang + Math.max(0.0001, r.v / tot * 2 * Math.PI - (top.length > 1 ? 0.02 : 0)); ang += r.v / tot * 2 * Math.PI;
        return `<path d="${top.length === 1 ? `M${cx} ${cy - R}A${R} ${R} 0 1 1 ${cx - 0.01} ${cy - R}L${cx - 0.01} ${cy - r0}A${r0} ${r0} 0 1 0 ${cx} ${cy - r0}Z` : arc(a0, a1)}" class="${r.other ? 'pso' : 'ps' + (i + 1)}"><title>${esc(r.k)}: ${money(r.v, c)} (${(r.v / tot * 100).toFixed(1)}%)</title></path>`; }).join('');
      h += `<div class="bdpie"><svg viewBox="0 0 200 200" class="pie">${slices}<text x="100" y="96" class="pt1">${m === 'dep' ? 'Deposits' : 'Payments'}</text><text x="100" y="114" class="pt2">${whole(tot, c)}</text></svg>
        <div class="pleg">${top.map((r, i) => `<div class="plr"><i class="${r.other ? 'pso' : 'ps' + (i + 1)}"></i><span class="pl">${esc(D.by === 'month' ? new Date(r.k + '-15T12:00:00').toLocaleDateString('en-CA', { month: 'short', year: 'numeric' }) : r.k)}</span><span class="pv">${whole(r.v, c)}</span><span class="pp">${(r.v / tot * 100).toFixed(1)}%</span></div>`).join('')}
        <div class="plr tot"><i></i><span class="pl"><b>Total</b></span><span class="pv"><b>${whole(tot, c)}</b></span><span class="pp">100%</span></div></div></div>`;
    }
  }
  h += `<p class="sub" style="margin:8px 0 0">${D.one ? 'Everything in and out of this account, in ' + esc(c) + ', transfers included, like a bank statement.' : 'All accounts, in ' + esc(c) + '. Moves between your own accounts are left out (they cancel out).'}${(state.bdWhat || 'all') === 'ie' ? ' Savings, loans and transfers are left out.' : ''}</p></div>`;
  return h;
}
document.addEventListener('change', e => { const el = e.target.closest && e.target.closest('select[data-bd]'); if (!el) return; state[el.dataset.bd] = el.value; const st = view().scrollTop; render(); view().scrollTop = st; });
/* ---------------- 1.21 ---------------- */
function mergeCat(id, into) {   /* everything in one category (and its subcategories) moves into another */
  const C = cats(), target = C.byId[into], subs = C.rows.filter(x => x.parent_id === id); if (!target || id === into) return;
  db.exec('BEGIN');
  try {
    for (const tb of ['transactions', 'recurring', 'payee_rules']) run(`UPDATE ${tb} SET category_id=? WHERE category_id=?`, [into, id]);
    for (const sb of subs) {
      if (!target.parent_id && sb.id !== into) { const twin = C.rows.find(x => x.parent_id === into && low(x.name) === low(sb.name));
        if (twin) { for (const tb of ['transactions', 'recurring', 'payee_rules']) run(`UPDATE ${tb} SET category_id=? WHERE category_id=?`, [twin.id, sb.id]); run('DELETE FROM categories WHERE id=?', [sb.id]); }
        else run('UPDATE categories SET parent_id=?, kind=? WHERE id=?', [into, target.kind, sb.id]); }
      else if (sb.id !== into) { for (const tb of ['transactions', 'recurring', 'payee_rules']) run(`UPDATE ${tb} SET category_id=? WHERE category_id=?`, [into, sb.id]); run('DELETE FROM categories WHERE id=?', [sb.id]); }
    }
    run('DELETE FROM categories WHERE id=?', [id]); db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  clearCats();
}
/* ---- 1.56: Tidy up: one page that finds what makes the reports hard to read, and fixes it in a tap.
   Categories first (they make the reports), then payees, then money that belongs to a property. ---- */
/* the kind that counts: a subcategory's main category decides (expense, income, savings) */
const catRootKind = (c, C) => { C = C || cats(); return c.parent_id && C.byId[c.parent_id] ? C.byId[c.parent_id].kind : c.kind; };
function tidyFinds() {
  const C = cats(), out = {};
  /* categories with the same name (in different places, or written with different capitals) */
  /* 1.62: only within the same kind (an expense is never joined with an income), counted by the main category's kind; pairs you said to keep apart stay off */
  let ign = []; try { ign = JSON.parse(getSetting('tidy_keep', '[]')); } catch (e) {}
  const byName = {}; for (const c of C.rows) { const k = skey(c.name).replace(/\s+/g, ' ').replace(/&/g, 'and'); const rk = catRootKind(c, C); (byName[k + '|' + rk] = byName[k + '|' + rk] || []).push(c); }
  out.sameCats = Object.values(byName).filter(g => g.length > 1).map(g => g.map(c => Object.assign({ n: catUse(c.id).n }, c)).sort((a, b) => b.n - a.n)).filter(g => !ign.includes(g.map(c => c.id).sort((a, b) => a - b).join(',')));
  /* categories nothing uses */
  const used = new Set([...q('SELECT DISTINCT category_id c FROM transactions WHERE category_id IS NOT NULL'), ...q('SELECT DISTINCT category_id c FROM recurring WHERE category_id IS NOT NULL'), ...q('SELECT DISTINCT category_id c FROM payee_rules WHERE category_id IS NOT NULL')].map(r => r.c));
  const live = id => used.has(id) || C.rows.some(c => c.parent_id === id && live(c.id));
  const keepNames = /^(giving|church & giving|balance corrections?|transfers?)$/i;
  out.unused = C.rows.filter(c => !live(c.id) && !keepNames.test(c.name) && !(c.parent_id && keepNames.test((C.byId[c.parent_id] || {}).name || '')));
  /* categories used only once or twice */
  out.rare = C.rows.filter(c => used.has(c.id) && !C.rows.some(x => x.parent_id === c.id)).map(c => Object.assign({ n: catUse(c.id).n }, c)).filter(c => c.n > 0 && c.n <= 2);
  /* payees written differently */
  { const g = {}; for (const r of payeeList()) { const k = exactKey(r.payee); if (k.length < 2) continue; (g[k] = g[k] || []).push(r); } out.samePayees = Object.values(g).filter(x => x.length > 1).sort((a, b) => b.length - a.length); }   /* only the same letters and numbers: safe to merge */
  /* payees filed under several categories */
  out.mixed = q(`SELECT payee, COUNT(DISTINCT category_id) k, COUNT(*) n FROM transactions WHERE kind<>'transfer' AND payee IS NOT NULL AND payee<>'' AND category_id IS NOT NULL GROUP BY payee HAVING k>1 ORDER BY n DESC LIMIT 40`)
    .map(r => Object.assign(r, { cats: q('SELECT category_id c, COUNT(*) n FROM transactions WHERE payee=? AND category_id IS NOT NULL GROUP BY category_id ORDER BY n DESC', [r.payee]) }));
  /* money that looks like it belongs to a property but is not linked to it */
  out.prop = [];
  const props = q('SELECT id, name, purchase_date FROM properties'); if (props.length) {
    const toks = s => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w && (w.length >= 3 || /^\d+$/.test(w)));
    for (const r of q(`SELECT payee, kind, COUNT(*) n, MIN(date) d0 FROM transactions WHERE kind IN ('in','out') AND payee IS NOT NULL AND payee<>'' AND (link IS NULL OR link='') GROUP BY payee, kind ORDER BY n DESC`)) {
      const pt = new Set(toks(r.payee)); let best = null, bs = 0;
      for (const p of props) { const w = toks(p.name), hit = w.filter(x => pt.has(x)).length, nums = w.filter(x => /^\d+$/.test(x));
        if (!hit || nums.some(x => !pt.has(x)) || hit < Math.min(2, w.length)) continue;   /* every number in the property's name must be there: unit 112 is not unit 314 */
        if (hit > bs) { best = p; bs = hit; } }
      if (best) { const n2 = q("SELECT COUNT(*) n FROM transactions WHERE payee=? AND kind=? AND (link IS NULL OR link='') AND date>=?", [r.payee, r.kind, best.purchase_date || '0000'])[0].n; if (!n2) best = null; else r.n = n2; }   /* what came before you bought it is left alone */
      if (best) out.prop.push(Object.assign(r, { prop: best, sug: r.kind === 'in' ? 'property:' + best.id + ':rent' : 'property:' + best.id + ':' + (/condo|syndic|copro/i.test(r.payee) ? 'condo_fees' : /tax|taxe/i.test(r.payee) ? 'municipal_tax' : /manag|gestion/i.test(r.payee) ? 'management' : 'other_cost') }));
    }
  }
  return out;
}
function renderTidy() {
  setTitle('Tidy up', true); const C = cats(), F = tidyFinds(), H = home();
  const sec = (title, n, body, intro) => `<h2 class="sect">${title} <span class="sub">${n ? n : '✓'}</span></h2><div class="card">${intro ? `<p class="sub" style="margin-top:0">${intro}</p>` : ''}${n ? body : '<p class="up" style="margin:0">✓ Nothing to tidy here.</p>'}</div>`;
  let h = `<div class="card note"><b>Clean names make clear reports.</b> Reports add up by <b>category</b>, so categories come first. Then payees (who you paid), then the money that belongs to a property. Every fix here can be undone with ↶.</div>`;
  const kindW = { out: 'expense', in: 'income', save: 'savings' };
  h += sec('Categories with the same name', F.sameCats.length, F.sameCats.map((g, i) => `<div class="tidyrow tcol"><div><b>${esc(g[0].name)}</b> <span class="sub">${kindW[catRootKind(g[0], C)] || ''}</span></div>
    <div class="tpick">${g.map(c => `<label class="unrow"><input type="checkbox" data-tsc="${i}" value="${c.id}" checked><span>${esc(C.label(c.id))} <span class="sub">${c.n} transaction${c.n === 1 ? '' : 's'}${C.rows.some(x => x.parent_id === c.id) ? ' · has subcategories' : ''} · #${c.id}</span></span></label>`).join('')}</div>
    <div class="tact"><label class="f" style="margin:0;flex:1"><span>Merge the ticked ones into</span><select data-tinto="${i}">${g.map(c => `<option value="${c.id}">${esc(C.label(c.id))} (#${c.id}, ${c.n})</option>`).join('')}<option disabled>──────</option>${C.rows.filter(c => catRootKind(c, C) === catRootKind(g[0], C) && !g.some(x => x.id === c.id)).sort((a, b) => abc(C.label(a.id), C.label(b.id))).map(c => `<option value="${c.id}">${esc(C.label(c.id))}</option>`).join('')}</select></label>
    <button class="btn small" data-tidy="samecat|${i}">Merge</button><button class="btn small light" data-tidy="keepapart|${i}">Keep apart</button></div></div>`).join(''), 'The same category kept in two places splits your reports in two. Untick any you want to keep, choose where they go, or keep them apart (for example Insurance for the car and for the house).');
  h += sec('Payees written differently', F.samePayees.length, F.samePayees.slice(0, 40).map((g, i) => `<div class="tidyrow"><div><b>${esc(g.slice().sort((a, b) => b.n - a.n)[0].payee)}</b><div class="sub">${g.map(r => esc(r.payee) + ' (' + r.n + ')').join(' · ')}</div></div>
    <button class="btn small" data-tidy="samepay|${i}">Merge…</button></div>`).join(''), 'The same name with different spaces, dashes or capitals, for example "Maple 1 - 112" and "Maple 1-112". Numbers must match, so different units are never mixed. Shops with branch numbers can be merged on the Payees page.');
  h += sec('Payees in more than one category', F.mixed.length, F.mixed.map((r, i) => `<div class="tidyrow"><div><b>${esc(r.payee)}</b><div class="sub">${r.cats.map(c => esc(C.label(c.c)) + ' (' + c.n + ')').join(' · ')}</div></div>
    <div class="tact"><select data-tmix="${i}">${r.cats.map(c => `<option value="${c.c}">${esc(C.label(c.c))} (${c.n})</option>`).join('')}<option disabled>──────</option>${catOptions('any', null).replace('<option value="">No category</option>', '')}</select><button class="btn small light" data-tidy="mixed|${i}">File all there</button></div></div>`).join(''), 'Sometimes right (a shop where you buy food and tools), often a slip. Choose the category (the most used is first) and file them all there.');
  h += sec('Money for a property, not linked to it', F.prop.length, F.prop.map((r, i) => `<div class="tidyrow tprop"><div><b>${esc(r.payee)}</b> <span class="sub">${r.n} ${r.kind === 'in' ? 'received' : 'paid'}</span>
      <select data-tlink="${i}">${linkOptions(r.sug)}</select></div><button class="btn small" data-tidy="prop|${i}">Link</button></div>`).join(''),
    'Rent from tenants and costs like condo fees come through your accounts. Linked to the property, they show on its page and in its yearly return, and they replace the rent and costs you planned there for those months, so nothing is counted twice. Payments dated before you bought the property are never linked. The payee is remembered, so new ones link by themselves.');
  h += sec('Categories nothing uses', F.unused.length, `<div class="sub" style="margin-bottom:8px">${F.unused.map(c => esc(C.label(c.id))).join(' · ')}</div><button class="btn small light" data-tidy="unused|0">Remove these ${F.unused.length}</button>`, 'No transaction, repeat or payee uses them.');
  h += sec('Categories used once or twice', F.rare.length, F.rare.map(c => `<div class="tidyrow"><div><b>${esc(C.label(c.id))}</b> <span class="sub">${c.n}</span></div><button class="btn small light" data-tidy="rare|${c.id}">Move into…</button></div>`).join(''), 'Often better inside a bigger category.');
  view().innerHTML = h; TIDY = F;
}
let TIDY = null;
async function tidyDo(act, arg) {
  const F = TIDY || tidyFinds(), C = cats();
  if (act === 'samecat') { const g = F.sameCats[+arg]; if (!g) return; const into = +(view().querySelector(`[data-tinto="${arg}"]`) || {}).value, ids = [...view().querySelectorAll(`[data-tsc="${arg}"]:checked`)].map(x => +x.value).filter(x => x !== into);
    if (!into) return bad('Choose where they go.'); if (!ids.length) return bad('Tick at least one to merge (other than the one they go into).');
    if (ids.some(x => cats().rows.some(r => r.id === into && r.parent_id === x))) return bad('A category cannot go into one of its own subcategories.');
    for (const x of ids) if (cats().byId[x]) mergeCat(x, into); clearCats(); save(); toast('Merged into ' + cats().label(into)); return render(); }
  if (act === 'keepapart') { const g = F.sameCats[+arg]; if (!g) return; let L = []; try { L = JSON.parse(getSetting('tidy_keep', '[]')); } catch (e) {} L.push(g.map(c => c.id).sort((a, b) => a - b).join(',')); setSetting('tidy_keep', JSON.stringify(L)); save('auto'); toast('Kept apart: not shown again'); return render(); }
  if (act === 'samepay') { const g = F.samePayees[+arg]; if (g) payeeMergeForm(g.map(r => r.payee)); return; }
  if (act === 'mixed') { const r = F.mixed[+arg]; if (!r) return; const cat = +(view().querySelector(`[data-tmix="${arg}"]`) || {}).value || r.cats[0].c; run("UPDATE transactions SET category_id=? WHERE payee=? AND kind<>'transfer'", [cat, r.payee]); learnRule(r.payee, cat, null); save(); toast('Filed under ' + C.label(cat)); return render(); }
  if (act === 'prop') { const r = F.prop[+arg], sel = view().querySelector(`[data-tlink="${arg}"]`), link = sel && sel.value; if (!r || !link) return bad('Choose what it is.');
    const [k, pid] = link.split(':'), pd = k === 'property' ? (q('SELECT purchase_date d FROM properties WHERE id=?', [+pid])[0] || {}).d : null;
    run(`UPDATE transactions SET link=? WHERE payee=? AND kind=? AND (link IS NULL OR link='')${pd ? ' AND date>=?' : ''}`, [link, r.payee, r.kind].concat(pd ? [pd] : []));
    const pat = '=' + exactKey(r.payee), ex = q('SELECT id FROM payee_rules WHERE pattern=?', [pat])[0];
    if (ex) run('UPDATE payee_rules SET link=? WHERE id=?', [link, ex.id]); else run('INSERT INTO payee_rules(pattern,link,created) VALUES(?,?,?)', [pat, link, Date.now()]);
    save(); toast('Linked to ' + linkLabel(link)); return render(); }
  if (act === 'unused') { if (!await ask(`Remove ${F.unused.length} categories nothing uses?`, 'Remove')) return; db.exec('BEGIN'); for (const c of F.unused.filter(c => c.parent_id)) run('DELETE FROM categories WHERE id=?', [c.id]); for (const c of F.unused.filter(c => !c.parent_id)) if (!q('SELECT 1 FROM categories WHERE parent_id=?', [c.id]).length) run('DELETE FROM categories WHERE id=?', [c.id]); db.exec('COMMIT'); clearCats(); save(); toast('Removed'); return render(); }
  if (act === 'rare') { const id = +arg; openSheet(`<h2>Move ${esc(C.label(id))}</h2><p class="sub">Its transactions, repeats and remembered payees move into the category you choose, and it is removed.</p>
      <label class="f"><span>Into</span><select name="into">${catOptions((C.byId[id] || {}).kind || 'any', null)}</select></label><div class="btns"><button class="btn" data-f="go">Move</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
      box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet(); const into = +formData(box).into; if (!into || into === id) return bad('Choose another category.');
        mergeCat(id, into); clearCats(); save(); closeSheet(); toast('Moved'); render(); }; }); }
}
function catMergeMany() {
  const C = cats(), rows = C.rows.slice().sort((a, b) => abc(C.label(a.id), C.label(b.id)));
  openSheet(`<h2>Merge several categories</h2><p class="sub">Tick the categories to merge, then choose the one they all go into. Their transactions, repeats and remembered payees move with them.</p>
    <div class="maybes" style="max-height:44vh;overflow:auto">${rows.map(c => `<label class="maybe"><input type="checkbox" data-mc="${c.id}"><span>${esc(C.label(c.id))} <small class="sub">${catUse(c.id).n}</small></span></label>`).join('')}</div>
    <label class="f"><span>Into</span><select name="into"><option value="">Choose…</option>${rows.map(c => `<option value="${c.id}">${esc(C.label(c.id))}</option>`).join('')}</select></label>
    <div class="btns"><button class="btn" data-f="go">Merge</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      const into = +formData(box).into, ids = Array.from(box.querySelectorAll('[data-mc]:checked')).map(x => +x.dataset.mc).filter(x => x !== into);
      if (!into) return bad('Choose the category to merge into.'); if (!ids.length) return bad('Tick at least one category to merge.');
      if (ids.some(x => cats().rows.some(r => r.id === into && r.parent_id === x))) return bad('A category cannot be merged into one of its own subcategories.');
      for (const x of ids) if (cats().byId[x]) mergeCat(x, into);
      save(); closeSheet(); toast(ids.length + ' merged into ' + cats().label(into)); render(); };
  });
}
/* payees that are the same shop written differently: "METRO #123", "Metro 456", "METRO INC" */
/* a clean name: store numbers off the end, and Title Case when the bank wrote it in capitals */
function nicePayee(p) { let n = String(p || '').replace(/\s*[#*]\s*\d+.*$/, '').replace(/\s+\d{2,}\s*$/, '').replace(/\s+(inc|ltd|ltee|llc)\.?$/i, '').replace(/[\s\-–·:,]+$/, '').trim() || String(p || '').trim();
  if (n === n.toUpperCase()) n = n.toLowerCase().replace(/(^|[\s\-\/&(])([a-z])/g, (m, a, b) => a + b.toUpperCase()); return n; }
const simKey = s => normPayee(s).replace(/\b(inc|ltd|ltee|llc|corp|co|ca|com|www|the|store|stores|magasin)\b/g, ' ').replace(/\s+/g, ' ').trim();
function similarGroups(focus) {
  const groups = new Map();
  for (const r of payeeList()) { const k = simKey(r.payee); if (k.length < 3) continue; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
  return [...groups.values()].filter(g => g.length > 1 && (!focus || g.some(r => focus.has(r.payee)))).sort((a, b) => b.length - a.length);
}
/* 1.35: payees brought in by the last import that look like ones you already have */
function newLookalikes() { const since = +getSetting('sim_since', '0'); if (!since) return [];
  const fresh = new Set(q('SELECT DISTINCT payee FROM transactions WHERE created>=? AND payee IS NOT NULL', [since]).map(r => r.payee)); return fresh.size ? similarGroups(fresh) : []; }
function simCard() { const gs = newLookalikes(); if (!gs.length) return '';
  return `<div class="card note simcard"><b>${gs.length} new payee name${gs.length > 1 ? 's look' : ' looks'} like ${gs.length > 1 ? 'ones' : 'one'} you have</b><div class="sub">${esc(gs.slice(0, 3).map(g => g.map(r => r.payee).slice(0, 2).join(' = ')).join(' · '))}${gs.length > 3 ? ' …' : ''}</div>
    <div class="btns"><button class="btn" data-act="sim-new">Use one name and remember it</button><button class="btn light" data-act="sim-later">Not now</button></div></div>`; }
function similarPayeesSheet(focus) {
  const gs = similarGroups(focus);
  if (!gs.length) { setSetting('sim_since', ''); save(); return toast('No payees look alike'); }
  const nice = g => nicePayee(g.slice().sort((a, b) => b.n - a.n)[0].payee);
  openSheet(`<h2>Similar payees</h2><p class="sub">${gs.length} group${gs.length > 1 ? 's' : ''} that look like the same payee. Ticked groups are merged under the name in the box (you can change it).</p>
    <div class="simgs">${gs.map((g, i) => `<div class="simg"><label class="maybe"><input type="checkbox" data-sg="${i}" checked><span><b>${g.length} names</b> · ${g.reduce((n, r) => n + r.n, 0)} transactions<br><small>${g.slice(0, 6).map(r => esc(r.payee)).join(' · ')}${g.length > 6 ? ' …' : ''}</small></span></label>
      <input class="simname" data-sn="${i}" value="${esc(nice(g))}" autocomplete="off"></div>`).join('')}</div>
    <label class="switch"><span>Remember: show these under the same name in future imports</span><input type="checkbox" name="learn" checked></label>
    <div class="btns"><button class="btn" data-f="go">Merge the ticked groups</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      const learn = box.querySelector('[name=learn]').checked;
      let n = 0; db.exec('BEGIN');
      try { box.querySelectorAll('[data-sg]:checked').forEach(c => { const i = +c.dataset.sg, nn = (box.querySelector(`[data-sn="${i}"]`).value || '').trim(); if (!nn) return;
          for (const r of gs[i]) { run('UPDATE transactions SET payee=? WHERE payee=?', [nn, r.payee]); run('UPDATE recurring SET payee=? WHERE payee=?', [nn, r.payee]); if (learn && r.payee !== nn) learnName(r.payee, nn); } n++; }); setSetting('sim_since', ''); db.exec('COMMIT'); }
      catch (er) { db.exec('ROLLBACK'); return bad('Could not merge: ' + er.message); }
      state.psel = new Set(); save(); closeSheet(); toast(n + ' group' + (n === 1 ? '' : 's') + ' merged'); render(); };
  });
}
/* repeating payments: the same payee at a steady rhythm (and usually the same amount) */
const RHYTHM = [['weekly', 7, 1.5], ['biweekly', 14, 2.5], ['monthly', 30.4, 5], ['bimonthly', 61, 8], ['quarterly', 91.3, 12], ['halfyearly', 182.6, 18], ['yearly', 365.25, 25]];
function findRepeating() {
  const since = dstr(dnum(today()) - 800), now = dnum(today());
  const rows = q("SELECT id, date, kind, amount, payee, account_id, category_id FROM transactions WHERE kind IN ('in','out') AND date>=? AND payee IS NOT NULL AND payee<>'' ORDER BY date", [since]);
  const have = new Set(q('SELECT payee, kind FROM recurring WHERE active=1').map(r => simKey(r.payee) + '|' + r.kind)), groups = new Map();
  for (const t of rows) { const k = simKey(t.payee) + '|' + t.kind + '|' + t.account_id; if (simKey(t.payee).length < 3) continue; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
  const med = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; }, out = [];
  for (const [k, ts] of groups) {
    if (have.has(k.split('|').slice(0, 2).join('|'))) continue;
    const ds = [...new Set(ts.map(t => t.date))].map(dnum).sort((a, b) => a - b); if (ds.length < 3) continue;
    const gaps = ds.slice(1).map((d, i) => d - ds[i]), g = med(gaps), rh = RHYTHM.find(([, days, tol]) => Math.abs(g - days) <= tol); if (!rh) continue;
    const steady = gaps.filter(x => Math.abs(x - rh[1]) <= rh[2] * 1.6).length / gaps.length; if (steady < 0.7) continue;
    if (rh[0] === 'yearly' ? ds.length < 2 : ds.length < 3) continue;
    const last = ds[ds.length - 1]; if (now - last > rh[1] * 1.6) continue;   /* stopped */
    const amts = ts.map(t => t.amount), m = med(amts), fixed = amts.every(a => Math.abs(a - m) <= Math.max(1, m * 0.03));
    const lastT = ts[ts.length - 1], cnt = {}; for (const t of ts) if (t.category_id) cnt[t.category_id] = (cnt[t.category_id] || 0) + 1; const cat = +(Object.entries(cnt).sort((a, b) => b[1] - a[1])[0] || [null])[0] || null;
    let next = dstr(last); for (let guard = 0; guard < 60 && next <= today(); guard++) next = nextDate(next, rh[0]);
    out.push({ payee: ts.length > 1 && simKey(ts[0].payee) === simKey(lastT.payee) && ts.some(t => t.payee !== lastT.payee) ? nicePayee(lastT.payee) : lastT.payee, kind: lastT.kind, account_id: lastT.account_id, freq: rh[0], amount: fixed ? m : lastT.amount, fixed, n: ds.length, day: +dstr(last).slice(8, 10), next, cat, steady });
  }
  return out.sort((a, b) => b.n - a.n);
}
function findRepeatSheet() {
  const list = findRepeating(), A = Object.fromEntries(q('SELECT id, name, currency FROM accounts').map(a => [a.id, a]));
  if (!list.length) return toast('No new repeating payments found');
  const when = r => r.freq === 'monthly' || r.freq === 'bimonthly' || r.freq === 'quarterly' ? `around the ${r.day}${[, 'st', 'nd', 'rd'][r.day % 10 > 3 || Math.floor(r.day / 10) === 1 ? 0 : r.day % 10] || 'th'}` : '';
  openSheet(`<h2>Repeating payments found</h2><p class="sub">The same payee at a steady rhythm in your transactions. Ticked ones are added under Recurring, as reminders, with the next date and usual amount.</p>
    <div class="maybes">${list.map((r, i) => { const c = (A[r.account_id] || {}).currency || home();
      return `<label class="maybe"><input type="checkbox" data-rp2="${i}" checked><span><b>${esc(r.payee)}</b> · ${r.kind === 'in' ? '+' : '−'}${money(r.amount, c)}${r.fixed ? '' : ' (varies)'}<br>
      <small>${esc(FREQS[r.freq] || r.freq)} ${when(r)} · ${esc((A[r.account_id] || {}).name || '')} · seen ${r.n} times · next ${fmtDate(r.next)}</small></span></label>`; }).join('')}</div>
    <label class="switch"><span>Add them by themselves on the day (instead of reminding me)</span><input type="checkbox" name="auto"></label>
    <div class="btns"><button class="btn" data-f="go">Add the ticked ones</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      const auto = box.querySelector('[name=auto]').checked ? 1 : 0; let n = 0;
      box.querySelectorAll('[data-rp2]:checked').forEach(c => { const r = list[+c.dataset.rp2];
        run('INSERT INTO recurring(account_id,kind,amount,category_id,payee,note,freq,next_date,auto,active) VALUES(?,?,?,?,?,?,?,?,?,1)', [r.account_id, r.kind, +r.amount.toFixed(2), r.cat || null, r.payee, r.fixed ? null : 'Amount varies', r.freq, r.next, auto]);
        if (r.cat) learnRule(r.payee, r.cat, null); n++; });
      save(); closeSheet(); toast(n + ' repeating payment' + (n === 1 ? '' : 's') + ' added'); render(); };
  });
}
/* things you bought in the past (metals, property, other assets) and the payment in your accounts */
function purchaseTargets() {
  const H = home(), out = [], linked = new Set(q("SELECT DISTINCT link FROM transactions WHERE link IS NOT NULL").map(r => r.link));
  const hs = q('SELECT * FROM metal_holdings WHERE purchase_date IS NOT NULL').filter(h => !linked.has('metal:' + h.id));
  const byDay = {}; for (const h of hs) { const k = h.purchase_date + '|' + (h.currency || H); (byDay[k] = byDay[k] || []).push(h); }
  for (const g of Object.values(byDay)) {
    const one = (list, label) => { const st = list.map(holdingStats), withFees = st.reduce((x, y) => x + (y.cost || 0), 0), bare = list.reduce((x, h) => x + (h.cost || 0), 0);
      if (withFees > 0) out.push({ link: 'metal:' + list[0].id, label, date: list[0].purchase_date, amounts: [...new Set([withFees, bare].filter(v => v > 0).map(v => +v.toFixed(2)))], cur: list[0].currency || H, cat: 'Precious metals' }); };
    if (g.length > 1) one(g, `${g.length} metal purchases on the same day`);
    for (const h of g) one([h], h.description || METAL[h.metal].name);
  }
  for (const p of q('SELECT * FROM properties WHERE purchase_date IS NOT NULL AND purchase_price>0')) if (!linked.has('property:' + p.id) && ![...linked].some(l => String(l).startsWith('property:' + p.id + ':')))
    out.push({ link: 'property:' + p.id, label: p.name, date: p.purchase_date, amounts: [...new Set([p.purchase_price, p.purchase_price + (p.purchase_costs || 0)])], cur: p.currency || H, cat: 'Property' });
  for (const a of q('SELECT * FROM other_assets WHERE purchase_date IS NOT NULL AND purchase_price>0')) if (!linked.has('asset:' + a.id))
    out.push({ link: 'asset:' + a.id, label: a.name, date: a.purchase_date, amounts: [a.purchase_price], cur: a.currency || H, cat: 'Big purchases' });
  return out;
}
function purchaseCandidates(tg) {
  const rows = q("SELECT t.*, COALESCE(a.currency, ?) acur, a.name aname FROM transactions t JOIN accounts a ON a.id=t.account_id WHERE t.kind='out' AND t.link IS NULL AND t.date>=? AND t.date<=?",
    [home(), dstr(dnum(tg.date) - 7), dstr(dnum(tg.date) + 7)]);
  const c = [];
  for (const t of rows) { const v = t.acur === tg.cur ? t.amount : conv(t.amount, t.acur, tg.cur); if (v == null) continue;
    const best = Math.min(...tg.amounts.map(a => Math.abs(v - a) / Math.max(a, 1))); if (best > (t.acur === tg.cur ? 0.01 : 0.03)) continue;
    c.push(Object.assign(t, { off: best, days: Math.abs(dnum(t.date) - dnum(tg.date)) })); }
  return c.sort((x, y) => (x.off - y.off) || (x.days - y.days)).slice(0, 4);
}
function matchPurchases() {
  const tgs = purchaseTargets(); if (!tgs.length) return toast('Every purchase with a date and price is already linked to a payment');
  const used = new Set(), found = [];
  for (const tg of tgs) { const cs = purchaseCandidates(tg).filter(t => !used.has(t.id)); if (!cs.length) continue; found.push([tg, cs]); if (cs[0].off < 0.005 && cs[0].days <= 3) used.add(cs[0].id); }
  const missing = tgs.length - found.length;
  if (!found.length) return toast(`No payments found for ${tgs.length} purchase${tgs.length > 1 ? 's' : ''} (paid in cash, or before your records start?)`);
  openSheet(`<h2>Purchases found in your accounts</h2><p class="sub">Same amount within 1%, within a week of the purchase date. A linked payment shows on the item's page and counts as savings and investments, not spending.</p>
    ${found.map(([tg, cs], i) => `<div class="simg"><b>${esc(tg.label)}</b> <small class="sub">${fmtDate(tg.date)} · ${tg.amounts.map(a => money(a, tg.cur)).join(' or ')}</small>
      <div class="maybes">${cs.map((t, k) => `<label class="maybe"><input type="radio" name="pm${i}" value="${t.id}"${k === 0 && t.off < 0.005 && t.days <= 3 ? ' checked' : ''}><span>${fmtDate(t.date)} · ${money(t.amount, t.acur)} · ${esc(t.aname)}<br><small>${esc(t.payee || '')} ${t.category_id ? '· ' + esc(cats().label(t.category_id)) : ''}</small></span></label>`).join('')}
      <label class="maybe"><input type="radio" name="pm${i}" value=""${cs[0].off < 0.005 && cs[0].days <= 3 ? '' : ' checked'}><span>None of these</span></label></div></div>`).join('')}
    ${missing ? `<p class="hint">${missing} other purchase${missing > 1 ? 's have' : ' has'} no matching payment (paid in cash, from an account not in the app, or before your records start).</p>` : ''}
    <div class="btns"><button class="btn" data-f="go">Link the chosen payments</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      const C = cats(), saveTop = C.rows.find(c => !c.parent_id && c.kind === 'save'); let n = 0; const taken = new Set();
      for (let i = 0; i < found.length; i++) { const v = (box.querySelector(`[name=pm${i}]:checked`) || {}).value; if (!v || taken.has(v)) continue; taken.add(v);
        const tg = found[i][0], t = found[i][1].find(x => String(x.id) === v), sub = C.rows.find(c => c.kind === 'save' && c.name === tg.cat) || saveTop;
        const keepCat = t.category_id && C.top(t.category_id) && C.top(t.category_id).kind === 'save';
        run('UPDATE transactions SET link=?, category_id=? WHERE id=?', [tg.link, keepCat ? t.category_id : (sub ? sub.id : t.category_id), t.id]); n++; }
      save(); closeSheet(); toast(n ? n + ' purchase' + (n > 1 ? 's' : '') + ' linked' : 'Nothing linked'); render(); };
  });
}
/* ---------------- 1.18: reconcile with the bank ----------------
   Each balance check (from a bank file, a statement or a cash count) is compared with the check before it plus the
   transactions in between. A difference means something is missing, doubled or wrong. Per month you see the difference,
   per year and in total; one tap adds a correction. Entries you typed that no bank file has shown yet are "not in bank yet".
   Money that left one of your accounts and arrived in another (BR TO BR at RBC) is linked into one transfer. */
const XFER_RE = /\b(br\s*to\s*br|transfer|virement|tfr|xfer|trsf|inter-?account)\b/i, ETR_RE = /\b(e-?transfer|interac|etfr|e-?tfr|send money)\b/i;
const acctOpen = a => !a || (a.status !== 'hidden' && a.status !== 'closed');
function pendFrom(id) {   /* entries from this day on should show up in the bank's files */
  if (id in PFROM) return PFROM[id];
  const a = q('SELECT type FROM accounts WHERE id=?', [id])[0];
  const r = a && a.type !== 'cash' ? q("SELECT MIN(date) d FROM transactions WHERE (account_id=? AND bank_ok=2) OR (to_account_id=? AND import_id2 IS NOT NULL)", [id, id])[0] : null;
  return (PFROM[id] = r && r.d || null);
}
function isWaiting(t, id) {
  if (t.kind === 'transfer' && t.to_account_id === id && t.account_id !== id) { const f = pendFrom(id); return !!f && t.date >= f && !t.import_id2; }
  if (t.account_id !== id) return false; const f = pendFrom(id); return !!f && t.date >= f && !t.bank_ok;
}
function corrCat() {
  let r = cats().rows.find(c => !c.parent_id && c.name === 'Balance corrections');
  if (!r) { run("INSERT INTO categories(name,parent_id,kind,sort) VALUES('Balance corrections',NULL,'save',905)"); clearCats(); r = cats().rows.find(c => !c.parent_id && c.name === 'Balance corrections'); }
  return r ? r.id : null;
}
/* every balance check after the first, with what your transactions say */
function reconPeriods(a) { const k = '__rp' + a.id; return BALC[k] || (BALC[k] = reconPeriods0(a)); }
/* 2.2: a check needing attention: a difference, or one that cannot be worked out */
const pOff = p => !!p && (p.unknown || p.status === 'nostart' || Math.abs(p.gap || 0) >= 0.0005);   /* 2.4: "no starting balance" is flagged as not verified, never as agreeing */   /* 2.3: flagged while the WHOLE gap is open, not only when it is new */
function reconPeriods0(a) {   /* 2.3: every balance check against what the app counts at the end of that day (or at its cut).
     gap  = the whole difference at that check (what is still open);
     diff = only what is NEW since the check before (so sums by month or year never count one gap twice, whether the
            checks are comparisons or starting points);
     status: 'unknown' (cannot be worked out), 'nostart' (no starting balance before it: checked against the sum of all
            transactions only), 'mismatch', 'ok'. Unknown and nostart are never "verified". */
  const bs = q('SELECT * FROM account_balances WHERE account_id=? AND (compare IS NULL OR compare<2) ORDER BY date, id', [a.id]), out = [], cur = a.currency || home(), sc = minorOf(cur), mn = v => Math.round((+v || 0) * sc);
  const all = q('SELECT id, date, to_date, created, kind, amount, to_amount, to_est, account_id, to_account_id, category_id, nobal, bank_ok, import_id, import_id2, payee FROM transactions WHERE account_id=? OR to_account_id=?', [a.id, a.id])
    .map(t => [ckKey(txDay(t, a.id), t.created), t]).sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1].id - y[1].id);
  const sg = b => a.type === 'credit' ? -b : b, cc = (cats().rows.find(c => !c.parent_id && c.name === 'Balance corrections') || {}).id;
  const rows = bs.map(r => ({ r, key: chkKey(r) })).sort((x, y) => x.key < y.key ? -1 : x.key > y.key ? 1 : x.r.id - y.r.id);
  let base = { row: null, key: '', c: 0 }, j = 0, lastGap = 0;
  for (const { r, key } of rows) {
    if (!base.row && !r.compare) { while (j < all.length && all[j][0] <= key) j++; base = { row: r, key, c: mn(sg(r.balance)) }; lastGap = 0; continue; }
    while (j < all.length && all[j][0] <= base.key) j++;
    const txs = []; let jj = j, e = 0, fix = 0, unk = false;
    while (jj < all.length && all[jj][0] <= key) { const t = all[jj][1]; txs.push(t); const v = txEffect(t, a.id, cur); if (v == null) unk = true; else { e += mn(v); if (cc && t.category_id === cc) fix += mn(v); } jj++; }
    /* 2.4: a bank balance is compared with what the bank has CLEARED: your entries the bank has not shown yet (no bank line for
       them, dated inside what the file covered) are "not in the bank yet" and listed, not counted as a difference */
    const pending = []; let pe = 0;
    if (r.compare) { const conf = t => { const inLeg = t.kind === 'transfer' && t.to_account_id === a.id && t.account_id !== a.id; return inLeg ? /^(ref|f|h):/.test(t.import_id2 || '') : (t.bank_ok === 2 || /^(ref|f|h):/.test(t.import_id || '') || /^(ref|f|h):/.test(t.import_id2 || '')); };
      const confD = txs.filter(t => conf(t) && !t.nobal).map(t => txDay(t, a.id)).sort()[0], from = r.cov_from || confD;
      if (from) for (const t of txs) { if (t.nobal || conf(t) || (cc && t.category_id === cc) || txDay(t, a.id) < from) continue; const v = txEffect(t, a.id, cur); if (v == null) continue; pending.push(t); pe += mn(v); } }
    const exp = base.c + e - pe, gap = unk ? null : mn(sg(r.balance)) - exp, diff = gap == null ? null : gap - lastGap;
    const status = unk ? 'unknown' : Math.abs(gap) > 0 ? 'mismatch' : !base.row ? 'nostart' : 'ok';
    out.push({ check: r, prev: base.row, compare: !!r.compare, noStart: !base.row, unknown: unk, status, bank: sg(r.balance), expected: unk ? null : exp / sc, book: unk ? null : (exp + pe) / sc, pending, pendingNet: pe / sc, gap: gap == null ? null : gap / sc, diff: diff == null ? null : diff / sc, fix: fix / sc, n: txs.length, txs, ym: r.date.slice(0, 7) });
    if (gap != null) lastGap = gap;
    if (!r.compare) { base = { row: r, key, c: mn(sg(r.balance)) }; j = jj; lastGap = 0; }
  }
  return out;
}
function monthsOf(periods) {   /* several checks in one month add up */
  const m = new Map();
  for (const p of periods) { const x = m.get(p.ym) || { ym: p.ym, diff: 0, fix: 0, n: 0, bank: 0, last: null, periods: [] };
    x.diff += p.diff || 0; x.unknown = x.unknown || p.unknown; x.fix += p.fix; x.n += p.n; x.bank = p.bank; x.last = p.check; x.periods.push(p); m.set(p.ym, x); }
  return [...m.values()].reverse();
}
const ymLabel = ym => new Date(ym + '-15T12:00:00').toLocaleDateString('en-CA', { month: 'long', year: 'numeric' });
/* money moving between two of your accounts, entered on both sides: link each pair into one transfer */
function findTransfers(since) { if (since) return findTransfers0(since); return BALC.__ft || (BALC.__ft = findTransfers0()); }
function findTransfers0(since) {
  let no = []; try { no = JSON.parse(getSetting('xfer_no', '[]')); } catch (e) { no = []; } const NO = new Set(no);
  const A = Object.fromEntries(q('SELECT * FROM accounts').map(a => [a.id, a]));
  const TC = 'id, uid, date, amount, account_id, payee, note, category_id, created, import_id, kind', outs = q(`SELECT ${TC} FROM transactions WHERE kind='out' ORDER BY date`), ins = q(`SELECT ${TC} FROM transactions WHERE kind='in' ORDER BY date`), byAmt = new Map();
  for (const t of ins) { const k = t.amount.toFixed(2); if (!byAmt.has(k)) byAmt.set(k, []); byAmt.get(k).push(t); }
  const used = new Set(), pairs = [], loose = t => XFER_RE.test((t.payee || '') + ' ' + (t.note || '')) && !ETR_RE.test((t.payee || '') + ' ' + (t.note || ''));
  const xc = transferCat();
  const score = (o, i) => (loose(o) ? 2 : 0) + (loose(i) ? 2 : 0) + (xc && o.category_id === xc ? 2 : 0) + (xc && i.category_id === xc ? 2 : 0) + (!o.category_id ? 1 : 0) + (!i.category_id ? 1 : 0) - Math.abs(dnum(o.date) - dnum(i.date));
  const cand = [], sig = t => loose(t) || (xc && t.category_id === xc);
  for (const o of outs) { const ao = A[o.account_id]; if (!ao) continue;
    if (sig(o)) for (const i of ins) { const ai = A[i.account_id]; if (!ai || i.account_id === o.account_id || (ai.currency || home()) === (ao.currency || home())) continue;   /* 2.6: between currencies */
      if (Math.abs(dnum(o.date) - dnum(i.date)) > 6 || !sig(i) || NO.has(o.uid + '|' + i.uid) || (since && Math.max(o.created || 0, i.created || 0) < since)) continue;
      if (xferRateOk(o.amount, ao.currency || home(), i.amount, ai.currency || home(), o.date)) cand.push({ o, i, s: score(o, i), fx: 1 }); }
    const grp = byAmt.get(o.amount.toFixed(2)); if (!grp) continue;
    let lo = 0, hi = grp.length, from = dstr(dnum(o.date) - 6), to = dstr(dnum(o.date) + 6); while (lo < hi) { const m = (lo + hi) >> 1; if (grp[m].date < from) lo = m + 1; else hi = m; }
    for (let gi = lo; gi < grp.length && grp[gi].date <= to; gi++) { const i = grp[gi], ai = A[i.account_id];
      if (!ai || i.account_id === o.account_id || (ai.currency || home()) !== (ao.currency || home())) continue;
      if (Math.abs(dnum(o.date) - dnum(i.date)) > (sig(o) || sig(i) ? 6 : 3) || NO.has(o.uid + '|' + i.uid)) continue;   /* 2.6: up to 6 days when it says transfer */
      if (since && Math.max(o.created || 0, i.created || 0) < since) continue;
      cand.push({ o, i, s: score(o, i) }); } }
  cand.sort((x, y) => y.s - x.s);
  for (const c of cand) { if (used.has(c.o.id) || used.has(c.i.id)) continue; used.add(c.o.id); used.add(c.i.id); c.likely = c.s >= 1; pairs.push(c); }
  return pairs.sort((x, y) => x.o.date < y.o.date ? 1 : -1);
}
/* 2.6: an amount sent in one currency and received in another is about the rate of that day (within 4%: bank margins) */
function xferRateOk(sent, c1, got, c2, day) { const v = convOn(sent, c1, c2, day) || conv(sent, c1, c2); return v > 0 && got > 0 && Math.abs(got - v) / v <= 0.04; }
function linkTransfer(o, i) {   /* the money-out entry becomes the transfer; the money-in entry is folded into it (2.3: and kept as it was, in tx_sources) */
  try { const raw = q('SELECT * FROM transactions WHERE id=?', [i.id])[0]; if (raw) run('INSERT INTO tx_sources(tx_uid,raw,why,created) VALUES((SELECT uid FROM transactions WHERE id=?),?,?,?)', [o.id, JSON.stringify(raw), 'joined into a transfer', Date.now()]); } catch (e) {}
  const note = [o.note, o.payee && o.payee !== i.payee ? o.payee : '', i.payee].filter(Boolean).filter((v, k, arr) => arr.indexOf(v) === k).join(' · ').slice(0, 200);
  run('DELETE FROM transactions WHERE id=?', [i.id]);   /* 2.6: first, so its bank id moves into the transfer */
  run("UPDATE transactions SET kind='transfer', to_account_id=?, to_date=?, to_amount=?, category_id=NULL, note=?, import_id2=COALESCE(import_id2, ?) WHERE id=?", [i.account_id, i.date !== o.date ? i.date : null, Math.abs(i.amount - o.amount) >= 0.0005 ? i.amount : null, note, i.import_id || null, o.id]);   /* 2.2: the money arrives on its own day */
}
let xferTimer = null;
function offerTransfersSoon() { const t0 = Date.now() - 60000; clearTimeout(xferTimer); xferTimer = setTimeout(() => offerTransfers(true, t0), 900); }
function offerTransfers(quiet, since) {
  const pairs = findTransfers(since), A = Object.fromEntries(q('SELECT * FROM accounts').map(a => [a.id, a]));
  if (!pairs.length) { if (!quiet) toast('No new transfers between your accounts found'); return; }
  openSheet(`<h2>Transfers between your accounts</h2><p class="sub">The same amount left one of your accounts and arrived in another within a few days. Linked, it counts once, as a transfer: not as spending and not as income.</p>
    <div class="maybes">${pairs.map((p, k) => `<label class="maybe"><input type="checkbox" data-pair="${k}"${p.likely ? ' checked' : ''}>
      <span><b>${money(p.o.amount, A[p.o.account_id].currency || home())} · ${esc(A[p.o.account_id].name)} → ${esc(A[p.i.account_id].name)}</b><br>
      <small>${fmtDate(p.o.date)} ${esc(p.o.payee || cats().label(p.o.category_id) || '')}${p.i.date !== p.o.date ? ' · arrived ' + fmtDate(p.i.date) : ''} ${esc(p.i.payee && p.i.payee !== p.o.payee ? '· ' + p.i.payee : '')}</small></span></label>`).join('')}</div>
    <p class="hint">Untick any that are not a transfer (two payments of the same amount by chance); the app will not ask about them again.</p>
    <div class="btns"><button class="btn" data-f="go">Link the ticked ones</button><button class="btn light" data-f="cancel">Not now</button></div>`, box => {
    const cnt = () => { const n = box.querySelectorAll('[data-pair]:checked').length; box.querySelector('[data-f=go]').textContent = n ? `Link ${n} as transfer${n > 1 ? 's' : ''}` : 'None are transfers'; };
    box.onchange = cnt; cnt();
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      let no = []; try { no = JSON.parse(getSetting('xfer_no', '[]')); } catch (er) { no = []; }
      let n = 0; db.exec('BEGIN');
      try { box.querySelectorAll('[data-pair]').forEach(c => { const p = pairs[+c.dataset.pair]; if (c.checked) { linkTransfer(p.o, p.i); n++; } else no.push(p.o.uid + '|' + p.i.uid); }); db.exec('COMMIT'); }
      catch (er) { db.exec('ROLLBACK'); return bad('Could not link: ' + er.message); }
      setSetting('xfer_no', JSON.stringify(no.slice(-500))); BALC = {}; save(); closeSheet(); toast(n ? `${n} transfer${n > 1 ? 's' : ''} linked` : 'Noted: not transfers'); render(); };
  });
}
/* "BR TO BR" and the like with no partner in any of your accounts: you say where it went */
function looseTransfers(accountId) {
  let ok = []; try { ok = JSON.parse(getSetting('xfer_ok', '[]')); } catch (e) { ok = []; } const OK = new Set(ok), xc = transferCat();
  const paired = new Set(findTransfers().flatMap(p => [p.o.id, p.i.id]));
  const LK = ['transfer', 'br to br', 'br  to br', 'virement', 'tfr', 'xfer', 'trsf', 'inter'].map(w => `(lower(COALESCE(t.payee,'')||' '||COALESCE(t.note,'')) LIKE '%${w}%')`).join(' OR ');
  return q("SELECT t.* FROM transactions t JOIN accounts a ON a.id=t.account_id WHERE t.kind<>'transfer' AND a.type<>'credit' AND (" + LK + (xc ? ' OR t.category_id=' + (+xc) : '') + ')' + (accountId ? ' AND t.account_id=?' : '') + ' ORDER BY t.date DESC', accountId ? [accountId] : [])
    .filter(t => !OK.has(t.uid) && !paired.has(t.id) && ((XFER_RE.test((t.payee || '') + ' ' + (t.note || '')) && !ETR_RE.test((t.payee || '') + ' ' + (t.note || ''))) || (xc && t.category_id === xc)));
}
function looseHtml(list) {
  if (!list.length) return '';
  const total = list.length; list = list.slice(0, 40);   /* 1.20: the newest 40; the rest after these are done */
  const A = Object.fromEntries(q('SELECT * FROM accounts').map(a => [a.id, a]));
  return `<h2 class="sect">Transfers to sort out <span class="sub">${total}${total > list.length ? ' · newest ' + list.length + ' shown' : ''}</span></h2><div class="card"><p class="sub" style="margin-top:0">These say “transfer”, but no other account of yours shows the money arriving (or leaving). Choose the other account: the money then shows there too. If it was really a payment, choose “Not a transfer”.</p>
    <div class="txns" style="margin-top:0">${list.map(t => { const a = A[t.account_id] || {}, c = a.currency || home();
      const opts = Object.values(A).filter(x => x.id !== t.account_id).map(x => `<option value="${x.id}">${t.kind === 'out' ? 'Moved to' : 'Came from'} ${esc(x.name)}${(x.currency || home()) !== c ? ' (' + esc(x.currency) + ')' : ''}</option>`).join('');
      return `<div class="txn"><div class="txn-top"><span class="txn-date">${fmtDate(t.date)}</span><span class="txn-desc">${esc(t.payee || '')} · ${esc(a.name || '')}</span><span class="strongv ${t.kind === 'in' ? 'up' : 'down'}" style="margin-left:auto">${t.kind === 'in' ? '+' : '−'}${money(t.amount, c)}</span></div>
        <div class="loosego"><select class="loosesel nosearch" id="loose${t.id}"><option value="">Choose…</option>${opts}<option value="keep">Not a transfer: ${t.kind === 'out' ? 'a payment (spending)' : 'income'}</option></select><button class="btn small" data-act="xfer-apply" data-id="${t.id}">Save</button></div></div>`; }).join('')}</div></div>`;
}
function applyLoose(id) {
  const t = q('SELECT * FROM transactions WHERE id=?', [id])[0], el = document.getElementById('loose' + id); if (!t || !el) return;
  if (!el.value) return toast('First choose where the money went');
  if (el.value === 'keep') { let ok = []; try { ok = JSON.parse(getSetting('xfer_ok', '[]')); } catch (e) { ok = []; } ok.push(t.uid); setSetting('xfer_ok', JSON.stringify(ok.slice(-2000))); BALC = {};
    if (t.category_id && t.category_id === transferCat()) run('UPDATE transactions SET category_id=NULL WHERE id=?', [id]);
    save(); toast(t.category_id === transferCat() ? 'Kept; give it a category under Cash flow' : 'Kept as it is'); return render(); }
  const z = +el.value, note = [t.note, t.payee].filter(Boolean).join(' · ').slice(0, 200);
  if (t.kind === 'out') run("UPDATE transactions SET kind='transfer', to_account_id=?, category_id=NULL, note=? WHERE id=?", [z, note, id]);
  else run("UPDATE transactions SET kind='transfer', account_id=?, to_account_id=?, category_id=NULL, note=?, import_id2=COALESCE(import_id2, import_id), import_id=NULL, bank_ok=NULL WHERE id=?", [z, t.account_id, note, id]);
  if (t.payee && normPayee(t.payee).length >= 4 && !/\d{4,}/.test(t.payee)) learnRule(t.payee, null, z);
  BALC = {}; save(); render();
  const c1 = (q('SELECT currency FROM accounts WHERE id=?', [t.account_id])[0] || {}).currency || home(), c2 = (q('SELECT currency FROM accounts WHERE id=?', [z])[0] || {}).currency || home();
  if (c1 !== c2) { toast('Now type the amount that arrived, from your statement'); txForm(id); } else toast('Linked as a transfer');   /* 2.6: between currencies, the amount received is never guessed */
}
/* 1.19: type the closing balance of each monthly statement; each becomes a balance check on the last day of that month */
function stmtBalances(id) {
  const a = q('SELECT * FROM accounts WHERE id=?', [id])[0]; if (!a) return;
  const c = a.currency || home(), cr = a.type === 'credit', first = [(q('SELECT MIN(date) d FROM transactions WHERE account_id=? OR to_account_id=?', [id, id])[0] || {}).d, (q('SELECT MIN(date) d FROM account_balances WHERE account_id=?', [id])[0] || {}).d].filter(Boolean).sort()[0] || today();
  const ends = []; let y = +today().slice(0, 4), m = +today().slice(5, 7) - 1;
  for (let k = 0; k < 36; k++) { if (m < 1) { m = 12; y--; } const e = `${y}-${String(m).padStart(2, '0')}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; if (e < first) break; ends.push(e); m--; }
  const have = Object.fromEntries(q('SELECT date, balance FROM account_balances WHERE account_id=?', [id]).map(r => [r.date, r.balance]));
  openSheet(`<h2>Balances from statements · ${esc(a.name)}</h2><p class="sub">From each monthly statement, type the ${cr ? 'balance owed' : 'closing balance'} on the last day. Fill in only the months you want to check; start with the months around the difference.</p>
    <div class="stmtgrid">${ends.map(e => `<label class="f"><span>${new Date(e + 'T12:00:00').toLocaleDateString('en-CA', { month: 'short', year: 'numeric' })}${have[e] != null ? ' ✓' : ''}</span><input name="e${e}" inputmode="decimal" autocomplete="off" value="${have[e] != null ? +(cr ? Math.abs(have[e]) : have[e]).toFixed(2) : ''}"${have[e] != null ? ' disabled' : ''}></label>`).join('')}</div>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      const d = formData(box); let n = 0;
      for (const e2 of ends) { const v = d['e' + e2]; if (v == null || String(v).trim() === '' || have[e2] != null) continue; const x = num(v); if (Number.isNaN(x)) return bad('Check the amount for ' + e2.slice(0, 7) + '.');
        run('INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(?,?,?,?,?)', [id, e2, cr ? Math.abs(x) : x, 'Statement', 9e12]); n++; }
      save(); closeSheet(); toast(n ? n + ' statement balance' + (n > 1 ? 's' : '') + ' added' : 'Nothing added'); render(); };
  });
}
function settingsNav() {
  const v = view(); v.classList.toggle('hasnav', state.tab === 'more'); if (state.tab !== 'more') return;
  const hs = Array.from(v.querySelectorAll(':scope > h2.sect')); if (hs.length < 3) return;
  const nav = document.createElement('nav'); nav.className = 'setnav nomask'; nav.setAttribute('aria-label', 'Settings sections');
  nav.innerHTML = hs.map((h, i) => `<button data-sn="${i}">${esc((h.childNodes[0] && h.childNodes[0].textContent || h.textContent).trim())}</button>`).join('');
  v.prepend(nav);
  const place = () => { const hd = document.getElementById('top'); nav.style.top = window.innerWidth >= 980 && hd ? (hd.getBoundingClientRect().bottom + 14) + 'px' : ''; };
  place(); window.onresize = place;
  nav.onclick = e => { const b = e.target.closest('[data-sn]'); if (!b) return; const h = hs[+b.dataset.sn];
    if (h.classList.contains('closed')) h.click();
    nav.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    v.scrollTo({ top: h.offsetTop - (window.innerWidth >= 980 ? 8 : nav.offsetHeight + 12), behavior: 'smooth' }); };
}
/* 1.20: an error you cannot trace: recorded as a balance correction (not spending, not income), so the balance matches the bank */
function addCorrection(id, date, diff, note, created) {
  run('INSERT INTO transactions(account_id,date,kind,amount,category_id,payee,note,created,bank_ok) VALUES(?,?,?,?,?,?,?,?,1)',
    [id, date, diff > 0 ? 'in' : 'out', roundCur(Math.abs(diff), (q('SELECT currency FROM accounts WHERE id=?', [id])[0] || {}).currency || home()), corrCat(), 'Balance correction', note, created]);   /* 2.4: at the currency's own precision (0.003 stays 0.003) */
}
function errorForm(id) {
  const a = q('SELECT * FROM accounts WHERE id=?', [id])[0]; if (!a) return; const c = a.currency || home(), cr = a.type === 'credit';
  openSheet(`<h2>Record an error · ${esc(a.name)}</h2><p class="sub">When the balance is wrong and the cause cannot be found, record the difference here. It is kept under "Balance corrections", shown on the Reconcile page, and not counted as spending or income.</p>
    <div class="f2"><label class="f"><span>Date</span><input type="date" name="date" value="${today()}"></label><label class="f"><span>Amount (${esc(c)})</span><input name="amount" inputmode="decimal" autocomplete="off"></label></div>
    <div class="f"><span>Which way?</span><div class="freqs"><label class="freqo"><input type="radio" name="way" value="more" checked><span>${cr ? 'I owe less than the app says' : 'The bank shows more'}</span></label><label class="freqo"><input type="radio" name="way" value="less"><span>${cr ? 'I owe more than the app says' : 'The bank shows less'}</span></label></div></div>
    <label class="f"><span>Note</span><input name="note" value="Unexplained difference"></label>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      const d = formData(box), x = num(d.amount); if (Number.isNaN(x) || !x) return bad('Type the amount of the error.');
      addCorrection(id, d.date || today(), d.way === 'less' ? -Math.abs(x) : Math.abs(x), (d.note || 'Unexplained difference').slice(0, 200), -1);   /* -1: before a bank balance of the same day */
      save(); closeSheet(); toast('Error recorded as a balance correction'); render(); };
  });
}
/* 2.0: corrections one at a time, earliest first, working it out again after each: a missing payment seen by
   several bank comparisons is corrected once, not once per comparison. */
function fixPeriods(a) { const c = a.currency || home(); let n = 0;
  for (let k = 0; k < 2000; k++) { BALC = {}; const p = reconPeriods(a).find(x => !x.unknown && Math.abs(x.diff || 0) >= 0.5 / minorOf(c)); if (!p || roundCur(Math.abs(p.diff), c) === 0) break;   /* 2.4: never a loop of zero corrections */
    addCorrection(a.id, p.check.date, p.diff, `Reconcile: the ${a.type === 'cash' ? 'count' : 'bank'} showed ${money(Math.abs(p.bank), c)} on ${fmtDate(p.check.date)}`, (p.check.created || 0) - 1); n++; }
  BALC = {}; return n; }
/* what today's balances would become, worked out and then taken back */
function dryRun(fn, ids) { const before = ids.map(i => (acctBalance(i) || {}).balance || 0); db.exec('SAVEPOINT dry'); let after, r;
  try { r = fn(); BALC = {}; after = ids.map(i => (acctBalance(i) || {}).balance || 0); } finally { db.exec('ROLLBACK TO dry'); db.exec('RELEASE dry'); BALC = {}; }
  return { r, before, after }; }
const balChanges = (ids, D) => ids.map((i, k) => [q('SELECT * FROM accounts WHERE id=?', [i])[0], D.before[k], D.after[k]]).filter(([a, x, y]) => a && Math.abs(x - y) >= 0.005)
  .map(([a, x, y]) => `${a.name}: ${money(x, a.currency || home())} → ${money(y, a.currency || home())}`);
async function correctEveryAccount() {
  const todo = q('SELECT * FROM accounts').filter(a => reconPeriods(a).some(pOff)); if (!todo.length) return toast('Every account already agrees with the bank ✓');
  const ids = todo.map(a => a.id), D = dryRun(() => todo.reduce((n, a) => n + fixPeriods(a), 0), ids), ch = balChanges(ids, D);
  if (!await ask(`Add ${D.r} correction${D.r > 1 ? 's' : ''} in ${todo.length} account${todo.length > 1 ? 's' : ''}, under "Balance corrections", so every balance agrees with the bank? ${ch.length ? 'Today\'s balance changes: ' + ch.join('; ') + '.' : 'Today\'s balances stay as they are.'} You can delete any of them later.`, 'Correct all')) return;
  db.exec('BEGIN'); let n = 0; try { for (const a of todo) n += fixPeriods(a); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); return bad('Could not add: ' + e.message); }
  save(); toast(n + ' correction' + (n > 1 ? 's' : '') + ' added'); render();
}
/* 2.0: a balance check as a starting point or compare only: shows today's balance before and after, and asks */
/* 2.1: the bank's balance and the app's count differ: you choose, with both numbers in front of you.
   "Use the bank's balance" makes the bank's figure your balance from that day on; the gap stays visible
   (Reconcile › Why the balance is what it is), to find or to record as an error later. */
/* 2.2: checks from before 2.2 that counted only part of their day: make each one an end-of-day balance, seeing the change first */
const cutOk = () => { try { return JSON.parse(getSetting('cut_ok', '[]')) || []; } catch (e) { return []; } };
function cutFixSheet() {
  const OK = new Set(cutOk()), cs = q('SELECT b.*, a.name an, a.currency cur FROM account_balances b JOIN accounts a ON a.id=b.account_id WHERE b.cut IS NOT NULL ORDER BY b.date DESC').filter(c => !OK.has(c.id)); if (!cs.length) return toast('Nothing left ✓');
  const rows = cs.map(c => { const later = q("SELECT * FROM transactions WHERE (account_id=? OR to_account_id=?) AND date=? AND COALESCE(created,0)>? AND (nobal IS NULL OR nobal=0)", [c.account_id, c.account_id, c.date, c.cut]);
    const D = dryRun(() => run('UPDATE account_balances SET cut=NULL WHERE id=?', [c.id]), [c.account_id]); return { c, later, D }; });
  openSheet(`<h2>Same-day lines: counted twice?</h2><p class="sub" style="margin-top:0">These lines were added on the same day as a balance. If the balance is from the bank, it already includes them: choose “Already in it”. If you counted the balance yourself before they happened, choose “Came after”.</p>
    ${rows.map(({ c, later, D }, i) => `<div class="card" style="margin:0 0 10px;padding:10px"><b>${esc(c.an)}</b> <span class="sub">${fmtDate(c.date)} · ${money(c.balance, c.cur || home())}${c.note ? ' · ' + esc(c.note) : ''}</span>
      <div class="sub">Same-day lines: ${later.map(t => `${esc(t.payee || '')} ${t.kind === 'in' ? '+' : '−'}${money(t.amount, c.cur || home())}`).join(', ')}</div>
      <div class="sub">Today’s balance: ${Math.abs(D.before[0] - D.after[0]) >= 0.005 ? `${money(D.before[0], c.cur || home())} now; <b>${money(D.after[0], c.cur || home())}</b> if “Already in it”` : money(D.before[0], c.cur || home()) + ', the same either way'}</div>
      <label class="freqo nbo"><input type="radio" name="c${i}" value="end"><span><b>Already in it</b> (a bank or statement balance)</span></label>
      <label class="freqo nbo"><input type="radio" name="c${i}" value="keep"><span><b>Came after</b> (as it is now)</span></label></div>`).join('')}
    <div class="btns"><button class="btn" data-f="ok">Done</button><button class="btn light" data-f="cancel">Later</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet(); let n = 0, k = 0, ok = cutOk();
      rows.forEach(({ c }, i) => { const v = (box.querySelector(`[name=c${i}]:checked`) || {}).value; if (v === 'end') { run('UPDATE account_balances SET cut=NULL WHERE id=?', [c.id]); n++; } else if (v === 'keep') { ok.push(c.id); k++; } });
      setSetting('cut_ok', JSON.stringify(ok));
      save(); closeSheet(); toast(`${n ? n + ' already in the balance' : ''}${n && k ? ' · ' : ''}${k ? k + ' kept' : ''}${n || k ? ' (Undo ↶ takes it back)' : ''}`); render(); };
  });
}
function bankGaps(ids) {
  const out = [];
  for (const id of ids) { const a = q('SELECT * FROM accounts WHERE id=?', [id])[0]; if (!a) continue;
    const last = q('SELECT * FROM account_balances WHERE account_id=? ORDER BY date DESC, COALESCE(created,0) DESC, id DESC LIMIT 1', [id])[0];
    if (!last || last.compare !== 1) continue;
    const p = reconPeriods(a).find(x => x.check.id === last.id);
    const appC = p ? p.expected : (balanceFn(a)(last.date));
    const bankV = a.type === 'credit' ? -last.balance : last.balance;
    if (appC == null || Math.abs(bankV - appC) >= 0.5 / minorOf(a.currency || home())) out.push({ a, chk: last, bank: bankV, app: appC, diff: appC == null ? null : bankV - appC, pend: p ? p.pending : [], pendNet: p ? p.pendingNet : 0 }); }
  return out;
}
function bankBalanceAsk(ids) {
  const G = bankGaps(ids); if (!G.length) return toast('Balances agree with the bank ✓');
  openSheet(`<h2>The bank and the app differ</h2><p class="sub" style="margin-top:0">Which balance is right? Choose for each account.</p>
    ${G.map((g, i) => { const c = g.a.currency || home(); return `<div class="card" style="margin:0 0 10px;padding:10px"><b>${esc(g.a.name)}</b> <span class="sub">on ${fmtDate(g.chk.date)}</span>
      <table class="artab"><tbody><tr><td>The bank says</td><td class="n"><b>${money(g.bank, c)}</b></td></tr><tr><td>The app says</td><td class="n">${g.app == null ? '—' : money(g.app, c)}</td></tr>${g.pend && g.pend.length ? `<tr><td class="sub">Not in the bank yet (${g.pend.length}): kept on top</td><td class="n sub">${money(g.pendNet, c)}</td></tr>` : ''}${g.diff != null ? `<tr><td>Difference</td><td class="n ${g.diff < 0 ? 'down' : 'up'}">${g.diff > 0 ? '+' : '−'}${money(Math.abs(g.diff), c)}</td></tr>` : ''}</tbody></table>
      <label class="freqo nbo"><input type="radio" name="g${i}" value="bank" checked><span><b>The bank’s is right</b> (recommended)<small style="display:block">Your balance becomes the bank’s from ${fmtDate(g.chk.date)}${g.pend && g.pend.length ? `, plus your ${g.pend.length} entr${g.pend.length > 1 ? 'ies' : 'y'} not in the bank yet` : ''}.</small></span></label>
      ${g.a.type === 'credit' ? `<label class="freqo nbo"><input type="radio" name="g${i}" value="flip"><span><b>The bank shows it the other way round</b><small style="display:block">Some card files show what you owe as a plus. Then your balance becomes ${money(-g.bank, c)} (${g.bank > 0 ? 'owed' : 'in credit'}).</small></span></label>` : ''}
      <label class="freqo nbo"><input type="radio" name="g${i}" value="keep"><span><b>The app’s is right</b><small style="display:block">Nothing changes, and it stops asking about this one.</small></span></label><label class="freqo nbo"><input type="radio" name="g${i}" value="later"><span><b>Decide later</b><small style="display:block">Nothing changes; it waits in 🔔 To check.</small></span></label></div>`; }).join('')}
    <div class="btns"><button class="btn" data-f="ok">Done</button></div>`, box => {
    box.onclick = e => { if (e.target.dataset.f !== 'ok') return; let n = 0;
      G.forEach((g, i) => { const v = (box.querySelector(`[name=g${i}]:checked`) || {}).value;
        if (v === 'bank') { bankToStart(g.chk.id); n++; }
        else if (v === 'flip') { bankToStart(g.chk.id, true); n++; }
        else if (v === 'keep') run('UPDATE account_balances SET compare=2 WHERE id=?', [g.chk.id]); });
      save(); closeSheet(); toast(n ? `${n} balance${n > 1 ? 's' : ''} now as the bank shows (Undo ↶ takes it back)` : 'Kept as it was'); render(); };
  });
}
/* 2.4: a bank balance becomes a starting point: your entries the bank has not shown yet stay counted on top of it
   (book balance = the bank's cleared balance + what is not in the bank yet), so nothing you entered disappears */
function bankToStart(bid, flip) {
  const x = q('SELECT * FROM account_balances WHERE id=?', [bid])[0]; if (!x) return;
  const a = q('SELECT * FROM accounts WHERE id=?', [x.account_id])[0], p = reconPeriods(a).find(y => y.check.id === bid);
  const cr = a.type === 'credit', bank = (flip ? -1 : 1) * (cr ? -x.balance : x.balance), pend = p && p.pending.length ? p.pendingNet : 0, book = bank + pend;
  run('UPDATE account_balances SET compare=NULL, balance=?, note=? WHERE id=?', [cr ? -book : book, pend ? `From the bank file: ${money(bank, a.currency || home())} + ${p.pending.length} not in the bank yet` : x.note, bid]);
}
async function chkMode(bid) {
  const x = q('SELECT * FROM account_balances WHERE id=?', [bid])[0]; if (!x) return; const to = x.compare ? null : 1;
  const D = dryRun(() => { if (to) run('UPDATE account_balances SET compare=? WHERE id=?', [to, bid]); else bankToStart(bid); }, [x.account_id]), ch = balChanges([x.account_id], D);
  if (!await ask(`${to ? 'Only compare with this balance? The app stops using it as your balance.' : 'Use this balance (' + fmtDate(x.date) + ') as your balance from that day on?'} ${ch.length ? 'Today\'s balance: ' + ch.join('; ') + '.' : 'Today\'s balance does not change.'}`, to ? 'Only compare' : 'Use it')) return;
  if (to) run('UPDATE account_balances SET compare=? WHERE id=?', [to, bid]); else bankToStart(bid);
  save(); toast('Done (Undo ↶ takes it back)'); render();
}
async function correctAll(id) {
  const a = q('SELECT * FROM accounts WHERE id=?', [id])[0]; if (!a) return;
  if (!reconPeriods(a).some(pOff)) return;
  const D = dryRun(() => fixPeriods(a), [id]), ch = balChanges([id], D);
  if (!await ask(`Add ${D.r} correction${D.r > 1 ? 's' : ''}, under "Balance corrections", so every month matches the bank? ${ch.length ? 'Today\'s balance changes: ' + ch.join('; ') + '.' : 'Today\'s balance stays as it is.'} You can delete any of them later.`, 'Correct all')) return;
  db.exec('BEGIN'); let n = 0; try { n = fixPeriods(a); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); return bad('Could not add: ' + e.message); }
  save(); toast(n + ' correction' + (n > 1 ? 's' : '') + ' added'); render();
}
/* the Reconcile page: all accounts, or one */
function renderRecon(id) {
  const H = home();
  if (!id) {
    setTitle('Reconcile', true);
    const as = q("SELECT * FROM accounts ORDER BY CASE type WHEN 'cash' THEN 2 WHEN 'credit' THEN 1 ELSE 0 END, name");
    let h = `<div class="card"><p class="sub" style="margin:0">For each account: does the bank’s latest balance match the app? Tap an account to see why, month by month.</p>
      <div class="btns"><button class="btn light" data-act="find-xfer">Find transfers between accounts</button><button class="btn light" data-act="fix-all-accts">Make every account match the bank…</button></div></div><h2 class="sect">Accounts</h2><div class="card">`;
    h += as.map(a => { const ps = reconPeriods(a), off = ps.filter(pOff), tot = ps.reduce((s, p) => s + (p.diff || 0), 0), c = a.currency || home(), last = ps[ps.length - 1];
      const pf = pendFrom(a.id), waits = pf ? q('SELECT * FROM transactions WHERE (account_id=? OR to_account_id=?) AND date>=?', [a.id, a.id, pf]).filter(t => isWaiting(t, a.id)).length : 0;
      const lp = last, lg = lp && !lp.check.compare ? 0 : lp && lp.expected != null && lp.status !== 'nostart' && lp.status !== 'unknown' ? lp.gap : null;   /* a balance the app USES is the bank's by definition */
      const st = !ps.length ? '<span class="sub">no bank balance yet</span>' : lg == null ? '<span class="sub">cannot compare yet</span>' : Math.abs(lg) < 0.5 / minorOf(c) ? `<span class="up">✓ same as the bank</span>${off.length ? ` <span class="sub">· ${off.length} earlier balance${off.length > 1 ? "s" : ""} differed</span>` : ''}` : lp.check.compare === 2 ? `<span class="sub">you kept the app’s (${lg > 0 ? '+' : '−'}${money(Math.abs(lg), c)})</span>` : `<span class="down">differs from the bank by ${lg > 0 ? '+' : '−'}${money(Math.abs(lg), c)}</span>`;
      return `<div class="arowx" data-act="recon" data-id="${a.id}"><div class="al"><div class="an">${esc(a.name)}</div><div class="sub">${st}</div><div class="sub">${last ? 'last balance ' + fmtDate(last.check.date) : ''}${waits ? (last ? ' · ' : '') + waits + ' not in bank yet' : ''}</div></div><div class="ar"><span class="chev">›</span></div></div>`; }).join('') + '</div>';
    h += looseHtml(looseTransfers());
    { const rs = as.map(a => reconPeriods(a)).filter(ps => ps.length); if (rs.length && rs.every(ps => !ps.some(pOff))) h += moodVerse('agree'); }
    view().innerHTML = h; return;
  }
  const a = q('SELECT * FROM accounts WHERE id=?', [id])[0]; if (!a) { state.reconId = null; return renderRecon(null); }
  setTitle(a.name + ' · Reconcile', true);
  const c = a.currency || home(), cr = a.type === 'credit', isCash = a.type === 'cash', ps = reconPeriods(a), months = monthsOf(ps), b = acctBalance(id);
  const off = months.filter(m => m.diff), tot = ps.reduce((s, p) => s + p.diff, 0), fixes = ps.reduce((s, p) => s + p.fix, 0);
  const show = v => cr ? money(Math.abs(v), c) : money(v, c), sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + money(Math.abs(v), c);
  /* 2.6: in plain words: what the bank said last, what the app has for that day, and the two choices */
  const lastB = q('SELECT * FROM account_balances WHERE account_id=? ORDER BY date DESC, COALESCE(created,0) DESC, id DESC LIMIT 1', [id])[0], lp = lastB ? ps.find(p => p.check.id === lastB.id) : null;
  const bankV = lastB ? (cr ? -lastB.balance : lastB.balance) : null, appV = lp ? lp.expected : null, gap = bankV != null && appV != null ? bankV - appV : null, same = gap != null && Math.abs(gap) < 0.5 / minorOf(c);
  const who = isCash ? 'Your count' : cr ? 'The statement' : 'The bank';
  let h = `<div class="card"><h2 style="margin:0 0 4px">${isCash ? 'Your cash count and the app' : 'The bank and the app'}</h2>
    ${!lastB ? `<p class="sub">No ${isCash ? 'cash count' : 'bank balance'} yet. ${isCash ? 'Count your cash' : 'Import a bank file, or type a balance from a statement'}, and the app compares it with your transactions.</p>`
    : `<div class="rblock"><div class="rrow"><span>${who} on ${fmtDate(lastB.date)}</span><b>${show(bankV)}</b></div>
      <div class="rrow"><span>The app, same day</span><b>${appV == null ? '—' : show(appV)}</b></div>
      <div class="rrow"><span>${same ? 'Result' : 'Difference'}</span><b class="${same ? 'up' : 'down'}">${same ? '✓ the same' : appV == null ? 'cannot tell yet' : sgn(gap)}</b></div></div>
      ${!same && appV != null && lastB.compare === 1 ? `<p class="sub" style="margin:4px 0">Which is right?</p><div class="btns" style="margin-top:0"><button class="btn" data-act="use-bank" data-id="${lastB.id}">${isCash ? 'Use my count' : 'The bank’s'}</button><button class="btn light" data-act="chk-accept" data-id="${lastB.id}">The app’s</button></div>
        <p class="sub" style="margin:4px 0 0">The bank’s: your balance becomes ${show(bankV)} from ${fmtDate(lastB.date)}${lp && lp.pending && lp.pending.length ? `, plus your ${lp.pending.length} entr${lp.pending.length > 1 ? 'ies' : 'y'} not in the bank yet` : ''}. The app’s: nothing changes and it stops asking. Or look below for the transaction that is missing, doubled or wrong.</p>`
      : !same && lastB.compare === 2 ? '<p class="sub" style="margin:4px 0 0">You chose to keep the app’s balance for this one.</p>' : ''}`}
    ${b && b.balance != null ? `<div class="rrow" style="margin-top:6px"><span>Balance today</span><b>${show(b.balance)}</b></div>` : ''}
    <div class="btns">${isCash ? `<button class="btn light" data-act="add-balance" data-id="${a.id}">Count your cash</button>` : `<button class="btn light" data-act="bank-import" data-id="${a.id}">Import a bank file</button><button class="btn light" data-act="stmt-bal" data-id="${a.id}">Type a statement balance</button>`}</div></div>`;
  if (months.length) {
    let yr = null;
    h += `<h2 class="sect">Month by month <span class="sub">tap a month to see its transactions</span></h2><div class="card"><div class="rtab"><div class="rth"><span>Month</span><span>${cr ? 'Owed' : isCash ? 'Counted' : 'Bank'}</span><span>Bank − app</span></div>`;
    const years = {}; for (const m of months) { const y = m.ym.slice(0, 4); years[y] = (years[y] || 0) + m.diff; }
    for (const m of months) { const y = m.ym.slice(0, 4);
      if (y !== yr) { yr = y; h += `<div class="rty"><span>${y}</span><span></span><span class="${years[y] ? 'down' : 'up'}">${years[y] ? sgn(years[y]) : '✓'}</span></div>`; }
      h += `<div class="rtr tap" data-act="recon-month" data-id="${a.id}" data-ym="${m.ym}"><span>${new Date(m.ym + '-15T12:00:00').toLocaleDateString('en-CA', { month: 'long' })}</span><span>${show(m.bank)}</span><span class="${m.diff ? 'down' : 'up'}">${m.diff ? sgn(m.diff) : '✓'}</span></div>`; }
    h += `<div class="rty tot"><span>All</span><span></span><span class="${tot ? 'down' : 'up'}">${tot ? sgn(tot) : '✓'}</span></div></div>
      <p class="sub" style="margin:6px 0 0">✓ = the bank and the app agree. ${cr ? '+ = you owe less than the app says; − = more.' : '+ = the bank has more than the app; − = less.'}</p>${off.length ? `<div class="btns"><button class="btn light" data-act="err-all" data-id="${a.id}">Make every month match the bank</button></div><p class="sub" style="margin:4px 0 0">Adds one “Balance correction” for each month that is off. Only if you cannot find what is missing.</p>` : ''}</div>`;
  }
  {   /* 2.6: every balance from the bank or a statement, in plain words: is it USED as your balance, or only COMPARED, and does it agree */
    const all = q('SELECT * FROM account_balances WHERE account_id=? ORDER BY date DESC, COALESCE(created,0) DESC, id DESC', [id]), pm = Object.fromEntries(ps.map(p => [p.check.id, p]));
    if (all.length) {
      h += `<h2 class="sect">${isCash ? 'Your cash counts' : 'Balances from the bank'} <span class="sub">${all.length}</span></h2><div class="card"><p class="sub" style="margin-top:0">⚓ <b>Used</b>: the app takes it as your balance on that day. 👁 <b>Compared</b>: the app only checks it. Today’s balance = the latest ⚓ + everything after it.</p>
      <div class="txns">${all.slice(0, state.chkAll === id ? 500 : 12).map(x => { const p = pm[x.id], src = (x.note || (isCash ? 'Your count' : 'Balance')).replace(/^From the bank file/, 'Bank file'), v = show(cr ? -x.balance : x.balance);
        const st = !x.compare ? `⚓ Used${p && p.gap ? ` · <span class="sub">it changed the app’s balance by ${sgn(p.gap)}</span>` : ''}`
          : x.compare === 2 ? `👁 Compared · you kept the app’s${p && p.gap ? ' (' + show(p.expected) + ')' : ''}`
          : p && p.gap ? `👁 Compared · <b class="down">the app has ${show(p.expected)} (${sgn(p.gap)})</b>` : p ? '👁 Compared · <span class="up">✓ same</span>' : '👁 Compared';
        const bt = !x.compare ? `<button class="btn light small" data-act="chk-mode" data-id="${x.id}">Only compare</button>`
          : `<button class="btn light small" data-act="chk-mode" data-id="${x.id}">${p && p.gap ? 'Use the bank’s' : 'Use it'}</button>${x.compare === 1 && p && p.gap ? `<button class="btn light small" data-act="chk-accept" data-id="${x.id}">Keep the app’s</button>` : ''}`;
        return `<div class="txn${x.compare === 2 ? ' off' : ''}"><div class="txn-top"><span class="txn-date">${fmtDate(x.date)}</span><span class="txn-desc">${esc(src)}</span><span class="strongv" style="margin-left:auto">${v}</span></div>
        <div class="sub">${st}</div>
        <div class="btns" style="margin:4px 0 0">${bt}<button class="btn light small" data-act="edit-bal" data-id="${a.id}" data-bid="${x.id}">Edit</button></div></div>`; }).join('')}</div>
      ${all.length > 12 && state.chkAll !== id ? `<button class="btn light small" data-act="chk-all" data-id="${id}">Show all ${all.length}</button>` : ''}</div>`; }
  }
  const pf0 = pendFrom(id), waits = pf0 ? q('SELECT * FROM transactions WHERE (account_id=? OR to_account_id=?) AND date>=? ORDER BY date DESC, id DESC', [id, id, pf0]).filter(t => isWaiting(t, id)) : [];
  if (waits.length) { const A = Object.fromEntries(q('SELECT * FROM accounts').map(x => [x.id, x]));
    h += `<h2 class="sect">Not in a bank file yet <span class="sub">${waits.length}</span></h2><div class="card"><p class="sub" style="margin-top:0">You entered these; the next bank file should confirm them. One still waiting after a month or two may be a mistake or a duplicate.</p><div class="txlist">${waits.slice(0, 100).map(t => txRow(t, A, true)).join('')}</div>${waits.length > 100 ? `<p class="sub">and ${waits.length - 100} older</p>` : ''}</div>`; }
  h += looseHtml(looseTransfers(id));
  h += `<div class="btns"><button class="btn light" data-act="find-xfer">Find transfers between accounts</button></div>`;
  if (ps.length && !ps.some(pOff)) h += moodVerse('agree');
  view().innerHTML = h;
}
/* one month: the bank, your transactions, what may be wrong, and a correction in one tap */
function reconMonth(id, ym) {
  const a = q('SELECT * FROM accounts WHERE id=?', [id])[0]; if (!a) return;
  const c = a.currency || home(), cr = a.type === 'credit', ps = reconPeriods(a).filter(p => p.ym === ym), A = Object.fromEntries(q('SELECT * FROM accounts').map(x => [x.id, x]));
  const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + money(Math.abs(v), c), show = v => cr ? money(Math.abs(v), c) : money(v, c);
  const ids = ps.flatMap(p => p.txs.map(t => t.id)), all = ids.length ? q(`SELECT * FROM transactions WHERE id IN (${ids.map(() => '?').join(',')})`, ids) : [], dupIds = new Set();
  for (const t of all) for (const u of all) if (t.id < u.id && Math.abs(t.amount - u.amount) < 0.005 && t.kind === u.kind && Math.abs(dnum(t.date) - dnum(u.date)) <= 3) { dupIds.add(t.id); dupIds.add(u.id); }
  const blocks = ps.map((p, k) => `<div class="rblock"><div class="rrow"><span>${p.prev ? fmtDate(p.prev.date) : 'From your first transaction'} → ${fmtDate(p.check.date)}${p.compare ? '' : ' · ⚓ used as the balance'}</span></div>
    <div class="rrow"><span>${a.type === 'cash' ? 'You counted' : cr ? 'Statement says you owe' : 'The bank says'}</span><b>${show(p.bank)}</b></div>
    <div class="rrow"><span>The app says${p.pending && p.pending.length ? ' (what the bank has)' : ''}</span><b>${p.unknown ? '— (a transfer between currencies has no amount received)' : show(p.expected)}</b></div>
    ${p.pending && p.pending.length ? `<div class="rrow"><span class="sub">Not in the bank yet: ${p.pending.length} (${p.pending.slice(0, 3).map(t => esc(t.payee || '') + ' ' + fmtDate(txDay(t, id))).join(', ')}${p.pending.length > 3 ? '…' : ''})</span><b class="sub">${show(p.pendingNet)}</b></div>` : ''}
    <div class="rrow"><span>Difference</span><b class="${pOff(p) ? 'down' : 'up'}">${p.unknown ? 'not known yet' : p.status === 'nostart' ? 'cannot check: no earlier balance to start from' : p.gap ? sgn(p.gap) + (p.compare && Math.abs((p.gap || 0) - (p.diff || 0)) >= 0.005 ? ` (${sgn(p.diff)} new since the comparison before)` : '') : '✓ none'}</b></div>
    ${!p.unknown && Math.abs(p.diff || 0) >= 0.005 ? `<div class="btns"><button class="btn" data-f="fix" data-k="${k}">Add a correction of ${sgn(p.diff)}</button></div>` : ''}</div>`).join('');
  const dups = all.filter(t => dupIds.has(t.id)), waits = all.filter(t => isWaiting(t, id) && !dupIds.has(t.id));
  openSheet(`<h2>${ymLabel(ym)} · ${esc(a.name)}</h2>${blocks}
    ${ps.some(pOff) ? `<p class="hint">First look for the cause: ${dups.length ? 'entries that may be doubled, ' : ''}${waits.length ? 'entries no bank file has shown, ' : ''}a missing entry (import this month's bank file: only what is missing is added), or a wrong amount. If you cannot find it, add a correction so the balance continues from the bank's figure; it is kept under "Balance corrections" and not counted as spending.</p>` : ''}
    ${dups.length ? `<h3 class="ieh">Same amount within 3 days: doubled?</h3><div class="txlist">${dups.map(t => txRow(t, A, true)).join('')}</div>` : ''}
    ${waits.length ? `<h3 class="ieh">Not in a bank file</h3><div class="txlist">${waits.map(t => txRow(t, A, true)).join('')}</div>` : ''}
    <div class="btns">${a.type === 'cash' ? '' : '<button class="btn light" data-f="imp">Import a bank file</button>'}<button class="btn light" data-f="list">All ${all.length} transactions</button></div>
    <div class="btns"><button class="btn light" data-f="cancel">Close</button></div>`, box => {
    box.onclick = e => { const tx = e.target.closest('[data-tx]'); if (tx) { closeSheet(); return txForm(+tx.dataset.tx); }
      const f = (e.target.closest('[data-f]') || {}).dataset; if (!f || !f.f) return;
      if (f.f === 'cancel') return closeSheet();
      if (f.f === 'imp') { closeSheet(); return bankImport(id); }
      if (f.f === 'list') { closeSheet(); state.tab = 'money'; state.msec = 'tx'; state.txAcct = String(id); state.txMonth = ym; render(); view().scrollTop = 0; return; }
      if (f.f === 'fix') { const p = ps[+f.k];
        addCorrection(id, p.check.date, p.diff, `Reconcile: the ${a.type === 'cash' ? 'count' : 'bank'} showed ${show(p.bank)} on ${fmtDate(p.check.date)}`, (p.check.created || 0) - 1);
        save(); toast('Correction added'); render(); reconMonth(id, ym); } };
  });
}

/* ---------------- 1.12: Overview cards fold too; a folded card or section can show its total ---------------- */
const cardFolded = k => folded().has('overview:card:' + k);
function foldBits(k, total) {
  return `<span class="ptot">${total}</span><button class="cfold" data-cfold="${k}" aria-label="Fold or unfold"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`;
}
function toggleCard(k) {
  const F = folded(), key = 'overview:card:' + k; if (F.has(key)) F.delete(key); else F.add(key);
  setSetting('folded', JSON.stringify(Array.from(F))); save('auto');
  const c = view().querySelector(`.ocard[data-go="${k}"]`); if (c) c.classList.toggle('folded', F.has(key));
}
/* ---------------- 1.10: several transactions at once ----------------
   "Select several…" (or a long press on a transaction) turns on ticks; the bar at the bottom edits or deletes them. */
function pickTx(row, id) {
  if (state.sel.has(id)) state.sel.delete(id); else state.sel.add(id);
  row.classList.toggle('picked', state.sel.has(id)); const tk = row.querySelector('.tick'); if (tk) tk.classList.toggle('on', state.sel.has(id));
  selBar();
}
function selBar() {
  const b = document.getElementById('selbar'); if (!b) return;
  document.body.classList.toggle('selecting', !!state.sel);
  if (!state.sel) { b.hidden = true; return; }
  const n = state.sel.size, all = Array.from(view().querySelectorAll('[data-tx]')).length;
  /* 1.57: a small box out of the way (bottom right), not a full-width bar; drag ⠿ to move it */
  b.innerHTML = `<span class="grip" title="Drag to move" aria-label="Move">⠿</span><span class="sn" title="${n} selected"><b>${n}</b></span><button data-sel="all" title="${n && n === all ? 'Select none' : 'Select all shown'}">${n && n === all ? 'None' : 'All'}</button><button data-sel="edit" title="Edit the selected"${n ? '' : ' disabled'}>✎</button><button data-sel="del" class="dz" title="Delete the selected"${n ? '' : ' disabled'}>🗑</button><button data-sel="done" title="Done" aria-label="Done">✕</button>`;
  b.hidden = false; placeSelBar();
}
/* 1.28: the bar can be dragged anywhere (it remembers where), so it never hides what you want to see */
let SELPOS = null; try { SELPOS = JSON.parse(localStorage.getItem('kjt_selbar') || 'null'); } catch (e) { SELPOS = null; }
function placeSelBar() {
  const b = document.getElementById('selbar'); if (!b || b.hidden) return;
  if (!SELPOS) { b.style.top = b.style.left = b.style.width = ''; b.style.bottom = b.style.right = ''; return; }
  const w = Math.min(b.offsetWidth || 360, window.innerWidth - 8), h = b.offsetHeight || 52;
  const x = Math.max(4, Math.min(window.innerWidth - w - 4, SELPOS.x)), y = Math.max(4, Math.min(window.innerHeight - h - 4, SELPOS.y));
  Object.assign(b.style, { top: y + 'px', left: x + 'px', bottom: 'auto', right: 'auto', width: '' });
}
(() => { const b = document.getElementById('selbar'); if (!b) return; let drag = null;
  b.addEventListener('pointerdown', e => { if (!e.target.closest('.grip')) return; e.preventDefault(); const r = b.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width }; b.setPointerCapture(e.pointerId); b.classList.add('moving'); });
  b.addEventListener('pointermove', e => { if (!drag) return; SELPOS = { x: e.clientX - drag.dx, y: e.clientY - drag.dy }; placeSelBar(); });
  const end = () => { if (!drag) return; drag = null; b.classList.remove('moving'); try { localStorage.setItem('kjt_selbar', JSON.stringify(SELPOS)); } catch (e) { /* fine */ } };
  b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
  b.addEventListener('dblclick', e => { if (!e.target.closest('.grip')) return; SELPOS = null; try { localStorage.removeItem('kjt_selbar'); } catch (er) { /* fine */ } placeSelBar(); });
  window.addEventListener('resize', placeSelBar); })();
function endSel() { state.sel = null; selBar(); render(); }
document.getElementById('selbar').addEventListener('click', e => {
  const k = e.target.dataset.sel; if (!k || !state.sel) return;
  if (k === 'done') return endSel();
  if (k === 'all') { const ids = Array.from(view().querySelectorAll('[data-tx]')).map(r => +r.dataset.tx);
    state.sel = state.sel.size === ids.length ? new Set() : new Set(ids); const st = view().scrollTop; render(); view().scrollTop = st; return selBar(); }
  const ids = Array.from(state.sel); if (!ids.length) return;
  if (k === 'del') { ask(`Delete ${ids.length} transaction${ids.length > 1 ? 's' : ''}?`).then(y => { if (!y) return;
    db.exec('BEGIN'); for (const id of ids) run('DELETE FROM transactions WHERE id=?', [id]); db.exec('COMMIT'); save(); toast(ids.length + ' deleted'); endSel(); }); return; }
  if (k === 'edit') multiEditForm(ids);
});
function multiEditForm(ids) {
  const accts = q('SELECT * FROM accounts ORDER BY abc(name)').filter(acctOpen);
  openSheet(`<h2>Change ${ids.length} transaction${ids.length > 1 ? 's' : ''}</h2><p class="sub">Only what you change here is changed; the rest stays as it is.</p>
    <label class="f"><span>Category</span><select name="cat"><option value="keep">Keep as it is</option>${catOptions('any', null).replace('<option value="">No category</option>', '<option value="none">No category</option>')}</select></label>
    <label class="f"><span>Account</span><select name="acct"><option value="keep">Keep as it is</option>${accts.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></label>
    ${field('payee', 'Payee', '', 'autocomplete="off" placeholder="keep as it is"')}
    ${field('date', 'Date', '', 'type="date"')}<p class="hint">Leave the date empty to keep each one's date.</p>
    <label class="f"><span>Linked to something you own</span><select name="link"><option value="keep">Keep as it is</option>${linkOptions('').replace('<option value="">Not linked</option>', '<option value="none">Not linked</option>')}</select></label>
    <div class="btns"><button class="btn" data-f="save">Change ${ids.length}</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      const d = formData(box), sets = [], vals = [];
      if (d.cat !== 'keep') { sets.push('category_id=?'); vals.push(d.cat === 'none' ? null : +d.cat); }
      if (d.acct !== 'keep') { sets.push('account_id=?'); vals.push(+d.acct); }
      if ((d.payee || '').trim()) { sets.push('payee=?'); vals.push(d.payee.trim()); }
      if (d.date) { if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return bad('Check the date.'); sets.push('date=?'); vals.push(d.date); }
      if (d.link !== 'keep') { sets.push('link=?'); vals.push(d.link === 'none' ? null : d.link); sets.push('link_split=?'); vals.push(null); }
      if (!sets.length) return bad('Choose what to change.');
      db.exec('BEGIN');
      for (const id of ids) { const t = q('SELECT kind, to_account_id FROM transactions WHERE id=?', [id])[0]; if (!t) continue;
        /* transfers have no category or payee; a transfer cannot go to the account it comes from */
        const s2 = [], v2 = [];
        sets.forEach((s, i) => { if (t.kind === 'transfer' && /category_id|payee/.test(s)) return; if (/account_id/.test(s) && t.kind === 'transfer' && vals[i] === t.to_account_id) return; s2.push(s); v2.push(vals[i]); });
        if (s2.length) run(`UPDATE transactions SET ${s2.join(',')} WHERE id=?`, v2.concat([id])); }
      if (d.cat !== 'keep' && d.cat !== 'none') for (const id of ids) { const t = q('SELECT payee, kind FROM transactions WHERE id=?', [id])[0]; if (t && t.kind !== 'transfer' && t.payee) learnRule(t.payee, +d.cat, null); }
      db.exec('COMMIT'); save(); closeSheet(); toast(ids.length + ' changed · remembered for next time'); endSel(); };
  });
}
/* a long press on a transaction starts choosing several; 1.51: a right-click (mouse) opens a small menu */
let lastPtr = 'mouse'; document.addEventListener('pointerdown', e => { lastPtr = e.pointerType || 'mouse'; }, true);
function ctxMenu(x, y, items) {
  closeCtx(); const m = document.createElement('div'); m.className = 'ctxmenu'; m.innerHTML = items.map(([k, l, cls]) => `<button data-cm="${k}"${cls ? ` class="${cls}"` : ''}>${l}</button>`).join('');
  document.body.appendChild(m); const r = m.getBoundingClientRect(); m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 6)) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 6)) + 'px';
  return new Promise(res => { m.onclick = e => { const b = e.target.closest('[data-cm]'); closeCtx(); res(b ? b.dataset.cm : null); }; setTimeout(() => document.addEventListener('pointerdown', ctxOut, true), 0); });
}
function ctxOut(e) { if (!e.target.closest('.ctxmenu')) closeCtx(); }
function closeCtx() { document.querySelectorAll('.ctxmenu').forEach(m => m.remove()); document.removeEventListener('pointerdown', ctxOut, true); }
view().addEventListener('contextmenu', async e => {
  const r = e.target.closest('.txrow[data-tx]'); if (!r) return;
  e.preventDefault(); const id = +r.dataset.tx;
  if (lastPtr === 'mouse' && !state.sel) {
    const t = q('SELECT * FROM transactions WHERE id=?', [id])[0]; if (!t) return;
    const a = await ctxMenu(e.clientX, e.clientY, [['edit', 'Open'], ['dup', 'Duplicate'], ['sim', 'Find similar transactions'], ['dups', 'Find duplicates of this'], ['sel', 'Select several'], ['del', 'Delete', 'danger']]);
    if (a === 'edit') txForm(id);
    else if (a === 'dup') { const cp = Object.assign({}, t); delete cp.id; delete cp.recurring_id; delete cp.import_id; delete cp.import_id2; delete cp.bank_ok; txForm(null, cp); }
    else if (a === 'dups') findDups(id);
    else if (a === 'sim') similarTx(id);
    else if (a === 'del') { if (await ask('Delete this transaction?')) { run('DELETE FROM transactions WHERE id=?', [id]); save(); render(); } }
    if (a !== 'sel') return;
  }
  if (!state.sel) { state.sel = new Set(); render(); }
  const row = view().querySelector(`.txrow[data-tx="${r.dataset.tx}"]`); if (row && !state.sel.has(+r.dataset.tx)) pickTx(row, +r.dataset.tx); selBar();
});

/* ---------------- 1.10: Back goes to the page you saw before ---------------- */
const NAVH = []; let navLast = null, navRestoring = false;
const NAVKEYS = ['tab', 'msec', 'propertyId', 'accountId', 'assetId', 'loanId', 'invId', 'txAcct', 'txMonth', 'reconId'];
const navKey = s => ['tab', 'msec', 'propertyId', 'accountId', 'assetId', 'loanId', 'invId', 'reconId'].map(k => s[k] == null ? '' : s[k]).join('|');
function navSnap() { const s = {}; for (const k of NAVKEYS) s[k] = state[k] == null ? null : state[k]; return s; }
function navBefore() {   /* called at the start of every render */
  const cur = navSnap();
  if (navLast && navKey(cur) !== navKey(navLast)) {
    if (!navRestoring) {   /* 1.22: going to a page already in the history goes back to it (no endless loops); at most 20 steps */
      const i = NAVH.findIndex(x => navKey(x) === navKey(cur));
      if (i >= 0) NAVH.length = i; else { navLast.scroll = view().scrollTop; NAVH.push(navLast); if (NAVH.length > 20) NAVH.shift(); } }
    if (state.sel) { state.sel = null; selBar(); }
  }
}
function navAfter() { navLast = navSnap(); navRestoring = false; document.getElementById('back').hidden = !NAVH.length && document.getElementById('back').hidden; }
function navRoot() { NAVH.length = 0; navLast = null; }   /* 1.22: the bottom bar, Settings and Search start fresh: Back then goes to Overview */
function navBack() {
  while (NAVH.length) { const s = NAVH.pop(); if (navKey(s) === navKey(navSnap())) continue;
    navRestoring = true; for (const k of NAVKEYS) state[k] = s[k]; render(); view().scrollTop = s.scroll || 0; return true; }
  return false;
}

/* ---------------- 1.9: every section folds; long lists show a few and "Show all" ----------------
   Runs after each screen is drawn. Tap a section's heading to fold or unfold it; the app remembers. */
let FOLDED = null;
function folded() { if (!FOLDED) { try { FOLDED = new Set(JSON.parse(getSetting('folded', '[]'))); } catch (e) { FOLDED = new Set(); } } return FOLDED; }
const LIST_SHOW = 6;
function enhanceView() {
  document.documentElement.classList.toggle('nofoldtot', getSetting('fold_totals', '1') !== '1');
  const v = view(), F = folded(), page = state.tab + (state.msec && state.tab === 'money' ? '/' + state.msec : '');
  /* sections */
  for (const h of Array.from(v.querySelectorAll(':scope > h2.sect'))) {
    const title = (h.childNodes[0] && h.childNodes[0].textContent || h.textContent).trim(), key = page + ':' + title;
    const body = document.createElement('div'); body.className = 'foldbody';
    let n = h.nextSibling;
    while (n && !(n.nodeType === 1 && n.matches('h2.sect'))) { const nx = n.nextSibling; body.appendChild(n); n = nx; }
    h.after(body);
    h.classList.add('foldh'); h.setAttribute('role', 'button'); h.tabIndex = 0;
    if (h.dataset.ftot) h.insertAdjacentHTML('beforeend', `<span class="ftot">${esc(h.dataset.ftot)}</span>`);
    h.insertAdjacentHTML('beforeend', '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>');
    const set = closed => { h.classList.toggle('closed', closed); body.hidden = closed; h.setAttribute('aria-expanded', String(!closed)); };
    const fdef = !!h.dataset.fdef;   /* folded until you open it (the app remembers that) */
    set(fdef ? !F.has(key + '!open') : F.has(key));
    const toggle = () => { const c = !h.classList.contains('closed'); set(c); if (fdef) { if (c) F.delete(key + '!open'); else F.add(key + '!open'); } else if (c) F.add(key); else F.delete(key); setSetting('folded', JSON.stringify(Array.from(F))); save('auto');
      if (!c) for (const [id, k] of [['heroS', 'hpage'], ['cfS', 'cfPage']]) { const el = document.getElementById(id); if (el) fitSwipe(el, state[k] || 0); } };
    h.onclick = toggle; h.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  }
  /* long lists */
  state.showAll = state.showAll || {};
  v.querySelectorAll('.txns, .txlist, .catlist, .alloc, .catbars').forEach((list, li) => {
    const items = Array.from(list.children).filter(c => !c.classList.contains('txday') && !c.classList.contains('morebtn'));
    if (items.length <= LIST_SHOW + 2) return;
    const key = page + ':' + li + ':' + (state.propertyId || state.accountId || state.assetId || state.loanId || state.invId || '');
    const open = !!state.showAll[key], cut = items[LIST_SHOW];
    let hide = false;
    for (const c of Array.from(list.children)) { if (c === cut) hide = true; if (hide && !open) c.classList.add('more-hidden'); }
    /* a day heading with nothing visible under it goes too */
    if (!open) list.querySelectorAll('.txday').forEach(d => { let s = d.nextElementSibling; if (!s || s.classList.contains('more-hidden') || s.classList.contains('txday')) d.classList.add('more-hidden'); });
    const b = document.createElement('button'); b.className = 'morebtn';
    b.textContent = open ? 'Show fewer' : `Show all ${items.length}`;
    b.onclick = e => { e.stopPropagation(); state.showAll[key] = !open; const st = view().scrollTop; render(); view().scrollTop = st; };
    list.appendChild(b);
  });
  /* quick add on the Cash flow pages */
  const fab = document.getElementById('fab');
  if (fab) { const inDetail = state.propertyId || state.accountId || state.assetId || state.loanId || state.invId;
    fab.hidden = !!state.sel || !(['overview', 'money', 'accounts'].includes(state.tab) && !(state.tab === 'accounts' && inDetail) && q('SELECT COUNT(*) n FROM accounts')[0].n); v.style.paddingBottom = fab.hidden ? '' : '96px'; }
}


/* ---------------- Sync between your devices, and merging two databases ----------------
   Every row has a lasting id (uid) and the time it last changed (mod); deletions leave a small note (sync_tomb).
   Merging another copy of the data (from the sync folder, or a file you pick):
   - a row only the other copy has is added; a row both have keeps the newer version;
   - a row deleted on one side is deleted on the other, unless it was changed there afterwards;
   - the same thing entered on two devices is recognised (same bank reference, same repeating payment on the
     same day, same account or category name…), so nothing is doubled.
   The sync folder is any folder your devices share, for example with Syncthing: the app keeps one file there,
   "KJT Finance data.kjtf" (encrypted when you use a passcode), and merges the copies other devices write. */
const SYNC_TABLES = ['categories', 'accounts', 'properties', 'metal_holdings', 'other_assets', 'loans', 'investments', 'recurring', 'transactions',
  'account_balances', 'rent_periods', 'property_items', 'property_values', 'property_years', 'asset_values', 'loan_payments', 'inv_trades', 'payee_rules', 'play_trades', 'bank_lines', 'tx_sources', 'bank_files'];   /* 2.4: the bank lines and joined entries go to every device too */
const NOW_MS = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)";
const NOT_BUSY = 'NOT EXISTS (SELECT 1 FROM sync_busy)';
const SYNC_SETTINGS = /^(home_currency|metal_currency|fav_currencies|fx_source|metal_source|fold_totals|neg_red|auto_prices|play_.*|watchlist|src_off|stock_source|csvmap:.*)$/;
function syncMeta() {
  run('CREATE TABLE IF NOT EXISTS sync_tomb (tbl TEXT NOT NULL, uid TEXT NOT NULL, mod INTEGER, PRIMARY KEY(tbl, uid))');
  run('CREATE TABLE IF NOT EXISTS sync_busy (x INTEGER)'); run('DELETE FROM sync_busy');
  for (const t of SYNC_TABLES) {
    const cols = q(`PRAGMA table_info(${t})`).map(r => r.name); if (!cols.length) continue;
    if (!cols.includes('uid')) run(`ALTER TABLE ${t} ADD COLUMN uid TEXT`);
    if (!cols.includes('mod')) run(`ALTER TABLE ${t} ADD COLUMN mod INTEGER`);
    run(`UPDATE ${t} SET uid = lower(hex(randomblob(16))) WHERE uid IS NULL`);
    run(`UPDATE ${t} SET mod = 1 WHERE mod IS NULL`);
    run(`CREATE UNIQUE INDEX IF NOT EXISTS ${t}_uid ON ${t}(uid)`);
    run(`CREATE TRIGGER IF NOT EXISTS ${t}_si AFTER INSERT ON ${t} WHEN NEW.uid IS NULL OR NEW.mod IS NULL BEGIN UPDATE ${t} SET uid = COALESCE(NEW.uid, lower(hex(randomblob(16)))), mod = COALESCE(NEW.mod, ${NOW_MS}) WHERE rowid = NEW.rowid; END`);
    run(`CREATE TRIGGER IF NOT EXISTS ${t}_su AFTER UPDATE ON ${t} WHEN NEW.mod IS OLD.mod AND ${NOT_BUSY} BEGIN UPDATE ${t} SET mod = ${NOW_MS} WHERE rowid = NEW.rowid; END`);
    run(`CREATE TRIGGER IF NOT EXISTS ${t}_sd AFTER DELETE ON ${t} WHEN ${NOT_BUSY} BEGIN INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES('${t}', OLD.uid, ${NOW_MS}); END`);
  }
  if (!q('PRAGMA table_info(settings)').some(r => r.name === 'mod')) { run('ALTER TABLE settings ADD COLUMN mod INTEGER'); run('UPDATE settings SET mod = 1'); }
  run(`CREATE TRIGGER IF NOT EXISTS settings_si AFTER INSERT ON settings WHEN NEW.mod IS NULL BEGIN UPDATE settings SET mod = ${NOW_MS} WHERE key = NEW.key; END`);
  run(`CREATE TRIGGER IF NOT EXISTS settings_su AFTER UPDATE ON settings WHEN NEW.mod IS OLD.mod AND ${NOT_BUSY} BEGIN UPDATE settings SET mod = ${NOW_MS} WHERE key = NEW.key; END`);
}
/* the newest change in the data you would want on your other devices */
function dataStamp() {
  let m = 0;
  for (const t of SYNC_TABLES) { const r = q(`SELECT MAX(mod) m FROM ${t}`)[0]; if (r && r.m > m) m = r.m; }
  const tb = q('SELECT MAX(mod) m FROM sync_tomb')[0]; if (tb && tb.m > m) m = tb.m;
  for (const s of q('SELECT key, mod FROM settings')) if (SYNC_SETTINGS.test(s.key) && s.mod > m) m = s.mod;
  return m;
}
function qd(dbx, sql, params) { const st = dbx.prepare(sql), out = []; try { if (params) st.bind(params); while (st.step()) out.push(st.getAsObject()); } finally { st.free(); } return out; }
/* what links one row to another, and how the same thing is recognised when entered on two devices */
const LINKS = { property: 'properties', metal: 'metal_holdings', asset: 'other_assets', loan: 'loans' };
const low = v => String(v == null ? '' : v).trim().toLowerCase();
const SYNC_SPEC = {
  bank_lines: { fk: { account_id: 'accounts' }, nat: r => [r.account_id, r.iid, r.created, r.status] },
  tx_sources: { nat: r => [r.tx_uid, r.created, r.why] },
  bank_files: { nat: r => [r.digest] },
  categories: { fk: { parent_id: 'categories' }, nat: r => [r.kind, low(r.name), r.parent_id || 0] },
  accounts: { nat: r => [low(r.name), r.type, r.currency] },
  properties: { nat: r => [low(r.name)] },
  metal_holdings: { nat: r => [r.metal, low(r.description), r.purchase_date, r.quantity, r.weight] },
  other_assets: { nat: r => [low(r.name)] },
  loans: { nat: r => [low(r.person), r.date, r.amount] },
  recurring: { fk: { account_id: 'accounts', to_account_id: 'accounts', category_id: 'categories' }, link: true, nat: r => [r.account_id, low(r.payee), r.amount, r.freq, r.kind] },
  transactions: { fk: { account_id: 'accounts', to_account_id: 'accounts', category_id: 'categories', recurring_id: 'recurring' }, link: true,
    always: r => r.import_id ? ['imp', r.account_id, r.import_id] : r.recurring_id ? ['rec', r.recurring_id, r.date] : null,
    nat: r => [r.account_id, r.date, r.kind, r.amount, low(r.payee)] },
  account_balances: { fk: { account_id: 'accounts' }, nat: r => [r.account_id, r.date, r.balance] },
  rent_periods: { fk: { property_id: 'properties' }, nat: r => [r.property_id, r.start_date, r.monthly_rent] },
  property_items: { fk: { property_id: 'properties' }, nat: r => [r.property_id, r.kind, r.start_date, r.amount] },
  property_values: { fk: { property_id: 'properties' }, nat: r => [r.property_id, r.date, r.value] },
  property_years: { fk: { property_id: 'properties' }, nat: r => [r.property_id, r.year] },
  asset_values: { fk: { asset_id: 'other_assets' }, nat: r => [r.asset_id, r.date, r.value] },
  loan_payments: { fk: { loan_id: 'loans', account_id: 'accounts' }, nat: r => [r.loan_id, r.date, r.principal, r.interest] },
  payee_rules: { fk: { category_id: 'categories', to_account_id: 'accounts' }, nat: r => [r.pattern] },
  investments: { nat: r => [r.kind, low(r.symbol || r.name), r.account] },
  inv_trades: { fk: { inv_id: 'investments' }, nat: r => [r.inv_id, r.date, r.kind, r.qty, r.price, r.amount] },
  play_trades: { nat: r => [r.date, r.kind, r.symbol, r.qty, r.price] },
};
const REQUIRED = { account_balances: 'account_id', transactions: 'account_id', recurring: 'account_id', rent_periods: 'property_id', property_items: 'property_id',
  property_values: 'property_id', property_years: 'property_id', asset_values: 'asset_id', loan_payments: 'loan_id', inv_trades: 'inv_id' };
/* brings another copy of the data into this one. firstTime: the two copies were started separately, so things that look the same are the same */
function mergeDb(rdb, firstTime) {
  const st = { added: 0, updated: 0, deleted: 0, theirsOlder: 0 }, idmap = {}, tomb = {};
  for (const t of q('SELECT * FROM sync_tomb')) tomb[t.tbl + ':' + t.uid] = t.mod;
  run('INSERT INTO sync_busy VALUES (1)'); db.exec('BEGIN');
  try {
    for (const t of SYNC_TABLES) {
      const spec = SYNC_SPEC[t] || {}, lcols = q(`PRAGMA table_info(${t})`).map(c => c.name); if (!lcols.length) continue;
      let R; try { R = qd(rdb, `SELECT * FROM ${t}`); } catch (e) { continue; }
      if (t === 'categories') R.sort((a, b) => (a.parent_id ? 1 : 0) - (b.parent_id ? 1 : 0));
      const L = q(`SELECT * FROM ${t}`), byUid = new Map(L.map(r => [r.uid, r])), remoteUids = new Set(R.map(r => r.uid));
      const key = (f, r) => { const k = f && f(r); return k ? JSON.stringify(k) : null; };
      const alwaysMap = new Map(), natMap = new Map();
      for (const r of L) { const a = key(spec.always, r); if (a) alwaysMap.set(a, r); if (!remoteUids.has(r.uid)) { const n = key(spec.nat, r); if (n && !natMap.has(n)) natMap.set(n, r); } }
      for (const r of L) if (!remoteUids.has(r.uid)) st.theirsOlder++;
      idmap[t] = {};
      for (const r0 of R) {
        const dead = tomb[t + ':' + r0.uid]; if (dead != null && dead >= r0.mod) continue;   /* deleted here after its last change there */
        const r = {}; for (const c of lcols) if (c !== 'id' && c in r0) r[c] = r0[c];
        let skip = false;
        for (const [c, ref] of Object.entries(spec.fk || {})) if (r[c] != null) { const m = (idmap[ref] || {})[r[c]]; r[c] = m == null ? null : m; }
        if (REQUIRED[t] && r[REQUIRED[t]] == null) skip = true;
        if (t === 'transactions' && r.kind === 'transfer' && (r.to_account_id == null || r.to_account_id === r.account_id)) skip = true;   /* 2.4: never a transfer to nowhere (the database refuses it) */
        if (spec.link && r.link) { const [k, n] = String(r.link).split(':'); const m = LINKS[k] && (idmap[LINKS[k]] || {})[n]; r.link = m == null ? null : k + ':' + m; }
        if (skip) continue;
        let loc = byUid.get(r0.uid), adopt = null;
        if (!loc) { const a = key(spec.always, r); if (a && alwaysMap.has(a)) loc = alwaysMap.get(a); }
        if (!loc && (firstTime || t === 'categories' || t === 'accounts' || t === 'payee_rules')) { const n = key(spec.nat, r); if (n && natMap.has(n)) { loc = natMap.get(n); natMap.delete(n); } }
        if (loc && loc.uid !== r0.uid) adopt = loc.uid < r0.uid ? loc.uid : r0.uid;   /* both sides settle on the same id */
        const cols = Object.keys(r);
        if (!loc) {
          if (t === 'payee_rules' && q('SELECT id FROM payee_rules WHERE pattern=?', [r.pattern]).length) continue;
          run(`INSERT INTO ${t}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, cols.map(c => r[c]));
          idmap[t][r0.id] = q('SELECT last_insert_rowid() id')[0].id; st.added++;
        } else {
          idmap[t][r0.id] = loc.id;
          if ((r0.mod || 0) > (loc.mod || 0)) { if (adopt) r.uid = adopt; run(`UPDATE ${t} SET ${cols.map(c => c + '=?').join(',')} WHERE id=?`, cols.map(c => r[c]).concat([loc.id])); st.updated++; }
          else { if ((loc.mod || 0) > (r0.mod || 0)) st.theirsOlder++; if (adopt && adopt !== loc.uid) run(`UPDATE ${t} SET uid=? WHERE id=?`, [adopt, loc.id]); }
        }
      }
    }
    /* deletions made on the other device */
    let RT = []; try { RT = qd(rdb, 'SELECT * FROM sync_tomb'); } catch (e) { RT = []; }
    for (const d of RT) {
      if (!SYNC_TABLES.includes(d.tbl)) continue;
      const loc = q(`SELECT id, mod FROM ${d.tbl} WHERE uid=?`, [d.uid])[0];
      if (loc && (loc.mod || 0) <= d.mod) { run(`DELETE FROM ${d.tbl} WHERE id=?`, [loc.id]); st.deleted++; }
      const mine = tomb[d.tbl + ':' + d.uid];
      if (mine == null || mine < d.mod) run('INSERT OR REPLACE INTO sync_tomb(tbl, uid, mod) VALUES(?,?,?)', [d.tbl, d.uid, d.mod]);
    }
    for (const t of Object.keys(tomb)) { const [tbl, uid] = t.split(':'); if (!RT.some(d => d.tbl === tbl && d.uid === uid)) { st.theirsOlder++; break; } }
    /* your choices (home currency, favourite currencies…) */
    let RS = []; try { RS = qd(rdb, 'SELECT * FROM settings'); } catch (e) { RS = []; }
    for (const s of RS) {
      if (!SYNC_SETTINGS.test(s.key)) continue;
      const loc = q('SELECT value, mod FROM settings WHERE key=?', [s.key])[0];
      if (!loc || (s.mod || 0) > (loc.mod || 0)) { run('INSERT INTO settings(key,value,mod) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, mod=excluded.mod', [s.key, s.value, s.mod || 1]); st.updated++; }
      else if ((loc.mod || 0) > (s.mod || 0)) st.theirsOlder++;
    }
    /* prices and rates: the newest of each; history: whatever is missing */
    for (const [t, k] of [['prices', 'symbol'], ['fx', 'currency']]) {
      let R = []; try { R = qd(rdb, `SELECT * FROM ${t}`); } catch (e) { R = []; }
      for (const r of R) { const loc = q(`SELECT updated FROM ${t} WHERE ${k}=?`, [r[k]])[0];
        if (!loc || String(r.updated || '') > String(loc.updated || '')) { const cols = Object.keys(r); run(`INSERT OR REPLACE INTO ${t}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, cols.map(c => r[c])); } }
    }
    for (const t of ['price_history', 'fx_history']) {
      let R = []; try { R = qd(rdb, `SELECT * FROM ${t}`); } catch (e) { R = []; }
      if (!R.length) continue; const cols = Object.keys(R[0]), stx = db.prepare(`INSERT OR IGNORE INTO ${t}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`);
      try { for (const r of R) stx.run(cols.map(c => r[c])); } finally { stx.free(); }
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); run('DELETE FROM sync_busy'); throw e; }
  run('DELETE FROM sync_busy'); clearCats();
  return st;
}
/* opens a copy of the data (maybe encrypted) as a database, ready to merge */
async function openCopy(bytes, who) {
  if (isEncrypted(bytes)) {
    let o = CRYPT ? await decryptWith(bytes, null, CRYPT.raw) : null;
    if (!o) {
      let msg = '';
      for (let i = 0; i < 5 && !o; i++) {
        const v = await pad({ title: `${who} is protected: enter its passcode`, cancel: true, msg });
        if (v == null) break; o = await decryptWith(bytes, v); msg = 'Wrong passcode';
        if (o) { o.pass = v; }
      }
      hideLock(); if (!o) return null;
      /* from now on this device uses the same key as your other devices, so it never asks again */
      CRYPT = o.crypt; PREFS.pinLength = o.pass.length; await savePrefs(); native('secure', { on: true });
      if (PREFS.bio) native('bioEnable', { dek: bytesToB64(CRYPT.raw) });
      toast('From now on use that passcode on this device too');
    }
    bytes = o.plain;
  }
  let c; try { c = new SQL.Database(bytes); } catch (e) { return null; }
  if (!isOurDb(c)) { c.close(); return null; }
  const keep = db; db = c; try { prepareDb(); } finally { db = keep; } clearCats();
  return c;
}
/* ---- the sync folder ---- */
const SYNC_FILE = 'KJT Finance data.kjtf';
const SYNC = { on: false, label: '', busy: false, last: null, err: null, timer: null };
async function syncInit() {
  const r = await native('syncInfo', {}); SYNC.on = !!r.set; SYNC.label = r.label || '';
  if (SYNC.on) syncNow();
  if (!SYNC.timer) SYNC.timer = setInterval(() => { if (!document.hidden && SYNC.on) syncNow(); }, 20000);
}
let syncSoonT = null;
function syncSoon() { if (!SYNC.on) return; clearTimeout(syncSoonT); syncSoonT = setTimeout(syncNow, 4000); }
async function syncNow(manual) {
  if (!SYNC.on || SYNC.busy || !db || DBCUR || (!manual && nativeBusy)) return; SYNC.busy = true;   /* 1.51: only the main database syncs */
  try {
    const l = await native('syncList', {}); if (l.error) { SYNC.err = l.error; if (manual) toast('Sync folder: ' + l.error); return; }
    const files = l.files || [], main = files.find(f => f.name === SYNC_FILE);
    const conflicts = files.filter(f => /^KJT Finance data\.sync-conflict-.*\.kjtf$/.test(f.name));
    let needWrite = !main || dataStamp() > +getSetting('sync_wrote', '0'), got = null; const merged = [];
    const sig = main ? main.mtime + ':' + main.size : '';
    for (const f of (main && sig !== getSetting('sync_seen', '') ? [main] : []).concat(conflicts)) {
      const rd = await native('syncRead', { name: f.name }); if (!rd.b64) continue;
      const c = await openCopy(b64ToBytes(rd.b64), 'The data from your other device'); if (!c) { SYNC.err = 'could not open ' + f.name; continue; }
      const s = mergeDb(c, false); c.close();
      got = got || { added: 0, updated: 0, deleted: 0 }; got.added += s.added; got.updated += s.updated; got.deleted += s.deleted;
      if (s.theirsOlder || f !== main) needWrite = true;
      if (f !== main) merged.push(f.name);   /* 2.0: moved away only once your data with it is saved */
    }
    if (main && sig) setSetting('sync_seen', sig);
    if (got && (got.added || got.updated || got.deleted)) { const sv = await saveNow(); if (sv && sv.error) { SYNC.err = 'not saved: ' + sv.error; return; } const st = view().scrollTop; render(); view().scrollTop = st;
      if (manual || got.added + got.updated + got.deleted) toast(`Synced: ${got.added} added, ${got.updated} updated, ${got.deleted} removed`); }
    if (needWrite) {
      const w = await native('syncWrite', { name: SYNC_FILE, b64: bytesToB64(await fileBytes()) });
      if (w.error) { SYNC.err = w.error; return; }
      setSetting('sync_wrote', String(dataStamp()));
      const l2 = await native('syncList', {}); const m2 = (l2.files || []).find(f => f.name === SYNC_FILE); if (m2) setSetting('sync_seen', m2.mtime + ':' + m2.size);
      await saveNow();
    }
    if (merged.length) { const sv = await saveNow(); if (!(sv && sv.error)) for (const n of merged) await native('syncDelete', { name: n }); }   /* kept in sync-archive, never lost */
    SYNC.err = null; SYNC.last = Date.now();
    if (manual && !got) toast('Everything is in sync');
  } catch (e) { SYNC.err = String(e.message || e); if (manual) toast('Sync failed: ' + SYNC.err); }
  finally { SYNC.busy = false; }
}
async function syncSetup() {
  const r = await native('syncPick', {}); if (!r.ok) { if (r.error) toast('Could not use that folder: ' + r.error); return; }
  SYNC.on = true; SYNC.label = r.label || '';
  setSetting('sync_seen', ''); setSetting('sync_wrote', '0');
  const l = await native('syncList', {}); const there = (l.files || []).some(f => f.name === SYNC_FILE);
  if (there) {
    const choice = await new Promise(res => openSheet(`<h2>Data from another device is here</h2>
      <p class="sub">This folder already has KJT Finance data, probably from your other device. What should this device do?</p>
      <div class="btns"><button class="btn" data-f="merge">Combine both (recommended)</button></div>
      <div class="btns"><button class="btn light" data-f="theirs">Use only the folder's data (this device's data is replaced)</button></div>
      <div class="btns"><button class="btn light" data-f="mine">Use only this device's data (the folder's is replaced)</button></div>
      <div class="btns"><button class="btn light" data-f="cancel">Cancel</button></div>`, box => { box.onclick = e => { const f = e.target.dataset.f; if (f) { closeSheet(); res(f); } }; }));
    if (choice === 'cancel') { await native('syncForget', {}); SYNC.on = false; render(); return; }
    if (choice === 'mine') { await native('syncWrite', { name: SYNC_FILE, b64: bytesToB64(await fileBytes()) }); setSetting('sync_wrote', String(dataStamp())); await syncNow(true); render(); return; }
    const rd = await native('syncRead', { name: SYNC_FILE }); const c = rd.b64 ? await openCopy(b64ToBytes(rd.b64), 'The data in the folder') : null;
    if (!c) { await native('syncForget', {}); SYNC.on = false; render(); return toast('Could not open the data in the folder.'); }
    if (choice === 'theirs') { db.close(); db = c; prepareDb(); loadFx(); setSetting('sync_seen', ''); setSetting('sync_wrote', String(dataStamp())); }
    else { const s = mergeDb(c, true); c.close(); toast(`Combined: ${s.added} added, ${s.updated} updated`); }
    await saveNow();
  }
  await syncNow(true);
  if (!SYNC.timer) SYNC.timer = setInterval(() => { if (!document.hidden && SYNC.on) syncNow(); }, 20000);
  render();
}
async function syncStop() {
  if (!await ask('Stop syncing this device? Your data stays here; the file in the folder stays too.', 'Stop syncing')) return;
  await native('syncForget', {}); SYNC.on = false; render();
}
/* ---- merging a file you pick (for example an export from another device) ---- */
async function mergeFile() {
  const r = await native('importDb', {}); if (!r.b64) { if (r.error) toast('Could not open the file: ' + r.error); return; }
  const c = await openCopy(b64ToBytes(r.b64), 'This file'); if (!c) return toast('That file is not a KJT Finance database.');
  if (!await ask('Combine that file with the data here? Nothing is doubled: what is the same is recognised, and newer changes win.', 'Combine')) { c.close(); return; }
  const s = mergeDb(c, true); c.close(); markUser(); await saveNow(); syncSoon();
  toast(`Combined: ${s.added} added, ${s.updated} updated, ${s.deleted} removed`); render();
}
function syncCard() {
  return `<h2 class="sect">Sync between your devices</h2><div class="card">` + (SYNC.on
    ? `<p class="sub">Syncing <b>${esc(dbName(null))}</b> (this device: <code class="fpath">${esc(dbPath(null))}</code>) through the file <code class="fpath">${esc(SYNC_FILE)}</code> in the folder <b>${esc(SYNC.label || 'chosen')}</b>${SYNC.last ? ' · last checked ' + new Date(SYNC.last).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' }) : ''}.${SYNC.err ? ` <span class="down">Problem: ${esc(SYNC.err)}</span>` : ''}</p>
      <p class="sub">Changes from your other devices come in by themselves while the app is open; changes made at the same time on two devices are combined.</p>
      <div class="btns"><button class="btn" data-act="sync-now">Sync now</button><button class="btn light" data-act="sync-stop">Stop syncing</button></div>`
    : `<p class="sub">Keep the same data on your phone and computer, privately: no account and no cloud.</p>
      <ol class="steps"><li>Install <b>Syncthing</b> on each device (Android: <b>Syncthing-Fork</b> from F-Droid; Fedora: from Software; postmarketOS: the <i>syncthing</i> package).</li>
      <li>In Syncthing, share one folder between your devices, for example <i>KJT Finance</i>.</li>
      <li>Here, choose that folder. Do the same on each device.</li></ol>
      <div class="btns"><button class="btn" data-act="sync-setup">Choose the sync folder</button></div>`) +
    `<h3 class="ieh">Without Syncthing</h3><p class="sub">Export the database on one device (Settings › Your data), bring the file to the other (USB, email, KDE Connect…), then press this there. What is the same is recognised, newer changes win, nothing is doubled.</p>
    <div class="btns"><button class="btn light" data-act="merge-file">Combine with a database file…</button></div></div>`;
}

/* ================= 1.15 ================= */
/* ---- MMEX (Money Manager Ex) import: reads its .mmb database directly ----
   Accounts (with their opening balances), categories (deeper levels become category › sub / sub),
   every transaction (split ones become one line per split; voided and deleted ones are left out),
   transfers, payees (remembered with their category), scheduled bills (repeating) and assets.
   Each MMEX transaction remembers its MMEX number, so importing the same file again adds only what is new. */
const MMEX_ASSET = t => /^(asset|assets)$/i.test(String(t || '').trim());   /* 1.27: MMEX asset accounts hold property, metals, cars: not money */
const MMEX_TYPES = { cash: 'cash', checking: 'chequing', 'credit card': 'credit', term: 'gic', loan: 'other', investment: 'other', shares: 'other', asset: 'other' };
const MMEX_FREQ = { 1: 'weekly', 2: 'biweekly', 3: 'monthly', 4: 'bimonthly', 5: 'quarterly', 6: 'halfyearly', 7: 'yearly' };
function mmexCols(m, t) { try { return qd(m, `PRAGMA table_info(${t})`).map(c => c.name); } catch (e) { return []; } }
function mmexRead(m) {
  const cur = {}; for (const c of (mmexCols(m, 'CURRENCYFORMATS_V1').length ? qd(m, 'SELECT * FROM CURRENCYFORMATS_V1') : [])) cur[c.CURRENCYID] = c.CURRENCY_SYMBOL || c.CURRENCYNAME;
  const tc = mmexCols(m, 'CHECKINGACCOUNT_V1'), live = [tc.includes('DELETEDTIME') ? "(DELETEDTIME IS NULL OR DELETEDTIME='')" : '1', "COALESCE(STATUS,'')<>'V'"].join(' AND ');
  const accts = qd(m, 'SELECT * FROM ACCOUNTLIST_V1 ORDER BY ACCOUNTNAME').map(a => {
    const n = qd(m, `SELECT COUNT(*) n, MIN(substr(TRANSDATE,1,10)) a, MAX(substr(TRANSDATE,1,10)) b FROM CHECKINGACCOUNT_V1 WHERE (ACCOUNTID=? OR TOACCOUNTID=?) AND ${live}`, [a.ACCOUNTID, a.ACCOUNTID])[0];
    return { id: a.ACCOUNTID, name: a.ACCOUNTNAME, type: MMEX_TYPES[low(a.ACCOUNTTYPE)] || 'other', mtype: a.ACCOUNTTYPE, cur: cur[a.CURRENCYID] || home(), init: +a.INITIALBAL || 0,
      initDate: a.INITIALDATE ? String(a.INITIALDATE).slice(0, 10) : null, closed: low(a.STATUS) === 'closed', heldAt: a.HELDAT || '', notes: a.NOTES || '',
      limit: +a.CREDITLIMIT || null, rate: +a.INTERESTRATE || null, n: n.n, from: n.a, to: n.b };
  });
  return { accts, live, tc };
}
async function mmexImport() {
  const r = await native('importDb', { title: 'Choose your MMEX database (.mmb)', filter: 'mmex' });
  if (!r.b64) { if (r.error) toast('Could not open the file: ' + r.error); return; }
  let m; try { m = new SQL.Database(b64ToBytes(r.b64)); qd(m, 'SELECT 1 FROM ACCOUNTLIST_V1 LIMIT 1'); }
  catch (e) { return toast('This is not an MMEX database (.mmb). If it ends in .emb, save it as .mmb in MMEX first.'); }
  mmexSheet(m, {});
}
/* 1.60: the import sheet, for MMEX and for the files of other programs turned into the same shape (src: { label, prefix, note }) */
function mmexSheet(m, src) {
  const SRC = src.label || 'MMEX', PFX = src.prefix || 'mmex';
  const info = mmexRead(m), accts = q('SELECT * FROM accounts ORDER BY abc(name)');
  const nowBal = id => { const b = acctBalance(id); return b ? b.balance : 0; }, firstHere = id => (q('SELECT MIN(date) d FROM transactions WHERE account_id=? OR to_account_id=?', [id, id])[0] || {}).d;
  openSheet(`<h2>Import from ${esc(SRC)}</h2>${src.note ? `<p class="hint">${src.note}</p>` : ''}<p class="sub">${info.accts.length} accounts. Choose where each one goes; "New" makes the account here with its opening balance. <b>Nothing you have is deleted or replaced.</b></p>
    ${info.accts.map((a, i) => `<div class="mpart"><div class="mph"><b>${esc(a.name)}</b> <span class="sub">${esc(a.mtype)} · ${esc(a.cur)} · ${a.n} transaction${a.n === 1 ? '' : 's'}${a.from ? ' · ' + fmtDate(a.from) + ' – ' + fmtDate(a.to) : ''}${a.closed ? ' · closed' : ''}</span></div>
      <select name="to${i}">${MMEX_ASSET(a.mtype) ? `<option value="asset">Not money: its payments become purchases of ${esc(a.name)}</option>` : ''}<option value="new">New account: ${esc(a.name)}</option><option value="skip">Skip it</option>${accts.map(x => `<option value="${x.id}"${low(x.name) === low(a.name) ? ' selected' : ''}>Into ${esc(x.name)}</option>`).join('')}</select></div>`).join('')}
    <div class="mkeep" hidden><h3 class="ieh" style="margin-top:14px">Your balances today</h3><p class="sub" style="margin-top:0">For the accounts you already have here. Are these right today? Correct any that are not. After the import every balance stays exactly as written here: if the older history does not add up to it, the app records the difference at the start, and tells you.</p><div class="mkeepl"></div></div>
    <label class="f" style="margin-top:10px"><span>For accounts you already have</span><select name="mode">
      <option value="older">Bring only what is older than your first entry there (recommended: nothing can be doubled)</option>
      <option value="all">Bring everything, and skip what is already here (same amount within 7 days)</option></select></label>
    <label class="switch"><span>Payees: remember their categories</span><input type="checkbox" name="payees" checked></label>
    <label class="switch"><span>Scheduled bills: as repeating transactions</span><input type="checkbox" name="bills" checked></label>
    <label class="switch"><span>Assets</span><input type="checkbox" name="assets" checked></label>
    <p class="hint">Importing the same ${esc(SRC)} file again later adds only what is new. A copy of your database is kept just before the import, and the whole import can be undone in one step.</p>
    <div class="btns"><button class="btn" data-f="go">Import</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    info.accts.forEach((a, i) => { const s = box.querySelector(`[name=to${i}]`); if (MMEX_ASSET(a.mtype)) s.value = 'asset'; else if (!accts.some(x => low(x.name) === low(a.name))) s.value = a.n || !a.closed ? 'new' : 'skip'; });
    /* 1.55: the balances of the accounts already here, to confirm */
    const kept = {};
    const showKeep = () => { const ids = [...new Set(info.accts.map((a, i) => box.querySelector(`[name=to${i}]`).value).filter(v => /^\d+$/.test(v)).map(Number))];
      const w = box.querySelector('.mkeepl'); for (const el of w.querySelectorAll('input')) kept[el.dataset.kid] = el.value;
      box.querySelector('.mkeep').hidden = !ids.length;
      w.innerHTML = ids.map(id => { const x = accts.find(y => y.id === id) || {}, c = x.currency || home(), f = firstHere(id), v = kept[id] != null ? kept[id] : fmtNum(+nowBal(id).toFixed(2));
        return `<label class="f"><span>${esc(x.name)} · balance today (${c})${f ? ' · first entry here ' + fmtDate(f) : ''}</span><input inputmode="decimal" data-kid="${id}" value="${esc(v)}"></label>`; }).join(''); };
    box.addEventListener('change', e => { if (/^to\d+$/.test(e.target.name || '')) showKeep(); }); showKeep();
    box.onclick = async e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') { m.close(); return closeSheet(); }
      const map = {}; info.accts.forEach((a, i) => { map[a.id] = box.querySelector(`[name=to${i}]`).value; });
      const keep = {}; for (const el of box.querySelectorAll('.mkeepl input')) { const v = num(el.value); if (Number.isNaN(v)) return bad('Check the balance of ' + el.closest('label').querySelector('span').textContent.split(' · ')[0] + '.'); keep[el.dataset.kid] = v; }
      const opt = { prefix: PFX, label: SRC, payees: box.querySelector('[name=payees]').checked, bills: box.querySelector('[name=bills]').checked, assets: box.querySelector('[name=assets]').checked, mode: box.querySelector('[name=mode]').value, keep };
      /* a copy of everything just before the import */
      if (saveTimer) await saveNow();
      const bk = await native('fileWrite', { name: 'before-mmex-import.kjtdb', b64: bytesToB64(await fileBytes(db.export())) });
      if (bk && bk.error && !await ask('The copy before the import could not be saved (' + bk.error + '). Import anyway? Undo still works.', 'Import anyway')) return;
      if (!(bk && bk.error)) { setSetting('mmex_backup', new Date().toISOString()); setSetting('mmex_backup_src', SRC); }
      let st;
      db.exec('BEGIN');
      try { st = mmexDo(m, info, map, opt); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); m.close(); return bad('Import failed: ' + err.message); }
      m.close(); clearCats(); BALC = {}; save(); closeSheet();
      state.tab = 'accounts'; state.accountId = null; render(); view().scrollTop = 0;
      const A = Object.fromEntries(q('SELECT id, name, currency FROM accounts').map(a => [a.id, a]));
      openSheet(`<h2>${esc(SRC)} import done</h2><div class="rows">
        <div class="row"><span class="k">Transactions brought in</span><span class="v">${st.tx}</span></div>
        ${st.older ? `<div class="row"><span class="k">Left out: you already have those dates here</span><span class="v">${st.older}</span></div>` : ''}
        ${st.matched ? `<div class="row"><span class="k">Left out: already here (same amount, within 7 days)</span><span class="v">${st.matched}</span></div>` : ''}
        ${st.again ? `<div class="row"><span class="k">From an earlier import of this file</span><span class="v">${st.again}</span></div>` : ''}
        <div class="row"><span class="k">New accounts · categories</span><span class="v">${st.accts} · ${st.cats}</span></div>
        ${st.rules || st.bills || st.assets ? `<div class="row"><span class="k">Payees · repeating · assets</span><span class="v">${st.rules} · ${st.bills} · ${st.assets}</span></div>` : ''}</div>
        ${Object.keys(opt.keep).length ? `<h3 class="ieh" style="margin-top:14px">Balances kept as you confirmed</h3><div class="rows">${Object.entries(opt.keep).map(([id, v]) => { const a = A[id] || {}, c = a.currency || home(), adj = st.adj[id];
          return `<div class="row"><span class="k">${esc(a.name || '')}<br><small class="sub">${adj ? `the history was ${adj > 0 ? 'short' : 'over'} by ${money(Math.abs(adj), c)}: recorded at the start as an opening difference` : 'the history adds up: nothing to correct'}</small></span><span class="v">${money(v, c)} ✓</span></div>`; }).join('')}</div>` : ''}
        <p class="sub">${getSetting('mmex_backup') ? 'A copy from just before the import is kept: Settings › Import and export › “Go back to before the last import”. ' : ''}Undo (↶) takes back the whole import.</p>
        <div class="btns"><button class="btn" data-f="x">Done</button></div>`, b2 => { b2.onclick = e2 => { if (e2.target.dataset.f) closeSheet(); }; });
    };
  });
}
/* ================= 1.60: more imports =================
   Files from other money programs (GnuCash, KMyMoney, HomeBank, YNAB) are turned into the shape of an MMEX file,
   so they go through the same careful import: you choose where each account goes, nothing here is replaced,
   your confirmed balances are kept, a copy is kept before, and importing the same file again adds only what is new.
   Bank statements (CAMT.053, MT940) and spreadsheets (Excel .xlsx, LibreOffice .ods) go through the bank-file import. */
async function inflateBytes(bytes, kind) {   /* kind: 'gzip' or 'deflate-raw' */
  if (typeof DecompressionStream === 'undefined') throw new Error('this device cannot open compressed files');
  const ds = new DecompressionStream(kind), out = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
const isGzip = b => b[0] === 0x1f && b[1] === 0x8b, isZip = b => b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4, isSqlite = b => new TextDecoder().decode(b.slice(0, 15)) === 'SQLite format 3';
async function unzipFiles(bytes, want) {   /* the files of a .zip (xlsx, ods) whose names pass want(name) */
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = {};
  let e = bytes.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('not a valid file');
  let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true);
  for (let i = 0; i < n; i++) {
    const meth = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.slice(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (!want(name)) continue;
    const ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = bytes.slice(ds, ds + csize);
    out[name] = meth === 0 ? raw : await inflateBytes(raw, 'deflate-raw');
  }
  return out;
}
const xmlDoc = t => { const d = new DOMParser().parseFromString(t, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('the file could not be read'); return d; };
const kids = (el, tag) => el ? [...el.children].filter(c => c.localName === tag || c.tagName === tag) : [];
const kid = (el, tag) => kids(el, tag)[0] || null;
const ktext = (el, tag) => { const k = kid(el, tag); return k ? k.textContent.trim() : ''; };
const frac = s => { const m = /^(-?\d+)\/(\d+)$/.exec(String(s || '').trim()); return m ? +m[1] / +m[2] : +s || 0; };

/* ---- spreadsheets: Excel (.xlsx) and LibreOffice (.ods) to rows, then the same column chooser as CSV ---- */
async function sheetRows(bytes) {
  const files = await unzipFiles(bytes, n => /^(xl\/(workbook\.xml|sharedStrings\.xml|styles\.xml|worksheets\/sheet\d+\.xml|_rels\/workbook\.xml\.rels)|content\.xml|mimetype)$/.test(n));
  const T = k => files[k] ? new TextDecoder().decode(files[k]) : '';
  const iso = d => d.toISOString().slice(0, 10);
  if (files['content.xml']) {   /* ODS */
    const d = xmlDoc(T('content.xml')), tables = [...d.getElementsByTagName('table:table')];
    for (const tb of tables) { const rows = [];
      for (const r of tb.getElementsByTagName('table:table-row')) { const rr = Math.min(+r.getAttribute('table:number-rows-repeated') || 1, 5); const row = [];
        for (const c of r.children) { if (!/table-cell$/.test(c.tagName)) continue; const rep = Math.min(+c.getAttribute('table:number-columns-repeated') || 1, 60), vt = c.getAttribute('office:value-type');
          const v = vt === 'date' ? (c.getAttribute('office:date-value') || '').slice(0, 10) : vt === 'float' || vt === 'currency' || vt === 'percentage' ? c.getAttribute('office:value') : [...c.getElementsByTagName('text:p')].map(x => x.textContent).join(' ');
          for (let k = 0; k < rep; k++) row.push(v || ''); }
        while (row.length && row[row.length - 1] === '') row.pop(); if (row.length) for (let k = 0; k < rr; k++) rows.push(row.slice()); }
      if (rows.length > 1) return rows; }
    return [];
  }
  const ss = T('xl/sharedStrings.xml') ? [...xmlDoc(T('xl/sharedStrings.xml')).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
  /* which cell styles are dates */
  const dateStyle = new Set(); if (T('xl/styles.xml')) { const st = xmlDoc(T('xl/styles.xml')), custom = {};
    for (const f of st.getElementsByTagName('numFmt')) custom[f.getAttribute('numFmtId')] = f.getAttribute('formatCode') || '';
    const xfs = st.getElementsByTagName('cellXfs')[0]; [...(xfs ? xfs.getElementsByTagName('xf') : [])].forEach((x, i) => { const id = +x.getAttribute('numFmtId');
      if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (custom[id] && /[dmy]/i.test(custom[id].replace(/"[^"]*"|\[[^\]]*\]/g, '')) && !/^[#0.,\s]+$/.test(custom[id]))) dateStyle.add(i); }); }
  const sheets = Object.keys(files).filter(n => /worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => +a.match(/(\d+)\.xml/)[1] - +b.match(/(\d+)\.xml/)[1]);
  for (const sn of sheets) { const d = xmlDoc(T(sn)), rows = [];
    for (const r of d.getElementsByTagName('row')) { const row = [];
      for (const c of r.getElementsByTagName('c')) { const ref = c.getAttribute('r') || '', col = ref.replace(/\d+/g, '').split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const t = c.getAttribute('t'), vEl = c.getElementsByTagName('v')[0], v = vEl ? vEl.textContent : '', s0 = +c.getAttribute('s');
        let val = t === 's' ? ss[+v] || '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v;
        if (t === 'd') val = v.slice(0, 10); else if ((!t || t === 'n') && v !== '' && dateStyle.has(s0) && +v > 0 && +v < 2958466) val = iso(new Date(Math.round((+v - 25569) * 864e5)));
        while (row.length < col) row.push(''); row[col >= 0 ? col : row.length] = val; }
      if (row.some(x => x !== '')) rows.push(row); }
    if (rows.length > 1) return rows; }
  return [];
}

/* ---- bank statements: CAMT.053 (ISO 20022 XML) and MT940 (SWIFT) ---- */
function parseCamt(t) {
  const d = xmlDoc(t), parts = [];
  for (const s of [...d.getElementsByTagName('*')].filter(e => e.localName === 'Stmt' || e.localName === 'Rpt')) {
    const acct = kid(s, 'Acct'), id = acct ? (acct.querySelector('*|IBAN') || acct.querySelector('*|Othr') || {}).textContent || '' : '', cur = acct ? ktext(acct, 'Ccy') : '';
    const out = { format: 'CAMT.053', credit: false, txs: [], acctId: String(id).trim().replace(/\s+/g, ' '), currency: cur };
    /* 2.2: only the BOOKED closing balance (CLBD) is a statement balance; "available" (CLAV) is not. The opening (OPBD) is used to check the file. */
    for (const b of kids(s, 'Bal')) { const tp = (b.querySelector('*|Cd') || {}).textContent; if (tp !== 'CLBD' && tp !== 'OPBD') continue;
      const amt = +ktext(b, 'Amt') * (ktext(b, 'CdtDbtInd') === 'DBIT' ? -1 : 1), dt = kid(b, 'Dt'), dd = dt ? (ktext(dt, 'Dt') || ktext(dt, 'DtTm')).slice(0, 10) : null;
      if (tp === 'CLBD') { out.balance = amt; out.balDate = dd; } else { out.opening = amt; out.openDate = dd; } }
    for (const n of kids(s, 'Ntry')) {
      const sts = ktext(n, 'Sts'); if (sts && !/BOOK/i.test(sts)) continue;   /* 2.2: pending or information entries are not booked */
      if (ktext(n, 'RvslInd') === 'true') { /* a reversal is a normal entry the other way */ }
      const sign = ktext(n, 'CdtDbtInd') === 'DBIT' ? -1 : 1, bd = kid(n, 'BookgDt') || kid(n, 'ValDt'), date = bd ? (ktext(bd, 'Dt') || ktext(bd, 'DtTm')).slice(0, 10) : null;
      if (!date) continue; const details = [...n.getElementsByTagName('*')].filter(e => e.localName === 'TxDtls');
      const one = (amt, scope) => { const pty = scope ? [...scope.getElementsByTagName('*')].find(e => e.localName === (sign < 0 ? 'Cdtr' : 'Dbtr')) : null;
        const name = pty ? (([...pty.getElementsByTagName('*')].find(e => e.localName === 'Nm') || {}).textContent || '').trim() : '';
        const ustr = scope ? [...scope.getElementsByTagName('*')].filter(e => e.localName === 'Ustrd').map(e => e.textContent.trim()).join(' ') : '';
        const info = ktext(n, 'AddtlNtryInf'), ref = (scope && ([...scope.getElementsByTagName('*')].find(e => e.localName === 'AcctSvcrRef' || e.localName === 'EndToEndId') || {}).textContent) || ktext(n, 'AcctSvcrRef') || ktext(n, 'NtryRef');
        out.txs.push({ date, amount: Math.round(amt * sign * 1e6) / 1e6, payee: name || ustr || info || 'Bank entry', memo: [name ? ustr : '', info && info !== ustr ? info : ''].filter(Boolean).join(' · '), ref: ref && ref !== 'NOTPROVIDED' ? ref : null }); };
      const total = +ktext(n, 'Amt'), dsum = details.reduce((t0, x) => t0 + +((x.querySelector('*|Amt') || {}).textContent || 0), 0);
      if (details.length > 1 && Math.abs(dsum - total) < 0.005) { for (const x of details) { const a = +((x.querySelector('*|Amt') || {}).textContent || 0); one(a || 0, x); } }   /* 2.2: split only when the parts add up */
      else one(total, details[0] || n);
    }
    stmtCheck(out); parts.push(out);
  }
  return parts;
}
function parseMt940(t) {
  const parts = [], lines = t.replace(/\r/g, '').split('\n'), tags = []; let cur = null;
  for (const l of lines) { const m = /^:(\d{2}[A-Z]?):(.*)$/.exec(l); if (m) { cur = { tag: m[1], v: m[2] }; tags.push(cur); } else if (cur && l.trim() && !/^-}?$/.test(l.trim())) cur.v += '\n' + l; }
  let out = null; const yy = y => (+y > 69 ? 1900 : 2000) + +y, amt = s => +String(s).replace(',', '.'), dOk = (y, m, d) => toIso(`${yy(y)}-${m}-${d}`, false);   /* 2.4: real days only, every decimal kept */
  for (const x of tags) {
    if (x.tag === '20' || (x.tag === '25' && !out)) { if (x.tag === '20') { out = { format: 'MT940', credit: false, txs: [] }; parts.push(out); } else { out = { format: 'MT940', credit: false, txs: [] }; parts.push(out); } }
    if (!out) continue;
    if (x.tag === '25') out.acctId = x.v.trim();
    else if (/^6[02][FM]$/.test(x.tag)) { const m = /^([CD])(\d{2})(\d{2})(\d{2})([A-Z]{3})([\d,\.]+)/.exec(x.v.trim()); if (!m) continue; out.currency = m[5];
      const v = amt(m[6]) * (m[1] === 'D' ? -1 : 1);   /* 2.2: :62F: (final booked closing) is the balance; :62M: only without one; :64: (available) never; :60F: opening, to check the file */
      const dd = dOk(m[2], m[3], m[4]); if (!dd) { (out.rejected = out.rejected || []).push({ date: m[2] + m[3] + m[4], amount: m[6], payee: ':' + x.tag + ':', why: 'balance date not valid' }); continue; }
      if (x.tag === '62F' || (x.tag === '62M' && !out.final)) { out.balance = v; out.balDate = dd; if (x.tag === '62F') out.final = true; }
      else if (x.tag[1] === '0' && out.opening == null) { out.opening = v; out.openDate = dd; } }
    else if (x.tag === '61') { const m = /^(\d{2})(\d{2})(\d{2})(\d{4})?(R?[CD])([A-Z])?([\d,]+)(.*)$/s.exec(x.v.replace(/\n/g, ' ').trim()); if (!m) continue;
      const sign = m[5] === 'D' || m[5] === 'RC' ? -1 : 1, dd = dOk(m[1], m[2], m[3]);
      if (!dd) { (out.rejected = out.rejected || []).push({ date: m[1] + m[2] + m[3], amount: m[7], payee: m[8].trim().slice(0, 40), why: 'date not valid' }); out.txs.push({ bad: true }); continue; }
      out.txs.push({ date: dd, amount: Math.round(amt(m[7]) * sign * 1e6) / 1e6, payee: '', memo: '', ref: (m[8].split('//')[1] || '').trim().split(/\s/)[0] || null, raw: m[8], line: ':61:' + x.v }); }
    else if (x.tag === '86' && out.txs.length) { const tx = out.txs[out.txs.length - 1], v = x.v.replace(/\n/g, '');
      if (/^\d{3}[?\/]/.test(v) || /\?\d{2}/.test(v)) { /* structured (German style): ?20-?29 purpose, ?32-?33 name */
        const f = {}; for (const m of v.matchAll(/\?(\d{2})([^?]*)/g)) (f[m[1]] = f[m[1]] || []).push(m[2]);
        const purpose = Object.keys(f).filter(k => +k >= 20 && +k <= 29).sort().map(k => f[k].join('')).join(' ').trim(), name = ((f['32'] || []).join('') + (f['33'] || []).join('')).trim();
        tx.payee = name || purpose || (f['00'] || []).join(''); tx.memo = name ? purpose : ''; }
      else if (/\/(NAME|REMI)\//.test(v)) { const g = k => (new RegExp('/' + k + '/([^/]*)').exec(v) || [])[1] || ''; tx.payee = g('NAME') || g('REMI'); tx.memo = g('NAME') ? g('REMI') : ''; }
      else { tx.payee = v.trim().slice(0, 120); } }
  }
  for (const p of parts) { p.txs = p.txs.filter(tx => !tx.bad); for (const tx of p.txs) { if (!tx.payee) tx.payee = (tx.raw || '').replace(/\/\/.*/, '').replace(/^N[A-Z]{3}/, '').trim() || 'Bank entry'; delete tx.raw; } delete p.final; stmtCheck(p); }
  return parts.filter(p => p.txs.length || p.balance != null || (p.rejected || []).length || p.stmtGap != null);   /* 2.4: a file with unreadable lines is shown (with them), not dropped */
}
/* 2.2: opening + every line = closing? If not, the file is incomplete or read wrongly: its closing balance is not used, and you are told */
function stmtCheck(p) {
  if (p.opening == null || p.balance == null) return;
  const sum = Math.round((p.opening + p.txs.reduce((t0, x) => t0 + x.amount, 0)) * 1000), cl = Math.round(p.balance * 1000);   /* 2.4: to the thousandth */
  if (sum !== cl) { p.stmtGap = (cl - sum) / 1000; p.balance = null; p.balDate = null; }
}

/* ---- other programs to one ledger model, then to an MMEX-shaped database ---- */
/* model: { label, prefix, accounts: [{ id, name, type: 'checking'|'savings'|'cash'|'credit'|'asset'|'investment'|'loan', cur, closed, notes }],
            txs: [{ id, date, acct, amount (signed, in the account's currency), payee, memo, num, rec, cat: [path…] | null,
                    splits: [{ cat: [path…], amount (signed) , memo }] | null, to: accountId, toAmount (positive, in the other account's currency) }],
            opening: { accountId: { amount, date } } } */
function ledgerToMmex(L) {
  const m = new SQL.Database();
  m.exec(`CREATE TABLE CURRENCYFORMATS_V1 (CURRENCYID INTEGER PRIMARY KEY, CURRENCY_SYMBOL TEXT, CURRENCYNAME TEXT);
    CREATE TABLE ACCOUNTLIST_V1 (ACCOUNTID INTEGER PRIMARY KEY, ACCOUNTNAME TEXT, ACCOUNTTYPE TEXT, CURRENCYID INTEGER, INITIALBAL REAL, INITIALDATE TEXT, STATUS TEXT, HELDAT TEXT, NOTES TEXT, CREDITLIMIT REAL, INTERESTRATE REAL);
    CREATE TABLE CATEGORY_V1 (CATEGID INTEGER PRIMARY KEY, CATEGNAME TEXT, PARENTID INTEGER);
    CREATE TABLE PAYEE_V1 (PAYEEID INTEGER PRIMARY KEY, PAYEENAME TEXT, CATEGID INTEGER);
    CREATE TABLE CHECKINGACCOUNT_V1 (TRANSID INTEGER PRIMARY KEY, ACCOUNTID INTEGER, TOACCOUNTID INTEGER, PAYEEID INTEGER, TRANSCODE TEXT, TRANSAMOUNT REAL, STATUS TEXT, TRANSACTIONNUMBER TEXT, NOTES TEXT, CATEGID INTEGER, TRANSDATE TEXT, TOTRANSAMOUNT REAL, DELETEDTIME TEXT);
    CREATE TABLE SPLITTRANSACTIONS_V1 (SPLITTRANSID INTEGER PRIMARY KEY, TRANSID INTEGER, CATEGID INTEGER, SPLITTRANSAMOUNT REAL, NOTES TEXT);`);
  const curId = {}, cur = c => { c = c || home(); if (!curId[c]) { curId[c] = Object.keys(curId).length + 1; m.run('INSERT INTO CURRENCYFORMATS_V1 VALUES(?,?,?)', [curId[c], c, c]); } return curId[c]; };
  const TY = { checking: 'Checking', savings: 'Checking', cash: 'Cash', credit: 'Credit Card', asset: 'Asset', investment: 'Investment', loan: 'Loan' };
  const aid = {}; let n = 0;
  const used = new Set(); for (const t of L.txs) { used.add(t.acct); if (t.to) used.add(t.to); }
  for (const a of L.accounts) { if (!used.has(a.id) && !(L.opening[a.id] && L.opening[a.id].amount)) continue; aid[a.id] = ++n; const o = L.opening[a.id] || {};
    m.run('INSERT INTO ACCOUNTLIST_V1 VALUES(?,?,?,?,?,?,?,?,?,?,?)', [n, a.name, TY[a.type] || 'Checking', cur(a.cur), Math.round((o.amount || 0) * 100) / 100, o.date || null, a.closed ? 'Closed' : 'Open', '', a.notes || '', null, null]); }
  const catId = {}; let cn = 0; const cat = path => { if (!path || !path.length) return -1; let parent = -1, key = '';
    for (const nm of path) { key += '\u0001' + low(nm); if (!catId[key]) { catId[key] = ++cn; m.run('INSERT INTO CATEGORY_V1 VALUES(?,?,?)', [cn, nm, parent]); } parent = catId[key]; } return parent; };
  const payId = {}; let pn = 0; const pay = nm => { nm = String(nm || '').trim(); if (!nm) return -1; const k = low(nm); if (!payId[k]) { payId[k] = ++pn; m.run('INSERT INTO PAYEE_V1 VALUES(?,?,?)', [pn, nm, -1]); } return payId[k]; };
  let tn = 0, sn = 0; const idMap = {};
  const ins = m.prepare('INSERT INTO CHECKINGACCOUNT_V1 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,NULL)');
  for (const t of L.txs.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)) {
    if (!aid[t.acct] || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) continue;
    const id = ++tn; idMap[id] = t.id; const isX = t.to && aid[t.to];
    const code = isX ? 'Transfer' : t.amount < 0 ? 'Withdrawal' : 'Deposit', amt = Math.abs(t.amount);
    if (!amt && !(t.splits && t.splits.length)) { tn--; continue; }
    ins.run([id, aid[t.acct], isX ? aid[t.to] : -1, isX ? -1 : pay(t.payee), code, Math.round(amt * 100) / 100, t.rec ? 'R' : '', t.num || '', (t.memo || '').slice(0, 4000), isX || (t.splits && t.splits.length > 1) ? -1 : cat(t.cat || (t.splits && t.splits[0] && t.splits[0].cat)), t.date, isX ? Math.round((t.toAmount || amt) * 100) / 100 : amt]);
    if (!isX && t.splits && t.splits.length > 1) for (const s of t.splits) m.run('INSERT INTO SPLITTRANSACTIONS_V1 VALUES(?,?,?,?,?)', [++sn, id, cat(s.cat), Math.round((t.amount < 0 ? -s.amount : s.amount) * 100) / 100, s.memo || '']);
  }
  ins.free();
  return m;
}
/* double-entry programs (GnuCash, KMyMoney): every transaction is a set of splits between accounts */
function ledgerFromSplits(G) {   /* G: { accounts: [{ id, name, kind: 'money'|'income'|'expense'|'equity'|'skip', type, parent, cur, closed }], txs: [{ id, date, payee, memo, num, splits: [{ acct, qty, value, memo, rec }] }], label, prefix } */
  const A = {}; for (const a of G.accounts) A[a.id] = a;
  const path = id => { const out = []; let a = A[id], g = 0; while (a && g++ < 30) { if (!a.parent || !A[a.parent] || A[a.parent].kind !== a.kind || A[a.parent].top) { if (!a.top) out.unshift(a.name); break; } out.unshift(a.name); a = A[a.parent]; } return out.length ? out : [A[id] ? A[id].name : '?']; };
  /* names of money accounts: their own name, or "Parent: name" when two share a name */
  const money = G.accounts.filter(a => a.kind === 'money'), cnt = {}; for (const a of money) cnt[low(a.name)] = (cnt[low(a.name)] || 0) + 1;
  const accounts = money.map(a => ({ id: a.id, name: cnt[low(a.name)] > 1 && A[a.parent] && !A[a.parent].top ? A[a.parent].name + ': ' + a.name : a.name, type: a.type, cur: a.cur, closed: a.closed, notes: a.notes }));
  const txs = [], opening = {}; let k = 0;
  for (const t of G.txs) {
    const M = t.splits.filter(s => A[s.acct] && A[s.acct].kind === 'money' && Math.abs(s.qty) > 1e-9), K = t.splits.filter(s => A[s.acct] && (A[s.acct].kind === 'income' || A[s.acct].kind === 'expense') && Math.abs(s.value) > 1e-9);
    const E = t.splits.filter(s => A[s.acct] && A[s.acct].kind === 'equity' && Math.abs(s.value) > 1e-9);
    if (!M.length) continue;
    const memo = [t.memo, ...M.map(s => s.memo)].filter((x, i, arr) => x && arr.indexOf(x) === i).join(' · '), rec = M.every(s => s.rec);
    if (!K.length && E.length && M.length === 1) { const o = opening[M[0].acct] = opening[M[0].acct] || { amount: 0, date: t.date }; o.amount += M[0].qty; if (t.date < o.date) o.date = t.date; continue; }
    if (!K.length && !E.length && M.length === 2) { const [a, b] = M[0].qty < 0 ? M : [M[1], M[0]];
      txs.push({ id: t.id, date: t.date, acct: a.acct, amount: a.qty, to: b.acct, toAmount: Math.abs(b.qty), payee: t.payee, memo, num: t.num, rec }); continue; }
    /* the main money split carries the categories; any other money split is a transfer with it */
    const main = M.slice().sort((x, y) => Math.abs(y.value) - Math.abs(x.value))[0], ratio = Math.abs(main.value) > 1e-9 ? main.qty / main.value : 1;
    let rest = main.qty;
    for (const o of M) { if (o === main) continue; const inMain = -o.value * ratio;   /* what this part takes from (or brings to) the main account */
      const [from, fq, to, tq] = o.qty > 0 ? [main.acct, -Math.abs(inMain), o.acct, Math.abs(o.qty)] : [o.acct, o.qty, main.acct, Math.abs(inMain)];
      txs.push({ id: t.id + ':' + (++k), date: t.date, acct: from, amount: fq, to, toAmount: tq, payee: t.payee, memo, num: t.num, rec }); rest += o.value * ratio; }
    const C = K.concat(E.map(s => Object.assign({}, s, { eq: true })));
    if (Math.abs(rest) < 0.005 && !C.length) continue;
    const parts = C.map(s => ({ cat: s.eq ? ['Opening balances'] : path(s.acct), amount: Math.round(-s.value * ratio * 100) / 100, memo: s.memo }));
    txs.push({ id: t.id, date: t.date, acct: main.acct, amount: rest, payee: t.payee, memo, num: t.num, rec, cat: parts.length === 1 ? parts[0].cat : null, splits: parts.length > 1 ? parts : null });
  }
  return { label: G.label, prefix: G.prefix, accounts, txs, opening };
}
const GNC_KIND = { BANK: ['money', 'checking'], CASH: ['money', 'cash'], CREDIT: ['money', 'credit'], ASSET: ['money', 'asset'], LIABILITY: ['money', 'loan'], RECEIVABLE: ['money', 'asset'], PAYABLE: ['money', 'loan'],
  STOCK: ['money', 'investment'], MUTUAL: ['money', 'investment'], INCOME: ['income'], EXPENSE: ['expense'], EQUITY: ['equity'], TRADING: ['skip'], ROOT: ['skip'] };
function gnucashXml(t) {
  const d = xmlDoc(t), accounts = [], txs = [];
  const all = tag => [...d.getElementsByTagName('*')].filter(e => e.tagName === tag);
  for (const a of all('gnc:account')) { const ty = ktext(a, 'act:type'), k = GNC_KIND[ty] || ['skip'], cm = kid(a, 'act:commodity');
    const slots = [...a.getElementsByTagName('slot')], ph = slots.some(s => ktext(s, 'slot:key') === 'placeholder' && ktext(s, 'slot:value') === 'true'), hid = slots.some(s => ktext(s, 'slot:key') === 'hidden' && ktext(s, 'slot:value') === 'true');
    accounts.push({ id: ktext(a, 'act:id'), name: ktext(a, 'act:name'), kind: k[0], type: k[1], parent: ktext(a, 'act:parent'), cur: cm ? ktext(cm, 'cmdty:id') : '', closed: hid, placeholder: ph, gtype: ty }); }
  for (const x of all('gnc:transaction')) { const dp = kid(x, 'trn:date-posted'), date = dp ? ktext(dp, 'ts:date').slice(0, 10) : '';
    const notes = [...x.getElementsByTagName('slot')].filter(s => ktext(s, 'slot:key') === 'notes').map(s => ktext(s, 'slot:value')).join(' ');
    const sp = kids(kid(x, 'trn:splits'), 'trn:split').map(s => ({ acct: ktext(s, 'split:account'), value: frac(ktext(s, 'split:value')), qty: frac(ktext(s, 'split:quantity')), memo: ktext(s, 'split:memo'), rec: ktext(s, 'split:reconciled-state') === 'y' }));
    txs.push({ id: ktext(x, 'trn:id'), date, payee: ktext(x, 'trn:description'), memo: notes, num: ktext(x, 'trn:num'), splits: sp }); }
  return gncFinish(accounts, txs);
}
function gnucashSqlite(g) {
  const cm = {}; for (const c of qd(g, 'SELECT guid, mnemonic FROM commodities')) cm[c.guid] = c.mnemonic;
  const slot = (obj, name) => (qd(g, 'SELECT string_val v FROM slots WHERE obj_guid=? AND name=?', [obj, name])[0] || {}).v;
  const accounts = qd(g, 'SELECT * FROM accounts').map(a => { const k = GNC_KIND[a.account_type] || ['skip']; return { id: a.guid, name: a.name, kind: k[0], type: k[1], parent: a.parent_guid, cur: cm[a.commodity_guid] || '', closed: !!a.hidden, placeholder: !!a.placeholder, gtype: a.account_type }; });
  const sp = {}; for (const s of qd(g, 'SELECT * FROM splits')) (sp[s.tx_guid] = sp[s.tx_guid] || []).push({ acct: s.account_guid, value: s.value_num / (s.value_denom || 1), qty: s.quantity_num / (s.quantity_denom || 1), memo: s.memo || '', rec: s.reconcile_state === 'y' });
  const notes = {}; for (const r of qd(g, "SELECT obj_guid, string_val FROM slots WHERE name='notes'")) notes[r.obj_guid] = r.string_val;
  const txs = qd(g, 'SELECT * FROM transactions').map(t => ({ id: t.guid, date: String(t.post_date || '').slice(0, 10), payee: t.description || '', memo: notes[t.guid] || '', num: t.num || '', splits: sp[t.guid] || [] }));
  return gncFinish(accounts, txs);
}
function gncFinish(accounts, txs) {
  /* the top accounts ("Assets", "Expenses"…) are only folders */
  const A = {}; for (const a of accounts) A[a.id] = a;
  for (const a of accounts) { const p = A[a.parent]; if (!p || p.gtype === 'ROOT') a.top = a.kind !== 'money' || a.placeholder; }
  return ledgerFromSplits({ label: 'GnuCash', prefix: 'gnucash', accounts, txs });
}
const KMY_TYPE = { 1: ['money', 'checking'], 2: ['money', 'savings'], 3: ['money', 'cash'], 4: ['money', 'credit'], 5: ['money', 'loan'], 6: ['money', 'savings'], 7: ['money', 'investment'], 8: ['money', 'savings'],
  9: ['money', 'asset'], 10: ['money', 'loan'], 11: ['skip'], 12: ['income'], 13: ['expense'], 14: ['money', 'asset'], 15: ['money', 'investment'], 16: ['equity'] };
function kmymoneyXml(t) {
  const d = xmlDoc(t), payees = {};
  for (const p of d.getElementsByTagName('PAYEE')) payees[p.getAttribute('id')] = p.getAttribute('name');
  const accounts = [...d.getElementsByTagName('ACCOUNT')].map(a => { const id = a.getAttribute('id'), k = KMY_TYPE[a.getAttribute('type')] || ['skip'];
    return { id, name: a.getAttribute('name'), kind: k[0], type: k[1], parent: a.getAttribute('parentaccount'), cur: a.getAttribute('currency'), closed: [...a.getElementsByTagName('PAIR')].some(p => p.getAttribute('key') === 'mm-closed' && p.getAttribute('value') === 'yes'), top: /^AStd::/.test(id) }; });
  const txs = [...d.getElementsByTagName('TRANSACTION')].map(x => { const sp = [...x.getElementsByTagName('SPLIT')];
    const py = sp.map(s => payees[s.getAttribute('payee')]).find(Boolean) || '';
    return { id: x.getAttribute('id'), date: (x.getAttribute('postdate') || '').slice(0, 10), payee: py, memo: x.getAttribute('memo') || '', num: sp.map(s => s.getAttribute('number')).find(Boolean) || '',
      splits: sp.map(s => ({ acct: s.getAttribute('account'), value: frac(s.getAttribute('value')), qty: frac(s.getAttribute('shares')), memo: s.getAttribute('memo') || '', rec: s.getAttribute('reconcileflag') === '2' })) }; });
  return ledgerFromSplits({ label: 'KMyMoney', prefix: 'kmymoney', accounts, txs });
}
/* HomeBank (.xhb): one line per transaction, with categories and splits of its own */
function homebankXml(t) {
  const d = xmlDoc(t), cur = {}, cats = {}, pays = {};
  for (const c of d.getElementsByTagName('cur')) cur[c.getAttribute('key')] = c.getAttribute('iso');
  const base = (d.getElementsByTagName('properties')[0] || { getAttribute: () => null }).getAttribute('curr');
  for (const c of d.getElementsByTagName('cat')) cats[c.getAttribute('key')] = { name: c.getAttribute('name'), parent: c.getAttribute('parent') };
  for (const p of d.getElementsByTagName('pay')) pays[p.getAttribute('key')] = p.getAttribute('name');
  const cpath = k => { const c = cats[k]; if (!c) return null; return c.parent && cats[c.parent] ? [cats[c.parent].name, c.name] : [c.name]; };
  const HT = { 1: 'checking', 2: 'cash', 3: 'asset', 4: 'credit', 5: 'loan', 6: 'checking', 7: 'savings' };
  const accounts = [], opening = {};
  for (const a of d.getElementsByTagName('account')) { const k = a.getAttribute('key');
    accounts.push({ id: k, name: a.getAttribute('name'), type: HT[a.getAttribute('type')] || 'checking', cur: cur[a.getAttribute('curr') || base] || home(), closed: (+a.getAttribute('flags') & 2) === 2 });
    const ini = +a.getAttribute('initial') || 0; if (ini) opening[k] = { amount: ini, date: null }; }
  const gdate = n => new Date((+n - 719163) * 864e5).toISOString().slice(0, 10);
  const ops = [...d.getElementsByTagName('ope')], txs = [], byX = {};
  ops.forEach((o, i) => { const x = o.getAttribute('kxfer'); if (x) (byX[x] = byX[x] || []).push(o); });
  ops.forEach((o, i) => { const st = +o.getAttribute('st') || 0; if (st === 4) return;   /* void */
    const amt = +o.getAttribute('amount') || 0, date = gdate(o.getAttribute('date')), acct = o.getAttribute('account'), x = o.getAttribute('kxfer'), dst = o.getAttribute('dst_account');
    const memo = [o.getAttribute('wording'), o.getAttribute('memo')].filter(Boolean).join(' '), num = o.getAttribute('info') || '';
    if (x && dst) { const pair = (byX[x] || []).find(p => p !== o); if (amt > 0 && pair) return;   /* the other side carries it */
      txs.push({ id: 'x' + x + ':' + acct, date, acct: amt < 0 ? acct : dst, amount: -Math.abs(amt), to: amt < 0 ? dst : acct, toAmount: pair ? Math.abs(+pair.getAttribute('amount')) : Math.abs(amt), memo, num, rec: st === 2 }); return; }
    const sc = o.getAttribute('scat'), splits = sc ? sc.split('||').map((c, j) => ({ cat: cpath(c) || ['Other'], amount: +(o.getAttribute('samt') || '').split('||')[j] || 0, memo: (o.getAttribute('smem') || '').split('||')[j] || '' })) : null;
    txs.push({ id: 'o' + i, date, acct, amount: amt, payee: pays[o.getAttribute('payee')] || '', memo, num, rec: st === 2, cat: splits ? null : cpath(o.getAttribute('category')), splits: splits && splits.length > 1 ? splits : null });
    if (splits && splits.length === 1) txs[txs.length - 1].cat = splits[0].cat; });
  for (const k of Object.keys(opening)) { const first = txs.filter(t => t.acct === k || t.to === k).map(t => t.date).sort()[0]; opening[k].date = first || today(); }
  return { label: 'HomeBank', prefix: 'homebank', accounts, txs, opening };
}
/* YNAB: the register export (CSV) of today's YNAB, or Budget.yfull of YNAB 4 */
function ynabCsv(rows) {
  const h = rows[0].map(x => low(x).replace(/^﻿/, '')), col = n => h.findIndex(x => x === n), acc = {}, accounts = [], txs = [], opening = {};
  const iA = col('account'), iD = col('date'), iP = col('payee'), iG = col('category group'), iC = col('category'), iGC = col('category group/category'), iM = col('memo'), iO = col('outflow'), iI = col('inflow'), iCl = col('cleared');
  const dayFirst = guessDayFirst(rows.slice(1).map(r => r[iD])); const money = s => { const v = num(String(s || '').replace(/[^\d.,\-]/g, '')); return Number.isNaN(v) || v == null ? 0 : v; };
  rows.slice(1).forEach((r, i) => { if (!r[iA]) return; const an = r[iA].trim(); if (!acc[an]) { acc[an] = 'y' + accounts.length; accounts.push({ id: acc[an], name: an, type: /credit|visa|master/i.test(an) ? 'credit' : /cash|wallet/i.test(an) ? 'cash' : /sav/i.test(an) ? 'savings' : 'checking', cur: home() }); }
    const date = toIso(r[iD], dayFirst), amt = Math.round((money(r[iI]) - money(r[iO])) * 100) / 100, payee = (r[iP] || '').trim(), memo = (r[iM] || '').trim(); if (!date) return;
    const m = /^Transfer\s*:\s*(.+)$/i.exec(payee);
    if (m) { if (amt > 0) return; const other = m[1].trim(); if (!acc[other]) { acc[other] = 'y' + accounts.length; accounts.push({ id: acc[other], name: other, type: 'checking', cur: home() }); }
      txs.push({ id: 'r' + i, date, acct: acc[an], amount: amt, to: acc[other], toAmount: Math.abs(amt), memo, rec: low(r[iCl]) === 'reconciled' }); return; }
    if (/^starting balance$/i.test(payee)) { const o = opening[acc[an]] = opening[acc[an]] || { amount: 0, date }; o.amount += amt; if (date < o.date) o.date = date; return; }
    let g = iG >= 0 ? r[iG] : '', c = iC >= 0 ? r[iC] : ''; if ((!g || !c) && iGC >= 0) { const p = String(r[iGC] || '').split(':'); g = g || p[0]; c = c || p.slice(1).join(':'); }
    const cat = /inflow|ready to assign|to be budgeted/i.test(g + ' ' + c) ? ['Income'] : g && c ? [g.trim(), c.trim()] : c ? [c.trim()] : g ? [g.trim()] : null;
    txs.push({ id: 'r' + i, date, acct: acc[an], amount: amt, payee, memo, rec: low(r[iCl]) === 'reconciled', cat }); });
  return { label: 'YNAB', prefix: 'ynab', accounts, txs, opening };
}
function ynab4(j) {
  const P = {}, C = {}; for (const p of j.payees || []) P[p.entityId] = p.name;
  for (const mc of j.masterCategories || []) for (const sc of mc.subCategories || []) C[sc.entityId] = [mc.name, sc.name];
  const cat = id => !id ? null : /ImmediateIncome|DeferredIncome/.test(id) ? ['Income'] : C[id] || null;
  const accounts = (j.accounts || []).filter(a => !a.isTombstone).map(a => ({ id: a.entityId, name: a.accountName, type: /Credit/i.test(a.accountType) ? 'credit' : /Cash/i.test(a.accountType) ? 'cash' : /Saving/i.test(a.accountType) ? 'savings' : /Loan|Mortgage/i.test(a.accountType) ? 'loan' : 'checking', cur: home(), closed: !!a.hidden }));
  const txs = [], opening = {}, seenX = new Set();
  for (const t of j.transactions || []) { if (t.isTombstone || !t.date) continue; const date = t.date.slice(0, 10), payee = P[t.payeeId] || '';
    if (t.transferTransactionId) { if (seenX.has(t.entityId)) continue; seenX.add(t.transferTransactionId); const other = (j.transactions || []).find(x => x.entityId === t.transferTransactionId);
      if (!other) continue; const [a, b] = t.amount < 0 ? [t, other] : [other, t]; txs.push({ id: a.entityId, date, acct: a.accountId, amount: a.amount, to: b.accountId, toAmount: Math.abs(b.amount), memo: a.memo || '', rec: a.cleared === 'Reconciled' }); continue; }
    if (/^starting balance$/i.test(payee)) { const o = opening[t.accountId] = opening[t.accountId] || { amount: 0, date }; o.amount += t.amount; if (date < o.date) o.date = date; continue; }
    const subs = (t.subTransactions || []).filter(s => !s.isTombstone);
    txs.push({ id: t.entityId, date, acct: t.accountId, amount: t.amount, payee, memo: t.memo || '', rec: t.cleared === 'Reconciled', cat: subs.length ? null : cat(t.categoryId), splits: subs.length > 1 ? subs.map(s => ({ cat: cat(s.categoryId) || ['Other'], amount: s.amount, memo: s.memo || '' })) : null }); }
  return { label: 'YNAB', prefix: 'ynab', accounts, txs, opening };
}
/* one button for all of them: the file says what it is */
async function appImport() {
  const r = await native('importDb', { title: 'Choose the file from GnuCash, KMyMoney, HomeBank or YNAB', filter: 'apps' });
  if (!r.b64) { if (r.error) toast('Could not open the file: ' + r.error); return; }
  let b = b64ToBytes(r.b64), L = null;
  try {
    if (isGzip(b)) b = await inflateBytes(b, 'gzip');
    if (isSqlite(b)) { const g = new SQL.Database(b); const tabs = qd(g, "SELECT name FROM sqlite_master WHERE type='table'").map(x => x.name);
      if (tabs.includes('ACCOUNTLIST_V1')) return mmexSheet(g, {});
      if (tabs.includes('splits') && tabs.includes('accounts')) L = gnucashSqlite(g); g.close(); }
    else { const t = bankText(b);
      if (/<gnc-v2|<gnc:book/.test(t)) L = gnucashXml(t);
      else if (/<KMYMONEY-FILE/i.test(t)) L = kmymoneyXml(t);
      else if (/<homebank\b/i.test(t)) L = homebankXml(t);
      else if (/^\s*\{/.test(t) && /"masterCategories"/.test(t)) L = ynab4(JSON.parse(t));
      else { const rows = csvRows(t); const h = (rows[0] || []).map(x => low(x).replace(/^﻿/, '')); if (h.includes('account') && h.includes('outflow') && h.includes('inflow')) L = ynabCsv(rows); } }
  } catch (e) { return bad('Could not read this file: ' + e.message); }
  if (!L) return bad('This file was not recognised. It can be: GnuCash (.gnucash, saved as XML or SQLite), KMyMoney (.kmy), HomeBank (.xhb), YNAB (the register CSV, or Budget.yfull of YNAB 4), or MMEX (.mmb). For a bank file, use “Import bank file”.');
  if (!L.txs.length && !Object.keys(L.opening).length) return bad('No transactions found in this file.');
  const m = ledgerToMmex(L);
  mmexSheet(m, { label: L.label, prefix: L.prefix, note: `${L.txs.length.toLocaleString('en-CA')} transactions found in the ${esc(L.label)} file.${/GnuCash|KMyMoney/.test(L.label) ? ' Investment accounts come in as accounts; buying shares shows as money moved into them.' : ''}` });
}
/* 1.55: put the database back as it was just before the last MMEX import (a copy kept on this device) */
async function mmexRestore() {
  const when = getSetting('mmex_backup'); if (!when) return;
  if (!await ask(`Go back to your database as it was just before the ${getSetting('mmex_backup_src', 'MMEX')} import (${fmtDate(when.slice(0, 10))})? Everything since then on this device is replaced by that copy.`, 'Go back')) return;
  const r = await native('fileRead', { name: 'before-mmex-import.kjtdb' }); if (!r || !r.b64) return bad('The copy was not found on this device.');
  let bytes = b64ToBytes(r.b64);
  if (isEncrypted(bytes)) { const o = CRYPT ? await decryptWith(bytes, null, CRYPT.raw) : null; if (!o) return bad('The copy could not be opened.'); bytes = o.plain; }
  let nd; try { nd = new SQL.Database(bytes); } catch (e) { return bad('The copy could not be opened.'); }
  const ok = isOurDb(nd); nd.close(); if (!ok) return bad('The copy could not be opened.');
  if (saveTimer) await saveNow();
  /* row by row, like undo, so your other devices learn the removals too (a plain swap would let sync bring them back) */
  try { applyDiff(db.export(), bytes); } catch (e) { return bad('Could not go back: ' + (e.message || e)); }
  BALC = {}; clearHist(); clearCats(); setSetting('mmex_backup', '');
  save(); render(); toast('Back to before the MMEX import');
}
function mmexDo(m, info, map, opt) {
  const PX = (opt.prefix || 'mmex') + ':', SRC = opt.label || 'MMEX';   /* 1.60: the same import for other programs, each with its own numbers */
  const st = { tx: 0, accts: 0, cats: 0, rules: 0, bills: 0, assets: 0, again: 0, skipped: 0, older: 0, matched: 0, adj: {} }, B = Date.now();
  /* 1.55: the accounts already here: their first entry (before this import), and their own entries to match against */
  const pre = {}, used = new Set();
  for (const v of Object.values(map)) if (/^\d+$/.test(v) && !pre[v]) { const id = +v;
    pre[id] = { first: (q('SELECT MIN(date) d FROM transactions WHERE account_id=? OR to_account_id=?', [id, id])[0] || {}).d || null,
      rows: q("SELECT id, date, kind, amount, payee, note, category_id FROM transactions WHERE account_id=? AND kind<>'transfer'", [id]) }; }
  const older = (acctId, date) => { const p = pre[acctId]; return !p || !p.first || date < p.first; };
  const already = (acctId, date, kind, amt, payee) => { const p = pre[acctId]; if (!p) return false; const dn = dnum(date);
    const hit = p.rows.find(r => !used.has(r.id) && r.kind === kind && Math.abs(r.amount - amt) < 0.005 && Math.abs(dnum(r.date) - dn) <= 7 && (descSim(txText(r), payee || '').v !== 'different' || r.date === date));
    if (hit) { used.add(hit.id); return true; } return false; };
  /* categories: MMEX 1.6+ (PARENTID, any depth) or older (CATEGORY + SUBCATEGORY) */
  const cc = mmexCols(m, 'CATEGORY_V1'), nested = cc.includes('PARENTID');
  const catRows = cc.length ? qd(m, 'SELECT * FROM CATEGORY_V1') : [], byId = {}; for (const c of catRows) byId[c.CATEGID] = c;
  const subRows = !nested && mmexCols(m, 'SUBCATEGORY_V1').length ? qd(m, 'SELECT * FROM SUBCATEGORY_V1') : [], subById = {}; for (const s of subRows) subById[s.SUBCATEGID] = s;
  const path = (cid, sid) => {   /* -> [top, sub] names */
    if (!nested) { const c = byId[cid]; if (!c) return null; const s = sid > 0 ? subById[sid] : null; return [c.CATEGNAME, s ? s.SUBCATEGNAME : null]; }
    const chain = []; let c = byId[cid], guard = 0; while (c && guard++ < 20) { chain.unshift(c.CATEGNAME); c = c.PARENTID > 0 ? byId[c.PARENTID] : null; }
    return chain.length ? [chain[0], chain.length > 1 ? chain.slice(1).join(' / ') : null] : null;
  };
  /* income or expense: from how each main category is used */
  const tc = info.tc, hasSub = tc.includes('SUBCATEGID'), use = {};
  for (const r of qd(m, `SELECT CATEGID${hasSub ? ', SUBCATEGID' : ''}, TRANSCODE, COUNT(*) n FROM CHECKINGACCOUNT_V1 WHERE ${info.live} GROUP BY CATEGID${hasSub ? ', SUBCATEGID' : ''}, TRANSCODE`)) {
    const p = path(r.CATEGID, r.SUBCATEGID); if (!p) continue; const u = use[low(p[0])] = use[low(p[0])] || { in: 0, out: 0 }; if (r.TRANSCODE === 'Deposit') u.in += r.n; else if (r.TRANSCODE === 'Withdrawal') u.out += r.n; }
  const catCache = {};
  const ensureCat = (cid, sid) => {
    const p = path(cid, sid); if (!p) return null; const k = low(p[0]) + '|' + low(p[1]);
    if (k in catCache) return catCache[k];
    const u = use[low(p[0])] || { in: 0, out: 0 }, kind = u.in > u.out ? 'in' : 'out';
    let top = q('SELECT * FROM categories WHERE parent_id IS NULL AND lower(name)=lower(?) ORDER BY kind=? DESC LIMIT 1', [p[0], kind])[0];
    if (!top) { run('INSERT INTO categories(name,parent_id,kind,sort) VALUES(?,?,?,?)', [p[0], null, kind, 500]); top = { id: q('SELECT last_insert_rowid() id')[0].id, kind }; st.cats++; }
    let id = top.id;
    if (p[1]) { const s = q('SELECT id FROM categories WHERE parent_id=? AND lower(name)=lower(?)', [top.id, p[1]])[0];
      if (s) id = s.id; else { run('INSERT INTO categories(name,parent_id,kind,sort) VALUES(?,?,?,?)', [p[1], top.id, top.kind, 501]); id = q('SELECT last_insert_rowid() id')[0].id; st.cats++; } }
    return (catCache[k] = id);
  };
  /* accounts */
  const acc = {}, assetAcct = {}, toLink = [];
  for (const a of info.accts) {
    const v = map[a.id]; if (v === 'skip') continue;
    if (v === 'asset') { assetAcct[a.id] = a.name; continue; }
    if (v === 'new') {
      run('INSERT INTO accounts(name,type,institution,currency,interest_rate,owners,notes,share_pct,credit_limit) VALUES(?,?,?,?,?,1,?,100,?)',
        [a.name, a.type, a.heldAt, a.cur, a.type === 'credit' ? null : a.rate, (a.notes + (a.closed ? ` (closed in ${SRC})` : '')).trim(), a.type === 'credit' ? a.limit : null]);
      if (a.closed) run("UPDATE accounts SET status='closed' WHERE id=last_insert_rowid()");
      acc[a.id] = q('SELECT last_insert_rowid() id')[0].id; st.accts++;
      /* the opening balance, on or before the first transaction, so every MMEX transaction counts as it did in MMEX */
      const d = [a.initDate, a.from].filter(Boolean).sort()[0] || today();
      run('INSERT INTO account_balances(account_id,date,balance,note,created,cut) VALUES(?,?,?,?,?,?)', [acc[a.id], d, a.type === 'credit' ? -a.init : a.init, `Opening balance (${SRC})`, B - 1, B - 1]);   /* 2.2: before every transaction of its day; a card in credit stays in credit */
      { const ok = cutOk(); ok.push(q('SELECT last_insert_rowid() id')[0].id); setSetting('cut_ok', JSON.stringify(ok)); }
    } else acc[a.id] = +v;
  }
  /* payees */
  const pc = mmexCols(m, 'PAYEE_V1'), payees = {}; for (const p of (pc.length ? qd(m, 'SELECT * FROM PAYEE_V1') : [])) payees[p.PAYEEID] = p;
  /* splits */
  const splits = {}; if (mmexCols(m, 'SPLITTRANSACTIONS_V1').length) for (const s of qd(m, 'SELECT * FROM SPLITTRANSACTIONS_V1')) (splits[s.TRANSID] = splits[s.TRANSID] || []).push(s);
  const have = new Set(q("SELECT import_id FROM transactions WHERE import_id LIKE ?", [PX + '%']).map(r => r.import_id));
  const ins = db.prepare('INSERT INTO transactions(account_id,date,kind,amount,category_id,payee,note,to_account_id,link,recurring_id,created,import_id,to_amount) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)');
  try {
    for (const t of qd(m, `SELECT * FROM CHECKINGACCOUNT_V1 WHERE ${info.live} ORDER BY TRANSDATE, TRANSID`)) {
      const from = acc[t.ACCOUNTID], to = t.TOACCOUNTID > 0 ? acc[t.TOACCOUNTID] : null, date = String(t.TRANSDATE || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { st.skipped++; continue; }
      let kind = t.TRANSCODE === 'Deposit' ? 'in' : t.TRANSCODE === 'Transfer' ? 'transfer' : 'out', acct = from, toA = null, amt = Math.abs(+t.TRANSAMOUNT || 0);
      if (kind === 'transfer') {
        if (from && to) toA = to;
        else if (from) kind = 'out';                                     /* the other account was skipped, or is an asset: a purchase */
        else if (to) { kind = 'in'; acct = to; amt = Math.abs(+t.TOTRANSAMOUNT || amt); }   /* sold, or money from a skipped account */
      }
      const assetName = kind !== 'transfer' && t.TRANSCODE === 'Transfer' ? (assetAcct[t.TOACCOUNTID] || assetAcct[t.ACCOUNTID] || null) : null;
      const fromCur = (info.accts.find(x => x.id === t.ACCOUNTID) || {}).cur, toCur = (info.accts.find(x => x.id === t.TOACCOUNTID) || {}).cur;
      const toAmt = kind === 'transfer' && +t.TOTRANSAMOUNT > 0 && (Math.abs((+t.TOTRANSAMOUNT || 0) - (+t.TRANSAMOUNT || 0)) > 0.004 || fromCur !== toCur) ? Math.abs(+t.TOTRANSAMOUNT) : null;
      if (!acct) continue;
      const payee = kind === 'transfer' ? null : (payees[t.PAYEEID] || {}).PAYEENAME || null;
      if (!have.has(PX + t.TRANSID) && !(splits[t.TRANSID] || []).some(s => have.has(`${PX}${t.TRANSID}:${s.SPLITTRANSID}`))) {   /* 1.55: never double what is already here */
        if (opt.mode !== 'all') { if (!older(acct, date) || (toA && !older(toA, date))) { st.older++; continue; } }
        else if (kind !== 'transfer' && already(acct, date, kind, amt, payee)) { st.matched++; continue; }
        else if (kind === 'transfer' && pre[acct] && q("SELECT 1 FROM transactions WHERE kind='transfer' AND account_id=? AND to_account_id IS ? AND abs(amount-?)<0.005 AND abs(julianday(date)-julianday(?))<=7 LIMIT 1", [acct, toA, amt, date]).length) { st.matched++; continue; }
      }
      const note = [t.NOTES, t.TRANSACTIONNUMBER ? '#' + t.TRANSACTIONNUMBER : ''].filter(Boolean).join(' ').slice(0, 4000);
      const parts = splits[t.TRANSID] && kind !== 'transfer' ? splits[t.TRANSID] : null;
      if (parts) {
        for (const s of parts) { const iid = `${PX}${t.TRANSID}:${s.SPLITTRANSID}`; if (have.has(iid)) { st.again++; continue; }
          const v = +s.SPLITTRANSAMOUNT || 0, k = v < 0 ? (kind === 'in' ? 'out' : 'in') : kind;
          ins.run([acct, date, k, Math.abs(v), ensureCat(s.CATEGID, s.SUBCATEGID), payee, [note, s.NOTES, '(split)'].filter(Boolean).join(' ').slice(0, 4000), null, null, null, B, iid, null]); st.tx++; }
      } else {
        const iid = PX + t.TRANSID; if (have.has(iid)) { st.again++; continue; }
        ins.run([acct, date, kind, amt, kind === 'transfer' || assetName ? null : ensureCat(t.CATEGID, t.SUBCATEGID), assetName ? assetName : payee, note, toA, null, null, B, iid, toAmt]); st.tx++;
        if (assetName) toLink.push([iid, assetName]);
      }
    }
  } finally { ins.free(); }
  /* 1.18: what you marked as reconciled in MMEX counts as confirmed by the bank */
  if (tc.includes('STATUS')) for (const t of qd(m, `SELECT TRANSID FROM CHECKINGACCOUNT_V1 WHERE STATUS='R' AND ${info.live}`))
    run("UPDATE transactions SET bank_ok=COALESCE(bank_ok,1) WHERE import_id=? OR import_id LIKE ?", [PX + t.TRANSID, PX + t.TRANSID + ':%']);
  /* payees remember their category */
  if (opt.payees) for (const p of Object.values(payees)) { if (!(p.CATEGID > 0) || !p.PAYEENAME) continue; const c = ensureCat(p.CATEGID, p.SUBCATEGID); const pat = normPayee(p.PAYEENAME);
    if (c && pat && !q('SELECT id FROM payee_rules WHERE pattern=?', [pat]).length) { run('INSERT INTO payee_rules(pattern,category_id,created) VALUES(?,?,?)', [pat, c, B]); st.rules++; } }
  /* scheduled bills */
  if (opt.bills && mmexCols(m, 'BILLSDEPOSITS_V1').length) for (const b of qd(m, 'SELECT * FROM BILLSDEPOSITS_V1')) {
    const freq = MMEX_FREQ[(+b.REPEATS || 0) % 100], from = acc[b.ACCOUNTID]; if (!freq || !from) continue;
    const kind = b.TRANSCODE === 'Deposit' ? 'in' : b.TRANSCODE === 'Transfer' && acc[b.TOACCOUNTID] ? 'transfer' : 'out', payee = kind === 'transfer' ? null : (payees[b.PAYEEID] || {}).PAYEENAME || null;
    const nd = String(b.NEXTOCCURRENCEDATE || b.TRANSDATE || today()).slice(0, 10);
    if (q("SELECT id FROM recurring WHERE account_id=? AND COALESCE(payee,'')=? AND amount=? AND freq=?", [from, payee || '', Math.abs(+b.TRANSAMOUNT || 0), freq]).length) continue;
    run('INSERT INTO recurring(account_id,kind,amount,category_id,payee,note,to_account_id,link,freq,next_date,auto,active) VALUES(?,?,?,?,?,?,?,?,?,?,?,1)',
      [from, kind, Math.abs(+b.TRANSAMOUNT || 0), kind === 'transfer' ? null : ensureCat(b.CATEGID, b.SUBCATEGID), payee, b.NOTES || '', kind === 'transfer' ? acc[b.TOACCOUNTID] : null, null, freq, nd, +b.REPEATS >= 200 ? 1 : 0]); st.bills++;
  }
  /* assets */
  if (opt.assets && mmexCols(m, 'ASSETS_V1').length) {
    const cur = {}; if (mmexCols(m, 'CURRENCYFORMATS_V1').length) for (const c of qd(m, 'SELECT * FROM CURRENCYFORMATS_V1')) cur[c.CURRENCYID] = c.CURRENCY_SYMBOL;
    const AT = { automobile: 'car', jewellery: 'jewelry', jewelry: 'jewelry', art: 'art', 'household object': 'equipment' };
    for (const a of qd(m, 'SELECT * FROM ASSETS_V1')) {
      if (low(a.ASSETSTATUS) === 'closed') continue; const c = cur[a.CURRENCYID] || home(), d = a.STARTDATE ? String(a.STARTDATE).slice(0, 10) : null;
      if (low(a.ASSETTYPE) === 'property') { if (q('SELECT id FROM properties WHERE lower(name)=lower(?)', [a.ASSETNAME]).length) continue;
        run('INSERT INTO properties(name,currency,purchase_date,purchase_price,notes,owners,type,share_pct) VALUES(?,?,?,?,?,1,?,100)', [a.ASSETNAME, c, d, +a.VALUE || 0, a.NOTES || '', 'house']); }
      else { if (q('SELECT id FROM other_assets WHERE lower(name)=lower(?)', [a.ASSETNAME]).length) continue;
        run('INSERT INTO other_assets(name,type,purchase_date,purchase_price,currency,owners,notes,share_pct) VALUES(?,?,?,?,?,1,?,100)', [a.ASSETNAME, AT[low(a.ASSETTYPE)] || 'other', d, +a.VALUE || 0, c, a.NOTES || '']); }
      st.assets++;
    }
  }
  /* 1.27: payments into MMEX asset accounts: purchases, linked to the property or asset of the same name */
  for (const [iid, name] of toLink) linkPurchase(q('SELECT id FROM transactions WHERE import_id=?', [iid]).map(r => r.id), name);
  /* 1.55: every balance you confirmed stays as it is: a difference is recorded at the start of what was brought in */
  BALC = {};
  for (const [id, want] of Object.entries(opt.keep || {})) { const b = acctBalance(+id), now = b ? b.balance : 0, diff = +(want - now).toFixed(2); if (Math.abs(diff) < 0.005) continue;
    const firstNew = (q("SELECT MIN(date) d FROM transactions WHERE (account_id=? OR to_account_id=?) AND created=? AND import_id LIKE ?", [+id, +id, B, PX + '%'])[0] || {}).d || today();
    const chk = (q('SELECT MAX(date) d FROM account_balances WHERE account_id=? AND (compare IS NULL OR compare=0)', [+id])[0] || {}).d, d = chk && chk > firstNew ? chk : firstNew;
    addCorrection(+id, d, diff, `Opening difference from the ${SRC} import`, B + 1); st.adj[id] = diff; BALC = {}; }
  return st;
}
/* a payment for something you own: Savings & investments (Property, Precious metals or Big purchases), linked to it */
function linkPurchase(ids, name) {
  if (!ids.length) return;
  const pr = q('SELECT id FROM properties WHERE lower(name)=lower(?)', [name])[0], oa = pr ? null : q('SELECT id FROM other_assets WHERE lower(name)=lower(?)', [name])[0];
  const metal = /\b(gold|silver|platinum|palladium|rhodium|iridium|ruthenium|au|ag|bullion)\b/i.test(name);
  const C = cats(), save = C.rows.find(c => !c.parent_id && c.kind === 'save' && /savings/i.test(c.name)) || C.rows.find(c => !c.parent_id && c.kind === 'save');
  let sub = save ? C.rows.find(c => c.parent_id === save.id && c.name === (pr ? 'Property' : metal ? 'Precious metals' : 'Big purchases')) : null;
  if (save && !sub) { run('INSERT INTO categories(name,parent_id,kind,sort) VALUES(?,?,?,?)', [pr ? 'Property' : metal ? 'Precious metals' : 'Big purchases', save.id, 'save', 950]); clearCats(); sub = { id: q('SELECT last_insert_rowid() id')[0].id }; }
  const link = pr ? 'property:' + pr.id : oa ? 'asset:' + oa.id : null;
  for (const id of ids) run('UPDATE transactions SET category_id=?, link=COALESCE(?, link) WHERE id=?', [sub ? sub.id : null, link, id]);
}

/* ---- imports you can undo ---- */
function importBatches() {
  const nb = q("SELECT 'b' || id key, created, n, a, b, CAST(account_id AS TEXT) accts, 0 mmex, changes FROM import_batches WHERE undone IS NULL ORDER BY created DESC LIMIT 12").map(b => { let d = null; try { d = JSON.parse(b.changes || '{}').digest; } catch (e) {} delete b.changes; b.fd = d && q('SELECT 1 FROM bank_files WHERE digest=?', [d]).length ? d : null; return b; });
  const known = new Set(nb.map(b => b.created));
  const old = q(`SELECT 'c' || created key, created, COUNT(*) n, MIN(date) a, MAX(date) b, MAX(CASE WHEN import_id LIKE 'mmex:%' THEN 1 ELSE 0 END) mmex,
    GROUP_CONCAT(DISTINCT account_id) accts FROM transactions WHERE import_id IS NOT NULL AND created IS NOT NULL GROUP BY created ORDER BY created DESC LIMIT 12`).filter(b => !known.has(b.created));
  return nb.concat(old).sort((x, y) => y.created - x.created).slice(0, 12);
}
function importsHtml() {
  const bs = importBatches(); if (!bs.length) return '';
  const A = Object.fromEntries(q('SELECT id, name FROM accounts').map(a => [a.id, a.name]));
  return `<h3 class="ieh">Recent imports</h3><div class="txns" style="margin-top:0">${bs.map(b => `<div class="txn"><div class="txn-top"><span class="txn-date">${new Date(b.created).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span><span class="txn-desc">${b.n} transaction${b.n === 1 ? '' : 's'}${b.mmex ? ' (MMEX)' : ''}</span></div>
    <div class="txn-body"><div class="sub">${String(b.accts || '').split(',').map(i => esc(A[i] || '?')).join(', ')} · ${fmtDate(b.a)} – ${fmtDate(b.b)}</div><div class="r">${b.fd ? `<button class="btn light small" data-act="bank-file-save" data-id="${b.fd}">File</button> ` : ''}<button class="btn light small" data-act="undo-import" data-id="${b.key}">Undo</button></div></div></div>`).join('')}</div>`;
}
async function undoImport(key) {
  key = String(key);
  if (key[0] === 'b') {   /* 2.3: put back exactly what the import changed, leaving alone what you changed since */
    const bt = q('SELECT * FROM import_batches WHERE id=?', [+key.slice(1)])[0]; if (!bt || bt.undone) return;
    if (bt.gen && bt.gen !== getSetting('dbgen', '')) return bad('This import belongs to another database (or to before "Start fresh"): it cannot be undone here.');
    const ch = Object.assign(JSON.parse(bt.changes || '{}'), { created: bt.created });
    const ids = (ch.accts && ch.accts.length ? ch.accts : [bt.account_id]).filter(i => q('SELECT 1 FROM accounts WHERE id=?', [i]).length);
    const D = dryRun(() => undoBatch(ch), ids), bc = balChanges(ids, D), r = D.r || { done: 0, kept: 0 };
    if (!r.done && !(ch.bal || []).length) return toast('Nothing left to undo: everything from this import was changed since.');
    if (!await ask(`Undo this import: ${r.done} change${r.done === 1 ? '' : 's'} put back${r.kept ? `; ${r.kept} entr${r.kept === 1 ? 'y was' : 'ies were'} changed after the import and ${r.kept === 1 ? 'is' : 'are'} left as ${r.kept === 1 ? 'it is' : 'they are'}` : ''}; the bank balance it brought is removed. ${bc.length ? 'Today\'s balance: ' + bc.join('; ') + '.' : 'Today\'s balance stays as it is.'}`, 'Undo the import')) return;
    db.exec('BEGIN'); try { undoBatch(ch); run('UPDATE import_batches SET undone=1 WHERE id=?', [bt.id]); run("UPDATE bank_lines SET status='undone: ' || status WHERE batch_id=?", [bt.id]); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); return bad('Nothing was changed: ' + e.message); }
    save(); toast('Import undone'); render(); return; }
  const created = +key.slice(1), n = q('SELECT COUNT(*) n FROM transactions WHERE created=? AND import_id IS NOT NULL', [created])[0].n;   /* imports from before 2.2 */
  if (!await ask(`Remove the ${n} transactions of this import? (It was made before version 2.2: entries it changed or joined cannot be put back; Undo ↶ right after can.)`, 'Remove them')) return;
  run('DELETE FROM transactions WHERE created=? AND (import_id IS NOT NULL OR import_id2 IS NOT NULL)', [created]);
  run("DELETE FROM account_balances WHERE created IN (?, ?) AND note IN ('From the bank file', 'Opening balance (MMEX)')", [created - 1, created + 1]);
  save(); toast(n + ' removed'); render();
}
/* 2.3: undo, safely: a row is only removed or put back if it is still exactly as the import left it (same uid, nothing changed
   since); anything you changed afterwards, or that is not there any more, is left alone and counted as "kept". */
function undoBatch(ch) {
  const out = { done: 0, kept: 0 }, same = (x, y) => { if (!x || !y) return false; for (const k of Object.keys(y)) { if (k === 'mod' || k === '__g') continue; if (String(x[k] ?? '') !== String(y[k] ?? '')) return false; } return true; };
  const byUid = u => u ? q('SELECT * FROM transactions WHERE uid=?', [u])[0] : null, balUid = u => u ? q('SELECT * FROM account_balances WHERE uid=?', [u])[0] : null;
  if (ch.v !== 3 && ch.v !== 4) {   /* a batch from 2.2: no record of how rows looked after the import: only rows created by that import and untouched are removed */
    for (const i of ch.ins || []) { const t = q('SELECT * FROM transactions WHERE id=?', [i])[0]; if (t && t.created && (t.import_id || t.import_id2) && t.created === ch.created) { run('DELETE FROM transactions WHERE id=?', [i]); out.done++; } else out.kept++; }
    out.kept += (ch.upd || []).length + (ch.del || []).length;
    for (const b of ch.bal || []) { const x = q('SELECT * FROM account_balances WHERE id=?', [b])[0]; if (x && x.created && Math.abs(x.created - (ch.created || 0)) <= 1 && x.note === 'From the bank file') run('DELETE FROM account_balances WHERE id=?', [b]); else out.kept++; }
    return out; }
  /* 2.4: a group (a joined transfer: the new transfer, the entry folded into it) is undone only if EVERY part is still as the import left it */
  const okIns = x => { const c = byUid(x.after.uid); return c && same(c, x.after); }, okUpd = x => { const c = byUid(x.after && x.after.uid); return c && same(c, x.after); }, okDel = o => !byUid(o.uid);
  const bad = new Set(); for (const x of ch.ins || []) if (x.g && !okIns(x)) bad.add(x.g); for (const x of ch.upd || []) if (x.g && !okUpd(x)) bad.add(x.g); for (const o of ch.del || []) if (o.__g && !okDel(o)) bad.add(o.__g);
  for (const x of ch.ins || []) { if ((x.g && bad.has(x.g)) || !okIns(x)) { out.kept++; continue; } run('DELETE FROM transactions WHERE uid=?', [x.after.uid]); out.done++; }
  for (const x of ch.upd || []) { if ((x.g && bad.has(x.g)) || !okUpd(x)) { out.kept++; continue; } const cur = byUid(x.after.uid), o = x.before, cols = Object.keys(o).filter(k => k !== 'id' && k !== 'mod');
    run(`UPDATE transactions SET ${cols.map(c => c + '=?').join(',')} WHERE id=?`, cols.map(c => o[c]).concat([cur.id])); out.done++; }
  for (const o0 of ch.del || []) { if ((o0.__g && bad.has(o0.__g)) || !okDel(o0)) { out.kept++; continue; } const o = Object.assign({}, o0); delete o.__g;
    const cols = Object.keys(o).filter(k => k !== 'mod' && (k !== 'id' || !q('SELECT 1 FROM transactions WHERE id=?', [o.id]).length)); run(`INSERT INTO transactions(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`, cols.map(c => o[c])); out.done++; }
  for (const b of ch.bal || []) { if (typeof b !== 'object') { const x = q('SELECT * FROM account_balances WHERE id=?', [b])[0]; if (x && x.note === 'From the bank file' && x.created === (ch.created || 0) + 1) run('DELETE FROM account_balances WHERE id=?', [b]); else out.kept++; continue; }
    const c = balUid(b.uid); if (c && same(c, b)) { run('DELETE FROM account_balances WHERE id=?', [c.id]); out.done++; } else out.kept++; }
  return out;
}

/* ---- start fresh ---- */
async function startFresh() {
  if (!await ask('Erase ALL your data on this device (accounts, transactions, assets, loans…) and start fresh? Export a backup first if you are not sure. Your settings (look, currencies) stay.', 'Erase everything')) return;
  if (!await ask('Are you sure? This cannot be undone.', 'Yes, start fresh')) return;
  if (SYNC.on) { await native('syncForget', {}); SYNC.on = false; }
  run('INSERT INTO sync_busy VALUES (1)'); db.exec('BEGIN');
  try {
    for (const t of SYNC_TABLES.concat(['sync_tomb'])) { try { run(`DELETE FROM ${t}`); } catch (e) { } }
    run("DELETE FROM settings WHERE key IN ('import_map','folded','sync_seen','sync_wrote','cats_seeded','cats_v19','cats_v111','dbgen','cut_ok','xm_no') OR key LIKE 'csvmap:%'");
    for (const t of ['import_batches', 'bank_lines', 'tx_sources']) { try { run(`DELETE FROM ${t}`); } catch (e) { } }   /* 2.3: an old import can never be undone into a fresh start */
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); run('DELETE FROM sync_busy'); return bad('Could not erase: ' + e.message); }
  run('DELETE FROM sync_busy'); FOLDED = null; clearCats(); prepareDb(); await saveNow();
  Object.assign(state, { tab: 'overview', propertyId: null, accountId: null, assetId: null, loanId: null, invId: null, txAcct: '', txCat: '', txSearch: '' });
  toast('Everything is erased: you can import your MMEX file now (Settings › Your data)'); render();
}

/* ---- payees: see them all, rename, merge, give a category ---- */
function payeeList() {
  const rows = q("SELECT payee, COUNT(*) n, SUM(CASE WHEN kind='out' THEN amount ELSE 0 END) outv, SUM(CASE WHEN kind='in' THEN amount ELSE 0 END) inv, MAX(date) last FROM transactions WHERE payee IS NOT NULL AND payee<>'' GROUP BY payee");
  const rules = payeeRules();
  for (const r of rows) { const rl = matchRule(r.payee, rules); r.rule = rl; r.cat = rl && rl.category_id;
    if (!r.cat) { const c = q('SELECT category_id, COUNT(*) n FROM transactions WHERE payee=? AND category_id IS NOT NULL GROUP BY category_id ORDER BY n DESC LIMIT 1', [r.payee])[0]; r.usual = c && c.category_id; } }
  return rows;
}
function payeesHtml() {
  const srt = state.psort || 'name', srch = low(state.psearch);
  let rows = payeeList(); if (srch) rows = rows.filter(r => low(r.payee).includes(srch));
  rows.sort(srt === 'n' ? (a, b) => b.n - a.n : srt === 'amt' ? (a, b) => (b.outv + b.inv) - (a.outv + a.inv) : srt === 'last' ? (a, b) => (b.last < a.last ? -1 : 1) : (a, b) => abc(a.payee, b.payee));
  const sel = state.psel || new Set();
  let h = `<h2 class="sect">Payees <span class="sub">who you pay and who pays you</span></h2><div class="card">
    <div class="btns" style="margin-top:0"><button class="btn" data-go="tidy">🧹 Tidy up categories and payees</button></div>
    <div class="f2"><label class="f"><span>Sort</span><select id="p-sort">${[['name', 'Name A–Z'], ['cat', 'By category (groups)'], ['n', 'Most used'], ['amt', 'Largest total'], ['last', 'Most recent']].map(([k, l]) => `<option value="${k}"${k === srt ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="f"><span>Search</span><input id="p-search" value="${esc(state.psearch || '')}" autocomplete="off" placeholder="name…"></label></div>
    <div class="btns"><button class="btn light" data-act="p-similar">Find similar payees</button><button class="btn light" data-act="cat-clean">Remove what nothing uses</button>${rows.length && rows.length <= 300 && srch ? `<button class="btn light" data-act="p-tickall">Tick all ${rows.length} shown</button>` : ''}</div>
    ${sel.size ? `<div class="btns"><button class="btn" data-act="p-merge">Merge ${sel.size} into one…</button><button class="btn light" data-act="p-cat">Category for ${sel.size}…</button></div><div class="btns"><button class="btn light" data-act="p-clear">Untick all</button></div>`
      : '<p class="sub" style="margin:6px 0 0">Tick payees to merge them (e.g. "METRO #123" and "Metro") or give them a category together. Tap a name to rename it.</p>'}</div>`;
  if (!rows.length) return h + `<div class="card empty">No payees${srch ? ' match' : ' yet'}.</div>`;
  const prow = r => `<div class="txrow prow${sel.has(r.payee) ? ' picked' : ''}"><span class="tick${sel.has(r.payee) ? ' on' : ''}" data-ptick="${esc(r.payee)}"></span>
    <div class="txl" data-payee="${esc(r.payee)}"><div class="txt">${esc(r.payee)}</div><div class="sub">${r.n} · ${r.cat ? '→ ' + esc(cats().label(r.cat)) : r.usual ? 'usually ' + esc(cats().label(r.usual)) : 'no category'}${r.rule && r.rule.link ? ' · 🔗 ' + esc(linkLabel(r.rule.link)) : ''}</div></div>
    <div class="txa" data-payee="${esc(r.payee)}">${whole(r.outv + r.inv, home())}</div></div>`;
  /* 1.57: grouped by category, like the category tree: tap a group to open it */
  if (srt === 'cat') { const G = new Map(); for (const r of rows) { const k = r.cat || r.usual || 0; if (!G.has(k)) G.set(k, []); G.get(k).push(r); }
    const keys = [...G.keys()].sort((a, b) => (!a) - (!b) || abc(cats().label(a), cats().label(b))), op = state.pgopen || (state.pgopen = new Set());
    return h + `<div class="card"><div class="ctree">${keys.map(k => { const L = G.get(k).sort((a, b) => abc(a.payee, b.payee)), o = op.has(k) || !!srch, tot = L.reduce((x, r) => x + r.outv + r.inv, 0);
      return `<div class="ctr"><button class="ctog" data-pgrp="${k}">${o ? '▾' : '▸'}</button><button class="cname" data-pgrp="${k}">${k ? catIco(k) : ''}<span class="cnm">${k ? esc(cats().label(k)) : 'No category'}</span><span class="ccount">${L.length}</span><small class="sub">${whole(tot, home())}</small></button></div>
        <div class="csubs"${o ? '' : ' hidden'}><div class="txlist">${L.map(prow).join('')}</div></div>`; }).join('')}</div></div>`; }
  h += `<div class="card"><div class="txlist">${rows.map(r => `<div class="txrow prow${sel.has(r.payee) ? ' picked' : ''}"><span class="tick${sel.has(r.payee) ? ' on' : ''}" data-ptick="${esc(r.payee)}"></span>
    <div class="txl" data-payee="${esc(r.payee)}"><div class="txt">${esc(r.payee)}</div><div class="sub">${r.n} · ${r.cat ? '→ ' + esc(cats().label(r.cat)) : r.usual ? 'usually ' + esc(cats().label(r.usual)) : 'no category'}</div></div>
    <div class="txa" data-payee="${esc(r.payee)}">${whole(r.outv + r.inv, home())}</div></div>`).join('')}</div></div>`;
  return h;
}
/* 1.57: one payee (a management company, a city) for several properties: choose the property for each of its transactions.
   Only the link changes (amounts, dates, categories and balances stay as they are). */
function payeeProps(name) {
  const txs = q("SELECT * FROM transactions WHERE payee=? ORDER BY date DESC, id DESC LIMIT 400", [name]); if (!txs.length) return toast('No transactions');
  const A = Object.fromEntries(q('SELECT id, name, currency FROM accounts').map(a => [a.id, a])), H = home();
  const pd = {}; for (const x of q('SELECT id, purchase_date d FROM properties')) pd['property:' + x.id] = x.d;
  for (const x of q('SELECT id, purchase_date d FROM other_assets')) pd['asset:' + x.id] = x.d; for (const x of q('SELECT id, purchase_date d FROM metal_holdings')) pd['metal:' + x.id] = x.d;
  const base = l => String(l || '').split(':').slice(0, 2).join(':');
  openSheet(`<h2>🏠 ${esc(name)}: which property?</h2><p class="sub" style="margin-top:0">Choose what each payment is for. Only the link changes: amounts, dates and balances stay exactly as they are.</p>
    <div class="f2"><label class="f"><span>Set all the ticked ones to</span><select name="all">${linkOptions('')}</select></label><div class="btns" style="align-self:end"><button class="btn light" data-f="setall">Apply to ticked</button></div></div>
    <div class="ptxl">${txs.map(t => `<div class="ptx"><label class="ptk"><input type="checkbox" data-k="${t.id}"></label><div class="ptd"><b>${fmtDate(t.date)}</b> · ${t.kind === 'in' ? '+' : '−'}${money(t.amount, (A[t.account_id] || {}).currency || H)}<div class="sub">${esc((A[t.account_id] || {}).name || '')}${t.note ? ' · ' + esc(t.note) : ''}</div></div>
      ${t.link === 'split' ? `<div class="sub" style="grid-column:1/-1">➗ Split: ${splitParts(t).map(x => esc(linkLabel(x.l)) + ' ' + fmtNum(x.a)).join(' · ')} (change it in the transaction)</div>` : `<select name="l${t.id}">${linkOptions(t.link || '')}</select>`}</div>`).join('')}</div>
    <label class="switch"><span>Remember by amount: next time ${esc(name)} with the same amount goes to the same property (imports)</span><input type="checkbox" name="learn" checked></label>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      if (f === 'setall') { const v = box.querySelector('[name=all]').value; let n = 0; box.querySelectorAll('[data-k]:checked').forEach(c => { const se = box.querySelector(`[name=l${c.dataset.k}]`); if (se) { se.value = v; n++; } }); return toast(n ? n + ' set: press Save' : 'Tick some first'); }
      const d = formData(box); let n = 0, skipped = 0; const byAmt = {};
      db.exec('BEGIN');
      try { for (const t of txs) { if (t.link === 'split') continue; const v = d['l' + t.id] || ''; const pdate = pd[base(v)];
          if (v && pdate && t.date < pdate) { skipped++; continue; }
          if ((t.link || '') !== v) { run('UPDATE transactions SET link=? WHERE id=?', [v || null, t.id]); n++; }
          if (v) { const k = t.amount.toFixed(2); (byAmt[k] = byAmt[k] || new Set()).add(v); } }
        if (d.learn !== undefined && box.querySelector('[name=learn]').checked) { const key = '=' + exactKey(name);
          for (const [amt, set] of Object.entries(byAmt)) { if (set.size !== 1) continue; const lk = [...set][0], pat = key + '#' + amt, ex = q('SELECT id FROM payee_rules WHERE pattern=?', [pat])[0];
            if (ex) run('UPDATE payee_rules SET link=? WHERE id=?', [lk, ex.id]); else run('INSERT INTO payee_rules(pattern,link,created) VALUES(?,?,?)', [pat, lk, Date.now()]); }
          const all = new Set(Object.values(byAmt).flatMap(x => [...x])); if (all.size > 1) { run('UPDATE payee_rules SET link=NULL WHERE pattern=?', [key]); run('DELETE FROM payee_rules WHERE pattern=? AND category_id IS NULL AND to_account_id IS NULL AND name IS NULL', [key]); }   /* one link for every payment no longer fits */
        }
        db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
      save(); closeSheet(); toast(`${n} updated${skipped ? `; ${skipped} left as they were (dated before the property was bought)` : ''}`); render(); };
  });
}
function payeeForm(name) {
  const r = payeeList().find(x => x.payee === name); if (!r) return;
  const others = q("SELECT DISTINCT payee FROM transactions WHERE payee IS NOT NULL AND payee<>'' AND payee<>? ORDER BY abc(payee) LIMIT 500", [name]).map(x => x.payee);
  openSheet(`<h2>${esc(name)}</h2><p class="sub">${r.n} transaction${r.n === 1 ? '' : 's'} · last ${fmtDate(r.last)}</p>
    ${field('name', 'Name', name, 'autocomplete="off" list="p-others"')}<datalist id="p-others">${others.map(o => `<option value="${esc(o)}">`).join('')}</datalist>
    <p class="hint">Type the name of another payee to merge this one into it.</p>
    <label class="f"><span>Usual category (remembered for imports and typing)</span><select name="cat">${catOptions('any', r.cat || null)}</select></label>
    <label class="switch"><span>Also put its transactions without a category in it</span><input type="checkbox" name="fill" checked></label>
    <label class="switch"><span>Put ALL its transactions in it</span><input type="checkbox" name="all"></label>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    <div class="btns"><button class="btn light" data-f="list">See its transactions</button><button class="btn light" data-f="props">🏠 Which property each one is for…</button>${r.rule ? '<button class="btn light" data-f="forget">Forget its category</button>' : ''}</div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'list') { closeSheet(); Object.assign(state, { tab: 'money', msec: 'tx', txPer: 'all', txSearch: name, txCat: '' }); render(); return; }
      if (f === 'props') { closeSheet(); return payeeProps(name); }
      if (f === 'forget') { run('DELETE FROM payee_rules WHERE id=?', [r.rule.id]); save(); closeSheet(); render(); return; }
      const d = formData(box), nn = (d.name || '').trim(), cat = +d.cat || null; if (!nn) return bad('Enter a name.');
      db.exec('BEGIN');
      if (nn !== name) { run('UPDATE transactions SET payee=? WHERE payee=?', [nn, name]); run('UPDATE recurring SET payee=? WHERE payee=?', [nn, name]);
        if (r.rule && r.rule.pattern === normPayee(name)) run('DELETE FROM payee_rules WHERE id=?', [r.rule.id]); }
      if (cat) { learnRule(nn, cat, null);
        if (box.querySelector('[name=all]').checked) run("UPDATE transactions SET category_id=? WHERE payee=? AND kind<>'transfer'", [cat, nn]);
        else if (box.querySelector('[name=fill]').checked) run("UPDATE transactions SET category_id=? WHERE payee=? AND category_id IS NULL AND kind<>'transfer'", [cat, nn]); }
      db.exec('COMMIT'); save(); closeSheet(); toast(nn !== name ? 'Renamed' + (others.includes(nn) ? ' and merged' : '') : 'Saved'); render(); };
  });
}
function payeeMergeForm(names) {
  const sugg = names.slice().sort((a, b) => a.length - b.length)[0];
  openSheet(`<h2>Merge ${names.length} payees</h2><p class="sub">${names.map(esc).join(' · ')}</p>
    ${field('name', 'Keep them all as', sugg, 'autocomplete="off"')}
    <div class="btns"><button class="btn" data-f="go">Merge</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      const nn = (formData(box).name || '').trim(); if (!nn) return bad('Enter a name.');
      db.exec('BEGIN'); for (const n of names) { run('UPDATE transactions SET payee=? WHERE payee=?', [nn, n]); run('UPDATE recurring SET payee=? WHERE payee=?', [nn, n]); } db.exec('COMMIT');
      state.psel = new Set(); save(); closeSheet(); toast('Merged'); render(); };
  });
}
function payeeCatForm(names) {
  openSheet(`<h2>Category for ${names.length} payees</h2>
    <label class="f"><span>Category</span><select name="cat">${catOptions('any', null)}</select></label>
    <label class="switch"><span>Also change their existing transactions</span><input type="checkbox" name="all" checked></label>
    <div class="btns"><button class="btn" data-f="go">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      const cat = +formData(box).cat; if (!cat) return bad('Choose a category.');
      db.exec('BEGIN'); for (const n of names) { learnRule(n, cat, null); if (box.querySelector('[name=all]').checked) run("UPDATE transactions SET category_id=? WHERE payee=? AND kind<>'transfer'", [cat, n]); } db.exec('COMMIT');
      state.psel = new Set(); save(); closeSheet(); toast('Saved'); render(); };
  });
}

/* ---- categories: merge, move, clean up ---- */
function catUse(id) { return q('SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM transactions WHERE category_id=?', [id])[0]; }

/* 1.62: open a page of the transactions list with these filters */
function navTo(st) { closeSheet && document.querySelector('#sheet:not([hidden])') && closeSheet(); Object.assign(state, { propertyId: null, accountId: null, assetId: null, loanId: null, invId: null }, st); render(); view().scrollTop = 0; }
document.addEventListener('click', e => {   /* 1.62: a category's transactions */
  const t = e.target.closest('[data-cattx]'); if (!t || !APP_READY) return; e.preventDefault(); e.stopPropagation();
  navTo({ tab: 'money', msec: 'tx', txPer: 'all', txCat: t.dataset.cattx, txSearch: '', txAcct: '' });
}, true);
document.addEventListener('click', e => {   /* 1.57: payee groups open and close in place */
  const t = e.target.closest('[data-pgrp]'); if (!t || !APP_READY) return; e.preventDefault(); e.stopPropagation();
  const k = +t.dataset.pgrp, op = state.pgopen || (state.pgopen = new Set()), r = t.closest('.ctr'), box = r && r.nextElementSibling;
  if (op.has(k)) op.delete(k); else op.add(k); if (box) box.hidden = !op.has(k); const tg = r.querySelector('.ctog'); if (tg) tg.textContent = op.has(k) ? '▾' : '▸';
}, true);
/* 1.57: the category tree: open and close a main category in place, and find by name */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-ctog]'); if (!t || !APP_READY) return; e.preventDefault(); e.stopPropagation();
  const id = +t.dataset.ctog, open = state.copen || (state.copen = new Set()), r = t.closest('.ctr'), box = r && r.nextElementSibling;
  if (open.has(id)) open.delete(id); else open.add(id);
  if (box && box.classList.contains('csubs')) { box.hidden = !open.has(id); const tg = r.querySelector('.ctog'); if (tg) tg.textContent = open.has(id) ? '▾' : '▸'; }
}, true);
function catFilter() {
  const v = skey(state.cfind || '').trim(), open = state.copen || new Set();
  document.querySelectorAll('.ctree > .ctr').forEach(r => { const id = +r.querySelector('[data-cat]').dataset.cat, nx = r.nextElementSibling, box = nx && nx.classList.contains('csubs') ? nx : null;
    const subs = box ? [...box.querySelectorAll('.ctr')] : [];
    if (!v) { r.hidden = false; subs.forEach(x => x.hidden = false); if (box) box.hidden = !open.has(id); return; }
    const hitTop = r.dataset.cname.includes(v), hits = subs.filter(x => x.dataset.cname.includes(v));
    r.hidden = !hitTop && !hits.length;
    if (hits.length) { if (box) box.hidden = false; subs.forEach(x => x.hidden = !hitTop && !hits.includes(x)); }
    else { subs.forEach(x => x.hidden = false); if (box) box.hidden = r.hidden || !open.has(id); } });
}
/* move a category under another main one (its own subcategories come along; same names are joined), or make it a main one */
function moveCatUnder(id, into) {
  const C = cats(), c = C.byId[id], T = into ? C.byId[into] : null; if (!c || id === into) return;
  db.exec('BEGIN');
  try {
    if (!T) { run('UPDATE categories SET parent_id=NULL WHERE id=?', [id]);
      const twin = C.rows.find(x => !x.parent_id && x.id !== id && x.kind === c.kind && low(x.name) === low(c.name)); db.exec('COMMIT'); clearCats(); if (twin) mergeCat(id, twin.id); return; }
    const moveOne = (x) => { const twin = cats().rows.find(y => y.parent_id === T.id && y.id !== x.id && low(y.name) === low(x.name));
      if (twin) { for (const tb of ['transactions', 'recurring', 'payee_rules']) run(`UPDATE ${tb} SET category_id=? WHERE category_id=?`, [twin.id, x.id]); run('DELETE FROM categories WHERE id=?', [x.id]); }
      else run('UPDATE categories SET parent_id=?, kind=? WHERE id=?', [T.id, T.kind, x.id]); clearCats(); };
    for (const sb of C.rows.filter(x => x.parent_id === id)) moveOne(sb);
    moveOne(c); db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  clearCats();
}
/* your own order: one place up or down among its neighbours */
function moveCatOrder(id, dir) {
  const C = cats(), c = C.byId[id]; if (!c) return;
  const sib = C.rows.filter(x => (x.parent_id || null) === (c.parent_id || null) && (c.parent_id || x.kind === c.kind)), i = sib.findIndex(x => x.id === id), j = i + dir;
  if (j < 0 || j >= sib.length) return;
  [sib[i], sib[j]] = [sib[j], sib[i]]; sib.forEach((x, k) => run('UPDATE categories SET sort=? WHERE id=?', [(k + 1) * 10, x.id])); clearCats();
}
/* the same name twice in the same place (same level, same kind): join them, keeping the most used one */
function catDups() { const C = cats(), g = {}; for (const c of C.rows) { const k = [catRootKind(c, C), c.parent_id || 0, skey(c.name)].join('|'); (g[k] = g[k] || []).push(c); } return Object.values(g).filter(x => x.length > 1); }
function catDupFix() {
  const G = catDups(), C = cats(); if (!G.length) return toast('No doubled names');
  openSheet(`<h2>Doubled names</h2><p class="sub" style="margin-top:0">The same name twice in the same place. For each: untick what should stay apart, and choose the one they go into. Every transaction, repeat and remembered payee follows. Undo (↶) brings it back.</p>
    ${G.map((g, i) => { const srt = g.slice().sort((a, b) => catUse(b.id).n - catUse(a.id).n);
      return `<div class="card" style="margin:0 0 8px"><label class="maybe"><input type="checkbox" data-dg="${i}" checked><b>${esc(C.label(g[0].id))}</b></label>
      <div class="tpick">${srt.map(c => `<label class="unrow"><input type="checkbox" data-dc="${i}" value="${c.id}" checked><span>${esc(C.label(c.id))} <span class="sub">#${c.id} · ${catUse(c.id).n} transactions${C.rows.some(x => x.parent_id === c.id) ? ' · has subcategories' : ''}</span></span></label>`).join('')}</div>
      <label class="f" style="margin:4px 0 0"><span>Into</span><select data-di="${i}">${srt.map(c => `<option value="${c.id}">${esc(C.label(c.id))} (#${c.id}, ${catUse(c.id).n})</option>`).join('')}</select></label></div>`; }).join('')}
    <div class="btns"><button class="btn" data-f="go">Join the ticked ones</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet(); let n = 0;
      G.forEach((g, i) => { if (!box.querySelector(`[data-dg="${i}"]`).checked) return; const into = +box.querySelector(`[data-di="${i}"]`).value;
        for (const x of [...box.querySelectorAll(`[data-dc="${i}"]:checked`)].map(y => +y.value)) if (x !== into && cats().byId[x] && cats().byId[into]) { mergeCat(x, into); n++; } });
      save(); closeSheet(); toast(n ? `${n} joined` : 'Nothing joined'); render(); };
  });
}
/* MMEX's deeper levels arrive as "Sub / Deeper": shorten them to the last part (joined with a same-named neighbour) */
const slashParts = n => String(n).split('/').map(x => x.trim()).filter(Boolean);
function catSlashFix() {
  const C = cats(), list = C.rows.filter(c => /\//.test(c.name));
  if (!list.length) return toast('No names with “/”');
  openSheet(`<h2>Names with “/”</h2><p class="sub" style="margin-top:0">These came from deeper levels (for example from MMEX). Choose a shorter name for each; where the same name already exists next to it, the two are joined. Every transaction follows.</p>
    <div class="slist">${list.map(c => { const p = slashParts(c.name), par = c.parent_id ? C.byId[c.parent_id] : null;
      return `<div class="slrow"><div class="sub">${par ? esc(par.name) + ' › ' : ''}<b>${esc(c.name)}</b></div><div class="f2"><label class="f"><span>New name</span><input name="n${c.id}" value="${esc(p[p.length - 1] || c.name)}" autocomplete="off"></label>
        <label class="f"><span>Keep it?</span><select name="k${c.id}"><option value="1">Change it</option><option value="0">Leave as it is</option></select></label></div></div>`; }).join('')}</div>
    <div class="btns"><button class="btn" data-f="go">Apply</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      const d = formData(box); let n = 0, m = 0;
      for (const c of list) { if (d['k' + c.id] !== '1') continue; const nn = (d['n' + c.id] || '').trim(); if (!nn || nn === c.name) continue;
        const cur = cats().byId[c.id]; if (!cur) continue;
        const twin = cats().rows.find(x => x.id !== c.id && (x.parent_id || null) === (cur.parent_id || null) && x.kind === cur.kind && low(x.name) === low(nn));
        if (twin) { mergeCat(c.id, twin.id); m++; } else { run('UPDATE categories SET name=? WHERE id=?', [nn, c.id]); clearCats(); n++; } }
      save(); closeSheet(); toast(`${n} renamed${m ? `, ${m} joined with the same name` : ''}`); render(); };
  });
}
function catManage(id) {
  const C = cats(), c = C.byId[id]; if (!c) return;
  const subs = C.rows.filter(x => x.parent_id === id), u = catUse(id), H = home(), par = c.parent_id ? C.byId[c.parent_id] : null;
  const tops = C.rows.filter(x => !x.parent_id && x.id !== id && x.id !== c.parent_id).sort((x, y) => (x.kind === c.kind ? 0 : 1) - (y.kind === c.kind ? 0 : 1) || abc(x.name, y.name));
  const sib = C.rows.filter(x => (x.parent_id || null) === (c.parent_id || null) && (c.parent_id || x.kind === c.kind)), pos = sib.findIndex(x => x.id === id);
  const sp = slashParts(c.name), short = /\//.test(c.name) ? sp[sp.length - 1] : null;
  openSheet(`<h2>${catIco(id)}${par ? `<span class="sub">${esc(par.name)} ›</span> ` : ''}${esc(c.name)}</h2><p class="sub" style="margin-top:-4px">${par ? 'Subcategory' : 'Main category'} · ${u.n} transaction${u.n === 1 ? '' : 's'} · ${whole(u.s, H)}</p>
    ${field('name', 'Name', c.name, 'autocomplete="off"')}
    ${short ? `<p class="hint" style="margin-top:-4px">Came from a deeper level. <button class="linkbtn" data-f="short">Shorten it to “${esc(short)}”</button></p>` : ''}
    ${u.n || subs.length ? `<div class="btns" style="margin-top:0"><button class="btn" data-f="txs">📄 See its transactions${subs.length ? ' (with its subcategories)' : ''}</button></div>` : ''}
    <div class="btns"><button class="btn" data-f="rename">Save the name</button><button class="btn light" data-f="look">${catIcon(id) || '🎨'} Icon and colour</button></div>
    <h3 class="ieh">${par ? 'Its place' : 'Subcategories and place'}</h3>
    ${par ? '' : `<div class="cmsubs">${subs.map(x => `<button class="cmsub" data-open="${x.id}">${catIco(x.id)}${esc(x.name)} <small class="sub">${catUse(x.id).n}</small></button>`).join('') || '<span class="sub">None yet.</span>'}<button class="catadd" data-f="addsub">+ subcategory</button></div>`}
    <div class="cmrow">
      <button class="btn light small" data-f="up"${pos <= 0 ? ' disabled' : ''}>▲ Up</button><button class="btn light small" data-f="down"${pos < 0 || pos >= sib.length - 1 ? ' disabled' : ''}>▼ Down</button>
      ${par ? `<button class="btn light small" data-f="totop">⬆ Make it a main category</button>` : ''}</div>
    <label class="f"><span>${par ? 'Move it under another main category' : 'Make it a subcategory of'}${!par && subs.length ? ` (its ${subs.length} subcategories come along)` : ''}</span><select name="under"><option value="">Choose…</option>${tops.map(t => `<option value="${t.id}">${esc(t.name)}${t.kind !== c.kind ? ' (' + { out: 'expense', in: 'income', save: 'savings' }[t.kind] + ')' : ''}</option>`).join('')}</select></label>
    <div class="btns"><button class="btn light" data-f="move">Move</button></div>
    <h3 class="ieh">Merge into another category</h3><label class="f"><span>Its transactions, repeats and remembered payees go to</span><select name="into"><option value="">Choose…</option>${catOptions('any', null).replace('<option value="">No category</option>', '')}</select></label>
    <div class="btns"><button class="btn light" data-f="merge">Merge</button></div>
    <div class="btns"><button class="btn danger" data-f="delete">Delete</button><button class="btn light" data-f="cancel">Close</button></div>`, box => {
    box.onclick = e => { const op = e.target.closest('[data-open]'); if (op) { closeSheet(); return catManage(+op.dataset.open); }
      const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet();
      if (f === 'delete' || f === 'look') { closeSheet(); return catForm(id); }
      if (f === 'txs') { closeSheet(); return navTo({ tab: 'money', msec: 'tx', txPer: 'all', txCat: String(id), txSearch: '', txAcct: '' }); }
      if (f === 'addsub') { closeSheet(); return catForm(null, id); }
      if (f === 'up' || f === 'down') { moveCatOrder(id, f === 'up' ? -1 : 1); if (state.csort && state.csort !== 'own') state.csort = 'own'; save(); render(); closeSheet(); return catManage(id); }
      if (f === 'short') { box.querySelector('[name=name]').value = short; }
      if (f === 'rename' || f === 'short') { const n = (formData(box).name || '').trim(); if (!n) return bad('Enter a name.');
        const same = C.rows.find(x => x.id !== id && (x.parent_id || null) === (c.parent_id || null) && x.kind === c.kind && low(x.name) === low(n));
        if (same) { ask(`"${same.name}" already exists. Merge "${c.name}" into it? All its transactions, repeats and remembered payees move there.`, 'Merge').then(y => { if (!y) return; mergeCat(id, same.id); save(); closeSheet(); toast('Merged into ' + cats().label(same.id)); render(); }); return; }
        run('UPDATE categories SET name=? WHERE id=?', [n, id]); clearCats(); save(); closeSheet(); toast('Renamed: every transaction in it now shows "' + n + '"'); render(); return; }
      if (f === 'merge') { const into = +formData(box).into; if (!into || into === id) return bad('Choose the category to merge into.');
        mergeCat(id, into); save(); closeSheet(); toast('Merged into ' + cats().label(into)); render(); return; }
      if (f === 'totop') { moveCatUnder(id, null); save(); closeSheet(); toast(`“${c.name}” is now a main category`); state.copen = state.copen || new Set(); render(); return; }
      if (f === 'move') { const v = +formData(box).under; if (!v) return bad('Choose where to move it.'); const T = C.byId[v];
        const go = () => { moveCatUnder(id, v); (state.copen || (state.copen = new Set())).add(v); save(); closeSheet(); toast(`Moved under ${T.name}`); render(); };
        if (T.kind !== c.kind) return ask(`${T.name} is ${{ out: 'an expense', in: 'an income', save: 'a savings' }[T.kind]} category. Move “${c.name}” there anyway? Its transactions are not changed, only where they are counted.`, 'Move').then(y => y && go());
        if (subs.length) return ask(`Move “${c.name}” and its ${subs.length} subcategories under ${T.name}? They all become subcategories of ${T.name} (only two levels are kept). Same names are joined.`, 'Move').then(y => y && go());
        go(); }
    };
  });
}
/* 1.58: remove what nothing uses: categories (and subcategories) with no transaction, repeat, remembered payee or giving setting,
   and remembered payees that match no transaction or repeat. You tick what goes; nothing else is touched, and Undo brings it back. */
function unusedThings() {
  const used = new Set(q('SELECT DISTINCT category_id c FROM transactions WHERE category_id IS NOT NULL UNION SELECT DISTINCT category_id FROM recurring WHERE category_id IS NOT NULL UNION SELECT DISTINCT category_id FROM payee_rules WHERE category_id IS NOT NULL').map(r => r.c));
  for (const g of givingCats()) used.add(g);
  const C = cats(), keep = new Set(['Transfers & card payments', 'Loans', 'Lent', 'Repaid', 'Interest', 'Cash spending', 'Balance corrections', 'Giving']);
  const catGone = C.rows.filter(c => !used.has(c.id) && !keep.has(c.name) && !C.rows.some(x => x.parent_id === c.id && (used.has(x.id) || keep.has(x.name))));
  const names = q("SELECT DISTINCT payee p FROM transactions WHERE payee<>'' UNION SELECT DISTINCT payee FROM recurring WHERE payee<>''").map(r => r.p);
  const nk = new Set(names.map(normPayee)), ek = new Set(names.map(exactKey)), nl = names.map(normPayee);
  const ruleGone = payeeRules().filter(r => { const pt = r.pattern.split('#')[0]; if (pt[0] === '=') return !ek.has(pt.slice(1)); return !nk.has(pt) && !(pt.length >= 4 && nl.some(n => n.includes(pt))); });
  return { catGone, ruleGone };
}
async function removeUnusedCats() {
  const { catGone, ruleGone } = unusedThings(), C = cats();
  if (!catGone.length && !ruleGone.length) return toast('Everything is in use ✓');
  const tops = catGone.filter(c => !c.parent_id || !catGone.some(x => x.id === c.parent_id));
  const crow = c => `<label class="unrow${c.parent_id ? ' unsub' : ''}"><input type="checkbox" data-uc="${c.id}" checked><span>${c.parent_id && !catGone.some(x => x.id === c.parent_id) ? `<span class="sub">${esc((C.byId[c.parent_id] || {}).name || '')} ›</span> ` : ''}${esc(c.name)}</span></label>`;
  openSheet(`<h2>Remove what nothing uses</h2><p class="sub" style="margin-top:0">Nothing below is used by a transaction, a repeating transaction or your giving. Untick anything you want to keep. Undo (↶) brings it all back.</p>
    ${catGone.length ? `<h3 class="ieh">Categories and subcategories <span class="sub">${catGone.length}</span></h3><div class="unlist">${tops.map(t => crow(t) + catGone.filter(x => x.parent_id === t.id).map(crow).join('')).join('')}</div>` : ''}
    ${ruleGone.length ? `<h3 class="ieh">Remembered payees <span class="sub">${ruleGone.length}</span></h3><p class="sub" style="margin-top:0">Names the app remembers for a category or a link, that no transaction has.</p><div class="unlist">${ruleGone.map(r => `<label class="unrow"><input type="checkbox" data-ur="${r.id}" checked><span>${esc(r.pattern.replace(/^=/, '').split('#')[0].toUpperCase())}${r.category_id ? ` <span class="sub">→ ${esc(C.label(r.category_id))}</span>` : ''}</span></label>`).join('')}</div>` : ''}
    <div class="btns"><button class="btn light small" data-f="all">Tick all</button><button class="btn light small" data-f="none">Untick all</button></div>
    <div class="btns"><button class="btn danger" data-f="go">Remove the ticked ones</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.addEventListener('change', e => { const id = e.target.dataset.uc; if (!id) return; /* a main category stays when one of its subcategories stays */
      const c = C.byId[+id]; if (c && c.parent_id && !e.target.checked) { const pb = box.querySelector(`[data-uc="${c.parent_id}"]`); if (pb) pb.checked = false; }
      if (c && !c.parent_id && e.target.checked) { /* nothing */ } });
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      if (f === 'all' || f === 'none') { box.querySelectorAll('input[type=checkbox]').forEach(x => x.checked = f === 'all'); return; }
      const cs = [...box.querySelectorAll('[data-uc]:checked')].map(x => +x.dataset.uc), rs = [...box.querySelectorAll('[data-ur]:checked')].map(x => +x.dataset.ur);
      /* a main category is removed only if every one of its subcategories goes too */
      const ok = cs.filter(id => { const c = C.byId[id]; return c && (c.parent_id || !C.rows.some(x => x.parent_id === id && !cs.includes(x.id))); });
      if (!ok.length && !rs.length) return bad('Nothing ticked.');
      db.exec('BEGIN');
      try { for (const id of ok.filter(id => C.byId[id].parent_id)) run('DELETE FROM categories WHERE id=?', [id]); for (const id of ok.filter(id => !C.byId[id].parent_id)) run('DELETE FROM categories WHERE id=?', [id]);
        for (const id of rs) run('DELETE FROM payee_rules WHERE id=?', [id]); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); return bad('Could not remove: ' + err.message); }
      clearCats(); save(); closeSheet(); toast(`${ok.length} categor${ok.length === 1 ? 'y' : 'ies'} and ${rs.length} remembered payee${rs.length === 1 ? '' : 's'} removed`); render(); };
  });
}

/* 1.57: a money report for each property and asset: what went in, what came out (taxes and every other cost, by kind),
   the rent and other income, and the capital gain (today's value against what it cost). Your share. */
function assetReportHtml(only) {
  const H = home(), sum = o => Object.values(o).reduce((a, b) => a + b, 0), cv = (v, c) => conv(v, c, H) || 0;
  const tbl = rows => `<table class="artab"><tbody>${rows.map(([l, v, c, cls, b, pd]) => `<tr${b ? ' class="tot"' : ''}${pd ? ` data-pd="${pd}" class="pdrow${b ? ' tot' : ''}"` : ''}><td>${l}${pd ? ' <span class="pdgo">›</span>' : ''}</td><td class="n ${cls || ''}">${v == null ? '—' : money(v, c, { dec: 0 })}</td></tr>`).join('')}</tbody></table>`;
  let h = '', T = { inn: 0, out: 0, cap: 0 };
  const ps = q('SELECT * FROM properties ORDER BY abc(name)').filter(p => !only || only === 'property:' + p.id);
  for (const p of ps) { const st = propertyStats(p), k = st.share, c = p.currency || H, byK = {}; let rent = 0, inc = 0, costs = 0;
    for (const yr of st.rows) { rent += yr.rent; inc += yr.income; costs += yr.costs; for (const [kk, v] of Object.entries(yr.byKind)) if (pmeta(kk)[1] === 'cost') byK[kk] = (byK[kk] || 0) + v; }
    const linkedOther = costs - sum(byK); if (linkedOther > 0.5) byK.other_linked = linkedOther;
    const taxes = (byK.municipal_tax || 0) + (byK.school_tax || 0), paid = (p.purchase_price || 0) + (p.purchase_costs || 0), cap = st.value - paid, net = rent + inc - costs;
    const kinds = Object.entries(byK).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]);
    const yrs = st.rows.map(yr => `<tr class="pdrow" data-pd="${p.id}|net|${yr.year}"><td>${yr.year} <span class="pdgo">›</span>${yr.current ? ' <small class="sub">so far</small>' : ''}</td><td class="n up">${money((yr.rent + yr.income) * k, c, { dec: 0 })}</td><td class="n down">${money(yr.costs * k, c, { dec: 0 })}</td><td class="n ${signCls(yr.net)}">${money(yr.net * k, c, { dec: 0 })}</td></tr>`).join('');
    T.inn += cv((rent + inc) * k, c); T.out += cv(costs * k, c); T.cap += cv(cap * k, c);
    h += `<h3 class="ieh">${propIcon(p.type)} ${esc(p.name)} ${k < 1 ? `<span class="sub">your share ${shareLbl(p)}</span>` : ''}</h3>
      <p class="sub" style="margin:0 0 6px">${p.purchase_date ? 'Bought ' + fmtDate(p.purchase_date) : 'Purchase date not set'}${st.yearsHeld ? ` · ${st.yearsHeld.toFixed(1)} years` : ''}</p>
      ${tbl([['Rent received', rent * k, c, 'up', 0, p.id + '|rent'], inc > 0.5 ? ['Other income', inc * k, c, 'up', 0, p.id + '|income'] : null,
        ...kinds.map(([kk, v]) => [kk === 'other_linked' ? 'Other payments linked to it' : esc(pmeta(kk)[0]), -v * k, c, 'down', 0, p.id + '|' + kk]),
        taxes ? ['<i>of which taxes</i>', -taxes * k, c, 'sub', 0, p.id + '|taxes'] : null,
        ['<b>Net money in and out</b>', net * k, c, signCls(net), 1, p.id + '|net'],
        st.owner && Math.abs(st.owner.rest) >= 0.5 ? [st.owner.rest > 0 ? 'Still owed to ' + esc(p.coowner || 'the other owner') : esc(p.coowner || 'The other owner') + ' owes you', Math.abs(st.owner.rest), c, st.owner.rest > 0 ? 'down' : 'up'] : null,
        ['Paid for it' + (p.purchase_costs ? ' (with buying costs)' : ''), paid * k, c, '', 0, p.id + '|paid'], ['Value today', st.value * k, c, '', 0, p.id + '|value'],
        ['<b>Capital gain</b>', cap * k, c, signCls(cap), 1, p.id + '|value'], ['<b>All together</b>', (net + cap) * k, c, signCls(net + cap), 1, p.id + '|net']].filter(Boolean))}
      ${st.annual != null ? `<p class="sub" style="margin:4px 0 0">About <b class="${signCls(st.annual)}">${pct(st.annual)}</b> a year on what it cost, all included.</p>` : ''}
      <div class="btns" style="margin:4px 0"><button class="btn light small" data-act="link-tx" data-link="property:${p.id}">📄 The payments linked to it</button></div>
      ${yrs ? `<details class="fold"><summary><h2>Year by year</h2></summary><table class="artab"><thead><tr><th></th><th class="n">In</th><th class="n">Out</th><th class="n">Net</th></tr></thead><tbody>${yrs}</tbody></table></details>` : ''}`; }
  /* other assets and metals: what they cost, what they are worth, and payments linked to them */
  const lk = link => { const r = linkedRows("SELECT t.kind, t.amount, t.link, t.link_split, a.currency FROM transactions t JOIN accounts a ON a.id=t.account_id", link); let i = 0, o = 0; for (const t of r) { const v = cv(t.amount, t.currency || H); if (t.kind === 'in') i += v; else if (t.kind === 'out') o += v; } return [i, o]; };
  const os = q('SELECT * FROM other_assets ORDER BY abc(name)').filter(o => !only || only === 'asset:' + o.id);
  const ms = q('SELECT * FROM metal_holdings ORDER BY metal, abc(description)').filter(m => !only || only === 'metal:' + m.id);
  if (os.length || ms.length) { const rows = [];
    for (const o of os) { const av = assetValue(o.id), k = shareOf(o), c = o.currency || H, cost = cv((o.purchase_price || 0) * k, c), val = av ? cv(av.value * k, c) : null, [i, x] = lk('asset:' + o.id); rows.push([esc(o.name), cost, val, i - x]); }
    for (const m of ms) { const hs = holdingStats(m), [i, x] = lk('metal:' + m.id); rows.push([esc(m.description || METAL[m.metal].name), hs.costHome, hs.valueHome, i - x]); }
    for (const r of rows) { if (r[2] != null && r[1] != null) T.cap += r[2] - r[1]; if (r[3] > 0) T.inn += r[3]; else T.out -= r[3]; }
    h += `<h3 class="ieh">Other assets and precious metals <span class="sub">in ${H}, your share</span></h3><table class="artab"><thead><tr><th></th><th class="n">Cost</th><th class="n">Value</th><th class="n">Gain</th><th class="n">Linked in − out</th></tr></thead><tbody>
      ${rows.map(([n, c0, v, f]) => `<tr><td>${n}</td><td class="n">${c0 == null ? '—' : money(c0, H, { dec: 0 })}</td><td class="n">${v == null ? '—' : money(v, H, { dec: 0 })}</td><td class="n ${signCls(v - c0)}">${v == null || c0 == null ? '—' : money(v - c0, H, { dec: 0 })}</td><td class="n ${signCls(f)}">${Math.abs(f) > 0.5 ? money(f, H, { dec: 0 }) : ''}</td></tr>`).join('')}</tbody></table>`; }
  if (!h) return '<p class="sub">No properties or assets yet.</p>';
  if (!only) h = `<div class="ie3"><div class="stat"><div class="k">Money in</div><div class="v up">${whole(T.inn, H)}</div></div><div class="stat"><div class="k">Money out</div><div class="v down">${whole(T.out, H)}</div></div><div class="stat"><div class="k">Capital gain</div><div class="v ${signCls(T.cap)}">${whole(T.cap, H)}</div></div></div>
    <p class="sub" style="margin:4px 0 10px">All your properties and assets since you bought them, in ${H}, your share. Each one below in its own currency.</p>` + h;
  return h + `<p class="sub" style="margin-top:10px">Money in and out come from what is set on each property (rent, taxes, fees) and from the transactions linked to it; rent actually received replaces the planned rent. Value today is your latest estimate.</p>`;
}
/* 1.64: what a number in the property money report is made of: month by month, received or planned, and the payments behind it */
function propDetail(pid, what, year, back) {
  const p = q('SELECT * FROM properties WHERE id=?', [pid])[0]; if (!p) return;
  const st = propertyStats(p), k = st.share, c = p.currency || home(), M = (v, cls) => `<span class="${cls || ''}">${money(v, c)}</span>`;
  const label = { rent: 'Rent received', income: 'Other income', taxes: 'Taxes', net: 'Net money in and out', other_linked: 'Other payments linked to it', paid: 'Paid for it', value: 'Value and capital gain' }[what] || pmeta(what)[0];
  const ttl = `${esc(p.name)}: ${esc(label)}${year ? ' in ' + year : ''}`;
  const txs = linkedRows("SELECT t.*, a.name aname, a.currency acur FROM transactions t LEFT JOIN accounts a ON a.id=t.account_id", 'property:' + pid, " AND t.kind<>'transfer'")
    .filter(t => !p.purchase_date || t.date >= p.purchase_date).sort((a, b) => a.date < b.date ? 1 : -1);
  const sub = t => (t.link.split(':')[2] || '');
  const txRow = t => `<div class="txn ${t.kind === 'in' ? 'inc' : 'cost'}" data-dtx="${t.id}"><div class="txn-top"><span class="txn-date">${fmtDate(t.date)}</span><span class="txn-desc">${esc(t.payee || cats().label(t.category_id) || '')}</span></div>
    <div class="txn-body"><div class="sub">${esc(t.aname || '')}${t.nobal ? ' · <b>expected</b>' : ''}${t.split_of ? ' · part of a split payment' : ''}${t.note ? ' · ' + esc(String(t.note).slice(0, 60)) : ''}</div><div class="r"><div class="strongv ${t.kind === 'in' ? 'up' : 'down'}">${t.kind === 'in' ? '+' : '−'}${money(t.amount, t.acur || c)}</div></div></div></div>`;
  let h = '';
  if (what === 'paid') {
    h = `<table class="artab"><tbody><tr><td>Price${p.purchase_date ? ' · ' + fmtDate(p.purchase_date) : ''}</td><td class="n">${M((p.purchase_price || 0) * k)}</td></tr><tr><td>Buying costs (notary, taxes, inspection…)</td><td class="n">${M((p.purchase_costs || 0) * k)}</td></tr><tr class="tot"><td><b>Paid for it</b></td><td class="n">${M(((p.purchase_price || 0) + (p.purchase_costs || 0)) * k)}</td></tr></tbody></table>
      <p class="sub">${k < 1 ? `Your share (${shareLbl(p)}). ` : ''}Change it on the property page (Edit).</p>`;
  } else if (what === 'value') {
    const vals = q('SELECT * FROM property_values WHERE property_id=? ORDER BY date DESC', [pid]), paid = (p.purchase_price || 0) + (p.purchase_costs || 0);
    h = `<table class="artab"><tbody><tr><td>Value today</td><td class="n">${M(st.value * k)}</td></tr><tr><td>− Paid for it</td><td class="n">${M(-paid * k)}</td></tr><tr class="tot"><td><b>Capital gain</b></td><td class="n">${M((st.value - paid) * k, signCls(st.value - paid))}</td></tr></tbody></table>
      <h3 class="ieh">The values it comes from</h3>${vals.length ? `<table class="artab"><tbody>${vals.map(v => `<tr><td>${fmtDate(v.date)}${v.note ? ' <small class="sub">' + esc(v.note) + '</small>' : ''}</td><td class="n">${M(v.value * k)}</td></tr>`).join('')}<tr><td>${p.purchase_date ? fmtDate(p.purchase_date) : ''} <small class="sub">bought</small></td><td class="n">${M((p.purchase_price || 0) * k)}</td></tr></tbody></table>` : '<p class="sub">No value estimates yet: the latest value is the one on the property, or the price paid. Add one on the property page (+ Value).</p>'}`;
  } else {
    const keyOf = (y, m) => `${y}-${String(m + 1).padStart(2, '0')}`;
    const val = f => what === 'rent' ? f.rent : what === 'income' ? f.income : what === 'net' ? f.net : what === 'taxes' ? (f.byKind.municipal_tax || 0) + (f.byKind.school_tax || 0) : what === 'other_linked' ? (f.byKind.linked_out || 0) : (f.byKind[what] || 0);
    const mine = t => what === 'net' ? true : what === 'rent' ? sub(t) === 'rent' : what === 'income' ? (sub(t) && PITEMS[sub(t)] && PITEMS[sub(t)][1] === 'income') || (!sub(t) && t.kind === 'in') : what === 'taxes' ? ['municipal_tax', 'school_tax'].includes(sub(t)) : what === 'other_linked' ? !sub(t) && t.kind === 'out' : sub(t) === what;
    const rows = [];
    for (const yr of st.rows) { if (year && yr.year !== year) continue;
      yr.months.forEach((f, m) => { if (f.future) return; const v = val(f), ym = keyOf(yr.year, m), list = txs.filter(t => t.date.slice(0, 7) === ym && mine(t));
        if (Math.abs(v) < 0.005 && !list.length) return;
        const exp = list.length && list.every(t => t.nobal), how = exp ? 'expected, not confirmed yet' : what === 'rent' ? (f.rentActual ? (list.length ? 'received' : 'marked: nothing') : 'planned, from the lease') : list.length ? (what === 'net' ? 'planned + payments' : 'paid') : 'planned, from what is set on the property';
        rows.push({ ym, v, how, list }); }); }
    rows.reverse();
    const tot = rows.reduce((s0, r) => s0 + r.v, 0), cls = ['rent', 'income'].includes(what) ? 'up' : what === 'net' ? '' : 'down';
    h = `<p class="sub" style="margin-top:0">Month by month${k < 1 ? `, your share (${shareLbl(p)})` : ''}. <b>Paid</b> or <b>received</b>: from the transactions linked to the property (tap one to open it). <b>Planned</b>: from what is set on the property, when no payment is linked for that month.</p>
      <div class="card" style="margin:0 0 8px"><div class="stat"><div class="k">Total</div><div class="v ${what === 'net' ? signCls(tot) : cls}">${money(tot * k, c)}</div></div></div>
      ${rows.length ? rows.map(r => `<details class="fold pdm"${r.list.length && rows.length < 4 ? ' open' : ''}><summary><span>${MONTHS[+r.ym.slice(5, 7) - 1]} ${r.ym.slice(0, 4)} <small class="sub">${r.how}${r.list.length ? ' · ' + r.list.length + ' payment' + (r.list.length > 1 ? 's' : '') : ''}</small></span><b class="${what === 'net' ? signCls(r.v) : cls}">${money(r.v * k, c)}</b></summary>
        ${r.list.length ? `<div class="txns">${r.list.map(txRow).join('')}</div>` : '<p class="sub">No payment linked for this month: the planned amount is used.</p>'}</details>`).join('') : '<p class="sub">Nothing yet.</p>'}`;
  }
  openSheet(`<h2>📊 ${ttl}</h2>${h}<div class="btns">${back ? '<button class="btn light" data-f="back">‹ Back to the report</button>' : ''}<button class="btn light" data-f="cancel">Close</button></div>`, box => {
    box.onclick = e => { const r = e.target.closest('[data-dtx]'); if (r) { closeSheet(); return txForm(+r.dataset.dtx); }
      const f = e.target.dataset.f; if (f === 'back') { closeSheet(); return back(); } if (f === 'cancel') closeSheet(); };
  });
}
function assetReport(only) {
  const ttl = only ? linkLabel(only).split(' › ')[0] + ': money report' : 'Properties and assets: money report';
  openSheet(`<h2>📊 ${esc(ttl)}</h2>${assetReportHtml(only)}
    <div class="btns"><button class="btn light" data-f="print">🖨 Print or save as PDF</button><button class="btn light" data-f="cancel">Close</button></div>`, box => { box.onclick = e => { const f = e.target.dataset.f; if (f === 'cancel') closeSheet();
      const pd = e.target.closest('[data-pd]'); if (pd) { const [pid, what, yr] = pd.dataset.pd.split('|'); return propDetail(+pid, what, yr ? +yr : null, () => assetReport(only)); }
      if (f === 'print') { closeSheet(); printHtml(ttl, `<div class="ph"><div><h1>${esc(ttl)}</h1><div class="pmeta">${fmtDate(today())} · your share</div></div><div class="plogo">KJT Finance</div></div>` + assetReportHtml(only).replace(/ <span class="pdgo">›<\/span>/g, '').replace(/<button[^>]*>[^<]*<\/button>/g, '').replace(/<details class="fold"><summary><h2>/g, '<div><h2>').replace(/<\/h2><\/summary>/g, '</h2>').replace(/<\/details>/g, '</div>') + `<footer class="pf">Made with KJT Finance ${APP_VERSION} · printed from your own device; nothing was sent anywhere.</footer>`); } }; });
}
/* 1.57: "To check": everything the app is not sure about, in one place, to work out together.
   Nothing here changes a balance by itself: a difference you cannot explain is recorded as an error (under Balance corrections),
   dated at the bank balance it belongs to, so the current balances stay exactly as the bank shows them. */
function checkItems() {
  if (BALC.__chk) return BALC.__chk; const H = home(), out = []; let later = []; try { later = JSON.parse(getSetting('chk_later', '[]')); } catch (e) {} const L = new Set(later);
  /* 2.6: one plain question per account, about the LATEST balance from the bank only: the bank says X, the app says Y; which is right?
     Earlier differences that are already settled (the latest agrees) are not asked about again: they are in Reconcile, month by month. */
  for (const a of q('SELECT * FROM accounts').filter(acctOpen)) {
    const last = q('SELECT * FROM account_balances WHERE account_id=? ORDER BY date DESC, COALESCE(created,0) DESC, id DESC LIMIT 1', [a.id])[0]; if (!last || last.compare !== 1) continue;
    const p = reconPeriods(a).find(x => x.check.id === last.id); if (!p) continue;
    const c = a.currency || H, cr = a.type === 'credit', bank = cr ? -last.balance : last.balance, sh = v => cr ? money(Math.abs(v), c) : money(v, c);
    if (p.status === 'mismatch' && p.expected != null) out.push({ key: 'rec:' + a.id + ':' + last.id, ico: '⚖️', title: `${esc(a.name)}: the bank and the app differ`,
      sub: `On ${fmtDate(last.date)} the bank says <b>${sh(bank)}</b>, the app says <b>${sh(p.expected)}</b> (difference ${p.gap > 0 ? '+' : '−'}${money(Math.abs(p.gap), c)}). Which is right?${p.pending && p.pending.length ? ` Your ${p.pending.length} entr${p.pending.length > 1 ? 'ies' : 'y'} not in the bank yet ${p.pending.length > 1 ? 'are' : 'is'} left out of this and stay${p.pending.length > 1 ? '' : 's'} counted.` : ''}`,
      btns: `<button class="btn small" data-act="use-bank" data-id="${last.id}">The bank’s</button><button class="btn light small" data-act="chk-accept" data-id="${last.id}">The app’s</button><button class="btn light small" data-act="recon" data-id="${a.id}">Find why</button>` });
    else if (p.status === 'nostart' || p.status === 'unknown') out.push({ key: 'unv:' + a.id + ':' + last.id, ico: '❔', title: `${esc(a.name)}: cannot compare with the bank yet`,
      sub: p.status === 'nostart' ? 'The app has no balance to start from before this one. Type the opening balance from a statement (or import a bank file that has it).' : 'A transfer between currencies needs the amount that arrived. Open it and type it from your statement.',
      btns: `<button class="btn light small" data-act="recon" data-id="${a.id}">Look at it</button>` });
  }
  for (const t of q("SELECT * FROM transactions WHERE (import_id LIKE 'rent:%' OR import_id LIKE 'coown:%' OR import_id LIKE 'pitem:%') AND nobal=1 AND amount>0 AND date<=? AND COALESCE(note,'') NOT LIKE 'Forgiven%' ORDER BY date", [dstr(dnum(today()) - 7)])) {   /* expected entries not confirmed after a week */
    const out1 = t.kind === 'out', m = money(t.amount, (q('SELECT currency FROM accounts WHERE id=?', [t.account_id])[0] || {}).currency || H), co = /^coown:/.test(t.import_id);
    const title = /^rent:/.test(t.import_id) ? `Rent from ${esc(t.payee || '')}, due ${fmtDate(t.date)}: has it arrived?`
      : co && out1 ? `${esc(t.payee || 'The other owner')}: their share, due ${fmtDate(t.date)}: did you pay it?`
      : co ? `${esc(t.payee || 'The other owner')} owes you their part of the costs (${fmtDate(t.date)}): did they pay?`
      : `${esc(t.payee || '')}, due ${fmtDate(t.date)}: ${out1 ? 'was it paid?' : 'did it arrive?'}`;
    out.push({ key: 'rent:' + t.id, ico: co ? '🤝' : '🔁', title, sub: `${m} expected. It is counted for the property but not in your balance yet. Your next bank file confirms it by itself.${co && !out1 ? ' If it is small, you can forgive it: it then counts as settled, and your balance does not change.' : ''}`,
      btns: `<button class="btn small" data-act="rent-got" data-id="${t.id}">✓ ${out1 ? 'Paid' : co ? 'They paid' : 'It arrived'}</button><button class="btn light small" data-act="rent-none" data-id="${t.id}">✗ Not paid${co && !out1 ? ' yet' : ''}</button>${co && !out1 ? `<button class="btn light small" data-act="rent-forgive" data-id="${t.id}">Forgive</button>` : ''}<button class="btn light small" data-act="edit-tx" data-id="${t.id}">Open</button>` }); }
  { /* 2.6: transfers between your own accounts that still count as spending and income */
    const pr = findTransfers().filter(p => p.likely);
    if (pr.length) out.push({ key: 'xpair:' + pr.length, ico: '🔁', title: `${pr.length} transfer${pr.length > 1 ? 's' : ''} between your accounts counted as spending and income`, sub: 'The same amount left one of your accounts and arrived in another. Linked, each counts once, as a transfer. Balances do not change.', btns: '<button class="btn small" data-act="find-xfer">Look and link</button>' });
    const XC = transferCat(); let okx = []; try { okx = JSON.parse(getSetting('xfer_ok', '[]')); } catch (e) { okx = []; } const OKX = new Set(okx), paired = new Set(findTransfers().flatMap(p => [p.o.id, p.i.id]));
    const said = XC ? q("SELECT id, uid, payee, note, category_id FROM transactions WHERE kind IN ('in','out') AND (category_id IS NULL OR category_id<>?)", [XC]).filter(t => !OKX.has(t.uid) && !paired.has(t.id) && XFER_RE.test((t.payee || '') + ' ' + (t.note || '')) && !ETR_RE.test((t.payee || '') + ' ' + (t.note || ''))) : [];
    if (said.length) out.push({ key: 'xsaid:' + said.length, ico: '🔁', title: `${said.length} entr${said.length > 1 ? 'ies say' : 'y says'} “transfer” but count${said.length > 1 ? '' : 's'} as spending or income`, sub: 'Moving money between your own accounts is not spending and not income. Counted as transfers, they leave your totals; balances do not change. Then link each to its other account under Reconcile.', btns: `<button class="btn small" data-act="xsaid-all" data-ids="${said.map(t => t.id).join(',')}">Count them as transfers</button>` }); }
  { /* 2.3: transfers between currencies whose amount received is unknown, or only an estimate (a rate) */
    const AC = Object.fromEntries(q('SELECT id, currency, name FROM accounts').map(r => [r.id, r]));
    const fx = q("SELECT * FROM transactions WHERE kind='transfer' AND to_account_id IS NOT NULL AND (nobal IS NULL OR nobal=0) ORDER BY date DESC").filter(t => { const f = (AC[t.account_id] || {}).currency || H, to = (AC[t.to_account_id] || {}).currency || H; return f !== to && (!(t.to_amount > 0) || t.to_est); });
    if (fx.length) { const unk = fx.filter(t => !(t.to_amount > 0)).length;
      out.push({ key: 'fxleg:' + fx.length + ':' + unk, ico: '💱', title: `${fx.length} transfer${fx.length > 1 ? 's' : ''} between currencies: what really arrived?`, sub: `${unk ? `${unk} with no amount received (the balance there shows — until it is entered). ` : ''}${fx.filter(t => t.to_amount > 0 && t.to_est === 1).length ? `${fx.filter(t => t.to_amount > 0 && t.to_est === 1).length} only estimated from a rate (shows — until confirmed). ` : ''}${fx.filter(t => t.to_amount > 0 && t.to_est === 2).length ? `${fx.filter(t => t.to_amount > 0 && t.to_est === 2).length} from before 2.3 that may be an estimate (still counted). ` : ''}Open each and type the amount from your statement; a bank file confirms it by itself.`,
        btns: fx.slice(0, 3).map(t => `<button class="btn light small" data-act="edit-tx" data-id="${t.id}">${fmtDate(t.date)} ${money(t.amount, (AC[t.account_id] || {}).currency || H)}</button>`).join('') + (fx.length - unk ? '<button class="btn light small" data-act="fxok">The estimates are right</button>' : '') }); } }
  { const badT = q("SELECT COUNT(*) n FROM transactions WHERE kind NOT IN ('in','out','transfer') OR amount IS NULL OR amount<0 OR account_id NOT IN (SELECT id FROM accounts) OR (kind='transfer' AND (to_account_id IS NULL OR to_account_id=account_id OR to_account_id NOT IN (SELECT id FROM accounts)))")[0].n;
    if (badT) out.push({ key: 'badtx:' + badT, ico: '⛔', title: `${badT} transaction${badT > 1 ? 's' : ''} that cannot be right`, sub: 'An account that no longer exists, a transfer to nowhere, or a minus amount (from an older import or version). They are kept as they are; open them under Cash flow and put them right, or delete them.', btns: '' }); }
  { const OK = new Set(cutOk()), cuts = q('SELECT b.*, a.name an FROM account_balances b JOIN accounts a ON a.id=b.account_id WHERE b.cut IS NOT NULL').filter(c => !OK.has(c.id));
    if (cuts.length) out.push({ key: 'cut:' + cuts.length, ico: '🕘', title: `${cuts.length} older balance${cuts.length > 1 ? 's' : ''}: are some lines counted twice?`, sub: `Some transactions were added on the same day as a balance (${[...new Set(cuts.map(c => esc(c.an)))].slice(0, 3).join(', ')}). Is each line already in that balance, or did it come after? You see what it does to today’s balance before choosing.`, btns: '<button class="btn small" data-act="cutfix">Answer</button>' }); }
  { const G = bankGaps(q('SELECT id FROM accounts').filter(a => acctOpen(q('SELECT * FROM accounts WHERE id=?', [a.id])[0])).map(a => a.id));
    if (false && G.length) out.push({ key: 'bankgap:' + G.map(g => g.chk.id).join('-'), ico: '🏦', title: `${G.length} balance${G.length > 1 ? 's are' : ' is'} not what the bank says`, sub: G.map(g => `${esc(g.a.name)}: bank ${money(g.bank, g.a.currency || H)}, app ${g.app == null ? '—' : money(g.app, g.a.currency || H)}`).join(' · '), btns: `<button class="btn small" data-act="bankgap">Choose</button>` }); }
  { const xm = expMatches(); if (xm.length) out.push({ key: 'xm:' + xm.length, ico: '🔗', title: `${xm.length} expected entr${xm.length > 1 ? 'ies look' : 'y looks'} like a payment you entered`, sub: 'Same account, about the same amount, within a week (whatever the name). Same payment, or both real? You choose; your balance does not change.', btns: '<button class="btn small" data-act="xmatch">Look at them</button>' }); }
  { const B = booksCheck(); if (B.off.length || B.bad.length) out.push({ key: 'books:' + B.off.length + ':' + B.bad.length, ico: '📒', title: B.off.length ? `${B.off.length} balance${B.off.length > 1 ? 's do' : ' does'} not add up when worked out again` : `${B.bad.length} transaction${B.bad.length > 1 ? 's do' : ' does'} not add up on both sides`, sub: 'The app checks its own sums twice. Open it to see which.', btns: '<button class="btn small" data-act="books">Look at it</button>' }); }
  { const dd = q("SELECT COUNT(*) n FROM (SELECT x FROM (SELECT import_id x FROM transactions WHERE import_id LIKE 'ref:%' OR import_id LIKE 'f:%' UNION ALL SELECT import_id2 FROM transactions WHERE import_id2 LIKE 'ref:%' OR import_id2 LIKE 'f:%') GROUP BY x HAVING COUNT(*)>1)")[0].n;
    if (dd) out.push({ key: 'dupid:' + dd, ico: '👯', title: `${dd} bank line${dd > 1 ? 's are' : ' is'} in the app twice`, sub: 'The same line from your bank (the same bank id) is in two transactions, from before 2.6. Keep one.', btns: '<button class="btn small" data-act="find-dups">Look at them</button>' }); }
  const dp = dupPairs(); if (dp.length) out.push({ key: 'dup:' + dp.length, ico: '👯', title: `${dp.length} possible duplicate${dp.length > 1 ? 's' : ''}`, sub: 'Same account, same amount, a few days apart.', btns: '<button class="btn light small" data-act="find-dups">Look at them</button>' });
  const nc = q("SELECT COUNT(*) n FROM transactions WHERE category_id IS NULL AND kind<>'transfer'")[0].n;
  if (nc) out.push({ key: 'nocat:' + nc, ico: '🏷️', title: `${nc} transaction${nc > 1 ? 's' : ''} without a category`, sub: 'They count as spending or income, but not under any heading.', btns: '<button class="btn light small" data-act="chk-nocat">Show them</button><button class="btn light small" data-go="tidy">Tidy up</button>' });
  for (const r of q("SELECT payee, SUM(link LIKE 'property:%') pl, SUM(link IS NULL OR link='') nl, COUNT(DISTINCT CASE WHEN link LIKE 'property:%' THEN link END) np FROM transactions WHERE payee<>'' AND kind<>'transfer' GROUP BY payee HAVING pl>0 AND nl>0"))
    out.push({ key: 'props:' + r.payee + ':' + r.nl, ico: '🏠', title: `${esc(r.payee)}: ${r.nl} payment${r.nl > 1 ? 's' : ''} not linked to a property`, sub: `${r.pl} other${r.pl > 1 ? 's are' : ' is'} linked${r.np > 1 ? ' to ' + r.np + ' properties' : ''}. Which property are these for?`, btns: `<button class="btn light small" data-act="chk-props" data-name="${esc(r.payee)}">Choose</button>` });
  BALC.__chk = { all: out, open: out.filter(x => !L.has(x.key)), later: out.filter(x => L.has(x.key)) }; return BALC.__chk;
}
function checkCard() { const n = checkItems().open.length; return n ? `<button class="chkcta" data-act="check"><span class="ck1">🔔</span><span><b>${n} thing${n > 1 ? 's' : ''} to check</b><small>The app is not sure about these: have a look when you can.</small></span><span class="pc-go">›</span></button>` : ''; }
function renderCheck() {
  setTitle('To check', true); const C = checkItems();
  const row = (x, later) => `<div class="card chkit"><div class="chkh"><span class="ck1">${x.ico}</span><div><b>${x.title}</b><div class="sub">${x.sub}</div></div></div><div class="btns">${x.btns}${later ? '' : `<button class="btn light small" data-act="chk-later" data-key="${esc(x.key)}">Later</button>`}</div></div>`;
  view().innerHTML = `<p class="sub" style="padding:0 4px">Things for you to decide. Nothing changes until you choose.</p>`
    + (C.open.length ? C.open.map(x => row(x)).join('') : '<div class="card empty">Nothing to check ✓</div>')
    + (C.later.length ? `<details class="fold"><summary><h2>Put aside for later (${C.later.length})</h2></summary>${C.later.map(x => row(x, true)).join('')}</details>` : '');
}
/* ================= 1.62: rent into Cash flow by itself =================
   Each month, on the day it is due, an EXPECTED rent transaction is added to the account it is paid into, linked to the property's rent.
   Expected = counted for the property and in Cash flow, but NOT in the account's balance (the money is not there yet).
   It becomes real when the bank file brings the deposit (it is matched: one transaction, not two) or when you tap "It arrived".
   "Not paid" keeps the month at 0 rent. Each month is added once (also with several devices: its number is the same everywhere). */
const ordinal = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
const isExpRent = t => t && /^(rent|coown|pitem):/.test(String(t.import_id || '')) && !!t.nobal && !/^Forgiven/.test(t.note || '');   /* 1.64: rent, the other owner's share, and costs */
function rentCat() { let c = cats().rows.find(x => x.kind === 'in' && !x.parent_id && /^rent( received)?$/i.test(x.name)); if (!c) { run("INSERT INTO categories(name,kind) VALUES('Rent received','in')"); clearCats(); c = cats().rows.find(x => x.name === 'Rent received'); } return c.id; }
/* a category for property costs: "Property costs › Condo fees" (or "Property income › …") */
function propCat(name, inc) { const top = inc ? 'Property income' : 'Property costs', kind = inc ? 'in' : 'out'; let C = cats(), t = C.rows.find(x => !x.parent_id && x.kind === kind && x.name === top);
  if (!t) { run('INSERT INTO categories(name,kind) VALUES(?,?)', [top, kind]); clearCats(); C = cats(); t = C.rows.find(x => !x.parent_id && x.kind === kind && x.name === top); }
  let c = C.rows.find(x => x.parent_id === t.id && low(x.name) === low(name)); if (!c) { run('INSERT INTO categories(name,kind,parent_id) VALUES(?,?,?)', [name, kind, t.id]); clearCats(); c = cats().rows.find(x => x.parent_id === t.id && low(x.name) === low(name)); } return c.id; }
function rentAuto() {
  let made = 0; const T = today();
  const nextYm = ym => { const y = +ym.slice(0, 4), m = +ym.slice(5, 7); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
  const dueIn = (ym, day) => { const dim = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate(); return ym + '-' + String(Math.min(day || 1, dim)).padStart(2, '0'); };
  const have = iid => q('SELECT 1 FROM transactions WHERE import_id=? OR import_id2=?', [iid, iid]).length > 0;
  const acctOf = id => id ? q('SELECT * FROM accounts WHERE id=?', [id])[0] : null;
  /* 2.0: amounts are in the property's currency: put into the account's currency (no rate yet: it waits and is added later) */
  const inAcct = (v, p, a) => { const c = conv(v, p.currency || home(), a.currency || home()); return c == null ? null : Math.round(c * 100) / 100; };
  for (const p of q('SELECT * FROM properties WHERE rent_from IS NOT NULL')) {
    const per = q('SELECT * FROM rent_periods WHERE property_id=? ORDER BY start_date', [p.id]), k = shareOf(p), caretaker = k < 1 && p.rent_mode !== 'mine', link = 'property:' + p.id + ':rent';
    /* rent (the whole rent when you manage it for all the owners; your share otherwise) */
    const ra = !p.main_home ? acctOf(p.rent_account) : null;
    if (ra) {
      let ym = p.rent_last && p.rent_last >= p.rent_from.slice(0, 7) ? nextYm(p.rent_last) : p.rent_from.slice(0, 7), last = p.rent_last;
      for (let g = 0; g < 240 && ym <= T.slice(0, 7); g++, ym = nextYm(ym)) {
        const d = dueIn(ym, p.rent_day); if (d > T) break; if (d < p.rent_from) { last = ym; continue; }
        const rp = per.find(r => r.start_date <= d && (!r.end_date || r.end_date >= d)); if (!rp || !(rp.monthly_rent > 0)) { last = ym; continue; }
        const amt = inAcct(rp.monthly_rent * (k < 1 && !caretaker ? k : 1), p, ra), iid = 'rent:' + p.id + ':' + ym; if (amt == null) break; last = ym;
        if (!have(iid) && !q("SELECT 1 FROM transactions WHERE link=? AND kind='in' AND substr(date,1,7)=?", [link, ym]).length) {
          run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,note,link,import_id,nobal,created) VALUES(?,?,'in',?,?,?,?,?,?,1,?)",
            [ra.id, d, amt, rp.tenant ? rp.tenant : 'Rent: ' + p.name, rentCat(), 'Expected rent for ' + p.name + (k < 1 && !caretaker ? ' (your share)' : ''), link, iid, Date.now()]); made++; }
      }
      if (last && last !== p.rent_last) run('UPDATE properties SET rent_last=? WHERE id=?', [last, p.id]);
    }
    /* costs: monthly on their day, yearly on their date (also for your own home, and without rent) */
    for (const it of q("SELECT * FROM property_items WHERE property_id=? AND auto_account IS NOT NULL AND freq IN ('monthly','yearly')", [p.id])) {
      const ia = acctOf(it.auto_account); if (!ia || !(it.amount > 0)) continue;
      const kl = 'property:' + p.id + ':' + it.kind, meta = PITEMS[it.kind] || PITEMS.other_cost, inc = meta[1] === 'income';
      let ym = it.auto_last && it.auto_last >= p.rent_from.slice(0, 7) ? nextYm(it.auto_last) : p.rent_from.slice(0, 7), last = it.auto_last;
      for (let g = 0; g < 240 && ym <= T.slice(0, 7); g++, ym = nextYm(ym)) {
        let d; if (it.freq === 'monthly') d = dueIn(ym, it.auto_day); else { const md = it.auto_due || (it.start_date || '').slice(5, 10) || '01-01'; if (ym.slice(5, 7) !== md.slice(0, 2)) { if (dueIn(ym, 1) <= T) last = ym; continue; } d = dueIn(ym, +md.slice(3, 5)); }
        if (d > T) break; if (d < p.rent_from || (it.start_date && d < it.start_date) || (it.end_date && d > it.end_date)) { last = ym; continue; }
        const iid = 'pitem:' + it.id + ':' + (it.freq === 'yearly' ? ym.slice(0, 4) : ym); if (have(iid)) { last = ym; continue; }
        const amt = inAcct(it.amount * (k < 1 && !caretaker ? k : 1), p, ia); if (amt == null) break; last = ym;
        run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,note,link,import_id,nobal,created) VALUES(?,?,?,?,?,?,?,?,?,1,?)",
          [ia.id, d, inc ? 'in' : 'out', amt, it.note || meta[0], propCat(meta[0], inc), `Expected ${meta[0].toLowerCase()} for ${p.name}${k < 1 && !caretaker ? ' (your share)' : ''}`, kl, iid, Date.now() + 2]); made++;
      }
      if (last && last !== it.auto_last) run('UPDATE property_items SET auto_last=? WHERE id=?', [last, it.id]);
    }
    /* 2.0: you manage it: each month, once the rent and the costs are in, the other owner gets their share of what is left
       (or, when the costs were more than the rent, they owe you their part). Until it is confirmed it follows any change. */
    if (caretaker && ra) {
      const st = propertyStats(p), plink = 'property:' + p.id + ':payout', pd = p.payout_day || 31, from = p.rent_from.slice(0, 7);
      for (const yr of st.rows) yr.months.forEach((f, m) => {
        const ym = `${yr.year}-${String(m + 1).padStart(2, '0')}`, d = dueIn(ym, pd); if (ym < from || d > T || f.future) return;
        const iid = 'coown:' + p.id + ':' + ym, v = inAcct(Math.abs(f.net) * (1 - k), p, ra); if (v == null) return;
        const kind = f.net >= 0 ? 'out' : 'in', ex = q('SELECT * FROM transactions WHERE import_id=? OR import_id2=?', [iid, iid])[0];
        const note = f.net >= 0 ? `Expected: the other owner's share (${+((1 - k) * 100).toFixed(2)}%) of what is left for ${p.name} in ${MONTHS[m]} (rent less costs)` : `Expected: the other owner's part (${+((1 - k) * 100).toFixed(2)}%) of the costs for ${p.name} in ${MONTHS[m]} (costs were more than the rent)`;
        if (!ex) { if (v < 0.005) return;
          run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,note,link,import_id,nobal,created) VALUES(?,?,?,?,?,?,?,?,?,1,?)", [ra.id, d, kind, v, p.coowner || 'Other owner', propCat(kind === 'out' ? "Other owner's share" : "Other owner's part of costs", kind === 'in'), note, plink, iid, Date.now() + 3]); made++; }
        else if (ex.nobal && ex.amount > 0 && (Math.abs(ex.amount - v) >= 0.005 || ex.kind !== kind)) run('UPDATE transactions SET amount=?, kind=?, note=?, category_id=? WHERE id=?', [v, kind, note, propCat(kind === 'out' ? "Other owner's share" : "Other owner's part of costs", kind === 'in'), ex.id]);
      });
    }
  }
  if (made) save('auto');
  return made;
}
function rentGot(id, yes) {
  const t = q('SELECT * FROM transactions WHERE id=?', [id])[0]; if (!isExpRent(t)) return;
  const out = t.kind === 'out', owed = /^coown:/.test(t.import_id) && t.kind === 'in';
  if (yes === 'forgive') run("UPDATE transactions SET note=? WHERE id=?", ['Forgiven: ' + (t.note || '').replace(/^Expected:? ?/, ''), id]);   /* stays out of the balance, and counts as settled with the other owner */
  else if (yes) run("UPDATE transactions SET nobal=NULL, note=? WHERE id=?", [(t.note || '').replace(/^Expected:? ?/, '').replace(/^rent/, 'Rent').replace(/^\w/, c => c.toUpperCase()), id]);
  else run("UPDATE transactions SET amount=0, note=? WHERE id=?", ['Not paid: ' + (t.note || '').replace(/^Expected:? ?/, ''), id]);
  save(); closeSheet(); toast(yes === 'forgive' ? 'Forgiven: they owe nothing for that month' : yes ? (out ? 'Paid: it now counts in the balance' : 'Received: it now counts in the balance') : owed ? 'Marked as not paid yet' : 'Marked as not paid: 0 for that month'); render();
}
/* 2.0: an expected entry (rent, a cost, the other owner's share) and a payment you typed yourself, in the same account,
   the same way, about the same amount (2%), within a week: probably the same money. Names do not matter. */
function expMatches() {
  if (BALC.__xm) return BALC.__xm; let no = []; try { no = JSON.parse(getSetting('xm_no', '[]')); } catch (e) {} const NO = new Set(no), used = new Set(), out = [];
  const exps = q("SELECT * FROM transactions WHERE (import_id LIKE 'rent:%' OR import_id LIKE 'coown:%' OR import_id LIKE 'pitem:%') AND nobal=1 AND amount>0 AND COALESCE(note,'') NOT LIKE 'Forgiven%' ORDER BY date");
  for (const e of exps) {
    const pid = (e.link || '').split(':')[1];
    const c = q("SELECT * FROM transactions WHERE account_id=? AND kind=? AND id<>? AND (nobal IS NULL OR nobal=0) AND amount>0 AND date>=? AND date<=? AND (import_id IS NULL OR (import_id NOT LIKE 'rent:%' AND import_id NOT LIKE 'coown:%' AND import_id NOT LIKE 'pitem:%')) AND (link IS NULL OR link='' OR link LIKE ?)",
      [e.account_id, e.kind, e.id, dstr(dnum(e.date) - 7), dstr(dnum(e.date) + 7), 'property:' + pid + '%'])
      .filter(t => !used.has(t.id) && !NO.has(e.id + ':' + t.id) && Math.abs(t.amount - e.amount) <= Math.max(1, e.amount * 0.02))
      .sort((x, y) => Math.abs(dnum(x.date) - dnum(e.date)) - Math.abs(dnum(y.date) - dnum(e.date)))[0];
    if (c) { used.add(c.id); out.push([e, c]); }
  }
  return (BALC.__xm = out);
}
function expMatchSheet() {
  const L = expMatches(); if (!L.length) return toast('Nothing to match ✓');
  const A = Object.fromEntries(q('SELECT * FROM accounts').map(a => [a.id, a])), cu = t => (A[t.account_id] || {}).currency || home();
  openSheet(`<h2>Same payment?</h2><p class="sub" style="margin-top:0">Each expected entry (added by the property) next to a payment you entered yourself: same account, about the same amount, within a week. Ticked ones become one: your payment stays (your balance does not change), it is linked to the property, and the expected entry goes. Unticked ones are both kept, and not asked again.</p>
    ${L.map(([e, t], i) => `<label class="card xmrow" style="display:flex;gap:10px;margin:0 0 8px;padding:10px"><input type="checkbox" name="x${i}" checked style="flex:none">
      <span style="flex:1"><b>${esc(e.payee || '')}</b> <span class="sub">expected ${fmtDate(e.date)} · ${money(e.amount, cu(e))}</span><br>
      <span class="sub">yours:</span> <b>${esc(t.payee || cats().label(t.category_id) || '—')}</b> <span class="sub">${fmtDate(t.date)} · ${money(t.amount, cu(t))}${t.note ? ' · ' + esc(String(t.note).slice(0, 50)) : ''}</span></span></label>`).join('')}
    <div class="btns"><button class="btn" data-f="ok">Merge the ticked ones</button><button class="btn light" data-f="cancel">Later</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      let no = []; try { no = JSON.parse(getSetting('xm_no', '[]')); } catch (x) {} let n = 0, k = 0;
      db.exec('BEGIN'); try {
        L.forEach(([ex, t], i) => { if (box.querySelector(`[name=x${i}]`).checked) {
            run('DELETE FROM transactions WHERE id=?', [ex.id]);   /* 2.6: first, so its id is free to move */
            run('UPDATE transactions SET link=?, category_id=COALESCE(category_id, ?), import_id2=COALESCE(import_id2, ?) WHERE id=?', [t.link && t.link !== '' ? t.link : ex.link, ex.category_id, ex.import_id, t.id]);
            if (q('SELECT import_id2 FROM transactions WHERE id=?', [t.id])[0].import_id2 !== ex.import_id) run('UPDATE transactions SET import_id=COALESCE(import_id, ?) WHERE id=?', [ex.import_id, t.id]);
            n++; }
          else { no.push(ex.id + ':' + t.id); k++; } });
        setSetting('xm_no', JSON.stringify(no.slice(-2000))); db.exec('COMMIT'); } catch (x) { db.exec('ROLLBACK'); return bad('Nothing was changed: ' + x.message); }
      save(); closeSheet(); toast(`${n ? n + ' merged' : ''}${n && k ? ' · ' : ''}${k ? k + ' kept as both real' : ''} · balances unchanged`); render(); };
  });
}
function rentAutoForm(pid) {
  const p = q('SELECT * FROM properties WHERE id=?', [pid])[0]; if (!p) return;
  const acs = q("SELECT * FROM accounts ORDER BY abc(name)").filter(acctOpen), first = today().slice(0, 8) + '01', k = shareOf(p);
  const items = q("SELECT * FROM property_items WHERE property_id=? AND freq IN ('monthly','yearly') ORDER BY id", [pid]);
  const aopt = (sel, none) => `<option value="">${none}</option>` + acs.map(a => `<option value="${a.id}"${a.id === sel ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
  openSheet(`<h2>🔁 Added by itself: ${esc(p.name)}</h2><p class="sub" style="margin-top:0">On the day each one is due, it is added to Cash flow as <b>expected</b>: counted for the property right away, but not in the account's balance until it really happens. Your bank file confirms it (one transaction, not two), or you tap it: paid / not paid. Anything left unconfirmed after a week shows in 🔔 To check.</p>
    <h3 class="ieh">Rent</h3>
    <label class="f"><span>Paid into</span><select name="acct">${aopt(p.rent_account, 'Not added by itself')}</select></label>
    <div class="f2">${field('day', 'Due on day', p.rent_day || 1, 'inputmode="numeric"')}${field('from', 'Starting from', p.rent_from || first, 'type="date"')}</div>
    ${k < 1 ? `<div class="card note" style="margin:6px 0"><b>You own ${shareLbl(p)}.</b> How does the rent reach you?
      <label class="freqo nbo"><input type="radio" name="mode" value="all"${p.rent_mode !== 'mine' ? ' checked' : ''}><span><b>I manage it for both of us</b> (recommended): all the rent comes to me, I pay all the costs, and I pay the other owner their share (${+((1 - k) * 100).toFixed(2)}%) of what is left<small style="display:block">Each month, after the rent and the costs, their share is added as expected: you confirm it paid. When the costs are more than the rent, their part of the costs is added as money they owe you (you can forgive a small one).</small></span></label>
      <label class="freqo nbo"><input type="radio" name="mode" value="mine"${p.rent_mode === 'mine' ? ' checked' : ''}><span><b>Each of us gets and pays our own share</b><small style="display:block">The expected rent and costs are your share only.</small></span></label>
      <div class="f2">${field('coowner', 'Other owner (name, as it shows on the bank statement)', p.coowner || '', 'autocomplete="off"')}${field('pday', 'Pay their share on day', p.payout_day || 31, 'inputmode="numeric"')}</div><p class="hint" style="margin:0">31 = the last day of each month.</p></div>` : ''}
    <h3 class="ieh">Costs</h3>
    ${items.length ? items.map(it => { const meta = PITEMS[it.kind] || PITEMS.other_cost;
      return `<div class="card" style="margin:0 0 8px;padding:10px"><b>${esc(it.note || meta[0])}</b> <span class="sub">${money(it.amount, p.currency || home())} ${FREQ[it.freq]}${k < 1 && p.rent_mode === 'mine' ? ` · your share ${money(it.amount * k, p.currency || home())}` : ''}</span>
        <div class="f2"><label class="f" style="margin:4px 0 0"><span>Paid from</span><select name="ia${it.id}">${aopt(it.auto_account, 'Not added by itself')}</select></label>
        ${it.freq === 'monthly' ? field('id' + it.id, 'Due on day', it.auto_day || 1, 'inputmode="numeric"') : field('iu' + it.id, 'Due each year on', today().slice(0, 4) + '-' + (it.auto_due || (it.start_date || '').slice(5, 10) || '01-01'), 'type="date"')}</div></div>`; }).join('')
      : '<p class="sub">No monthly or yearly costs on this property yet. Add them on the property page (condo fees, insurance, taxes…).</p>'}
    <p class="hint">Nothing before “Starting from” is added (your bank imports have it).</p>
    <div class="btns"><button class="btn" data-f="save">Save</button>${p.rent_account || items.some(i => i.auto_account) ? '<button class="btn light" data-f="off">Stop adding anything</button>' : ''}<button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      if (f === 'off') { run('UPDATE properties SET rent_account=NULL WHERE id=?', [pid]); run('UPDATE property_items SET auto_account=NULL WHERE property_id=?', [pid]); save(); closeSheet(); toast('Nothing is added by itself any more (what is there stays)'); return render(); }
      const d = formData(box), day = Math.round(num(d.day)); if (!(day >= 1 && day <= 31)) return bad('The rent day is a number from 1 to 31.'); if (!d.from) return bad('Choose a starting date.');
      const reset = d.from !== p.rent_from;
      const pday = d.pday != null && d.pday !== '' ? Math.round(num(d.pday)) : (p.payout_day || 31); if (!(pday >= 1 && pday <= 31)) return bad('The day to pay their share is a number from 1 to 31.');
      run('UPDATE properties SET rent_account=?, rent_day=?, rent_from=?, rent_mode=?, coowner=?, payout_day=?' + (reset ? ', rent_last=NULL' : '') + ' WHERE id=?', [+d.acct || null, day, d.from, d.mode || p.rent_mode || 'all', (d.coowner || '').trim() || p.coowner || null, pday, pid]);
      for (const it of items) { const ia = +d['ia' + it.id] || null; let dd = it.auto_day, du = it.auto_due;
        if (it.freq === 'monthly') { dd = Math.round(num(d['id' + it.id])); if (ia && !(dd >= 1 && dd <= 31)) return bad('A due day is a number from 1 to 31.'); }
        else if (d['iu' + it.id]) du = d['iu' + it.id].slice(5, 10);
        run('UPDATE property_items SET auto_account=?, auto_day=?, auto_due=?' + (reset ? ', auto_last=NULL' : '') + ' WHERE id=?', [ia, dd || null, du || null, it.id]); }
      const n = rentAuto(); save(); closeSheet(); toast(n ? `${n} expected item${n > 1 ? 's' : ''} added to Cash flow` : 'Saved: each one is added on its due day'); render(); };
  });
}
/* ---- this month, at a glance (like MMEX) ---- */
/* 1.24: what "This month" is made of, line by line, next to the Cash flow figures */
function monthSheet() {
  const H = home(), ym = today().slice(0, 7), x = ieModel()[ym] || { rent: 0, other: 0, interest: 0, hin: 0, costs: 0, byKind: {} };
  const A = Object.fromEntries(q('SELECT * FROM accounts').map(a => [a.id, a])), C = cats();
  let allIn = 0, allOut = 0, saveIn = 0, saveOut = 0, propIn = 0, propOut = 0;
  for (const t of q("SELECT * FROM transactions WHERE kind IN ('in','out') AND date>=? AND date<=?", [ym + '-01', today()])) {
    const v = conv(t.amount, (A[t.account_id] || {}).currency || H, H) || 0, top = C.top(t.category_id);
    if (t.kind === 'in') allIn += v; else allOut += v;
    if (t.link && t.link.startsWith('property:')) { if (t.kind === 'in') propIn += v; else propOut += v; }
    else if (top && top.kind === 'save') { if (t.kind === 'in') saveIn += v; else saveOut += v; }
  }
  const catOut = Object.entries(x.byKind).filter(([k]) => k.startsWith('cat:')).reduce((a, [, v]) => a + v, 0);
  const propCosts = Object.entries(x.byKind).filter(([k]) => !k.startsWith('cat:'));
  const row = (l, v, cls, sub) => `<div class="arow ie"><span class="al">${l}${sub ? `<span class="sub"><br>${sub}</span>` : ''}</span><span class="av ${cls || ''}">${whole(v, H)}</span><span class="ap"></span></div>`;
  const inc = x.rent + x.other + x.interest + (x.hin || 0) + (x.div || 0);
  openSheet(`<h2>${new Date(ym + '-15T12:00:00').toLocaleDateString('en-CA', { month: 'long', year: 'numeric' })}: what makes up the numbers</h2>
    <h3 class="ieh">Cash flow (every transaction, as under Cash flow)</h3><div class="alloc">
      ${row('Money in', allIn, 'up')}${row('Money out', allOut, 'down')}
      ${saveIn ? row('of the money in: savings, loans repaid, transfers in', saveIn, '', 'your own money coming back: not income') : ''}
      ${saveOut ? row('of the money out: savings, loans lent, transfers out', saveOut, '', 'money put aside or moved: not spending') : ''}
      ${propIn ? row('of the money in: linked to a property', propIn, '', 'counted with the property below') : ''}
      ${propOut ? row('of the money out: linked to a property', propOut, '', 'counted with the property below') : ''}</div>
    <h3 class="ieh">Income (this month)</h3><div class="alloc">
      ${row('Your income transactions', x.hin || 0, 'up', 'money in, without savings, loans and property-linked ones; your share of joint accounts')}
      ${x.rent ? row('Rent', x.rent, 'up', 'from the rent set on your properties (your share)') : ''}${x.other ? row('Other property income', x.other, 'up', 'set on the property, plus property-linked money in') : ''}
      ${x.interest ? row('Interest (estimated)', x.interest, 'up', 'from the interest rate set on savings accounts') : ''}${x.div ? row('Dividends & interest', x.div, 'up', 'dividends recorded on your investments, GIC interest paid out, bond coupons') : ''}
      ${row('<b>Income</b>', inc, 'up')}</div>
    <h3 class="ieh">Expenses (this month)</h3><div class="alloc">
      ${row('Your spending transactions', catOut, 'down', 'money out, without savings, loans and property-linked ones; your share of joint accounts')}
      ${propCosts.map(([k, v]) => row(esc(pmeta(k)[0]) + ' (property)', v, 'down', k.startsWith('linked') ? 'payments linked to a property' : 'set on the property page: check the amount and how often (a month, a year)')).join('')}
      ${row('<b>Expenses</b>', x.costs, 'down')}</div>
    <p class="hint">Property figures come from what is set on each property (rent, taxes, fees…), counted for the month. If one looks too high, open the property and check its amount and "how often".</p>
    <div class="btns"><button class="btn light" data-f="cf">Open Cash flow</button><button class="btn light" data-f="cancel">Close</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (f === 'cancel') closeSheet(); if (f === 'cf') { closeSheet(); navRoot(); state.tab = 'money'; state.msec = 'tx'; render(); } };
  });
}
function monthCard() {
  const ym = today().slice(0, 7), x = ieModel()[ym] || { rent: 0, other: 0, interest: 0, hin: 0, costs: 0 }, H = home();
  const inc = x.rent + x.other + x.interest + (x.hin || 0) + (x.div || 0), out = x.costs, mx = Math.max(inc, out, 1), net = inc - out;
  return `<h2 class="sect" data-ftot="${esc((net >= 0 ? '+' : '') + whole(net, H))}">This month <span class="sub">${new Date(ym + '-15T12:00:00').toLocaleDateString('en-CA', { month: 'long' })}</span></h2><div class="card tap" data-act="why-month">
    <div class="mrow"><span class="k up">Income</span><span class="v up">${whole(inc, H)}</span><span class="mb"><i class="mbi" style="width:${(inc / mx * 100).toFixed(1)}%"></i></span></div>
    <div class="mrow"><span class="k down">Expenses</span><span class="v down">${whole(out, H)}</span><span class="mb"><i class="mbo" style="width:${(out / mx * 100).toFixed(1)}%"></i></span></div>
    <div class="mrow tot"><span class="k">Difference</span><span class="v ${signCls(net)}">${(net >= 0 ? '+' : '') + whole(net, H)}</span><span></span></div><div class="sub" style="margin-top:6px">Tap to see what makes up these numbers ›</div></div>${net < -0.005 ? moodVerse('short') : ''}`;
}

/* ---------------- updates ----------------
   The app looks at one small public file (latest.json on the project's GitHub) to see whether a newer version exists.
   Android downloads the new app file, checks it, and the phone asks you to confirm the update.
   Linux updates come through GNOME Software (the app's own channel). Nothing about you is sent. */
const UPDATE_URL = 'https://raw.githubusercontent.com/BibleCorner-KJT/kjt-invest/releases/latest.json';
let updateInfo = null, appInfo = null;
function newerThan(a, b) { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; }
async function checkUpdate(manual) {
  appInfo = appInfo || await native('appInfo', {});
  if (appInfo.flathub) { if (manual) toast('This copy comes from Flathub: Software keeps it up to date.'); return; }   /* 1.60: Flathub updates its apps itself */
  const plat = appInfo.platform || 'browser';
  const r = await native('httpGet', { url: UPDATE_URL + '?t=' + Math.floor(Date.now() / 600000) });
  let d = null; try { d = JSON.parse(r.body || ''); } catch (e) { d = null; }
  setSetting('update_checked', new Date().toISOString()); save('auto');
  if (!d) { if (manual) toast('Could not check for updates (no connection?)'); return; }
  const it = d[plat];
  if (it && newerThan(it.version, APP_VERSION)) {
    const fresh = !updateInfo || updateInfo.version !== it.version;
    updateInfo = Object.assign({ platform: plat }, it, fresh ? {} : { state: updateInfo.state });
    showUpdateBar();
    if (manual) toast('KJT Finance ' + it.version + ' is available');
    else if (fresh && getSetting('auto_update', '1') === '1') autoInstall();
  } else { updateInfo = null; showUpdateBar(); if (manual) toast('You have the newest version (' + APP_VERSION + ')'); }
}
/* updating by itself: Android installs quietly when you leave the app (after the first update, which the phone asks you to
   confirm once); Linux installs it at once and offers to restart. */
async function autoInstall() {
  if (!updateInfo || updateInfo.state) return;
  if (updateInfo.platform === 'android' && appInfo.silentUpdate) {
    updateInfo.state = 'downloading'; showUpdateBar();
    const r = await native('installUpdate', { url: updateInfo.url, sha256: updateInfo.sha256 || '', background: true });
    updateInfo.state = r.error ? null : 'waiting'; showUpdateBar();
  } else if (updateInfo.platform === 'linux') {
    updateInfo.state = 'downloading'; showUpdateBar();
    const r = await native('installUpdate', linuxUpdateArgs(true));
    updateInfo.state = r.installed ? 'installed' : r.manual ? 'manual' : r.opened ? 'opened' : null; if (r.command) updateInfo.command = r.command; showUpdateBar();
  }
}
function linuxUpdateArgs(quiet) {
  const f = updateInfo[(appInfo && appInfo.arch) || 'x86_64'] || {};
  return { quiet, flatpak: { url: f.url, sha256: f.sha256 }, zip: updateInfo.zip || null, url: f.url, sha256: f.sha256 };
}
function showUpdateBar() {
  const b = document.getElementById('upd'); if (!b) return;
  if (!updateInfo) { b.hidden = true; return; }
  const v = esc(updateInfo.version), st = updateInfo.state;
  let msg, btn = '';
  if (st === 'downloading') msg = `Downloading KJT Finance <b>${v}</b>…`;
  else if (st === 'waiting') { msg = `<b>KJT Finance ${v}</b> is ready. It installs by itself when you leave the app.`; btn = 'Install now'; }
  else if (st === 'installed') { msg = `<b>KJT Finance ${v}</b> is installed. Restart to use it.`; btn = 'Restart'; }
  else if (st === 'opened') msg = `Press <b>Install</b> in Software to finish updating to ${v}.`;
  else if (st === 'manual') { msg = `<b>KJT Finance ${v}</b> is downloaded. To install it, copy this command, paste it in Terminal and press Enter (your data stays):`; btn = 'Copy the command'; }
  else { msg = `<b>KJT Finance ${v}</b> is ready${updateInfo.notes ? ': ' + esc(updateInfo.notes) : ''}`; btn = 'Update'; }
  b.innerHTML = `<span>${msg}</span>${btn ? `<button class="btn" id="upd-go">${btn}</button>` : ''}`;
  b.hidden = false;
  const g = document.getElementById('upd-go'); if (g) g.onclick = st === 'manual' ? () => { native('copyText', { text: updateInfo.command || '' }); toast('Copied: open Terminal, paste it (Ctrl+Shift+V) and press Enter'); } : installUpdate;
}
async function installUpdate() {
  if (!updateInfo) return;
  if (updateInfo.state === 'installed') { native('restartApp', {}); return; }
  if (updateInfo.platform === 'android') {
    toast('Downloading the update…');
    const r = await native('installUpdate', { url: updateInfo.url, sha256: updateInfo.sha256 || '' });
    if (r.error) toast('Update not installed: ' + r.error); else toast(appInfo && appInfo.silentUpdate ? 'Installing… the app closes and is updated' : 'Press Update on the screen that opens');
  } else if (updateInfo.platform === 'linux') {
    updateInfo.state = 'downloading'; showUpdateBar();
    const r = await native('installUpdate', linuxUpdateArgs(true));
    if (r.error) { updateInfo.state = null; toast('Update not installed: ' + r.error); }
    else { updateInfo.state = r.installed ? 'installed' : r.manual ? 'manual' : 'opened'; if (r.command) updateInfo.command = r.command; }
    showUpdateBar();
  }
}
/* look again when you come back to the app, and every few hours while it stays open */
function maybeCheck(minMinutes) {
  if (getSetting('auto_update', '1') !== '1' || !db) return;
  const uc = getSetting('update_checked');
  if (!uc || Date.now() - new Date(uc) > minMinutes * 60000) checkUpdate(false);
}
window.__onResume = () => { maybeCheck(30); if (typeof SYNC !== 'undefined' && SYNC.on) syncNow(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) { maybeCheck(30); if (SYNC.on) syncNow(); } });
setInterval(() => maybeCheck(180), 15 * 60000);
window.__updateStatus = msg => toast(msg);

/* ---------------- start ---------------- */
(async function start() {
  try {
    try {
      if (typeof WebAssembly !== 'object') throw new Error('no WebAssembly');
      SQL = await initSqlJs({ wasmBinary: b64ToBytes(window.SQL_WASM_B64).buffer });
    } catch (e) {
      /* devices without WebAssembly use the slower plain-JavaScript SQLite */
      await new Promise((ok, fail) => { const s = document.createElement('script'); s.src = 'sql-asm.js'; s.onload = ok; s.onerror = fail; document.head.appendChild(s); });
      SQL = await initSqlJs();
    }
    await loadPrefs();
    const r = await native('loadDb', {});
    let opened = null, loadedPlain = null;
    if (r.b64) {
      let bytes = b64ToBytes(r.b64);
      if (isEncrypted(bytes)) {
        if (!(window.crypto && crypto.subtle)) throw new Error('Your data is encrypted, but encryption is not available on this device.');
        const o = await unlockLoop(bytes); CRYPT = o.crypt; bytes = o.plain;
      }
      /* a file that cannot be opened is never overwritten */
      loadedPlain = bytes;
      try { opened = new SQL.Database(bytes); } catch (e) { throw new Error('The data file could not be opened. It was not changed. A copy of it from the last start is kept as portfolio.backup.sqlite.'); }
      if (!isOurDb(opened)) throw new Error('The data file is not a KJT Finance database. It was not changed.');
    }
    db = opened || new SQL.Database();
    native('secure', { on: !!CRYPT || !!PREFS.noShots });
    prepareDb(); loadFx(); processRecurring(); syncInit();
    await saveNow();   /* also stores any upgrade of an older database */
    await loadUndo(loadedPlain);
    dbTabsRender(); render(); APP_READY = true;
    if (window.__quickPending) setTimeout(window.__quickAdd, 300);
    if (getSetting('auto_update', '1') === '1') setTimeout(() => checkUpdate(false), 3000);   /* every start */
    const last = getSetting('prices_updated');
    if (getSetting('auto_prices', '1') === '1' && (!last || Date.now() - new Date(last) > 15 * 60000)) updatePrices(true);
  } catch (e) {
    view().innerHTML = `<div class="card"><h2>Could not start</h2><p class="sub">${esc(e && e.message || e)}</p></div>`;
  }
})();

/* ---------------- 1.31: Stewards ----------------
   Bible verses (King James Version, public domain) on work, honesty and the right use of money:
   a page to read and reflect, a verse of the day on Overview, and a quiet verse matched to some pages.
   Settings › Stewards turns the verses around the app off (the page stays). */
const KJV = {
  'Psalm 24:1': "The earth is the LORD's, and the fulness thereof; the world, and they that dwell therein.",
  'Proverbs 10:4': 'He becometh poor that dealeth with a slack hand: but the hand of the diligent maketh rich.',
  'Proverbs 21:5': 'The thoughts of the diligent tend only to plenteousness; but of every one that is hasty only to want.',
  'Luke 14:28': 'For which of you, intending to build a tower, sitteth not down first, and counteth the cost, whether he have sufficient to finish it?',
  'Proverbs 27:23': 'Be thou diligent to know the state of thy flocks, and look well to thy herds.',
  'Proverbs 11:1': 'A false balance is abomination to the LORD: but a just weight is his delight.',
  'Leviticus 19:13': 'Thou shalt not defraud thy neighbour, neither rob him: the wages of him that is hired shall not abide with thee all night until the morning.',
  '1 Timothy 5:18': 'For the scripture saith, Thou shalt not muzzle the ox that treadeth out the corn. And, The labourer is worthy of his reward.',
  'Colossians 3:23-24': 'And whatsoever ye do, do it heartily, as to the Lord, and not unto men; knowing that of the Lord ye shall receive the reward of the inheritance: for ye serve the Lord Christ.',
  '1 Timothy 6:10': 'For the love of money is the root of all evil: which while some coveted after, they have erred from the faith, and pierced themselves through with many sorrows.',
  'Hebrews 13:5': 'Let your conversation be without covetousness; and be content with such things as ye have: for he hath said, I will never leave thee, nor forsake thee.',
  'Proverbs 13:11': 'Wealth gotten by vanity shall be diminished: but he that gathereth by labour shall increase.',
  '2 Corinthians 9:6-8': 'But this I say, He which soweth sparingly shall reap also sparingly; and he which soweth bountifully shall reap also bountifully. Every man according as he purposeth in his heart, so let him give; not grudgingly, or of necessity: for God loveth a cheerful giver. And God is able to make all grace abound toward you; that ye, always having all sufficiency in all things, may abound to every good work.',
  'Philippians 2:14': 'Do all things without murmurings and disputings.',
  'Luke 16:10-11': 'He that is faithful in that which is least is faithful also in much: and he that is unjust in the least is unjust also in much. If therefore ye have not been faithful in the unrighteous mammon, who will commit to your trust the true riches?',
  'Matthew 25:21': 'His lord said unto him, Well done, thou good and faithful servant: thou hast been faithful over a few things, I will make thee ruler over many things: enter thou into the joy of thy lord.',
  'Matthew 6:19-21': 'Lay not up for yourselves treasures upon earth, where moth and rust doth corrupt, and where thieves break through and steal: but lay up for yourselves treasures in heaven, where neither moth nor rust doth corrupt, and where thieves do not break through nor steal: for where your treasure is, there will your heart be also.',
  'Matthew 6:24': 'No man can serve two masters: for either he will hate the one, and love the other; or else he will hold to the one, and despise the other. Ye cannot serve God and mammon.',
  'Matthew 6:33': 'But seek ye first the kingdom of God, and his righteousness; and all these things shall be added unto you.',
  'Luke 12:15': "Take heed, and beware of covetousness: for a man's life consisteth not in the abundance of the things which he possesseth.",
  'Luke 12:20-21': 'But God said unto him, Thou fool, this night thy soul shall be required of thee: then whose shall those things be, which thou hast provided? So is he that layeth up treasure for himself, and is not rich toward God.',
  'Mark 12:43-44': 'Verily I say unto you, That this poor widow hath cast more in, than all they which have cast into the treasury: for all they did cast in of their abundance; but she of her want did cast in all that she had, even all her living.',
  'Matthew 22:21': "Render therefore unto Caesar the things which are Caesar's; and unto God the things that are God's.",
  'Matthew 16:26': "For what is a man profited, if he shall gain the whole world, and lose his own soul? or what shall a man give in exchange for his soul?",
  'Acts 20:35': 'Remember the words of the Lord Jesus, how he said, It is more blessed to give than to receive.',
  'Proverbs 1:5': 'A wise man will hear, and will increase learning; and a man of understanding shall attain unto wise counsels.',
  'Proverbs 4:7': 'Wisdom is the principal thing; therefore get wisdom: and with all thy getting get understanding.',
  'Proverbs 6:6-8': 'Go to the ant, thou sluggard; consider her ways, and be wise: which having no guide, overseer, or ruler, provideth her meat in the summer, and gathereth her food in the harvest.',
  'Proverbs 21:20': 'There is treasure to be desired and oil in the dwelling of the wise; but a foolish man spendeth it up.',
  'Genesis 41:35-36': 'And let them gather all the food of those good years that come, and lay up corn under the hand of Pharaoh, and let them keep food in the cities. And that food shall be for store to the land against the seven years of famine.',
  'Philippians 4:11-12': 'I have learned, in whatsoever state I am, therewith to be content. I know both how to be abased, and I know how to abound: every where and in all things I am instructed both to be full and to be hungry, both to abound and to suffer need.',
  'Ecclesiastes 11:2': 'Give a portion to seven, and also to eight; for thou knowest not what evil shall be upon the earth.',
  'Proverbs 22:7': 'The rich ruleth over the poor, and the borrower is servant to the lender.',
  'Romans 13:8': 'Owe no man any thing, but to love one another: for he that loveth another hath fulfilled the law.',
  '1 Corinthians 10:31': 'Whether therefore ye eat, or drink, or whatsoever ye do, do all to the glory of God.',
  '2 Corinthians 9:7': 'Every man according as he purposeth in his heart, so let him give; not grudgingly, or of necessity: for God loveth a cheerful giver.',
  'Colossians 3:17': 'And whatsoever ye do in word or deed, do all in the name of the Lord Jesus, giving thanks to God and the Father by him.',
  'Proverbs 3:6': 'In all thy ways acknowledge him, and he shall direct thy paths.',
  'Luke 6:35': 'But love ye your enemies, and do good, and lend, hoping for nothing again; and your reward shall be great, and ye shall be the children of the Highest.',
  'Deuteronomy 8:18': 'But thou shalt remember the LORD thy God: for it is he that giveth thee power to get wealth.',
  'Proverbs 16:3': 'Commit thy works unto the LORD, and thy thoughts shall be established.',
  'Proverbs 3:9': 'Honour the LORD with thy substance, and with the firstfruits of all thine increase.',
  'Proverbs 22:1': 'A good name is rather to be chosen than great riches, and loving favour rather than silver and gold.',
  'Proverbs 16:8': 'Better is a little with righteousness than great revenues without right.',
  'Proverbs 15:16': 'Better is little with the fear of the LORD than great treasure and trouble therewith.',
  'Proverbs 23:4-5': 'Labour not to be rich: cease from thine own wisdom. Wilt thou set thine eyes upon that which is not? for riches certainly make themselves wings; they fly away as an eagle toward heaven.',
  'Ecclesiastes 5:10': 'He that loveth silver shall not be satisfied with silver; nor he that loveth abundance with increase: this is also vanity.',
  'Proverbs 28:20': 'A faithful man shall abound with blessings: but he that maketh haste to be rich shall not be innocent.',
  '1 Timothy 6:6-8': 'But godliness with contentment is great gain. For we brought nothing into this world, and it is certain we can carry nothing out. And having food and raiment let us be therewith content.',
  'Proverbs 14:23': 'In all labour there is profit: but the talk of the lips tendeth only to penury.',
  '1 Corinthians 4:2': 'Moreover it is required in stewards, that a man be found faithful.',
  '1 Peter 4:10': 'As every man hath received the gift, even so minister the same one to another, as good stewards of the manifold grace of God.',
  'Proverbs 11:24-25': 'There is that scattereth, and yet increaseth; and there is that withholdeth more than is meet, but it tendeth to poverty. The liberal soul shall be made fat: and he that watereth shall be watered also himself.',
  'Ephesians 4:28': 'Let him labour, working with his hands the thing which is good, that he may have to give to him that needeth.',
  'Psalm 90:17': 'And let the beauty of the LORD our God be upon us: and establish thou the work of our hands upon us; yea, the work of our hands establish thou it.',
  'Haggai 2:8': 'The silver is mine, and the gold is mine, saith the LORD of hosts.',
  'Psalm 37:21': 'The wicked borroweth, and payeth not again: but the righteous sheweth mercy, and giveth.',
  'Matthew 6:34': 'Take therefore no thought for the morrow: for the morrow shall take thought for the things of itself. Sufficient unto the day is the evil thereof.',
};
/* words of Christ, shown with a small mark */
const CHRIST = new Set(['Luke 14:28', 'Luke 16:10-11', 'Matthew 25:21', 'Matthew 6:19-21', 'Matthew 6:24', 'Matthew 6:33', 'Luke 12:15', 'Luke 12:20-21', 'Mark 12:43-44', 'Matthew 22:21', 'Matthew 16:26', 'Acts 20:35', 'Luke 6:35', 'Matthew 6:34']);
const DAILY = ['Psalm 24:1', 'Proverbs 10:4', 'Proverbs 21:5', 'Luke 14:28', 'Proverbs 27:23', 'Proverbs 11:1', 'Hebrews 13:5', 'Proverbs 13:11',
  'Philippians 2:14', 'Matthew 6:33', 'Luke 12:15', 'Matthew 22:21', 'Matthew 16:26', 'Acts 20:35', 'Proverbs 4:7',
  'Proverbs 21:20', 'Ecclesiastes 11:2', 'Romans 13:8', '1 Corinthians 10:31', 'Colossians 3:17', 'Proverbs 3:6', 'Deuteronomy 8:18', 'Proverbs 16:3',
  'Proverbs 3:9', 'Proverbs 22:1', 'Proverbs 16:8', 'Proverbs 15:16', 'Ecclesiastes 5:10', 'Proverbs 28:20', 'Proverbs 14:23',
  '1 Corinthians 4:2', '1 Peter 4:10', 'Psalm 90:17', 'Psalm 37:21', '1 Timothy 6:10'];
const versesOn = () => getSetting('verses', '1') === '1';
function verseHtml(ref, cls) {
  const t = KJV[ref]; if (!t) return '';
  return `<figure class="verse nomask${cls ? ' ' + cls : ''}"><blockquote>${esc(t)}</blockquote><figcaption>${CHRIST.has(ref) ? '<span class="xc" title="Words of Christ">☩</span> ' : ''}${esc(ref)}</figcaption></figure>`;
}
/* the same verse all day, a new one each day */
/* 1.57: every verse the app has, in a mixed order (not the same short cycle), and a new one when the day turns while the app is open */
let DAILY_ALL = null;
function dailyRef(d) { if (!DAILY_ALL) { const all = [...new Set(DAILY.concat(Object.keys(KJV)))].filter(r => KJV[r]); DAILY_ALL = all.map((r, i) => [((i + 1) * 2654435761) % 4294967296, r]).sort((a, b) => a[0] - b[0]).map(x => x[1]); }
  const n = Math.floor(dnum(d || today())); return DAILY_ALL[((n % DAILY_ALL.length) + DAILY_ALL.length) % DAILY_ALL.length]; }
let SHOWN_DAY = null;
function dayTurned() { const t = today(); if (SHOWN_DAY && SHOWN_DAY !== t && APP_READY && !document.querySelector('#sheet:not([hidden])')) { SHOWN_DAY = t; try { processRecurring(); } catch (e) {} if (state.tab === 'overview') { const st = view().scrollTop; render(); view().scrollTop = st; } } SHOWN_DAY = t; }
setInterval(dayTurned, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) dayTurned(); }); window.addEventListener('focus', dayTurned);
function dailyCard() {
  if (!versesOn()) return '';
  return `<div class="card tap vday nomask" data-act="stewardship"><div class="vlabel">Verse of the day</div>${verseHtml(dailyRef())}<div class="sub vmore">Stewards: reflect on God, work and money ›</div></div>`;
}
/* a quiet verse at the foot of some pages; two verses alternate by day where there are two */
function pageVerse() {
  if (!versesOn()) return '';
  const inDetail = state.propertyId && state.tab === 'property' || state.accountId && state.tab === 'accounts' || state.assetId && state.tab === 'assets' || state.loanId && state.tab === 'loans';
  let refs = null;
  if (state.tab === 'metals') refs = ['Matthew 6:19-21', 'Haggai 2:8'];
  else if (state.tab === 'property' && !inDetail) refs = ['Psalm 24:1', 'Psalm 90:17'];
  else if (state.tab === 'loans') refs = state.loanId && q('SELECT written_off FROM loans WHERE id=?', [state.loanId]).some(l => l.written_off) ? ['Luke 6:35'] : ['Luke 6:35', 'Psalm 37:21'];
  else if (state.tab === 'assets' && !inDetail) refs = ['Luke 12:15', '1 Timothy 6:6-8'];
  else if (state.tab === 'accounts' && !inDetail) refs = q("SELECT COUNT(*) n FROM accounts WHERE type='credit'")[0].n ? ['Proverbs 22:7', 'Romans 13:8'] : ['Proverbs 27:23', 'Proverbs 21:20'];
  else if (state.tab === 'accounts' && inDetail) { const a = q('SELECT type FROM accounts WHERE id=?', [state.accountId])[0]; if (a && a.type === 'credit') refs = ['Proverbs 22:7', 'Romans 13:8']; }
  else if (state.tab === 'money') refs = ['Deuteronomy 8:18', 'Proverbs 14:23'];
  else if (state.tab === 'invest') refs = INV_VERSES;
  else if (state.tab === 'play') refs = PLAY_VERSES;
  if (!refs) return '';
  return `<div class="pverse">${verseHtml(refs[Math.floor(dnum(today())) % refs.length])}</div>`;
}
/* a verse that answers what the screen shows */
function moodVerse(kind) {
  if (!versesOn()) return '';
  const m = { short: ['Luke 14:28', 'Proverbs 21:5'], agree: ['Proverbs 27:23', 'Proverbs 11:1'], start: ['Proverbs 16:3'] }[kind]; if (!m) return '';
  return `<div class="pverse">${verseHtml(m[Math.floor(dnum(today())) % m.length])}</div>`;
}
const SV = (...refs) => refs.map(r => verseHtml(r)).join('');
/* 1.37: Giving: what you gave to church and good causes, from the categories you choose (by default those named like church,
   giving, charity, donation, tithe or alms, and their subcategories). Money given is spending: it is not in net worth. */
const GIVE_RE = /church|giving|charit|donat|tithe|alms|offering|mission|poor/i;
/* 1.51: Giving, made simple. One "Giving" category (or your existing "Church & giving") with a subcategory for each type of giving.
   A gift is a transaction: money out of one of your accounts, filed under its type, so it shows everywhere a transaction does.
   Entered and listed in Cash flow › Giving; the Stewards page keeps the summary. Categories with giving-like names elsewhere count too. */
const GIVE_TYPES = [['Church', 'tithe, offering, candles, memorials'], ['Alms', 'the poor and those in need'], ['Charity', 'good causes'], ['Missions', 'sending the Gospel'], ['Other giving', '']];
function givingRoot(create) {
  const C = cats(); let r = C.rows.find(c => !c.parent_id && c.kind === 'out' && /^giving$/i.test(c.name)) || C.rows.find(c => !c.parent_id && c.kind === 'out' && /church\s*&\s*giving/i.test(c.name));
  if (!r && !create) return null;
  if (!r) { run("INSERT INTO categories(name,parent_id,kind,sort) VALUES('Giving',NULL,'out',60)"); clearCats(); r = cats().rows.find(c => !c.parent_id && c.name === 'Giving'); }
  if (create) { let added = false; for (const [n] of GIVE_TYPES) if (!cats().rows.some(c => c.parent_id === r.id && c.name.toLowerCase() === n.toLowerCase())) { run('INSERT INTO categories(name,parent_id,kind,sort) VALUES(?,?,?,?)', [n, r.id, 'out', 61]); added = true; }
    if (added) clearCats(); }
  return r;
}
function givingCats() {
  const C = cats(), r = givingRoot(false), set = new Set();
  if (r) { set.add(r.id); for (const c of C.rows) if (c.parent_id === r.id) set.add(c.id); }
  for (const c of C.rows) if (c.kind === 'out' && (GIVE_RE.test(c.name) || (c.parent_id && GIVE_RE.test((C.byId[c.parent_id] || {}).name || '')))) set.add(c.id);
  for (const c of C.rows) if (c.parent_id && set.has(c.parent_id)) set.add(c.id);
  return set;
}
function giveForm(preset) {
  const r = givingRoot(true), ord = n => { const i = GIVE_TYPES.findIndex(x => x[0].toLowerCase() === n.toLowerCase()); return i < 0 ? 99 : i; },
    types = cats().rows.filter(c => c.parent_id === r.id).sort((a, b) => ord(a.name) - ord(b.name) || abc(a.name, b.name)), H = home(), last = getSetting('give_last', '') || '';
  const accts = q('SELECT * FROM accounts ORDER BY type, abc(name)').filter(acctOpen), [la, lt] = last.split('|');
  const pre = preset || {}, typeId = pre.category_id || (types.find(t => String(t.id) === lt) || types[0] || {}).id;
  openSheet(`<h2>🎁 Give</h2><p class="sub" style="margin-top:-6px">Recorded as money out of the account you choose, under the type of giving.</p>
    <p class="hint" style="margin-bottom:4px">Type of giving</p><div class="segs fcsegs gtypes">${types.map(t => `<button type="button" class="seg${t.id === typeId ? ' on' : ''}" data-gt="${t.id}">${catIco(t.id)}${esc(t.name)}</button>`).join('')}</div>
    <div class="f2">${field('amount', `Amount`, pre.amount ? fmtNum(pre.amount) : '', 'inputmode="decimal" autocomplete="off"')}${field('date', 'Date', pre.date || today(), 'type="date"')}</div>
    <label class="f"><span>From account</span><select name="account_id">${accts.map(a => `<option value="${a.id}"${String(a.id) === String(pre.account_id || la || '') ? ' selected' : ''}>${esc(a.name)} (${a.currency || H})</option>`).join('')}</select></label>
    ${field('payee', 'To (optional): the church, cause or person', pre.payee || '', 'autocomplete="off" list="give-payees"')}<datalist id="give-payees">${q(`SELECT DISTINCT payee FROM transactions WHERE category_id IN (${[...givingCats()].join(',') || 0}) AND payee<>'' ORDER BY abc(payee)`).map(x => `<option value="${esc(x.payee)}">`).join('')}</datalist>
    ${field('note', 'Note (optional)', pre.note || '', 'autocomplete="off"')}
    <div class="btns"><button class="btn" data-f="save">Save the gift</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    let tid = typeId;
    box.onclick = e => { const g = e.target.closest('[data-gt]'); if (g) { tid = +g.dataset.gt; box.querySelectorAll('[data-gt]').forEach(x => x.classList.toggle('on', x === g)); return; }
      const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      const d = formData(box), amt = num(d.amount); if (!(amt > 0)) return bad('Enter the amount.'); if (!d.account_id) return bad('Which account did it come from?'); if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return bad('Enter the date.');
      run('INSERT INTO transactions(account_id,date,kind,amount,category_id,payee,note,created) VALUES(?,?,?,?,?,?,?,?)', [+d.account_id, d.date, 'out', +amt.toFixed(2), tid, (d.payee || '').trim() || null, (d.note || '').trim() || null, Date.now()]);
      if ((d.payee || '').trim()) learnRule(d.payee.trim(), tid, null);
      setSetting('give_last', d.account_id + '|' + tid); save(); closeSheet(); toast('Gift recorded · ' + money(amt, (accts.find(a => String(a.id) === d.account_id) || {}).currency || H)); render(); };
  });
}
/* the giving page in Cash flow */
function givingPageHtml() {
  const H = home(), y = +(state.gYear || today().slice(0, 4)), ids = [...givingCats()], C = cats(), r = givingRoot(false);
  const cur = givingData(y + '-01-01', y + '-12-31'), last = givingData((y - 1) + '-01-01', (y - 1) + '-12-31'), inc = spendBy(y + '-01-01', y + '-12-31').totalIn;
  const byType = {}; let list = [];
  if (ids.length) { list = q(`SELECT t.*, a.currency, a.name aname FROM transactions t JOIN accounts a ON a.id=t.account_id WHERE t.kind<>'transfer' AND t.date>=? AND t.date<=? AND t.category_id IN (${ids.map(() => '?').join(',')}) ORDER BY t.date DESC, t.id DESC`, [y + '-01-01', y + '-12-31', ...ids]);
    for (const t of list) { const c = C.byId[t.category_id] || {}, k = r && c.id === r.id ? 'Giving' : c.name || '—', v = (conv(t.amount, t.currency || H, H) || 0) * (t.kind === 'in' ? -1 : 1); byType[k] = (byType[k] || 0) + v; } }
  const tot = cur.total, types = Object.entries(byType).sort((a, b) => b[1] - a[1]);
  let h = `<h2 class="sect" data-ftot="${esc(money(tot, H))}">Giving <span class="sub">${y}</span></h2><div class="card">
    <div class="ysel"><button data-gy="${y - 1}" aria-label="Year before">‹</button><b>${y}</b>${y < +today().slice(0, 4) ? `<button data-gy="${y + 1}" aria-label="Year after">›</button>` : '<span></span>'}</div>
    <div class="ie3"><div class="stat"><div class="k">Given</div><div class="v">${money(tot, H)}</div></div><div class="stat"><div class="k">Of your income</div><div class="v">${inc > 0 ? (tot / inc * 100).toFixed(1) + '%' : '—'}</div></div><div class="stat"><div class="k">In ${y - 1}</div><div class="v">${money(last.total, H)}</div></div></div>
    ${types.length ? `<div class="catbars" style="margin-top:10px">${types.map(([k, v]) => `<div class="row"><span class="k">${esc(k)}</span><span class="v">${money(v, H)} <small class="sub">${tot ? Math.round(v / tot * 100) + '%' : ''}</small></span></div>`).join('')}</div>` : ''}
    <div class="btns"><button class="btn" data-act="give">🎁 Give</button></div></div>`;
  h += list.length ? `<h2 class="sect">Gifts in ${y} <span class="sub">${list.length}</span></h2><div class="card"><div class="txlist">${list.map(t => txRow(t, null, true)).join('')}</div></div>`
    : `<div class="card empty">No gifts recorded in ${y}. Press <b>🎁 Give</b> to record one: choose the account it came from and the type of giving.</div>`;
  return h + verseHtml('2 Corinthians 9:7');
}
function givingData(a, b) { const ids = [...givingCats()], H = home(); const o = { total: 0, by: {}, n: 0 }; if (!ids.length) return o;
  for (const t of q(`SELECT t.amount, t.kind, t.payee, t.category_id, a.currency, a.share_pct, a.owners FROM transactions t JOIN accounts a ON a.id=t.account_id WHERE t.kind<>'transfer' AND t.date>=? AND t.date<=? AND t.category_id IN (${ids.map(() => '?').join(',')})`, [a, b, ...ids])) {
    const v = (conv(t.amount, t.currency || H, H) || 0) * (t.kind === 'in' ? -1 : 1); o.total += v; o.n++; const k = (t.payee || '').trim() || cats().label(t.category_id); o.by[k] = (o.by[k] || 0) + v; }
  return o; }
function givingHtml() {
  const H = home(), y = today().slice(0, 4), ids = givingCats(), cur = givingData(y + '-01-01', today()), last = givingData((+y - 1) + '-01-01', (+y - 1) + '-12-31');
  const inc = spendBy(y + '-01-01', today()).totalIn, incL = spendBy((+y - 1) + '-01-01', (+y - 1) + '-12-31').totalIn;
  const names = [...ids].map(i => cats().label(i)).filter(Boolean);
  const top = Object.entries(cur.by).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return `<h2 class="sect">Your giving</h2><div class="card stw">
    ${names.length ? `<div class="ie3"><div class="stat"><div class="k">Given in ${y}</div><div class="v">${whole(cur.total, H)}</div></div><div class="stat"><div class="k">Of your income</div><div class="v">${inc > 0 ? (cur.total / inc * 100).toFixed(1) + '%' : '—'}</div></div><div class="stat"><div class="k">In ${+y - 1}</div><div class="v">${whole(last.total, H)}${incL > 0 && last.total ? `<div class="sub">${(last.total / incL * 100).toFixed(1)}% of income</div>` : ''}</div></div></div>
      ${top.length ? `<div class="rows" style="margin-top:8px">${top.map(([k, v]) => `<div class="row"><span class="k">${esc(k)}</span><span class="v">${whole(v, H)}</span></div>`).join('')}</div>` : `<p class="sub">Nothing recorded in these categories this year yet.</p>`}
      <p class="sub">Money given is spending, so it is not part of your net worth. Gifts are entered in Cash flow › Giving.</p>`
    : `<p class="sub" style="margin-top:0">Record what you give to church, the poor and good causes with <b>🎁 Give</b>, and this shows what you gave each year and what share of your income it was.</p>`}
    <div class="btns"><button class="btn" data-act="give">🎁 Give</button><button class="btn light" data-act="giving-page">All giving ›</button></div>
    ${verseHtml('Mark 12:43-44')}</div>`;
}
function renderStewardship() {
  setTitle('Stewards');
  const sec = (title, intro, body) => `<h2 class="sect">${title}</h2><div class="card stw">${intro ? `<p>${intro}</p>` : ''}${body}</div>`;
  let h = `<div class="card stw stwhead"><p class="lead">We are stewards, not owners.</p>
    <p>Everything we have is lent to us by God, to be used well and accounted for. This app is a tool for that work: knowing the state of what has been entrusted to us, keeping honest records, and planning wisely. Money itself is not the danger; <b>the love of money</b> is. Its right use and good management are a service to God, to our family and to our neighbour.</p>${SV('Psalm 24:1', '1 Corinthians 4:2')}</div>`;
  h += givingHtml();
  h += sec('Diligence and honesty', 'Work steadily, count the cost before you build, know where things stand, and keep honest weights: every record true, to the cent.',
    SV('Proverbs 10:4', 'Proverbs 21:5', 'Luke 14:28', 'Proverbs 27:23', 'Proverbs 11:1'));
  h += sec('Fair compensation', 'Pay what is owed, on time, and receive fair pay for honest work. Do not hold back the wages of another.',
    SV('Leviticus 19:13', '1 Timothy 5:18', 'Colossians 3:23-24'));
  h += sec('Stewardship', 'Be content, gather patiently by labour rather than by quick schemes, and give freely and cheerfully.',
    SV('1 Timothy 6:10', 'Hebrews 13:5', 'Proverbs 13:11', '2 Corinthians 9:6-8'));
  h += sec('Doing it all as if for God, without grumbling', 'Whatever the task, the dull or the hard, do it with your whole heart, as service to the Lord, and without complaining.',
    SV('Colossians 3:23-24', 'Philippians 2:14', 'Psalm 90:17'));
  h += sec('The love of money, not money', '<b>Very important.</b> Scripture does not condemn money, or using and managing it well. It warns against <i>loving</i> it: trusting in it, serving it, letting it rule the heart. The faithful servant in the parable is praised for making good use of what he was given; the one who buried it out of fear is not.',
    SV('1 Timothy 6:10', 'Luke 16:10-11', 'Matthew 25:21', 'Ecclesiastes 5:10', 'Proverbs 16:8'));
  h += sec('The words of Christ', 'What our Lord taught about treasure, masters and the heart.',
    SV('Matthew 6:19-21', 'Matthew 6:24', 'Matthew 6:33', 'Luke 12:15', 'Luke 12:20-21', 'Mark 12:43-44', 'Matthew 22:21', 'Matthew 16:26', 'Acts 20:35'));
  const father = (txt, who, src) => `<figure class="verse father nomask"><blockquote>${esc(txt)}</blockquote><figcaption>${esc(who)}<span class="fsrc">, ${esc(src)}</span></figcaption></figure>`;
  h += sec('From the Church Fathers', 'The holy Fathers taught the same: wealth is a tool to be used rightly, and what we have beyond our needs is entrusted to us for others.',
    father('If you use it skilfully, it is skilful; if you are deficient in skill, it is affected by your want of skill, being itself destitute of blame. Such an instrument is wealth. Are you able to make a right use of it? It is subservient to righteousness. Does one make a wrong use of it? It is, on the other hand, a minister of wrong. For its nature is to be subservient, not to rule.', 'St. Clement of Alexandria', 'Who Is the Rich Man That Shall Be Saved? 14') +
    father('Tell me, what is yours? Where did you get it, that you brought it into this life?', 'St. Basil the Great', 'Homily “I will pull down my barns”') +
    father('The bread you hold back belongs to the hungry; the cloak you keep in your chests belongs to the naked; the shoes rotting in your house belong to the barefoot; the silver you have buried belongs to the one in need.', 'St. Basil the Great', 'Homily “I will pull down my barns”') +
    father('This also is robbery: not to impart our good things to others.', 'St. John Chrysostom', 'On the Rich Man and Lazarus, Discourse 2') +
    father('Not to share our own riches with the poor is a robbery of the poor.', 'St. John Chrysostom', 'On the Rich Man and Lazarus, Discourse 2'));
  const stage = (n, t, txt, refs) => `<div class="stage"><div class="stn">${n}</div><div class="stb"><h3>${t}</h3><p>${txt}</p>${SV(...refs)}</div></div>`;
  h += sec('Stages in life', 'Some sound advice, for each season.',
    stage(1, 'Learn and grow', 'Invest first in yourself: learn a trade or a skill well, seek good counsel, and gain wisdom before wealth.', ['Proverbs 1:5', 'Proverbs 4:7']) +
    stage(2, 'Accumulate and save', 'Like the ant in summer: put something aside from every income, build a reserve for hard times, and spend less than you earn.', ['Proverbs 6:6-8', 'Proverbs 21:20']) +
    stage(3, 'Tighten the belt', 'In lean years, cut back without despair, as Joseph stored grain in the good years for the years of famine. Learn contentment in plenty and in want.', ['Genesis 41:35-36', 'Philippians 4:11-12']) +
    stage(4, 'Invest and grow', 'Put what you are given to work, like the faithful servants with their talents, and spread it out rather than risking everything on one thing.', ['Matthew 25:21', 'Ecclesiastes 11:2']) +
    `<div class="stage"><div class="stn">·</div><div class="stb"><h3>About debt</h3><p>Borrow little and repay what you owe; debt makes us servants.</p>${SV('Proverbs 22:7', 'Romans 13:8')}</div></div>`);
  h += sec('In remembrance of God in everything', 'All of it fairly, and in constant remembrance of God in everything you do.',
    SV('1 Corinthians 10:31', 'Colossians 3:17', 'Proverbs 3:6'));
  h += `<p class="sub stwfoot">Scripture quotations from the King James Version (public domain). <span class="xc">☩</span> marks the words of Christ. Church Fathers: St. Clement from the Ante-Nicene Fathers translation, St. John Chrysostom from the 1869 translation of his discourses (both public domain); St. Basil translated from the Greek for this app.</p>`;
  view().innerHTML = h;
}


/* ---------------- 1.38: Investments (stocks, ETFs and funds) ----------------
   Simple to enter: find it by symbol or name, how many, what you paid in all, which account. The rest is worked out.
   Book cost is the Canadian average cost (adjusted cost base): a sale takes out its share of the average cost.
   Prices: Yahoo Finance and, for US, German, Hong Kong and Japanese listings, Stooq; with two prices the middle is used,
   unless they are more than 5% apart (then Yahoo's, which matches the exact listing). You can always set a price yourself. */
const INV_ACCTS = [['tfsa', 'TFSA'], ['rrsp', 'RRSP'], ['fhsa', 'FHSA'], ['resp', 'RESP'], ['rrif', 'RRIF / LIF'], ['nonreg', 'Non-registered'], ['401k', '401(k)'], ['ira', 'IRA'], ['roth', 'Roth IRA'], ['other', 'Other']];
const invAcctName = k => (INV_ACCTS.find(a => a[0] === k) || [0, 'Other'])[1];
const INV_VERSES = ['Matthew 25:21', 'Ecclesiastes 11:2', 'Proverbs 21:5', 'Proverbs 13:11', 'Proverbs 28:20', 'Luke 14:28'];
const YQ = (path, host) => `https://query${host || 1}.finance.yahoo.com${path}`;
function stooqSym(sym) {
  const m = /^([A-Z0-9][A-Z0-9\-]*)(?:\.([A-Z]{1,3}))?$/.exec(String(sym || '').toUpperCase()); if (!m) return null;
  const suf = m[2] ? { DE: 'de', HK: 'hk', T: 'jp' }[m[2]] : 'us'; if (!suf) return null;
  return { s: m[1].toLowerCase() + '.' + suf, cur: { us: 'USD', de: 'EUR', hk: 'HKD', jp: 'JPY' }[suf] };
}
async function fetchStock(sym) {
  const out = {};
  try { const path = `/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`, b = await getText(YQ(path), YQ(path, 2), 'Mozilla/5.0');
    if (b) { const m = JSON.parse(b).chart.result[0].meta; let pr = +m.regularMarketPrice, pv = +(m.chartPreviousClose || m.previousClose || 0), cur = m.currency;
      const sub = { GBp: 'GBP', ZAc: 'ZAR', ILA: 'ILS' }[cur]; if (sub) { pr /= 100; pv /= 100; cur = sub; }
      if (pr > 0) out.yahoo = { price: pr, prev: pv > 0 ? pv : null, cur, name: m.longName || m.shortName || '', exch: m.fullExchangeName || m.exchangeName || '' }; } } catch (e) { /* not now */ }
  const st = stooqSym(sym);
  if (st && (!out.yahoo || out.yahoo.cur === st.cur)) try { const b = await getText(`https://stooq.com/q/l/?s=${st.s}&f=sd2t2c&h&e=csv`);
    if (b) { const ln = b.trim().split(/\r?\n/)[1] || '', c = +ln.split(',')[3]; if (c > 0) out.stooq = { price: c, cur: st.cur }; } } catch (e) { /* not now */ }
  return out;
}
function pickStock(r) {
  { const off = srcOff(), pick = getSetting('stock_source', 'auto'); r = Object.assign({}, r);   /* 1.51: the sources you ticked, or the one you chose */
    if (pick === 'yahoo' && r.yahoo) return { price: r.yahoo.price, src: 'Yahoo Finance' }; if (pick === 'stooq' && r.stooq) return { price: r.stooq.price, src: 'Stooq' };
    if (off.has('stock:yahoo') && r.stooq) delete r.yahoo; if (off.has('stock:stooq') && r.yahoo) delete r.stooq; }
  if (r.yahoo && r.stooq) { const a = r.yahoo.price, b = r.stooq.price; return Math.abs(a - b) / a > 0.05 ? { price: a, src: 'Yahoo Finance' } : { price: (a + b) / 2, src: 'middle of 2 sources' }; }
  if (r.yahoo) return { price: r.yahoo.price, src: 'Yahoo Finance' }; if (r.stooq) return { price: r.stooq.price, src: 'Stooq' }; return null;
}
async function refreshStock(sym, now) {
  const r = await fetchStock(sym), pk = pickStock(r); if (!pk) return false; now = now || new Date().toISOString();
  const cur = (r.yahoo && r.yahoo.cur) || (r.stooq && r.stooq.cur) || null, prev = r.yahoo && r.yahoo.prev;
  for (const [src, x] of Object.entries(r)) run('INSERT OR REPLACE INTO source_quotes(source,kind,code,value,updated) VALUES(?,?,?,?,?)', [src, 'stock', sym, x.price, now]);
  run('INSERT INTO prices(symbol,price,currency,updated,source,prev) VALUES(?,?,?,?,?,?) ON CONFLICT(symbol) DO UPDATE SET price=excluded.price, currency=excluded.currency, updated=excluded.updated, source=excluded.source, prev=excluded.prev',
    ['S:' + sym, pk.price, cur, now, pk.src, prev || null]);
  run('INSERT OR REPLACE INTO price_history(symbol,date,price,source) VALUES(?,?,?,?)', ['S:' + sym, now.slice(0, 10), pk.price, 'app (daily)']);
  if (cur) run('UPDATE investments SET currency=? WHERE symbol=? AND (currency IS NULL OR currency=\'\')', [cur, sym]);
  if (r.yahoo && r.yahoo.exch) run('UPDATE investments SET exchange=? WHERE symbol=? AND (exchange IS NULL OR exchange=\'\')', [r.yahoo.exch, sym]);
  await fetchLogo(sym);
  return true;
}
/* past prices, for net worth over time: once per symbol, five years of weekly closes */
async function stockHistory(sym) {
  let n = 0; for (const [rg, iv] of [['5y', '1wk'], ['1y', '1d']]) n += await stockHistory1(sym, rg, iv); return n;   /* 1.44: five years weekly, the last year daily */
}
async function stockHistory1(sym, rg, iv) {
  try { const path = `/v8/finance/chart/${encodeURIComponent(sym)}?range=${rg}&interval=${iv}`, b = await getText(YQ(path), YQ(path, 2), 'Mozilla/5.0'); if (!b) return 0;
    const res = JSON.parse(b).chart.result[0], ts = res.timestamp || [], cl = ((res.indicators || {}).quote || [{}])[0].close || [], k = { GBp: 0.01, ZAc: 0.01, ILA: 0.01 }[res.meta.currency] || 1;
    const rows = []; ts.forEach((t, i) => { if (cl[i] > 0) rows.push(['S:' + sym, new Date(t * 1000).toISOString().slice(0, 10), cl[i] * k, iv === '1d' ? 'Yahoo Finance (daily)' : 'Yahoo Finance (weekly)']); });
    if (rows.length) bulk('INSERT OR IGNORE INTO price_history(symbol,date,price,source) VALUES(?,?,?,?)', rows); return rows.length; } catch (e) { return 0; }
}
/* 1.50: the whole history, monthly closes (for 10 years, 20 years and Max), fetched once when first asked for */
const LONG_TRIED = new Set();
async function longHistory(sym) {
  if (LONG_TRIED.has(sym) || sym.startsWith('XA') && isMetal(sym)) return 0; LONG_TRIED.add(sym);
  if (q('SELECT COUNT(*) n FROM price_history WHERE symbol=? AND date<?', ['S:' + sym, dstr(dnum(today()) - 2200)])[0].n >= 3) return 0;
  const n = await stockHistory1(sym, 'max', '1mo'); if (n) save('auto'); return n;
}
const LONG_RANGES = ['10Y', '20Y', 'Max'];
async function updateStocks(now) {
  const syms = q("SELECT DISTINCT symbol FROM investments WHERE symbol IS NOT NULL AND symbol<>''").map(r => r.symbol); let n = 0;
  for (const w of watchList()) if (!syms.includes(w.s)) syms.push(w.s);   /* 1.49: the watchlist on the Prices page */
  if (playOn()) for (const x of [playCfg().bench, ...q('SELECT DISTINCT symbol FROM play_trades').map(r => r.symbol)]) if (!syms.includes(x) && !isMetal(x)) syms.push(x);   /* 1.45: practice */
  for (const s2 of syms) { if (await refreshStock(s2, now)) n++;
    if (q('SELECT COUNT(*) n FROM price_history WHERE symbol=? AND date>=?', ['S:' + s2, dstr(dnum(today()) - 40)])[0].n < 10) await stockHistory(s2); }   /* 1.44: daily closes too */
  if (n) { clearHist(); save('auto'); } return n;
}
async function stockSearch(text) {
  const path = `/v1/finance/search?q=${encodeURIComponent(text)}&quotesCount=10&newsCount=0&listsCount=0`;
  const b = await getText(YQ(path), YQ(path, 2), 'Mozilla/5.0'); if (!b) return null;
  try { return (JSON.parse(b).quotes || []).filter(x => ['EQUITY', 'ETF', 'MUTUALFUND', 'INDEX'].includes(x.quoteType))
    .map(x => ({ symbol: x.symbol, name: x.longname || x.shortname || x.symbol, exch: x.exchDisp || x.exchange || '', type: { EQUITY: 'Stock', ETF: 'ETF', MUTUALFUND: 'Fund', INDEX: 'Index' }[x.quoteType] })); } catch (e) { return []; }
}
/* what you hold of one investment, on a day (or today): average cost, sales, dividends */
function invPos(inv, upTo) {
  const o = { qty: 0, cost: 0, realized: 0, div: 0, divYear: 0, realYear: 0, bought: 0 }, y = today().slice(0, 4);
  for (const t of q('SELECT * FROM inv_trades WHERE inv_id=? ORDER BY date, id', [inv.id])) { if (upTo && t.date > upTo) break;
    if (t.kind === 'buy') { o.qty += t.qty; o.cost += t.qty * t.price + (t.fees || 0); o.bought += t.qty * t.price + (t.fees || 0); }
    else if (t.kind === 'sell') { const avg = o.qty > 0 ? o.cost / o.qty : 0, qn = Math.min(t.qty, o.qty), g = qn * t.price - (t.fees || 0) - avg * qn;
      o.cost -= avg * qn; o.qty -= qn; o.realized += g; if (t.date.slice(0, 4) === y) o.realYear += g; if (o.qty < 1e-9) { o.qty = 0; o.cost = 0; } }
    else if (t.kind === 'div') { o.div += t.amount; if (t.date.slice(0, 4) === y) o.divYear += t.amount; } }
  return o;
}
function invPrice(inv) {
  const p = inv.symbol ? q('SELECT * FROM prices WHERE symbol=?', ['S:' + inv.symbol])[0] : null;
  const feed = p && p.price > 0 ? { price: p.price, prev: p.prev, date: (p.updated || '').slice(0, 10), src: p.source, cur: p.currency } : null;
  const own = inv.price > 0 ? { price: inv.price, prev: null, date: inv.price_date || '', src: 'your price', cur: inv.currency } : null;
  if (own && (!feed || own.date > feed.date)) return own; return feed;
}
/* 1.40: GICs and bonds. A GIC grows by its rate from the start date to maturity: compounded yearly, simple interest, or
   paid out (then its value stays the amount, and the interest is income each month). A bond: value moves in a straight line
   from what you paid to its face value at maturity, unless you set a market price (% of face); coupons are income twice a year. */
function yearsBetween(a, b) {   /* whole years by anniversary, then the days left over a year of 365 (366 with Feb 29) days */
  if (b <= a) return 0; let n = 0; while (addMonths(a, 12 * (n + 1)) <= b) n++;
  const s0 = addMonths(a, 12 * n), s1 = addMonths(a, 12 * (n + 1)); return n + (dnum(b) - dnum(s0)) / (dnum(s1) - dnum(s0));
}
function fixedValue(inv, d) {
  d = d || today(); const P = inv.principal || 0, r = (inv.rate || 0) / 100;
  if (!inv.start_date || d < inv.start_date) return 0; if (inv.closed && inv.price_date && d >= inv.price_date) return 0;
  const end = inv.maturity && d > inv.maturity ? inv.maturity : d, yrs = yearsBetween(inv.start_date, end);
  if (inv.kind === 'gic') return inv.comp === 'paid' ? P : inv.comp === 'simple' ? P * (1 + r * yrs) : P * Math.pow(1 + r, yrs);
  /* bond: P = face value, purchase cost in inv.price_paid → stored as 'price' when a market price is set (% of face) */
  const cost = invPos(inv).cost || P;
  if (inv.price > 0 && inv.price_date && inv.price_date <= d) return P * inv.price / 100;
  if (!inv.maturity || dnum(inv.maturity) <= dnum(inv.start_date)) return cost;
  const f = Math.min(1, (dnum(end) - dnum(inv.start_date)) / (dnum(inv.maturity) - dnum(inv.start_date))); return cost + (P - cost) * f;
}
function fixedIncome(inv, a, b) {   /* interest paid out (GIC) or bond coupons between two days, by month: { 'YYYY-MM': amount } */
  const out = {}, P = inv.principal || 0, r = (inv.rate || 0) / 100; if (!inv.start_date || !r) return out;
  const last = inv.maturity && inv.maturity < b ? inv.maturity : b;
  if (inv.kind === 'gic' && inv.comp === 'paid') { let d = inv.start_date; for (let i = 1; i < 1200; i++) { const [y, m] = inv.start_date.split('-').map(Number), mm = m - 1 + i, d2 = `${y + Math.floor(mm / 12)}-${String(mm % 12 + 1).padStart(2, '0')}-${inv.start_date.slice(8, 10)}`; if (d2 > last) break; if (d2 >= a) out[d2.slice(0, 7)] = (out[d2.slice(0, 7)] || 0) + P * r / 12; d = d2; } }
  if (inv.kind === 'bond' && inv.maturity) { for (let i = 0; i < 400; i++) { const [y, m, dd] = inv.maturity.split('-').map(Number), mm = m - 1 - 6 * i, d2 = `${y + Math.floor(mm / 12)}-${String(((mm % 12) + 12) % 12 + 1).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
      if (d2 <= inv.start_date) break; if (d2 <= last && d2 >= a) out[d2.slice(0, 7)] = (out[d2.slice(0, 7)] || 0) + P * r / 2; } }
  return out;
}
function invStats(inv) {
  if (inv.kind === 'gic' || inv.kind === 'bond') { const H = home(), c = inv.currency || H, value = inv.closed ? 0 : fixedValue(inv), cost = inv.kind === 'gic' ? inv.principal || 0 : (invPos(inv).cost || inv.principal || 0);
    const inc = Object.values(fixedIncome(inv, inv.start_date || '0000', today())).reduce((x, y) => x + y, 0), y0 = today().slice(0, 4) + '-01-01';
    const incY = Object.values(fixedIncome(inv, y0, today())).reduce((x, y) => x + y, 0), qty = inv.closed ? 0 : 1, gain = qty ? value - cost : null;
    return { qty, cost: qty ? cost : 0, realized: 0, div: inc, divYear: incY, realYear: 0, pr: { price: value, date: today(), src: inv.kind === 'gic' ? 'worked out from the rate' : inv.price > 0 ? 'your price' : 'from what you paid toward face value' }, c, value: qty ? value : null,
      gain, gainPct: gain != null && cost > 0 ? gain / cost : null, day: null, valueH: qty ? conv(value, c, H) : null, costH: conv(qty ? cost : 0, c, H), totalRet: gain != null ? gain + inc : null, stale: false, fixed: true }; }
  const H = home(), pos = invPos(inv), pr = invPrice(inv), c = inv.currency || (pr && pr.cur) || H;
  const value = pr ? pos.qty * pr.price : null, gain = value != null ? value - pos.cost : null;
  return Object.assign(pos, { pr, c, value, gain, gainPct: gain != null && pos.cost > 0 ? gain / pos.cost : null,
    day: pr && pr.prev ? (pr.price - pr.prev) * pos.qty : null, valueH: value != null ? conv(value, c, H) : null, costH: conv(pos.cost, c, H),
    totalRet: gain != null ? gain + pos.realized + pos.div : null, stale: pr && pr.date && dnum(today()) - dnum(pr.date) > 4 });
}
function invTotals() {
  const H = home(); const o = { value: 0, cost: 0, day: 0, div: 0, real: 0, n: 0, missing: false, byAcct: {} };
  for (const inv of q('SELECT * FROM investments')) { const s2 = invStats(inv); if (s2.qty <= 0 && !s2.div && !s2.realized) continue;
    if (s2.qty > 0) { if (s2.valueH == null) { o.missing = true; continue; } o.n++; o.value += s2.valueH; o.cost += s2.costH || 0; o.day += conv(s2.day || 0, s2.c, H) || 0;
      const b = o.byAcct[inv.account] = o.byAcct[inv.account] || { v: 0, c: 0, n: 0 }; b.v += s2.valueH; b.c += s2.costH || 0; b.n++; }
    o.div += conv(s2.divYear, s2.c, H) || 0; o.real += conv(s2.realYear, s2.c, H) || 0; }
  return o;
}
function renderInvestments() {
  setTitle('Assets');
  const H = home(), invs = q('SELECT * FROM investments ORDER BY abc(name)'), T = invTotals();
  let h = missingWarn() + playDoor(true);
  const held = invs.map(i => [i, invStats(i)]).filter(([, s2]) => s2.qty > 0), past = invs.map(i => [i, invStats(i)]).filter(([, s2]) => s2.qty <= 0);
  if (held.length) { const ch = T.cost ? T.value / T.cost - 1 : null;
    h += secSummary({ label: `Investments (${H})`, big: whole(T.value, H),
      sub: [`${T.n} holding${T.n === 1 ? '' : 's'}${T.day ? ` · today <span class="${signCls(T.day)}">${sgnW(T.day, H)}</span>` : ''}`],
      stats: [['Book cost', whole(T.cost, H)], ['Up or down', sgnW(T.value - T.cost, H), signCls(T.value - T.cost)], ['Change', pct(ch), signCls(ch)]],
      rowsTitle: 'By account', rows: Object.entries(T.byAcct).sort((a, b) => b[1].v - a[1].v).map(([k, b]) => [invAcctName(k), whole(b.v, H), '', `${b.n} · <span class="${signCls(b.v - b.c)}">${b.c ? pct(b.v / b.c - 1) : ''}</span>`]),
      foot: [T.div ? `Dividends, interest and coupons this year: ${whole(T.div, H)}` : '', T.real ? `Gains or losses from sales this year: ${sgnW(T.real, H)}` : '', T.missing ? '<span class="warn-t">An investment has no price yet: press ↻ when online, or set its price.</span>' : ''] }); }
  const groups = {}; for (const x of held) (groups[x[0].account] = groups[x[0].account] || []).push(x);
  for (const [k] of INV_ACCTS) { const g = groups[k]; if (!g) continue; const tv = g.reduce((a, [, s2]) => a + (s2.valueH || 0), 0);
    h += `<h2 class="sect" data-ftot="${esc(whole(tv, H))}">${invAcctName(k)}</h2><div class="card"><div class="txns" style="margin-top:0">${g.sort((a, b) => (b[1].valueH || 0) - (a[1].valueH || 0)).map(([i, s2]) => invRow(i, s2)).join('')}</div></div>`; }
  if (!held.length) h += `<div class="card empty"><b>No investments yet</b><p class="sub">Stocks, ETFs and funds: find one by its symbol or name, say how many and what you paid. Prices come in by themselves.</p>${versesOn() ? verseHtml('Matthew 25:21') : ''}</div>`;
  h += `<button class="btn wide" data-act="add-inv">+ Add an investment</button>`;
  if (past.length) h += `<h2 class="sect" data-fdef="1">Sold or cashed <span class="sub">${past.length}</span></h2><div class="card"><div class="txns" style="margin-top:0">${past.map(([i, s2]) => invRow(i, s2)).join('')}</div></div>`;
  view().innerHTML = h;
}
/* 1.56: a row in the same currency as the total above it (the home currency), with its own currency under it, so the rows add up */
function homeVal(v, c) { const H = home(); if (!c || c === H) return money(v, H); const hv = conv(v, c, H); return hv == null ? money(v, c) : `${money(hv, H)}</div><div class="sub">${money(v, c)}`; }
function invRow(i, s2) {
  if (s2.fixed) return `<div class="txn${i.color ? ' icol' : ''}" data-inv="${i.id}"${i.color ? ` style="--ic:${i.color}"` : ''}><div class="txn-top">${invBadge(i)}<span class="txn-date">${i.kind === 'gic' ? 'GIC' : 'Bond'} · ${+(i.rate || 0)}%${i.maturity ? ' · matures ' + fmtDate(i.maturity) : ''}</span><span class="txn-desc">${esc(i.name)}</span></div>
    <div class="txn-body"><div class="sub">${i.closed ? 'cashed' : i.broker ? esc(i.broker) : ''}</div><div class="r">${s2.qty ? `<div class="strongv">${s2.c !== home() && conv(s2.value, s2.c, home()) != null ? money(conv(s2.value, s2.c, home()), home()) : money(s2.value, s2.c)}</div>${s2.c !== home() ? `<div class="sub">${money(s2.value, s2.c)}</div>` : ''}<div class="sub ${signCls(s2.gain)}">${s2.gain ? (s2.gain >= 0 ? '+' : '−') + money(Math.abs(s2.gain), s2.c, { dec: 0 }) : ''}</div>` : ''}</div></div></div>`;
  return `<div class="txn${i.color ? ' icol' : ''}" data-inv="${i.id}"${i.color ? ` style="--ic:${i.color}"` : ''}><div class="txn-top">${invBadge(i)}<span class="txn-date">${esc(i.symbol || '')}${i.exchange ? ' · ' + esc(i.exchange) : ''}</span><span class="txn-desc">${esc(i.name)}</span></div>
    <div class="txn-body"><div class="sub">${s2.qty > 0 ? `${fmtNum(s2.qty)} × ${s2.pr ? money(s2.pr.price, s2.c) : '—'}${s2.stale ? ' <span class="warn-t">(' + fmtDate(s2.pr.date) + ')</span>' : ''}` : 'sold' + (s2.realized ? ` · ${s2.realized >= 0 ? 'gain' : 'loss'} ${money(Math.abs(s2.realized), s2.c, { dec: 0 })}` : '')}</div>
      <div class="r">${s2.qty > 0 ? `<div class="strongv">${s2.value == null ? '—' : s2.c !== home() && conv(s2.value, s2.c, home()) != null ? money(conv(s2.value, s2.c, home()), home()) : money(s2.value, s2.c)}</div>${s2.value != null && s2.c !== home() ? `<div class="sub">${money(s2.value, s2.c)}</div>` : ''}<div class="sub ${signCls(s2.gainPct)}">${s2.gainPct != null ? pct(s2.gainPct) : ''}</div>` : ''}</div></div></div>`;
}
function renderInvestment(id) {
  const i = q('SELECT * FROM investments WHERE id=?', [id])[0]; if (!i) { state.invId = null; return renderInvestments(); }
  if (i.kind === 'gic' || i.kind === 'bond') return renderFixed(i);
  setTitle(i.symbol || i.name, true);
  const s2 = invStats(i), c = s2.c, H = home(), tr = q('SELECT * FROM inv_trades WHERE inv_id=? ORDER BY date DESC, id DESC', [id]);
  let h = `<div class="card"><div class="phead">${invBadge(i, true)}<div><h3>${esc(i.name)}</h3><div class="sub">${esc([i.symbol, i.exchange, invAcctName(i.account), i.broker].filter(Boolean).join(' · '))}</div></div></div>
    <div class="ie3" style="margin-top:10px"><div class="stat"><div class="k">Price</div><div class="v">${s2.pr ? money(s2.pr.price, c) : '—'}</div>${s2.pr ? `<div class="sub${s2.stale ? ' warn-t' : ''}">${s2.pr.prev ? `<span class="${signCls(s2.pr.price - s2.pr.prev)}">${pct(s2.pr.price / s2.pr.prev - 1)}</span> · ` : ''}${fmtDate(s2.pr.date)} · ${esc(s2.pr.src || '')}</div>` : ''}</div>
      <div class="stat"><div class="k">You hold</div><div class="v">${fmtNum(s2.qty)}</div></div><div class="stat"><div class="k">Value</div><div class="v">${s2.value != null ? money(s2.value, c) : '—'}</div>${c !== H && s2.valueH != null ? `<div class="sub">${whole(s2.valueH, H)}</div>` : ''}</div></div>
    <div class="rows" style="margin-top:8px">
      <div class="row"><span class="k">Book cost (average cost)</span><span class="v">${money(s2.cost, c)}${s2.qty > 0 ? ` <span class="sub">· ${money(s2.cost / s2.qty, c)} each</span>` : ''}</span></div>
      ${s2.gain != null && s2.qty > 0 ? `<div class="row"><span class="k">Up or down</span><span class="v ${signCls(s2.gain)}">${s2.gain >= 0 ? '+' : '−'}${money(Math.abs(s2.gain), c)} (${pct(s2.gainPct)})</span></div>` : ''}
      ${s2.div ? `<div class="row"><span class="k">Dividends received</span><span class="v up">${money(s2.div, c)}</span></div>` : ''}
      ${s2.realized ? `<div class="row"><span class="k">Gains or losses from sales</span><span class="v ${signCls(s2.realized)}">${s2.realized >= 0 ? '+' : '−'}${money(Math.abs(s2.realized), c)}</span></div>` : ''}
      ${s2.totalRet != null && (s2.div || s2.realized) ? `<div class="row strong"><span class="k">Total return</span><span class="v ${signCls(s2.totalRet)}">${s2.totalRet >= 0 ? '+' : '−'}${money(Math.abs(s2.totalRet), c)}</span></div>` : ''}
    </div>
    <div class="btns"><button class="btn" data-act="inv-buy">+ Buy more</button>${s2.qty > 0 ? '<button class="btn light" data-act="inv-sell">Sell</button>' : ''}<button class="btn light" data-act="inv-div">+ Dividend</button></div>
    <div class="btns"><button class="btn light" data-act="inv-price">Set the price yourself</button><button class="btn light" data-act="inv-edit">Edit</button></div></div>`;
  h += invChart(i, s2);
  h += `<h2 class="sect">History</h2><div class="card">${tr.length ? `<div class="txns" style="margin-top:0">${tr.map(t => `<div class="txn${t.kind === 'sell' ? ' cost' : t.kind === 'div' ? ' inc' : ''}" data-itr="${t.id}"><div class="txn-top"><span class="txn-date">${fmtDate(t.date)}</span><span class="txn-desc">${{ buy: 'Bought', sell: 'Sold', div: 'Dividend' }[t.kind]}${t.kind !== 'div' ? ' ' + fmtNum(t.qty) : ''}</span></div>
    <div class="txn-body"><div class="sub">${t.kind !== 'div' ? '@ ' + money(t.price, c) + (t.fees ? ' + fees ' + money(t.fees, c) : '') : esc(t.note || '')}</div><div class="r"><div class="strongv">${money(t.kind === 'div' ? t.amount : t.qty * t.price + (t.kind === 'buy' ? 1 : -1) * (t.fees || 0), c)}</div></div></div></div>`).join('')}</div>` : '<p class="sub">Nothing yet.</p>'}</div>`;
  view().innerHTML = h; bindChart();
}
/* add an investment: find it, then how many, what you paid, which account */
function invForm(id) {
  const i = id ? q('SELECT * FROM investments WHERE id=?', [id])[0] : null, last = getSetting('inv_last_acct', 'tfsa');
  let pick = i ? { symbol: i.symbol, name: i.name, exch: i.exchange } : null;
  const acctSel = v => `<label class="f"><span>Account</span><select name="account">${INV_ACCTS.map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
  openSheet(`<h2>${i ? 'Edit investment' : 'Add an investment'}</h2>
    ${i ? '' : `<label class="f"><span>Find it: symbol or name</span><div class="srow"><input name="find" autocomplete="off" placeholder="e.g. XEQT, VFV, Apple, Shopify"><button class="btn light" data-f="find" type="button">Search</button></div></label>
    <div class="ires"></div><p class="hint">Can't find it, or no connection? <button type="button" class="linkbtn" data-f="manual">Type it in yourself</button></p>`}
    <div class="ipicked"${i ? '' : ' hidden'}>
      ${field('name', 'Name', i ? i.name : '', 'autocomplete="off"')}
      <div class="f2">${field('symbol', 'Symbol (for prices)', i ? i.symbol : '', 'autocomplete="off" placeholder="e.g. XEQT.TO"')}${field('currency', 'Currency', i ? i.currency : '', 'autocomplete="off" placeholder="e.g. CAD"')}</div>
      ${acctSel(i ? i.account : last)}
      ${i ? '' : `<div class="f2">${field('qty', 'How many (shares or units)', '', 'inputmode="decimal"')}${field('total', 'What you paid in all, with fees', '', 'inputmode="decimal"')}</div>
      ${field('date', 'Date bought', today(), 'type="date"')}`}
      ${i ? colorField('investments', id, i.color) : ''}
      <details${i && (i.broker || i.notes) ? ' open' : ''}><summary>More (optional)</summary>${field('broker', 'Where it is held (bank or broker)', i ? i.broker : '', 'autocomplete="off"')}<label class="f"><span>Notes</span><textarea name="notes">${esc(i ? i.notes : '')}</textarea></label></details>
      <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
      ${i ? '<div class="btns"><button class="btn danger" data-f="delete">Delete</button></div>' : ''}</div>
    ${i ? '' : '<div class="btns iclose"><button class="btn light" data-f="cancel">Cancel</button></div>'}`, box => {
    const showPicked = p => { pick = p; box.querySelector('.ipicked').hidden = false; const ic = box.querySelector('.iclose'); if (ic) ic.hidden = true;
      if (p) { box.querySelector('[name=name]').value = p.name || ''; box.querySelector('[name=symbol]').value = p.symbol || ''; }
      const qn = box.querySelector('[name=qty]') || box.querySelector('[name=name]'); qn.focus();
      if (p && p.symbol) refreshStock(p.symbol).then(ok => { const pr = ok && q('SELECT currency FROM prices WHERE symbol=?', ['S:' + p.symbol])[0]; if (pr && pr.currency) { const ce = box.querySelector('[name=currency]'); if (ce && !ce.value) ce.value = pr.currency; } }); };
    const find = async () => { const v = (box.querySelector('[name=find]').value || '').trim(); if (!v) return; const res = box.querySelector('.ires'); res.innerHTML = '<p class="sub">Searching…</p>';
      const r = await stockSearch(v); if (r == null) { res.innerHTML = '<p class="sub warn-t">No connection. Type it in yourself, or try again later.</p>'; return; }
      res.innerHTML = r.length ? `<div class="ilist">${r.map((x, k) => `<button type="button" class="ipick" data-k="${k}"><b>${esc(x.symbol)}</b> <span>${esc(x.name)}</span><small>${esc(x.type)} · ${esc(x.exch)}</small></button>`).join('')}</div>` : '<p class="sub">Nothing found. Try the symbol, or type it in yourself.</p>';
      res.querySelectorAll('.ipick').forEach(bn => bn.onclick = () => { res.innerHTML = `<p class="sub">Chosen: <b>${esc(r[+bn.dataset.k].symbol)}</b> · ${esc(r[+bn.dataset.k].exch)}</p>`; showPicked(r[+bn.dataset.k]); }); };
    const fi = box.querySelector('[name=find]'); if (fi) { fi.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); find(); } }); setTimeout(() => fi.focus(), 50); }
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return;
      if (f === 'cancel') return closeSheet(); if (f === 'find') return find(); if (f === 'manual') return showPicked(null);
      if (f === 'delete') { ask(`Delete ${i.name} and its history?`).then(y => { if (!y) return; run('DELETE FROM inv_trades WHERE inv_id=?', [id]); run('DELETE FROM investments WHERE id=?', [id]); state.invId = null; save(); closeSheet(); render(); }); return; }
      const d = formData(box), name = (d.name || '').trim(), sym = (d.symbol || '').trim().toUpperCase(), cur = (d.currency || '').trim().toUpperCase() || null;
      if (!name) return bad('Give it a name.'); if (cur && !/^[A-Z]{3}$/.test(cur)) return bad('The currency is a 3-letter code, like CAD or USD.');
      if (i) { run('UPDATE investments SET name=?, symbol=?, currency=?, account=?, broker=?, notes=? WHERE id=?', [name, sym || null, cur || i.currency, d.account, d.broker || null, d.notes || null, id]);
        save(); closeSheet(); render(); return; }
      const qn = num(d.qty), tot = num(d.total); if (!(qn > 0)) return bad('How many shares or units?'); if (!(tot >= 0) || tot == null) return bad('What you paid in all.');
      let ex = sym ? q('SELECT * FROM investments WHERE symbol=? AND account=?', [sym, d.account])[0] : null, iid;
      if (ex) iid = ex.id;
      else { run('INSERT INTO investments(kind,symbol,name,exchange,currency,account,broker,notes,created) VALUES(?,?,?,?,?,?,?,?,?)', ['stock', sym || null, name, (pick && pick.exch) || null, cur, d.account, d.broker || null, d.notes || null, Date.now()]);
        iid = q('SELECT MAX(id) id FROM investments')[0].id; }
      run('INSERT INTO inv_trades(inv_id,date,kind,qty,price,fees) VALUES(?,?,?,?,?,?)', [iid, d.date || today(), 'buy', qn, tot / qn, 0]);
      setSetting('inv_last_acct', d.account); save(); closeSheet(); state.tab = 'invest'; state.invId = iid; render();
      if (ex) toast('Added to the ' + name + ' you already hold in this account');
      if (sym) (async () => { if (await refreshStock(sym)) { await stockHistory(sym); clearHist(); save('auto'); render(); } })(); };
  });
}
/* buy more, sell, dividend: date, how many, the total */
function invTradeForm(invId, kind, tradeId) {
  const i = q('SELECT * FROM investments WHERE id=?', [invId])[0]; if (!i) return;
  const t = tradeId ? q('SELECT * FROM inv_trades WHERE id=?', [tradeId])[0] : { kind, date: today() }; kind = t.kind;
  const c = i.currency || home(), pos = invPos(i);
  const total = t.id ? (kind === 'div' ? t.amount : t.qty * t.price + (kind === 'buy' ? 1 : -1) * (t.fees || 0)) : '';
  openSheet(`<h2>${{ buy: 'Buy more', sell: 'Sell', div: 'Dividend or distribution' }[kind]}: ${esc(i.symbol || i.name)}</h2>
    ${field('date', 'Date', t.date, 'type="date"')}
    ${kind !== 'div' ? field('qty', kind === 'sell' ? `How many sold (you hold ${fmtNum(pos.qty)})` : 'How many bought', t.id ? t.qty : '', 'inputmode="decimal"') : ''}
    ${field('total', kind === 'buy' ? `What you paid in all, with fees (${c})` : kind === 'sell' ? `What you received, after fees (${c})` : `Amount received (${c})`, t.id ? +total.toFixed(2) : '', 'inputmode="decimal"')}
    ${kind === 'div' ? `<p class="hint">Counted as income in Cash flow. If it was paid into one of your bank accounts that you also import, don't add it here too.</p>` : ''}
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${t.id ? '<div class="btns"><button class="btn danger" data-f="delete">Delete</button></div>' : ''}`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      if (f === 'delete') { ask('Delete this entry?').then(y => { if (!y) return; run('DELETE FROM inv_trades WHERE id=?', [t.id]); save(); closeSheet(); render(); }); return; }
      const d = formData(box), tot = num(d.total), qn = kind === 'div' ? 0 : num(d.qty);
      if (!d.date) return bad('Choose the date.'); if (kind !== 'div' && !(qn > 0)) return bad('How many?'); if (!(tot >= 0) || tot == null) return bad('Enter the amount.');
      if (kind === 'sell') { const held = invPos(i, d.date).qty + (t.id && t.kind === 'sell' ? t.qty : 0); if (qn > held + 1e-9) return bad(`You held ${fmtNum(held)} on that date.`); }
      const vals = kind === 'div' ? [d.date, 0, 0, 0, tot] : [d.date, qn, tot / qn, 0, 0];
      if (t.id) run('UPDATE inv_trades SET date=?, qty=?, price=?, fees=?, amount=? WHERE id=?', [...vals, t.id]);
      else run('INSERT INTO inv_trades(inv_id,kind,date,qty,price,fees,amount) VALUES(?,?,?,?,?,?,?)', [invId, kind, ...vals]);
      save(); closeSheet(); render(); }; });
}
function invPriceForm(id) {
  const i = q('SELECT * FROM investments WHERE id=?', [id])[0]; if (!i) return; const c = i.currency || home();
  openSheet(`<h2>Price of ${esc(i.symbol || i.name)}</h2><p class="sub">For a fund or anything without a public price, or when you are offline. A newer price from the internet replaces it.</p>
    <div class="f2">${field('price', `Price of one (${c})`, i.price || '', 'inputmode="decimal"')}${field('date', 'Date', i.price_date || today(), 'type="date"')}</div>
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      const d = formData(box), pv = num(d.price); if (!(pv > 0)) return bad('Enter the price.');
      run('UPDATE investments SET price=?, price_date=? WHERE id=?', [pv, d.date || today(), id]); save(); closeSheet(); render(); }; });
}

/* ---- 1.40: GICs, term deposits and bonds ---- */
function invTypeSheet() {
  openSheet(`<h2>Add an investment</h2><div class="choice"><button class="btn" data-f="stock">Stock, ETF or fund</button><p class="sub">Found by its symbol or name; prices come in by themselves.</p></div>
    <div class="choice"><button class="btn light" data-f="gic">GIC or term deposit</button><p class="sub">The amount, the rate and the term: its value is worked out exactly.</p></div>
    <div class="choice"><button class="btn light" data-f="bond">Bond</button><p class="sub">Face value, coupon and maturity. A bond ETF is added as a stock, ETF or fund.</p></div>
    <div class="btns"><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; closeSheet(); if (f === 'stock') invForm(); else if (f !== 'cancel') fixedForm(f); }; });
}
const TERMS = [[3, '3 months'], [6, '6 months'], [9, '9 months'], [12, '1 year'], [18, '18 months'], [24, '2 years'], [36, '3 years'], [48, '4 years'], [60, '5 years']];
function addMonths(d, n) { const [y, m, dd] = d.split('-').map(Number), mm = m - 1 + n, yy = y + Math.floor(mm / 12), mo = ((mm % 12) + 12) % 12 + 1, last = new Date(Date.UTC(yy, mo, 0)).getUTCDate(); return `${yy}-${String(mo).padStart(2, '0')}-${String(Math.min(dd, last)).padStart(2, '0')}`; }
function fixedForm(kind, id) {
  const i = id ? q('SELECT * FROM investments WHERE id=?', [id])[0] : { kind, start_date: today(), currency: home(), account: getSetting('inv_last_acct', 'tfsa'), comp: 'annual' };
  const paid = id && kind === 'bond' ? (q("SELECT qty*price+fees v FROM inv_trades WHERE inv_id=? AND kind='buy' ORDER BY id LIMIT 1", [id])[0] || {}).v : null;
  const isG = kind === 'gic';
  openSheet(`<h2>${id ? 'Edit' : 'Add'} ${isG ? 'a GIC or term deposit' : 'a bond'}</h2>
    ${field('name', 'Name', i.name, `autocomplete="off" placeholder="${isG ? 'e.g. EQ Bank 1-year GIC' : 'e.g. Canada 3.5% 2030'}"`)}
    <div class="f2"><label class="f"><span>Account</span><select name="account">${INV_ACCTS.map(([k, l]) => `<option value="${k}"${k === i.account ? ' selected' : ''}>${l}</option>`).join('')}</select></label>${field('broker', 'Bank or broker (optional)', i.broker, 'autocomplete="off"')}</div>
    <div class="f2">${field('principal', isG ? 'Amount' : 'Face value', i.principal, 'inputmode="decimal"')}${field('rate', isG ? 'Rate (% a year)' : 'Coupon (% a year)', i.rate, 'inputmode="decimal"')}</div>
    <div class="f2">${field('start_date', isG ? 'Start date' : 'Bought on', i.start_date, 'type="date"')}${isG ? `<label class="f"><span>Term</span><select name="term"><option value="">Maturity date below</option>${TERMS.map(([n, l]) => `<option value="${n}"${i.maturity && i.start_date && addMonths(i.start_date, n) === i.maturity ? ' selected' : ''}>${l}</option>`).join('')}</select></label>` : field('paid', 'What you paid in all', paid != null ? +paid.toFixed(2) : '', 'inputmode="decimal"')}</div>
    ${field('maturity', 'Maturity date', i.maturity, 'type="date"')}
    ${isG ? `<label class="f"><span>Interest</span><select name="comp">${[['annual', 'Compounded yearly, paid at maturity'], ['simple', 'Simple interest, paid at maturity'], ['paid', 'Paid out to you each month']].map(([k, l]) => `<option value="${k}"${k === i.comp ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`
      : `${field('price', 'Market price today, % of face (optional)', i.price, 'inputmode="decimal" placeholder="e.g. 98.75"')}<p class="hint">Without a market price, the value moves from what you paid toward the face value at maturity.</p>`}
    ${field('currency', 'Currency', i.currency, 'autocomplete="off"')}
    ${id ? colorField('investments', id, i.color) : ''}
    <div class="btns"><button class="btn" data-f="save">Save</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${id ? '<div class="btns"><button class="btn danger" data-f="delete">Delete</button></div>' : ''}`, box => {
    const tm = box.querySelector('[name=term]'), sd = box.querySelector('[name=start_date]'), mt = box.querySelector('[name=maturity]');
    const sync = () => { if (tm && tm.value && sd.value) mt.value = addMonths(sd.value, +tm.value); }; if (tm) { tm.onchange = sync; sd.addEventListener('change', sync); }
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      if (f === 'delete') { ask(`Delete ${i.name}?`).then(y => { if (!y) return; run('DELETE FROM inv_trades WHERE inv_id=?', [id]); run('DELETE FROM investments WHERE id=?', [id]); state.invId = null; save(); closeSheet(); render(); }); return; }
      const d = formData(box), P = num(d.principal), r = num(d.rate), cur = (d.currency || '').trim().toUpperCase() || home();
      if (!(d.name || '').trim()) return bad('Give it a name.'); if (!(P > 0)) return bad(isG ? 'Enter the amount.' : 'Enter the face value.');
      if (r == null || r < 0 || r > 50) return bad('The rate is a % between 0 and 50.'); if (!d.start_date) return bad('Choose the date.');
      if (d.maturity && d.maturity <= d.start_date) return bad('The maturity date comes after the start.'); if (!/^[A-Z]{3}$/.test(cur)) return bad('The currency is a 3-letter code.');
      const mp = isG ? null : num(d.price); if (mp != null && !(mp > 0 && mp < 300)) return bad('The market price is a % of face, like 98.75.');
      const vals = [d.name.trim(), d.account, d.broker || null, P, r, d.start_date, d.maturity || null, isG ? d.comp : null, cur, mp, mp != null ? today() : null];
      if (id) run('UPDATE investments SET name=?, account=?, broker=?, principal=?, rate=?, start_date=?, maturity=?, comp=?, currency=?, price=?, price_date=? WHERE id=?', [...vals, id]);
      else { run('INSERT INTO investments(name,account,broker,principal,rate,start_date,maturity,comp,currency,price,price_date,kind,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', [...vals, kind, Date.now()]); state.invId = q('SELECT MAX(id) id FROM investments')[0].id; }
      if (!isG) { const pd = num(d.paid); run("DELETE FROM inv_trades WHERE inv_id=? AND kind='buy'", [id || state.invId]); run("INSERT INTO inv_trades(inv_id,date,kind,qty,price,fees) VALUES(?,?,'buy',1,?,0)", [id || state.invId, d.start_date, pd > 0 ? pd : P]); }
      setSetting('inv_last_acct', d.account); save(); closeSheet(); state.tab = 'invest'; render(); }; });
}
function renderFixed(i) {
  setTitle(i.kind === 'gic' ? 'GIC' : 'Bond', true);
  const s2 = invStats(i), c = s2.c, H = home(), mv = i.maturity ? fixedValue(i, i.maturity) : null, days = i.maturity ? dnum(i.maturity) - dnum(today()) : null;
  const incAll = fixedIncome(i, '0000', i.maturity || dstr(dnum(today()) + 3650)), incSum = Object.values(incAll).reduce((a, b) => a + b, 0);
  view().innerHTML = `<div class="card"><div class="phead">${invBadge(i, true)}<div><h3>${esc(i.name)}${i.closed ? ' <span class="badge">cashed</span>' : ''}</h3><div class="sub">${esc([i.kind === 'gic' ? 'GIC' : 'Bond', invAcctName(i.account), i.broker].filter(Boolean).join(' · '))}</div></div></div>
    <div class="ie3" style="margin-top:10px"><div class="stat"><div class="k">Value today</div><div class="v">${s2.qty ? money(s2.value, c) : '—'}</div>${c !== H && s2.valueH != null ? `<div class="sub">${whole(s2.valueH, H)}</div>` : ''}</div>
      <div class="stat"><div class="k">${i.kind === 'gic' ? 'Rate' : 'Coupon'}</div><div class="v">${+(i.rate || 0)}%</div></div><div class="stat"><div class="k">Matures</div><div class="v">${i.maturity ? fmtDate(i.maturity) : '—'}</div>${days != null && days >= 0 ? `<div class="sub">in ${days} day${days === 1 ? '' : 's'}</div>` : ''}</div></div>
    <div class="rows" style="margin-top:8px">
      <div class="row"><span class="k">${i.kind === 'gic' ? 'Amount invested' : 'What you paid'}</span><span class="v">${money(s2.cost || invPos(i).cost || i.principal, c)}</span></div>
      ${i.kind === 'bond' ? `<div class="row"><span class="k">Face value</span><span class="v">${money(i.principal, c)}</span></div>` : ''}
      ${s2.gain ? `<div class="row"><span class="k">${i.kind === 'gic' ? 'Interest earned so far' : 'Value change'}</span><span class="v ${signCls(s2.gain)}">${s2.gain >= 0 ? '+' : '−'}${money(Math.abs(s2.gain), c)}</span></div>` : ''}
      ${s2.div ? `<div class="row"><span class="k">${i.kind === 'gic' ? 'Interest paid out so far' : 'Coupons received so far'}</span><span class="v up">${money(s2.div, c)}</span></div>` : ''}
      ${mv != null ? `<div class="row strong"><span class="k">At maturity</span><span class="v">${money(mv, c)}${incSum ? ` <span class="sub">+ ${money(incSum - s2.div, c)} more ${i.kind === 'gic' ? 'interest' : 'coupons'}</span>` : ''}</span></div>` : ''}
      <div class="row"><span class="k">How the value is worked out</span><span class="v sub">${esc(s2.pr.src)}</span></div></div>
    <div class="btns"><button class="btn light" data-act="inv-edit">Edit</button>${i.closed ? '' : '<button class="btn light" data-act="inv-cash">It matured or was cashed</button>'}</div></div>`;
}
function invCash(id) {
  const i = q('SELECT * FROM investments WHERE id=?', [id])[0]; if (!i) return;
  openSheet(`<h2>${esc(i.name)}: cashed</h2><p class="sub">From this date it no longer counts in your investments. If the money went into one of your accounts, it will show there through your bank file or a transaction you add.</p>
    ${field('date', 'Date', i.maturity && i.maturity <= today() ? i.maturity : today(), 'type="date"')}
    <div class="btns"><button class="btn" data-f="save">Mark it cashed</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    box.onclick = e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      run('UPDATE investments SET closed=1, price_date=? WHERE id=?', [formData(box).date || today(), id]); save(); closeSheet(); render(); }; });
}

/* ---- 1.41: a logo for each stock, ETF or fund, and its country's flag ----
   The logo is downloaded once from public logo sources (only the ticker is sent) and kept in your data, so it shows
   offline and on your other devices. The flag is worked out here, from the exchange or the currency. */
const SUFFIX_CC = { TO: 'CA', V: 'CA', CN: 'CA', NE: 'CA', L: 'GB', IL: 'GB', DE: 'DE', F: 'DE', BE: 'DE', MU: 'DE', PA: 'FR', AS: 'NL', BR: 'BE', MI: 'IT', MC: 'ES', SW: 'CH', VI: 'AT', ST: 'SE', OL: 'NO', CO: 'DK', HE: 'FI', IR: 'IE', LS: 'PT', HK: 'HK', T: 'JP', AX: 'AU', NZ: 'NZ', NS: 'IN', BO: 'IN', KS: 'KR', KQ: 'KR', SS: 'CN', SZ: 'CN', TW: 'TW', SI: 'SG', SA: 'BR', MX: 'MX', JO: 'ZA', TA: 'IL' };
const CUR_CC = { CAD: 'CA', USD: 'US', EUR: 'EU', GBP: 'GB', JPY: 'JP', CHF: 'CH', AUD: 'AU', NZD: 'NZ', HKD: 'HK', CNY: 'CN', INR: 'IN', KRW: 'KR', SGD: 'SG', SEK: 'SE', NOK: 'NO', DKK: 'DK', BRL: 'BR', MXN: 'MX', ZAR: 'ZA', ILS: 'IL', TWD: 'TW' };
function invCountry(i) {
  if (i.symbol && (!i.kind || i.kind === 'stock')) { const m = /\.([A-Z]{1,3})$/.exec(i.symbol.toUpperCase()); if (m) return SUFFIX_CC[m[1]] || CUR_CC[i.currency] || null; return 'US'; }
  return CUR_CC[i.currency || home()] || null;
}
const flagOf = cc => cc ? String.fromCodePoint(...[...cc].map(ch => 0x1F1E6 + ch.charCodeAt(0) - 65)) : '';
function invBadge(i, big) {
  const cc = invCountry(i), fl = cc ? `<span class="iflag" title="${cc}">${flagOf(cc)}</span>` : '';
  const letters = esc(((i.symbol || i.name || '?').replace(/\..*$/, '') || '?').slice(0, i.symbol ? 4 : 2).toUpperCase());
  const inner = i.logo && /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/.test(i.logo) ? `<img src="${i.logo}" alt="">` : i.kind === 'gic' || i.kind === 'bond' ? `<b class="ifx">${i.kind === 'gic' ? 'GIC' : 'BOND'}</b>` : `<b>${letters}</b>`;
  return `<span class="ilogo${big ? ' big' : ''}" style="--lc:${i.color || CAT_COLORS[(i.id || 0) % CAT_COLORS.length]}">${inner}${fl}</span>`;
}
function picType(b) {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'png'; if (b[0] === 0xFF && b[1] === 0xD8) return 'jpeg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'gif'; if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) return 'webp';
  const head = String.fromCharCode(...b.slice(0, 200)).toLowerCase(); if (head.includes('<svg')) return 'svg+xml'; return null;
}
async function fetchLogo(sym, force) {
  const rows = q('SELECT id, logo FROM investments WHERE symbol=?', [sym]); if (!rows.length || (!force && rows.every(r => r.logo))) return false;
  const tried = getSetting('logo_try:' + sym, ''); if (!force && tried && dnum(today()) - dnum(tried) < 30) return false;   /* not found: ask again in a month */
  const base = sym.replace(/\.[A-Z]{1,3}$/, ''), urls = [`https://financialmodelingprep.com/image-stock/${encodeURIComponent(sym)}.png`, `https://assets.parqet.com/logos/symbol/${encodeURIComponent(sym)}?format=png`];
  if (base !== sym) urls.push(`https://financialmodelingprep.com/image-stock/${encodeURIComponent(base)}.png`);
  for (const u of urls) { const r = await native('httpGetB64', { url: u }); if (!r || r.status !== 200 || !r.b64) continue;
    const b = b64ToBytes(r.b64), t = picType(b); if (!t || b.length < 120) continue;
    run('UPDATE investments SET logo=? WHERE symbol=?', ['data:image/' + t + ';base64,' + r.b64, sym]); return true; }
  setSetting('logo_try:' + sym, today()); return false;
}

/* ---- 1.44: price history of a stock, ETF or fund, with your average cost ---- */
const IRANGES = [['1M', 31], ['6M', 183], ['1Y', 366], ['5Y', 1827], ['10Y', 3653], ['20Y', 7305], ['Max', 0]];
function invChart(i, s2) {
  if (!i.symbol) return '';
  const rg = IRANGES.find(r => r[0] === state.irange) || IRANGES[2], from = rg[1] ? dstr(dnum(today()) - rg[1]) : '0000';
  const hist = q('SELECT date, price FROM price_history WHERE symbol=? AND date>=? ORDER BY date', ['S:' + i.symbol, from]);
  if (s2.pr && s2.pr.price && (!hist.length || hist[hist.length - 1].date < today())) hist.push({ date: today(), price: s2.pr.price });
  const chips = `<div class="segs fcsegs small">${IRANGES.map(([k]) => `<button class="seg${k === rg[0] ? ' on' : ''}" data-irange="${k}">${k}</button>`).join('')}</div>`;
  if (hist.length < 3) return `<h2 class="sect">Price history</h2><div class="card">${chips}<p class="sub">No price history yet: it comes in with the next price update (↻) when you are online.</p></div>`;
  /* your average cost on each day you held it */
  const trs = q('SELECT * FROM inv_trades WHERE inv_id=? ORDER BY date, id', [i.id]); let qn = 0, cost = 0, k = 0;
  const pts = hist.map(h0 => { while (k < trs.length && trs[k].date <= h0.date) { const t = trs[k++];
      if (t.kind === 'buy') { qn += t.qty; cost += t.qty * t.price + (t.fees || 0); } else if (t.kind === 'sell') { const avg = qn > 0 ? cost / qn : 0, x = Math.min(t.qty, qn); cost -= avg * x; qn -= x; if (qn < 1e-9) { qn = 0; cost = 0; } } }
    return [h0.date, h0.price, qn > 0 ? cost / qn : null]; });
  const p0 = pts[0][1], p1 = pts[pts.length - 1][1], ch = p0 ? p1 / p0 - 1 : null, hi = Math.max(...pts.map(p => p[1])), lo = Math.min(...pts.map(p => p[1]));
  const two = pts.some(p => p[2] != null);
  return `<h2 class="sect">Price history</h2><div class="card">${chips}
    ${lineChart('inv' + i.id, pts, two, s2.c, rg[1] && rg[1] <= 183, ['Price', 'Your average cost'], { dec: 2 })}
    <div class="ie3" style="margin-top:6px"><div class="stat"><div class="k">${rg[0] === 'Max' ? 'Since the first price' : 'Over ' + rg[0]}</div><div class="v ${signCls(ch)}">${pct(ch)}</div></div>
      <div class="stat"><div class="k">High</div><div class="v">${money(hi, s2.c)}</div></div><div class="stat"><div class="k">Low</div><div class="v">${money(lo, s2.c)}</div></div></div>
    <p class="sub" style="margin-bottom:0">Daily closing prices for the last year, weekly for five years, monthly before that. ${two ? 'The second line is what you paid on average while you held it: above it you are up, below it down.' : ''}</p></div>`;
}

/* ---------------- 1.45: Practice with play money ----------------
   A pretend portfolio with real prices and real costs, to learn and to build confidence before using real money.
   Kept apart from your real money: never counted in net worth, reports, forecasts or the printout.
   - Starting cash (default 10,000 in your home currency), a fee per buy or sell, and a % charged to change currency
     when the investment trades in another currency (banks charge about 1.5% to 2.5%).
   - Buy: say how much to spend; the app buys whole shares at the price (today's, or the close on an earlier day you pick).
   - Sell: how many shares; average cost, as for real investments.
   - Compared with putting all the starting cash in one broad index fund on the first day (less one fee). */
const PLAY_VERSES = ['Luke 16:10', 'Proverbs 21:5', 'Luke 14:28', 'Proverbs 13:11'];
const isMetal = sym => METALS.some(m => m.sym === sym), pkey = sym => isMetal(sym) ? sym : 'S:' + sym;   /* metals: the spot price, in US$ per troy ounce */
function playOn() { return (getSetting('play_cash', '') || '') !== ''; }
function playCfg() {
  const H = home(), trs = q('SELECT MIN(date) d FROM play_trades')[0].d, b = getSetting('play_began', today());
  return { cash: +getSetting('play_cash', '') || 10000, fee: +getSetting('play_fee', 9.95) || 0, fxfee: +getSetting('play_fxfee', 1.5) || 0, metal: +getSetting('play_metal', 3) || 0,
    bench: getSetting('play_bench', '') || (H === 'USD' ? 'VT' : 'XEQT.TO'), began: trs && trs < b ? trs : b };
}
/* a price: today's (live), or the closing price on or before a past day (not more than 10 days before) */
function playPx(sym, date) {
  const p = q('SELECT price, currency, updated FROM prices WHERE symbol=?', [pkey(sym)])[0], mc = isMetal(sym) ? 'USD' : null;
  if ((!date || date >= today()) && p && p.price > 0) return { price: p.price, cur: mc || p.currency, date: (p.updated || '').slice(0, 10) };
  const d = date || today(), r = q('SELECT date, price FROM price_history WHERE symbol=? AND date<=? ORDER BY date DESC LIMIT 1', [pkey(sym), d])[0];
  if (!r || dnum(d) - dnum(r.date) > (dnum(today()) - dnum(d) > 1500 ? 40 : 10)) return null;   /* 1.57: far back, only monthly prices exist */
  return { price: r.price, cur: mc || (p && p.currency), date: r.date };
}
const playFx = (cur, d) => { const H = home(); if (!cur || cur === H) return 1; return (d && d < today() ? convOn(1, cur, H, d) : null) || conv(1, cur, H); };
/* everything, in date order: cash and what you hold after each trade; the first impossible trade is returned as bad */
function playSim(trs, upTo) {
  const c = playCfg(), pos = {}; let cash = c.cash, real = 0, fees = 0, bad = null;
  for (const t of trs) { if (upTo && t.date > upTo) break;
    const p = pos[t.symbol] = pos[t.symbol] || { sym: t.symbol, name: t.name, cur: t.currency, qty: 0, cost: 0, real: 0, paid: 0 };
    const gross = t.qty * t.price * t.fx;
    if (t.kind === 'buy') { cash -= gross + t.fees; p.qty += t.qty; p.cost += gross + t.fees; p.paid += gross + t.fees; if (cash < -0.005 && !bad) bad = [t, 'cash']; }
    else { if (t.qty > p.qty + 1e-9 && !bad) bad = [t, 'qty']; const n = Math.min(t.qty, p.qty), avg = p.qty ? p.cost / p.qty : 0, g = n * t.price * t.fx - t.fees - avg * n;
      cash += n * t.price * t.fx - t.fees; p.cost -= avg * n; p.qty -= n; p.real += g; real += g; if (p.qty < 1e-9) { p.qty = 0; p.cost = 0; } }
    fees += t.fees; }
  return { cash, pos, real, fees, bad };
}
const playTrades = () => q('SELECT * FROM play_trades ORDER BY date, id');
/* the value of the play portfolio on a day (or now) */
function playValue(trs, d) {
  const s = playSim(trs, d); let v = s.cash, missing = false;
  for (const p of Object.values(s.pos)) { if (p.qty <= 0) continue; const px = playPx(p.sym, d), fx = px && playFx(px.cur || p.cur, d);
    if (!px || !fx) { missing = true; v += p.cost; continue; } p.price = px.price; p.value = p.qty * px.price * fx; v += p.value; }
  return { v, s, missing };
}
/* the same starting cash in the index fund on the first day, less one fee */
function playBench(c, d) {
  const p0 = playPx(c.bench, c.began), p1 = playPx(c.bench, d); if (!p0 || !p1) return null;
  const f0 = playFx(p0.cur, c.began), f1 = playFx(p1.cur || p0.cur, d); if (!f0 || !f1) return null;
  return (c.cash - c.fee) / (p0.price * f0) * p1.price * f1;
}
let playFetched = false;
async function playRefresh(force) {
  if (!playOn() || (playFetched && !force)) return; playFetched = true; const c = playCfg();
  const syms = [...new Set([c.bench, ...q('SELECT DISTINCT symbol FROM play_trades').map(r => r.symbol)])].filter(x => !isMetal(x)); let n = 0;
  for (const s2 of syms) { if (await refreshStock(s2)) n++; if (q('SELECT COUNT(*) n FROM price_history WHERE symbol=? AND date>=?', ['S:' + s2, dstr(dnum(today()) - 40)])[0].n < 10) await stockHistory(s2); }
  if (n) { save('auto'); if (state.tab === 'play') render(); }
}
function renderPlay() {
  setTitle(innerWidth < 520 ? 'Practice' : 'Practice world', true); const H = home();
  /* 1.57: the game fills the screen: no app menus; a bar with a clear way out stays at the top */
  const banner = `<div class="pbar nomask"><span class="pbt">🎮 Game <small>play money</small></span><button class="pbb" data-act="play-sound" aria-label="Sound">${soundOn() ? '🔊' : '🔇'}</button><button class="pbb" data-act="update" aria-label="Update prices">↻</button><button class="pbx" data-act="play-exit">✕ Exit game</button></div>
    <div class="pbanner nomask${playOn() ? '' : ' big'}"><span class="pb1">🎮</span><div>Practice world<small>Play money: nothing here touches your real money</small></div></div>
    <button class="tmcta nomask" data-act="time-machine"><span class="tm1">⏳</span><span><b>Time machine</b><small>What if I had bought it years ago? See what it would be worth today.</small></span><span class="pc-go">›</span></button>`;
  if (!playOn()) {
    view().innerHTML = banner + `<div class="card"><h3 style="margin-top:0">🎯 Practice with play money</h3>
      <p>See how you would do with real money, without risking any. Buy and sell real stocks, ETFs and funds, and gold and silver, at their real prices, pay realistic fees, and watch how your choices do over the weeks and months.</p>
      <ul class="plist"><li>Real prices, updated with ↻</li><li>Real costs: a fee per trade, and a charge to change currency</li><li>Time machine: start in the past (1, 5, 10, 20 years ago) and see how you would have done</li><li>Compared with simply holding one broad index fund</li><li>Never mixed with your real money, totals or reports</li></ul>
      <button class="btn wide" data-act="play-setup">🎲 Try your luck</button></div>`;
    return; }
  const c = playCfg(), trs = playTrades(), now = playValue(trs), s = now.s, gain = now.v - c.cash, days = Math.max(0, dnum(today()) - dnum(c.began));
  const bv = playBench(c), held = Object.values(s.pos).filter(p => p.qty > 0).sort((a, b) => (b.value || 0) - (a.value || 0));
  let h = banner + secSummary({ label: `Practice portfolio (play money, ${H})`, big: money(now.v, H), sub: [`Started with ${whole(c.cash, H)} on ${fmtDate(c.began)} · ${days} day${days === 1 ? '' : 's'} ago`],
    stats: [['Cash', money(s.cash, H)], ['Up or down', (gain >= 0 ? '+' : '−') + money(Math.abs(gain), H), signCls(gain)], ['Change', pct(c.cash ? gain / c.cash : null), signCls(gain)]],
    foot: [trs.length ? `<b>If this had been real money</b>, you would be ${gain >= 0 ? 'up' : 'down'} ${money(Math.abs(gain), H)}, after ${money(s.fees, H)} in fees${s.real ? ` including ${sgnW(s.real, H)} from sales` : ''}, before tax.` : 'Nothing bought yet: press <b>+ Buy</b> to make your first trade.',
      now.missing ? '<span class="warn-t">A price is missing: press ↻ when online. It counts at what you paid until then.</span>' : ''] });
  /* compared with the index */
  if (trs.length) { const bp = bv != null ? bv / c.cash - 1 : null, yp = gain / c.cash, diff = bp != null ? yp - bp : null;
    const verdict = diff == null ? `<p class="sub">The comparison comes in with the next price update (↻) when you are online.</p>`
      : diff > 0.005 ? `<p class="up"><b>You are ahead of the index by ${(diff * 100).toFixed(1)} points.</b> Well done. Keep watching whether it lasts over months and years: that is the real test.</p>`
      : diff < -0.005 ? `<p><b>The index is ahead by ${(-diff * 100).toFixed(1)} points.</b> That is normal: over the years most professional fund managers do no better than the index. Holding a broad index fund is a sound choice too.</p>`
      : `<p><b>About even with the index.</b></p>`;
    h += `<h2 class="sect">Compared with the index</h2><div class="card"><div class="ie3"><div class="stat"><div class="k">Your choices</div><div class="v ${signCls(yp)}">${pct(yp)}</div><div class="sub">${whole(now.v, H)}</div></div>
      <div class="stat"><div class="k">All in ${esc(c.bench)}</div><div class="v ${signCls(bp)}">${pct(bp)}</div><div class="sub">${bv != null ? whole(bv, H) : '—'}</div></div>
      <div class="stat"><div class="k">Difference</div><div class="v ${signCls(diff)}">${diff != null ? (diff >= 0 ? '+' : '−') + Math.abs(diff * 100).toFixed(1) + ' pts' : '—'}</div></div></div>${verdict}
      ${playChart(c, trs)}</div>`;
    /* best and worst */
    const all = Object.values(s.pos).map(p => { const g = (p.value != null ? p.value - p.cost : 0) + p.real; return { p, g, r: p.paid ? g / p.paid : 0 }; }).sort((a, b) => b.r - a.r);
    if (all.length > 1) { const b0 = all[0], w0 = all[all.length - 1];
      h += `<div class="card"><div class="rows"><div class="row"><span class="k">Best choice</span><span class="v ${signCls(b0.g)}">${esc(isMetal(b0.p.sym) ? b0.p.name : b0.p.sym)} · ${pct(b0.r)} (${sgnW(b0.g, H)})</span></div>
        <div class="row"><span class="k">Weakest choice</span><span class="v ${signCls(w0.g)}">${esc(isMetal(w0.p.sym) ? w0.p.name : w0.p.sym)} · ${pct(w0.r)} (${sgnW(w0.g, H)})</span></div></div></div>`; } }
  h += watchHtml(true);   /* 1.50: real prices to look at before buying */
  h += `<h2 class="sect" data-ftot="${esc(whole(now.v - s.cash, H))}">What you hold</h2><div class="card">${held.length ? `<div class="txns" style="margin-top:0">${held.map(p => { const g = p.value != null ? p.value - p.cost : null;
    return `<div class="txn" data-play="${esc(p.sym)}"><div class="txn-top"><span class="txn-date">${isMetal(p.sym) ? 'metal' : p.name && p.name !== p.sym ? esc(p.sym) : ''}</span><span class="txn-desc">${esc(p.name || p.sym)}</span></div>
      <div class="txn-body"><div class="sub">${fmtNum(p.qty)}${isMetal(p.sym) ? ' oz' : ''} × ${p.price != null ? money(p.price, p.cur || H) : '—'}</div><div class="r"><div class="strongv">${p.value != null ? money(p.value, H, { dec: 0 }) : '—'}</div><div class="sub ${signCls(g)}">${g != null && p.cost ? pct(g / p.cost) : ''}</div></div></div></div>`; }).join('')}</div>` : '<p class="sub">Nothing yet.</p>'}
    <div class="btns"><button class="btn" data-act="play-buy">+ Buy</button></div></div>`;
  if (trs.length) h += `<h2 class="sect" data-fdef="1">Trades <span class="sub">${trs.length}</span></h2><div class="card"><div class="txns" style="margin-top:0">${trs.slice().reverse().map(t => `<div class="txn${t.kind === 'sell' ? ' inc' : ''}" data-ptr="${t.id}"><div class="txn-top"><span class="txn-date">${fmtDate(t.date)}</span><span class="txn-desc">${t.kind === 'buy' ? 'Bought' : 'Sold'} ${fmtNum(t.qty)}${isMetal(t.symbol) ? ' oz ' + esc(t.name) : ' ' + esc(t.symbol)}</span></div>
    <div class="txn-body"><div class="sub">@ ${money(t.price, t.currency || H)}${t.fees ? ' · fees ' + money(t.fees, H) : ''}</div><div class="r"><div class="strongv">${money(t.qty * t.price * t.fx + (t.kind === 'buy' ? 1 : -1) * t.fees, H)}</div></div></div></div>`).join('')}</div></div>`;
  h += `<button class="btn wide light" data-act="play-setup">Settings, or start over</button>
    <p class="sub">Play money only: never counted in your net worth, reports or printout. Costs used: ${money(c.fee, H)} per trade${c.fxfee ? `, ${c.fxfee}% to change currency` : ''}${c.metal ? `, metals ${c.metal}% over the spot price to buy and under it to sell` : ''}. Index: ${esc(c.bench)}. Taxes are not counted. Tap a trade to take it back.</p>`;
  view().innerHTML = h; bindChart();
  view().querySelectorAll('[data-play]').forEach(el => el.onclick = () => playHolding(el.dataset.play));
  view().querySelectorAll('[data-ptr]').forEach(el => el.onclick = () => playDelTrade(+el.dataset.ptr));
  playRefresh();
}
function playChart(c, trs) {
  const span = dnum(today()) - dnum(c.began); if (span < 3) return '';
  const step = Math.max(1, Math.round(span / 120)), pts = [];
  for (let d = dnum(c.began); d <= dnum(today()); d += step) { const ds = dstr(d); pts.push([ds, playValue(trs, ds).v, playBench(c, ds)]); }
  if (pts[pts.length - 1][0] !== today()) pts.push([today(), playValue(trs).v, playBench(c)]);
  return lineChart('play', pts, pts.some(p => p[2] != null), home(), span <= 183, ['Your choices', 'All in ' + c.bench], { dec: 0 });
}
/* 1.53: the doorway to the investment game, on Overview, Investments and Prices, so it is easy to find */
function playDoor(small) {
  let line = 'Try yourself: invest play money at real prices and see how you would do';
  if (playOn() && q('SELECT 1 FROM play_trades LIMIT 1').length) { const c = playCfg(), v = playValue(playTrades()).v; line = `Your play portfolio: ${money(v)} <b class="${signCls(v - c.cash)}">${pct(v / c.cash - 1)}</b>`; }
  return `<button class="playcta${small ? ' small' : ''}" data-act="play"><span class="pc-t">🎮 Investment game</span><span class="pc-s">${line}</span><span class="pc-go">${playOn() ? 'Play ›' : 'Try your luck ›'}</span></button>`;
}
/* 1.48: a look at the price before you buy, and on each holding (only the one you look at is loaded) */
const PLOOK = [['1M', 31], ['6M', 183], ['1Y', 366], ['5Y', 1827], ['10Y', 3653], ['20Y', 7305], ['Max', 0]];
async function playLook(box, sym, rg) {
  const w = box.querySelector('.plook'); if (!w) return; rg = rg || w.dataset.rg || '1Y'; w.dataset.rg = rg; w.dataset.sym = sym;
  const days = PLOOK.find(x => x[0] === rg)[1], key = pkey(sym), from = days ? dstr(dnum(today()) - days) : '0000';
  if (!isMetal(sym) && q('SELECT COUNT(*) n FROM price_history WHERE symbol=? AND date<?', [key, dstr(dnum(today()) - 300)])[0].n < 5) {
    w.innerHTML = '<p class="sub">Getting the price history…</p>'; await stockHistory(sym); if (w.dataset.sym !== sym) return; }
  if (!isMetal(sym) && LONG_RANGES.includes(rg) && !LONG_TRIED.has(sym)) { w.innerHTML = '<p class="sub">Getting the long price history…</p>'; await longHistory(sym); if (w.dataset.sym !== sym || w.dataset.rg !== rg) return; }
  const h = q('SELECT date, price FROM price_history WHERE symbol=? AND date>=? AND date<? ORDER BY date', [key, from, today()]), live = playPx(sym); if (live) h.push({ date: today(), price: live.price });
  const chips = `<div class="segs fcsegs small">${PLOOK.map(x => `<button type="button" class="seg${x[0] === rg ? ' on' : ''}" data-plook="${x[0]}">${x[0]}</button>`).join('')}</div>`;
  if (h.length < 2) { w.innerHTML = chips + '<p class="sub">No price history to show yet (needs a connection).</p>'; return; }
  const cur = isMetal(sym) ? 'USD' : ((q('SELECT currency FROM prices WHERE symbol=?', [key])[0] || {}).currency || home()), v = h.map(r => r.price), ch = v[v.length - 1] / v[0] - 1;
  w.innerHTML = `<div class="plookh"><b>Its price: ${money(v[v.length - 1], cur)}${isMetal(sym) ? ' /oz' : ''}</b><span class="${signCls(ch)}">${pct(ch)} ${rg === 'Max' ? 'since ' + fmtDate(h[0].date) : 'over ' + rg}</span></div>${chips}
    ${lineChart('plook', h.map(r => [r.date, r.price]), false, cur, ['1M', '6M', '1Y'].includes(rg), ['Price'])}<p class="sub" style="margin:2px 0 0">High ${money(Math.max(...v), cur)} · low ${money(Math.min(...v), cur)}</p>`;
  bindChart(w);
}
function playSetup() {
  const on = playOn(), c = playCfg(), H = home();
  openSheet(`<h2>${on ? 'Practice settings' : 'Practice with play money'}</h2>
    <div class="f2">${field('cash', `Play money to start with (${H})`, fmtNum(c.cash), 'inputmode="decimal"')}${field('began', 'Start date', on ? c.began : today(), `type="date" max="${today()}" min="${dstr(dnum(today()) - 11000)}"`)}</div>
    <p class="hint" style="margin-bottom:4px">⏳ <b>Time machine:</b> start in the past and buy at the prices of that time, then see where you would be today.</p>
    <div class="segs fcsegs small">${[[0, 'Today'], [1, '1 year ago'], [5, '5 years'], [10, '10 years'], [20, '20 years']].map(([y, l]) => `<button type="button" class="seg" data-yago="${y}">${l}</button>`).join('')}</div>
    <div class="f2">${field('fee', `Fee per buy or sell (${H})`, fmtNum(c.fee), 'inputmode="decimal"')}${field('fxfee', 'Charge to change currency (%)', fmtNum(c.fxfee), 'inputmode="decimal"')}</div>
    <p class="hint">Banks charge about $9.95 per trade and 1.5% to 2.5% to change currency; some online brokers charge $0 per trade.</p>
    ${field('metal', 'Precious metals: dealer margin over and under the spot price (%)', fmtNum(c.metal), 'inputmode="decimal"')}
    <p class="hint">Dealers sell coins and bars a few percent above the spot price and buy them back a little below it.</p>
    ${field('bench', 'Compare with this index fund (symbol)', c.bench, 'autocomplete="off"')}
    <p class="hint">${H === 'USD' ? 'VT holds the whole world\'s stock market; VOO or SPY the 500 largest US companies.' : 'XEQT.TO holds the whole world\'s stock market; VFV.TO the 500 largest US companies; XIC.TO the Canadian market.'}</p>
    <div class="btns"><button class="btn" data-f="save">${on ? 'Save' : '🎲 Try your luck'}</button><button class="btn light" data-f="cancel">Cancel</button></div>
    ${on ? '<div class="btns"><button class="btn danger" data-f="reset">Start over</button><button class="btn light" data-f="stop">Stop practising</button></div>' : ''}`, box => {
    box.onclick = async e => { const ya = e.target.dataset.yago; if (ya != null) { const d = new Date(); d.setFullYear(d.getFullYear() - +ya); const b = box.querySelector('[name=began]'); b.value = ya === '0' ? today() : d.toISOString().slice(0, 10); box.querySelectorAll('[data-yago]').forEach(x => x.classList.toggle('on', x === e.target)); return; }
      const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      if (f === 'reset' || f === 'stop') { if (!await ask(f === 'reset' ? 'Start over? All practice trades are removed. Your real money is not touched.' : 'Stop practising? All practice trades and settings are removed. Your real money is not touched.', f === 'reset' ? 'Remove and start over' : 'Remove')) return;
        run('DELETE FROM play_trades'); if (f === 'stop') { for (const k of ['play_cash', 'play_began']) setSetting(k, ''); save(); closeSheet(); render(); return; }
        setSetting('play_began', today()); save(); closeSheet(); render(); return; }
      const d = formData(box), cash = num(d.cash), fee = num(d.fee || '0'), fxf = num(d.fxfee || '0'), mg = num(d.metal || '0'), bench = (d.bench || '').trim().toUpperCase();
      if (!(cash > 0)) return bad('How much play money to start with?'); if (!(fee >= 0) || !(fxf >= 0) || fxf > 10 || !(mg >= 0) || mg > 20) return bad('Check the fees.');
      if (!bench) return bad('Which index fund to compare with?');
      const first = q('SELECT MIN(date) d FROM play_trades')[0].d; if (first && d.began > first) return bad(`You have trades from ${fmtDate(first)}: the start date can't be later.`);
      const old = [getSetting('play_cash', ''), getSetting('play_began', '')];
      setSetting('play_cash', cash); setSetting('play_began', d.began || today()); setSetting('play_fee', fee); setSetting('play_fxfee', fxf); setSetting('play_metal', mg); setSetting('play_bench', bench);
      if (playSim(playTrades()).bad) { setSetting('play_cash', old[0]); setSetting('play_began', old[1]); return bad('Your trades cost more than that: start with more play money.'); }
      save(); closeSheet(); playFetched = false; state.tab = 'play'; render(); };
  });
}
/* 1.57: fetch what is needed for a price on a day: today's, the last five years, or the long monthly history */
async function pastPrice(sym, day) {
  if (isMetal(sym)) return; if (!day || day >= today()) return refreshStock(sym);
  if (!q('SELECT 1 FROM prices WHERE symbol=?', [pkey(sym)]).length) await refreshStock(sym);
  if (!playPx(sym, day)) await stockHistory(sym);
  if (!playPx(sym, day)) { LONG_TRIED.delete(sym); await longHistory(sym); }
}
/* 1.57: the time machine: "what if I had bought it back then?" (no game needed; nothing is saved unless you play it) */
function timeMachine(sym0) {
  const H = home(), c = playCfg(); let pick = null, res = null;
  const yrs = [[1, '1 year ago'], [5, '5 years'], [10, '10 years'], [20, '20 years']], ago = y => { const d = new Date(); d.setFullYear(d.getFullYear() - y); return d.toISOString().slice(0, 10); };
  openSheet(`<h2>⏳ Time machine</h2><p class="sub" style="margin-top:0">What if you had bought it back then? Choose what, how much and when: see what it would be worth today. Play money: nothing is saved unless you play it in the game.</p>
    <label class="f"><span>What: a symbol or a name</span><div class="srow"><input name="find" autocomplete="off" placeholder="e.g. Apple, XEQT, S&P 500, Royal Bank"><button class="btn light" data-f="find" type="button">Search</button></div></label><div class="ires"></div>
    <p class="hint" style="margin-bottom:4px">Or precious metals:</p><div class="segs fcsegs small">${METALS.map(m => `<button type="button" class="seg" data-tmm="${m.sym}">${m.name}</button>`).join('')}</div>
    <div class="tmp" hidden><p class="tmname"></p>
      <div class="f2">${field('amt', `Amount (${H})`, fmtNum(10000), 'inputmode="decimal"')}${field('date', 'Bought on', ago(10), `type="date" max="${today()}"`)}</div>
      <div class="segs fcsegs small">${yrs.map(([y, l]) => `<button type="button" class="seg${y === 10 ? ' on' : ''}" data-tmy="${y}">${l}</button>`).join('')}</div>
      <div class="tmres card" style="margin:10px 0"></div></div>
    <div class="btns"><button class="btn" data-f="play" hidden>🎮 Play it in the game</button><button class="btn light" data-f="cancel">Close</button></div>`, box => {
    const out = box.querySelector('.tmres'), playBtn = box.querySelector('[data-f=play]');
    const calc = async () => { res = null; playBtn.hidden = true; if (!pick) return; const d = formData(box), amt = num(d.amt), day = d.date;
      if (!(amt > 0) || !day || day >= today()) { out.innerHTML = '<p class="sub">Enter an amount and a day in the past.</p>'; return; }
      out.innerHTML = '<p class="sub">Travelling back in time… (getting the prices)</p>';
      await pastPrice(pick.symbol, day); if (!isMetal(pick.symbol)) await refreshStock(pick.symbol);
      const p0 = playPx(pick.symbol, day), p1 = playPx(pick.symbol) || playPx(pick.symbol, dstr(dnum(today()) - 1));
      if (!p0 || !p1) { out.innerHTML = `<p class="sub warn-t">No price for ${esc(pick.name)} on ${fmtDate(day)}${p1 ? ': it may not have existed yet. Try a later day.' : '. Try again when you are online.'}</p>`; return; }
      const cur = p0.cur || p1.cur || H, f0 = playFx(cur, day), f1 = playFx(p1.cur || cur);
      if (!f0 || !f1) { out.innerHTML = '<p class="sub warn-t">No exchange rate for that day yet: press ↻ when online.</p>'; return; }
      const units = amt / (p0.price * f0), now = units * p1.price * f1, g = now - amt, yrs2 = (dnum(today()) - dnum(day)) / 365.25, cagr = yrs2 > 0.9 ? Math.pow(now / amt, 1 / yrs2) - 1 : null;
      /* the same money in the index, and in gold */
      const cmp = []; for (const [sym, l] of [[c.bench, 'All in ' + c.bench], ['XAU', 'In gold']]) { if (sym === pick.symbol) continue; await pastPrice(sym, day);
        const a = playPx(sym, day), b = playPx(sym) || playPx(sym, dstr(dnum(today()) - 1)); if (!a || !b) continue; const fa = playFx(a.cur || (isMetal(sym) ? 'USD' : H), day), fb = playFx(b.cur || a.cur || H); if (!fa || !fb) continue;
        cmp.push([l, amt / (a.price * fa) * b.price * fb]); }
      res = { day, amt, units, p0, cur };
      out.innerHTML = `<p style="margin:0">On ${fmtDate(p0.date)}, ${money(amt, H)} bought <b>${fmtNum(Math.round(units * 1000) / 1000)}${isMetal(pick.symbol) ? ' oz' : ' shares'}</b> at ${money(p0.price, cur)}.</p>
        <div class="tmbig ${signCls(g)}">${money(now, H, { dec: 0 })}</div>
        <p style="margin:0">Today: <b class="${signCls(g)}">${g >= 0 ? '+' : '−'}${money(Math.abs(g), H, { dec: 0 })} (${pct(g / amt)})</b>${cagr != null ? ` · <b>${pct(cagr)}</b> a year on average` : ''}</p>
        ${cmp.length ? `<div class="rows" style="margin-top:8px">${cmp.map(([l, v]) => `<div class="row"><span class="k">${esc(l)} instead</span><span class="v ${signCls(v - amt)}">${money(v, H, { dec: 0 })} (${pct(v / amt - 1)})</span></div>`).join('')}</div>` : ''}
        <p class="sub" style="margin:8px 0 0">Price only: dividends, fees and taxes are not counted. ${dnum(today()) - dnum(day) > 1800 ? 'Far back, monthly closing prices are used.' : ''}</p>`;
      playBtn.hidden = false; };
    const choose = p => { pick = p; box.querySelector('.tmp').hidden = false; box.querySelector('.tmname').innerHTML = `Chosen: <b>${esc(p.name)}</b>${isMetal(p.symbol) ? '' : ' · ' + esc(p.symbol)}`; calc(); };
    const find = async () => { const v = (box.querySelector('[name=find]').value || '').trim(); if (!v) return; const r0 = box.querySelector('.ires'); r0.innerHTML = '<p class="sub">Searching…</p>';
      const r = await stockSearch(v); if (r == null) { r0.innerHTML = '<p class="sub warn-t">No connection. Try again when you are online.</p>'; return; }
      r0.innerHTML = r.length ? `<div class="ilist">${r.map((x, k) => `<button type="button" class="ipick" data-k="${k}"><b>${esc(x.symbol)}</b> <span>${esc(x.name)}</span><small>${esc(x.type)} · ${esc(x.exch)}</small></button>`).join('')}</div>` : '<p class="sub">Nothing found. Try the symbol.</p>';
      r0.querySelectorAll('.ipick').forEach(bn => bn.onclick = () => { const x = r[+bn.dataset.k]; r0.innerHTML = ''; box.querySelectorAll('[data-tmm]').forEach(y => y.classList.remove('on')); choose(x); }); };
    const fi = box.querySelector('[name=find]'); fi.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); find(); } });
    let tmr; box.addEventListener('input', e => { if (e.target.name === 'find') return; box.querySelectorAll('[data-tmy]').forEach(x => x.classList.remove('on')); clearTimeout(tmr); tmr = setTimeout(calc, 500); });
    if (sym0) choose({ symbol: sym0, name: isMetal(sym0) ? METALS.find(m => m.sym === sym0).name : sym0 });
    box.onclick = async e => { const t = e.target;
      if (t.dataset.tmm) { box.querySelectorAll('[data-tmm]').forEach(x => x.classList.toggle('on', x === t)); return choose({ symbol: t.dataset.tmm, name: METALS.find(m => m.sym === t.dataset.tmm).name }); }
      if (t.dataset.tmy) { box.querySelector('[name=date]').value = ago(+t.dataset.tmy); box.querySelectorAll('[data-tmy]').forEach(x => x.classList.toggle('on', x === t)); return calc(); }
      const f = t.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet(); if (f === 'find') return find();
      if (f === 'play' && res) {
        const has = q('SELECT 1 FROM play_trades LIMIT 1').length;
        if (playOn() && has && playCfg().began > res.day) return bad(`Your game starts on ${fmtDate(playCfg().began)}. To play this, start over in the game settings with an earlier start date.`);
        if (!playOn() || !has) { setSetting('play_cash', Math.max(10000, Math.ceil(res.amt / 1000) * 1000)); setSetting('play_began', res.day); }
        const c2 = playCfg(), mt = isMetal(pick.symbol), fx0 = playFx(res.cur, res.day), fx = mt || res.cur === H ? fx0 : fx0 * (1 + c2.fxfee / 100), cash = playSim(playTrades(), res.day).cash;
        const spend = Math.min(res.amt, cash), n = mt ? Math.floor(spend / (res.p0.price * fx0 * (1 + c2.metal / 100)) * 100) / 100 : Math.floor((spend - c2.fee) / (res.p0.price * fx) + 1e-9);
        if (!(n > 0)) return bad('Not enough play cash for one share.');
        state.playFrom = state.playFrom || state.tab; state.tab = 'play';
        playAdd({ kind: 'buy', date: res.day, symbol: pick.symbol, name: pick.name, currency: res.cur, qty: n, price: res.p0.price, fx: fx0, fees: mt ? n * res.p0.price * fx0 * c2.metal / 100 : c2.fee + n * res.p0.price * (fx - fx0) }); } };
  });
}
/* buy: find it, how much to spend, and (optional) an earlier day */
function playBuy(sym0) {
  const c = playCfg(), H = home(); let pick = sym0 ? { symbol: sym0, name: (q('SELECT name FROM play_trades WHERE symbol=? LIMIT 1', [sym0])[0] || {}).name || (watchList().find(w => w.s === sym0) || {}).n || sym0 } : null, plan = null;
  if (sym0 && isMetal(sym0)) pick.name = METALS.find(m => m.sym === sym0).name;
  const cashNow = playSim(playTrades()).cash, noTrades = !q('SELECT 1 FROM play_trades LIMIT 1').length; let by = 'amt';   /* 1.47: buy by an amount or by a number of shares */
  const unit = () => pick && isMetal(pick.symbol) ? 'ounces' : 'shares';
  openSheet(`<h2>${sym0 ? 'Buy more ' + esc(sym0) : 'Buy (play money)'}</h2>
    ${sym0 ? '' : `<label class="f"><span>Find it: symbol or name</span><div class="srow"><input name="find" autocomplete="off" placeholder="e.g. XEQT, VFV, Apple, Shopify"><button class="btn light" data-f="find" type="button">Search</button></div></label><div class="ires"></div>
    <p class="hint" style="margin-bottom:4px">Or precious metals, at today's price:</p><div class="segs fcsegs small">${METALS.map(m => `<button type="button" class="seg" data-metal-pick="${m.sym}">${m.name}</button>`).join('')}</div>`}
    <div class="ipicked"${sym0 ? '' : ' hidden'}>
      <div class="plook"></div>
      <div class="segs fcsegs small pby"><button type="button" class="seg on" data-by="amt">An amount to spend</button><button type="button" class="seg" data-by="qty">A number of ${unit()}</button></div>
      <div class="f2">${field('amt', `How much to spend (${H})`, '', 'inputmode="decimal"')}${field('date', 'Day', noTrades && c.began < today() ? c.began : today(), `type="date" max="${today()}" min="${c.began}"`)}</div>
      <p class="hint">Cash you have: ${money(cashNow, H)}${c.began < today() ? '. An earlier day buys at that day\'s closing price.' : ''}</p>
      <div class="pprev card" style="margin:8px 0"><p class="sub">Enter an amount.</p></div>
      <div class="btns"><button class="btn" data-f="save">Buy</button><button class="btn light" data-f="cancel">Cancel</button></div></div>
    ${sym0 ? '' : '<div class="btns iclose"><button class="btn light" data-f="cancel">Cancel</button></div>'}`, box => {
    const prev = box.querySelector('.pprev');
    const calc = async () => { plan = null; if (!pick) return; const d = formData(box), amt = num(d.amt), day = d.date || today();
      if (!(amt > 0)) { prev.innerHTML = `<p class="sub">${by === 'amt' ? 'Enter an amount.' : 'Enter how many ' + unit() + '.'}</p>`; return; }
      if (by === 'qty' && !isMetal(pick.symbol) && Math.round(amt) !== amt) { prev.innerHTML = '<p class="sub warn-t">Whole shares only.</p>'; return; }
      let px = playPx(pick.symbol, day);
      if (!px) { prev.innerHTML = '<p class="sub">Getting the price…</p>'; await pastPrice(pick.symbol, day); px = playPx(pick.symbol, day); }
      if (!px) { prev.innerHTML = '<p class="sub warn-t">No price for that day. Try another day, or when you are online.</p>'; return; }
      const cur = px.cur || H, fx0 = playFx(cur, day); if (!fx0) { prev.innerHTML = '<p class="sub warn-t">No exchange rate yet: press ↻ when online.</p>'; return; }
      if (isMetal(pick.symbol)) { const per = px.price * fx0, n = by === 'qty' ? Math.round(amt * 100) / 100 : Math.floor(amt / (per * (1 + c.metal / 100)) * 100) / 100;
        if (n < 0.01) { prev.innerHTML = '<p class="sub warn-t">Not enough for 0.01 oz.</p>'; return; }
        const gross = n * per, mg = gross * c.metal / 100; plan = { date: today(), symbol: pick.symbol, name: pick.name, currency: 'USD', qty: n, price: px.price, fx: fx0, fees: mg };
        prev.innerHTML = `<p style="margin:0"><b>${fmtNum(n)} oz</b> of ${esc(pick.name)} × ${money(per, H)} (spot) = ${money(gross, H)}</p><p class="sub" style="margin:4px 0 0">+ dealer margin ${money(mg, H)} = <b>${money(gross + mg, H)}</b>${gross + mg > cashNow + 0.005 ? ' <span class="warn-t">· more than your cash</span>' : ''}</p>`; return; }
      const fx = cur === H ? 1 : fx0 * (1 + c.fxfee / 100), n = by === 'qty' ? amt : Math.floor((amt - c.fee) / (px.price * fx) + 1e-9);
      if (n < 1) { prev.innerHTML = `<p class="sub warn-t">Not enough for one share: one costs ${money(px.price * fx + c.fee, H)} with the fee.</p>`; return; }
      const gross = n * px.price * fx0, fxc = n * px.price * (fx - fx0), tot = gross + fxc + c.fee;
      plan = { date: day, symbol: pick.symbol, name: pick.name, currency: cur, qty: n, price: px.price, fx: fx0, fees: c.fee + fxc };
      prev.innerHTML = `<p style="margin:0"><b>${n} share${n > 1 ? 's' : ''}</b> × ${money(px.price, cur)}${px.date < day ? ` <span class="sub">(close of ${fmtDate(px.date)})</span>` : ''} = ${money(gross, H)}</p>
        <p class="sub" style="margin:4px 0 0">+ fee ${money(c.fee, H)}${fxc ? ` + currency ${money(fxc, H)}` : ''} = <b>${money(tot, H)}</b>${tot > cashNow + 0.005 ? ' <span class="warn-t">· more than your cash</span>' : ''}</p>`; };
    const showPicked = p => { pick = p; box.querySelector('.ipicked').hidden = false; const ic = box.querySelector('.iclose'); if (ic) ic.hidden = true;
      const dl = box.querySelector('[name=date]').closest('label'); if (isMetal(p.symbol)) { box.querySelector('[name=date]').value = today(); dl.hidden = true; } else dl.hidden = false;
      setBy(by); playLook(box, p.symbol); box.querySelector('[name=amt]').focus(); calc(); };
    const setBy = m => { by = m; box.querySelectorAll('[data-by]').forEach(x => x.classList.toggle('on', x.dataset.by === m)); box.querySelector('[data-by=qty]').textContent = 'A number of ' + unit();
      box.querySelector('[name=amt]').closest('label').querySelector('span').textContent = m === 'amt' ? `How much to spend (${H})` : 'How many ' + unit(); };
    const find = async () => { const v = (box.querySelector('[name=find]').value || '').trim(); if (!v) return; const res = box.querySelector('.ires'); res.innerHTML = '<p class="sub">Searching…</p>';
      const r = await stockSearch(v); if (r == null) { res.innerHTML = '<p class="sub warn-t">No connection. Try again when you are online.</p>'; return; }
      res.innerHTML = r.length ? `<div class="ilist">${r.map((x, k) => `<button type="button" class="ipick" data-k="${k}"><b>${esc(x.symbol)}</b> <span>${esc(x.name)}</span><small>${esc(x.type)} · ${esc(x.exch)}</small></button>`).join('')}</div>` : '<p class="sub">Nothing found. Try the symbol.</p>';
      res.querySelectorAll('.ipick').forEach(bn => bn.onclick = () => { const x = r[+bn.dataset.k]; res.innerHTML = `<p class="sub">Chosen: <b>${esc(x.symbol)}</b> · ${esc(x.name)}</p>`; showPicked(x); }); };
    const fi = box.querySelector('[name=find]'); if (fi) { fi.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); find(); } }); setTimeout(() => fi.focus(), 50); }
    let tmr; box.addEventListener('input', e => { if (e.target.name === 'amt' || e.target.name === 'date') { clearTimeout(tmr); tmr = setTimeout(calc, 300); } });
    if (sym0) playLook(box, sym0);
    if (sym0) { if (isMetal(sym0)) { box.querySelector('[name=date]').value = today(); box.querySelector('[name=date]').closest('label').hidden = true; } setTimeout(() => box.querySelector('[name=amt]').focus(), 50); }
    box.onclick = async e => { if (e.target.dataset.plook) return playLook(box, pick.symbol, e.target.dataset.plook);
      if (e.target.dataset.by) { setBy(e.target.dataset.by); box.querySelector('[name=amt]').value = ''; box.querySelector('[name=amt]').focus(); return calc(); }
      const mp = e.target.dataset.metalPick; if (mp) { box.querySelectorAll('[data-metal-pick]').forEach(x => x.classList.toggle('on', x === e.target)); return showPicked({ symbol: mp, name: METALS.find(m => m.sym === mp).name }); }
      const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet(); if (f === 'find') return find();
      if (f === 'save') { await calc(); if (!plan) return bad('Check the amount and the day.'); playAdd(Object.assign({ kind: 'buy' }, plan)); } };
  });
}
function playSell(sym) {
  const H = home(), c = playCfg(), p = playSim(playTrades()).pos[sym]; if (!p || p.qty <= 0) return; let plan = null;
  const mt = isMetal(sym);
  openSheet(`<h2>Sell ${esc(mt ? p.name : sym)} (play money)</h2>
    <div class="f2">${field('qty', `How many${mt ? ' ounces' : ''} (you hold ${fmtNum(p.qty)})`, fmtNum(p.qty), 'inputmode="decimal"')}${mt ? '' : field('date', 'Day', today(), `type="date" max="${today()}" min="${c.began}"`)}</div>
    <div class="pprev card" style="margin:8px 0"></div>
    <div class="btns"><button class="btn" data-f="save">Sell</button><button class="btn light" data-f="cancel">Cancel</button></div>`, box => {
    const prev = box.querySelector('.pprev');
    const calc = async () => { plan = null; const d = formData(box), n = num(d.qty), day = d.date || today();
      if (!(n > 0) || (!mt && Math.round(n) !== n)) { prev.innerHTML = `<p class="sub">How many ${mt ? 'ounces' : 'whole shares'}?</p>`; return; }
      let px = playPx(sym, day); if (!px) { prev.innerHTML = '<p class="sub">Getting the price…</p>'; await pastPrice(sym, day); px = playPx(sym, day); }
      if (!px) { prev.innerHTML = '<p class="sub warn-t">No price for that day. Try another day, or when you are online.</p>'; return; }
      const cur = px.cur || p.cur || H, fx0 = playFx(cur, day); if (!fx0) { prev.innerHTML = '<p class="sub warn-t">No exchange rate yet: press ↻ when online.</p>'; return; }
      const gross = n * px.price * fx0, fxc = mt ? gross * c.metal / 100 : cur === H ? 0 : gross * c.fxfee / 100, fee = mt ? 0 : c.fee, avg = p.cost / p.qty, net = gross - fxc - fee, g = net - avg * Math.min(n, p.qty);
      plan = { date: day, symbol: sym, name: p.name, currency: cur, qty: n, price: px.price, fx: fx0, fees: fee + fxc };
      if (mt) { prev.innerHTML = `<p style="margin:0">${fmtNum(n)} oz × ${money(px.price * fx0, H)} (spot) = ${money(gross, H)}</p><p class="sub" style="margin:4px 0 0">− dealer margin ${money(fxc, H)} = <b>${money(net, H)}</b> · <span class="${signCls(g)}">${g >= 0 ? 'gain' : 'loss'} ${money(Math.abs(g), H)}</span></p>`; return; }
      prev.innerHTML = `<p style="margin:0">${n} × ${money(px.price, cur)}${px.date < day ? ` <span class="sub">(close of ${fmtDate(px.date)})</span>` : ''} = ${money(gross, H)}</p>
        <p class="sub" style="margin:4px 0 0">− fee ${money(c.fee, H)}${fxc ? ` − currency ${money(fxc, H)}` : ''} = <b>${money(net, H)}</b> · <span class="${signCls(g)}">${g >= 0 ? 'gain' : 'loss'} ${money(Math.abs(g), H)}</span></p>`; };
    let tmr; box.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(calc, 300); }); calc();
    box.onclick = async e => { const f = e.target.dataset.f; if (!f) return; if (f === 'cancel') return closeSheet();
      if (f === 'save') { await calc(); if (!plan) return bad('Check how many and the day.'); playAdd(Object.assign({ kind: 'sell' }, plan)); } };
  });
}
function playAdd(t) {
  const trs = playTrades().concat([Object.assign({ id: 1e12 }, t)]).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id), r = playSim(trs).bad;
  if (r) return bad(r[1] === 'cash' ? `Not enough play cash${r[0].date < today() ? ' on ' + fmtDate(r[0].date) : ''} for that.` : `You did not hold that many on ${fmtDate(r[0].date)}.`);
  { const p = playSim(playTrades(), t.date).pos[t.symbol], g = t.kind === 'sell' && p && p.qty ? t.qty * t.price * t.fx - t.fees - p.cost / p.qty * t.qty : 0; playSfx(t.kind === 'buy' ? 'buy' : g >= 0 ? 'gain' : 'loss'); }
  run('INSERT INTO play_trades(date,kind,symbol,name,currency,qty,price,fx,fees) VALUES(?,?,?,?,?,?,?,?,?)', [t.date, t.kind, t.symbol, t.name || t.symbol, t.currency, t.qty, t.price, t.fx, t.fees]);
  save(); closeSheet(); toast(`${t.kind === 'buy' ? 'Bought' : 'Sold'} ${fmtNum(t.qty)}${isMetal(t.symbol) ? ' oz ' + t.name : ' ' + t.symbol} (play money)`); render();
}
async function playDelTrade(id) {
  const t = q('SELECT * FROM play_trades WHERE id=?', [id])[0]; if (!t) return;
  if (!await ask(`Take back this practice trade: ${t.kind === 'buy' ? 'bought' : 'sold'} ${fmtNum(t.qty)} ${t.symbol} on ${fmtDate(t.date)}?`, 'Remove')) return;
  if (playSim(playTrades().filter(x => x.id !== id)).bad) return bad('Take back the later sales of it first.');
  run('DELETE FROM play_trades WHERE id=?', [id]); save(); render();
}
function playHolding(sym) {
  const H = home(), s = playValue(playTrades()).s, p = s.pos[sym]; if (!p) return;
  const g = p.value != null ? p.value - p.cost : null;
  openSheet(`<h2>${esc(isMetal(sym) ? p.name : sym)} <span class="sub">play money</span></h2><p class="sub" style="margin-top:-6px">${esc(p.name || '')}</p><div class="plook"></div>
    <div class="rows"><div class="row"><span class="k">You hold</span><span class="v">${fmtNum(p.qty)}${isMetal(sym) ? ' oz' : ''}</span></div>
      <div class="row"><span class="k">Price now${isMetal(sym) ? ' (spot, per oz)' : ''}</span><span class="v">${p.price != null ? money(p.price, p.cur || H) : '—'}</span></div>
      <div class="row"><span class="k">Value</span><span class="v">${p.value != null ? money(p.value, H) : '—'}</span></div>
      <div class="row"><span class="k">What it cost (average, with fees)</span><span class="v">${money(p.cost, H)}</span></div>
      ${g != null ? `<div class="row strong"><span class="k">Up or down</span><span class="v ${signCls(g)}">${g >= 0 ? '+' : '−'}${money(Math.abs(g), H)} (${pct(p.cost ? g / p.cost : null)})</span></div>` : ''}
      ${p.real ? `<div class="row"><span class="k">From sales</span><span class="v ${signCls(p.real)}">${sgnW(p.real, H)}</span></div>` : ''}</div>
    <div class="btns"><button class="btn" data-f="buy">+ Buy more</button><button class="btn light" data-f="sell">Sell</button></div>
    <div class="btns"><button class="btn light" data-f="cancel">Close</button></div>`, box => {
    playLook(box, sym);
    box.onclick = e => { if (e.target.dataset.plook) return playLook(box, sym, e.target.dataset.plook); const f = e.target.dataset.f; if (!f) return; closeSheet(); if (f === 'buy') playBuy(sym); else if (f === 'sell') playSell(sym); };
  });
}

/* ---- 1.47: music for the practice world: a sneaky, cartoonish spy-and-newsroom tune, made in the app (no files, no internet)
   with the Web Audio API: a plucked walking bass, finger snaps, a vibraphone tune, a telegraph "news ticker" and a coin now and then.
   Sound effects: a coin when you buy, a cash register when you sell at a gain, a sad trombone at a loss. On or off with the 🔊 button. */
const PM = { ctx: null, master: null, on: false, timer: null, step: 0, next: 0, sec: 0 };
const soundOn = () => getSetting('psound', '1') === '1';
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
function pmCtx() {
  if (!PM.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; PM.ctx = new AC(); PM.master = PM.ctx.createGain(); PM.master.gain.value = 0; PM.master.connect(PM.ctx.destination);
    const n = PM.ctx.createBuffer(1, PM.ctx.sampleRate * 0.5, PM.ctx.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; PM.noise = n; }
  if (PM.ctx.state === 'suspended') PM.ctx.resume().catch(() => {});
  return PM.ctx;
}
function pmTone(t, f, dur, type, vol, opts) {   /* one note: an oscillator through a filter, with a quick attack and a decay */
  const c = PM.ctx, o = c.createOscillator(), g = c.createGain(), out = (opts && opts.out) || PM.master; o.type = type; o.frequency.setValueAtTime(f, t);
  if (opts && opts.glide) o.frequency.exponentialRampToValueAtTime(opts.glide, t + dur);
  let node = o; if (opts && opts.lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(opts.lp, t); if (opts.lp2) fl.frequency.exponentialRampToValueAtTime(opts.lp2, t + dur); o.connect(fl); node = fl; }
  node.connect(g); g.connect(out); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + ((opts && opts.att) || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.start(t); o.stop(t + dur + 0.05);
}
function pmNoise(t, dur, vol, type, f) {
  const c = PM.ctx, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = PM.noise; fl.type = type; fl.frequency.value = f;
  s.connect(fl); fl.connect(g); g.connect(PM.master); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.start(t); s.stop(t + dur + 0.02);
}
const PM_BASS = [[40, 0, 43, 0, 45, 46, 47, 0], [40, 0, 43, 0, 47, 46, 45, 0], [48, 0, 52, 0, 43, 44, 45, 0], [35, 0, 39, 0, 42, 0, 47, 0]];
const PM_TUNE = [[76, 0, 79, 0, 78, 76, 0, 0], [74, 0, 76, 71, 0, 0, 0, 0], [72, 76, 79, 0, 83, 0, 81, 0], [79, 78, 0, 75, 0, 0, 0, 0]];
const PM_TICK = [1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 1, 0, 0, 0, 1, 0];
const PM_FORM = ['A', 'A', 'B', 'B', 'C', 'B', 'A', 'C'];   /* sections of four bars: sneaking, the tune, the news ticker */
function pmSchedule() {
  const c = PM.ctx, sd = 60 / 118 / 4;   /* a sixteenth note at 118 beats a minute */
  while (PM.next < c.currentTime + 0.15) {
    const st = PM.step, s16 = st % 16, bar = Math.floor(st / 16) % 4, sect = PM_FORM[Math.floor(st / 64) % PM_FORM.length];
    const t = PM.next + (s16 % 4 === 2 ? sd * 0.3 : 0);   /* a little swing */
    if (s16 % 2 === 0) { const m = PM_BASS[bar][s16 / 2]; if (m) pmTone(t, midiHz(m), 0.22, 'triangle', 0.5, { lp: 900 }); }
    if (s16 === 4 || s16 === 12) pmNoise(t, 0.06, 0.35, 'bandpass', 2200);   /* finger snaps on 2 and 4 */
    if (s16 % 4 === 2) pmNoise(t, 0.03, 0.06, 'highpass', 7000);
    if (sect === 'B' && s16 % 2 === 0) { const m = PM_TUNE[bar][s16 / 2]; if (m) { pmTone(t, midiHz(m), 0.7, 'sine', 0.22); pmTone(t, midiHz(m) * 4, 0.25, 'sine', 0.04); } }
    if (sect === 'C' && PM_TICK[s16]) pmTone(t, 1250, 0.045, 'square', 0.035, { lp: 3000 });
    if (sect === 'C' && bar === 3 && s16 === 8) { pmTone(t, midiHz(55), 0.35, 'sawtooth', 0.12, { lp: 1400, lp2: 400 }); pmTone(t + 0.3, midiHz(54), 0.6, 'sawtooth', 0.12, { lp: 1400, lp2: 300 }); }   /* a little "wah-wah" */
    if (st % 128 === 120) { pmTone(t, 1976, 0.12, 'square', 0.05, { lp: 5000 }); pmTone(t + 0.08, 2637, 0.35, 'square', 0.05, { lp: 5000 }); }   /* a coin */
    PM.next += sd; PM.step++;
  }
}
function musicStart() {
  if (PM.on || !soundOn()) return; const c = pmCtx(); if (!c) return; PM.on = true; PM.step = 0; PM.next = c.currentTime + 0.1;
  PM.master.gain.cancelScheduledValues(c.currentTime); PM.master.gain.setValueAtTime(PM.master.gain.value, c.currentTime); PM.master.gain.linearRampToValueAtTime(0.16, c.currentTime + 1.5);
  PM.timer = setInterval(pmSchedule, 40); pmSchedule();
}
function musicStop() {
  if (!PM.on) return; PM.on = false; clearInterval(PM.timer); const c = PM.ctx; if (!c) return;
  PM.master.gain.cancelScheduledValues(c.currentTime); PM.master.gain.setValueAtTime(PM.master.gain.value, c.currentTime); PM.master.gain.linearRampToValueAtTime(0, c.currentTime + 0.4);
}
function playSfx(kind) {
  if (!soundOn()) return; const c = pmCtx(); if (!c) return; const t = c.currentTime + 0.02, out = c.createGain(); out.gain.value = 0.25; out.connect(c.destination);
  if (kind === 'buy') { pmTone(t, 1976, 0.1, 'square', 0.3, { lp: 6000, out }); pmTone(t + 0.07, 2637, 0.45, 'square', 0.3, { lp: 6000, out }); }
  else if (kind === 'gain') { [72, 76, 79, 84].forEach((m, i) => pmTone(t + i * 0.07, midiHz(m), 0.25, 'square', 0.25, { lp: 5000, out })); pmTone(t + 0.3, 2637, 0.6, 'sine', 0.4, { out }); }
  else if (kind === 'loss') { [[58, 0], [57, 0.35], [56, 0.7]].forEach(([m, d]) => pmTone(t + d, midiHz(m), 0.32, 'sawtooth', 0.35, { lp: 1200, lp2: 500, out })); pmTone(t + 1.05, midiHz(55), 0.9, 'sawtooth', 0.35, { lp: 1200, lp2: 250, glide: midiHz(54), out }); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) musicStop(); else if (state.tab === 'play') musicStart(); });
document.addEventListener('pointerdown', () => { if (PM.ctx && PM.ctx.state === 'suspended' && PM.on) PM.ctx.resume().catch(() => {}); }, true);
