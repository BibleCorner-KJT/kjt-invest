// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 2.6: rhodium, iridium, ruthenium; default account for a new transaction; Payee
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {};
  // Umicore's CSV, mocked as it really comes ("Date";"$ / toz" then "2026-12-08";8,600.00)
  const nat0 = native, csv = { RH: '"Date";"$ / toz"\n"2026-12-04";8,550.00\n"2026-12-08";8,600.00\n', IR: '"Date";"$ / toz"\n"2026-12-08";9,800.00\n', RU: '"Date";"$ / toz"\n"2026-12-07";1,650.00\n"2026-12-08";1,600.00\nbad;line\n' };
  window.native = async (cmd, a) => { if (cmd === 'httpGet' && /umicore/.test(a.url)) { const m = /csv\/(RH|IR|RU)\//.exec(a.url); return { status: 200, body: csv[m[1]] }; } return cmd === 'httpGet' ? { status: 0 } : nat0(cmd, a); };
  const o = await fetchMetalSource('umicore'); window.native = nat0;
  ok('Umicore: rhodium, iridium, ruthenium read (no key)', o.XRH === 8600 && o.XIR === 9800 && o.XRU === 1600, JSON.stringify(o));
  ok('…no key anywhere: no Metals-API source, no key box', !METAL_SOURCES.some(x => /metals-?api/i.test(x.id + x.name)) && (() => { state.tab = 'settings'; state.setSec = 'sources'; render(); return !document.getElementById('mapi-key'); })());
  let none = true; window.native = async (cmd, a) => { if (cmd === 'httpGet' && /gold-api|yahoo/.test(a.url) && /XRH|XIR|XRU/.test(a.url)) none = false; return cmd === 'httpGet' ? { status: 0 } : nat0(cmd, a); };
  await fetchMetalSource('goldapi'); await fetchMetalSource('yahoo'); window.native = nat0;
  ok('Free sources are not asked for metals they do not have', none);
  run("INSERT INTO prices(symbol,price,currency,updated,source) VALUES('XRH',8600,'USD',?,'Umicore')", [new Date().toISOString()]);
  ok('A rhodium price is used', spot('XRH') && spot('XRH').price === 8600);
  state.tab = 'markets'; render();
  ok('The Prices page shows rhodium, iridium, ruthenium', /Rhodium.*Iridium.*Ruthenium/.test(document.getElementById('view').textContent));
  // default account
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'A','chequing','CAD'),(2,'B','savings','CAD'),(3,'C','chequing','CAD')");
  state.txAcct = ''; setSetting('tx_acct_last', '3'); txForm(); let sel = document.querySelector('#sheet select[name=account_id]');
  ok('New transaction starts in the last account used', sel && sel.value === '3', sel && sel.value); closeSheet();
  setSetting('tx_acct_def', '2'); txForm(); sel = document.querySelector('#sheet select[name=account_id]');
  ok('…or in the account chosen in Settings', sel && sel.value === '2', sel && sel.value);
  ok('The field is called Paid to (2.7: was Payee)', /Paid to/.test(document.querySelector('#sheet').textContent) && !/Paid to \/ received from/.test(document.querySelector('#sheet').textContent)); closeSheet();
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
