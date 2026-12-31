// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 390, height: 820 } })).newPage();
await p.route(/^https:\/\/(?!localhost)/, r => r.abort()); await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1500);
const r = await p.evaluate(async () => { setSetting('auto_update','0'); setSetting('auto_prices','0');
  db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {}; const D = k => dstr(dnum(today()) - k);
  for (let i = 1; i <= 15; i++) { run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)', [i, 'A' + i, i % 5 ? 'chequing' : 'credit', i % 4 ? 'CAD' : 'USD']); run("INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(?,?,1000,'o',1)", [i, D(3000)]);
    for (let k = 0; k < 6; k++) run("INSERT INTO account_balances(account_id,date,balance,note,created,compare,cov_from) VALUES(?,?,?,'bank',?,1,?)", [i, D(k * 300), 500 + k, 10 + k, D(k * 300 + 60)]); }
  const cats0 = q('SELECT id FROM categories').map(x => x.id); db.exec('BEGIN');
  for (let k = 0; k < 30000; k++) { const a = 1 + k % 15; if (k % 9 === 0) run("INSERT INTO transactions(account_id,to_account_id,date,kind,amount,payee,created,import_id,bank_ok) VALUES(?,?,?,'transfer',?,?,?,?,2)", [a, a % 15 + 1, D(k % 3000), 50 + k % 300, 'tr', k, 'ref:x:' + k]);
    else run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,created,import_id,bank_ok) VALUES(?,?,?,?,?,?,?,?,2)", [a, D(k % 3000), k % 3 ? 'out' : 'in', 5 + k % 500, 'Payee ' + (k % 400), cats0[k % cats0.length], k, 'ref:y:' + k]); }
  const big = 'x'.repeat(400000); for (let k = 0; k < 8; k++) run('INSERT INTO bank_files(digest,name,fmt,size,b64,created) VALUES(?,?,?,?,?,?)', ['d' + k, 'f' + k, 'OFX', 1, big, k]);
  for (let k = 0; k < 4000; k++) run('INSERT INTO bank_lines(batch_id,account_id,iid,raw,status,created) VALUES(1,?,?,?,?,?)', [1 + k % 15, 'i' + k, 'raw line ' + k + ' '.repeat(80), 'new', k]);
  db.exec('COMMIT');
  const bytes = db.export(); const out = { MB: (bytes.length / 1048576).toFixed(1) }; const t = () => performance.now(); let t0;
  t0 = t(); const b64 = bytesToB64(bytes); out.toB64 = Math.round(t() - t0);
  t0 = t(); const back = b64ToBytes(b64); out.fromB64 = Math.round(t() - t0);
  t0 = t(); db = new SQL.Database(back); out.open = Math.round(t() - t0);
  t0 = t(); prepareDb(); out.prepare = Math.round(t() - t0);
  t0 = t(); loadFx(); processRecurring(); out.fxRec = Math.round(t() - t0);
  t0 = t(); db.export(); out.export = Math.round(t() - t0);
  window.__go = () => { state.tab = 'overview'; render(); };
  return out; });
await p.evaluate(() => { const t0 = performance.now(); window.__go(); window.__first = performance.now() - t0; });
const T1 = Date.now(); const filled = await p.waitForFunction(() => !document.getElementById('chkslot'), null, { timeout: 40000 }).then(() => true, () => false); const took = Date.now() - T1;
await p.evaluate(() => window.__go()); await p.waitForTimeout(1500); await p.evaluate(() => { const t1 = performance.now(); window.__go(); window.__second = performance.now() - t1; });
const f = await p.evaluate(() => Math.round(window.__first)), s2 = await p.evaluate(() => Math.round(window.__second));
console.log((f < 1500 ? 'PASS' : 'FAIL') + ' 30,000 entries: Overview shows in ' + f + ' ms (was 5,600)');
console.log((s2 < 300 ? 'PASS' : 'FAIL') + ' …and again in ' + s2 + ' ms when nothing changed');
console.log((filled ? 'PASS' : 'FAIL') + ' …"To check" filled in after the page (' + took + ' ms later)');
await b.close(); })();
