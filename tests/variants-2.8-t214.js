// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 2.8: the same bank account imported into a second account; the same fingerprint in two accounts; one bad line never stops an import
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const fresh = () => { db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {}; };
  const n = (sql, a) => q(sql, a || [])[0].n;
  fresh(); run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Savings','savings','CAD'),(2,'Savings 2','savings','CAD')");
  const file = () => ({ acctId: '5551234', inst: '003', format: 'OFX', txs: [{ date: '2026-11-02', amount: -50, payee: 'Hydro', ref: 'F1' }, { date: '2026-11-03', amount: -20, payee: 'Shop', ref: 'F2' }] });
  let f = file(); commitImport(f, 2, prepareImport(f, 2, {}));
  f = file(); const pr = prepareImport(f, 1, {});
  ok('The same bank account imported into another account: its lines are seen as already in Savings 2', pr.rows.every(r => r.dup === 'elsewhere' && r.where === 'Savings 2'));
  let threw = null; try { commitImport(f, 1, pr); } catch (e) { threw = e.message; }
  ok('…the import does not fail, and nothing is counted twice', !threw && n('SELECT COUNT(*) n FROM transactions WHERE account_id=1') === 0, threw);
  f = file(); const pr2 = prepareImport(f, 1, {}); pr2.elsewhereOk = true; commitImport(f, 1, pr2);
  ok('…"add them here anyway" adds them', n('SELECT COUNT(*) n FROM transactions WHERE account_id=1') === 2);
  // review screen shows it
  fresh(); run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Savings','savings','CAD'),(2,'Savings 2','savings','CAD')"); f = file(); commitImport(f, 2, prepareImport(f, 2, {}));
  importReview(file(), 1); await W(300);
  ok('The review says where they already are', /already in Savings 2/.test(document.querySelector('#sheet').textContent)); closeSheet();
  // the same fingerprint (no bank id) in two accounts is fine
  fresh(); run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'A','chequing','CAD'),(2,'B','savings','CAD')");
  const sc = () => ({ format: 'CSV', txs: [{ date: '2026-11-30', amount: -4, payee: 'SERVICE CHARGE' }] });
  f = sc(); commitImport(f, 1, prepareImport(f, 1, {})); f = sc(); threw = null; try { commitImport(f, 2, prepareImport(f, 2, {})); } catch (e) { threw = e.message; }
  ok('The same service charge on the same day in two accounts: both kept', !threw && n('SELECT COUNT(*) n FROM transactions') === 2, threw);
  // still refused twice in the SAME account
  let ref = false; try { run("INSERT INTO transactions(account_id,date,kind,amount,import_id,created) VALUES(1,'2026-12-01','out',4,(SELECT import_id FROM transactions WHERE account_id=1),9)"); } catch (e) { ref = true; }
  ok('…but the same line twice in one account is still refused', ref);
  // one line that cannot be saved does not stop the others
  fresh(); run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'A','chequing','CAD')");
  f = { acctId: '9', format: 'OFX', txs: [{ date: '2026-11-02', amount: -5, payee: 'X', ref: 'Z1' }, { date: '2026-11-03', amount: -6, payee: 'Y', ref: 'Z2' }] };
  const p3 = prepareImport(f, 1, {}); run("INSERT INTO transactions(account_id,date,kind,amount,import_id,created) VALUES(1,'2026-10-01','out',1,?,1)", [p3.rows[0].iid]);
  threw = null; let got = 0; try { got = commitImport(f, 1, p3); } catch (e) { threw = e.message; }
  ok('A line the database refuses is skipped; the rest is imported', !threw && n("SELECT COUNT(*) n FROM transactions WHERE payee='Y'") === 1 && /not saved/.test(toastLater || ''), threw || toastLater);
  ok('…and the import can still be undone cleanly', (() => { const ch = JSON.parse(q('SELECT changes FROM import_batches ORDER BY id DESC LIMIT 1')[0].changes); const u = undoBatch(ch); return u.done === 1 && n("SELECT COUNT(*) n FROM transactions WHERE payee='Y'") === 0; })());
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
