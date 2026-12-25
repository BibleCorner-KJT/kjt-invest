// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 2.7: a file with several accounts: lines that may already be there are asked about, never left out
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {};
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chq','chequing','CAD'),(2,'Sav','savings','CAD')");
  { const f0 = { txs: [{ date: '2026-11-03', amount: -40, payee: 'HYDRO QC' }, { date: '2026-11-05', amount: -15, payee: 'CAFE' }] }; commitImport(f0, 2, prepareImport(f0, 2, {})); }
  const parts = [{ acctId: '111', txs: [{ date: '2026-11-03', amount: -20, payee: 'Shop', ref: 'c1' }] },
                 { acctId: '222', txs: [{ date: '2026-11-03', amount: -40, payee: 'HYDRO QC' }, { date: '2026-11-05', amount: -15, payee: 'CAFE' }, { date: '2026-11-07', amount: -9, payee: 'NEW' }] }];
  multiReview(parts); await W(300);
  document.querySelector('#sheet [name=to0]').value = '1'; document.querySelector('#sheet [name=to1]').value = '2'; document.querySelector('#sheet [name=to1]').dispatchEvent(new Event('change', { bubbles: true })); await W(100);
  ok('The message says what will happen (asked after Import all)', /after “Import all”, you see them/.test(document.querySelector('#mps1').textContent), document.querySelector('#mps1').textContent);
  document.querySelector('#sheet [data-f=go]').click(); await W(900);
  ok('The first account is imported', q("SELECT COUNT(*) n FROM transactions WHERE account_id=1")[0].n === 1);
  const sh = document.querySelector('#sheet'); ok('…then the second account opens, asking about the 2 lines', sh && /HYDRO QC|Hydro/.test(sh.textContent) && sh.querySelectorAll('input[type=radio][value=same]').length >= 2, sh && sh.querySelectorAll('input[type=radio][value=same]').length);
  for (const nm of ['mb0', 'mb1']) { const x = document.querySelector(`#sheet input[name=${nm}][value=same]`); x.checked = true; x.dispatchEvent(new Event('change', { bubbles: true })); await W(150); }
  const gb = document.querySelector('#sheet [data-f=go]'); res.push('INFO go: ' + gb.textContent + ' disabled=' + gb.disabled + ' radios=' + [...document.querySelectorAll('#sheet input[type=radio]')].map(x => x.name + '=' + x.value + (x.checked ? '*' : '')).join(' ')); gb.click(); await W(900); res.push('INFO after: ' + q('SELECT payee FROM transactions WHERE account_id=2').map(x => x.payee).join(',') + ' sheet=' + !!document.querySelector('#sheet.open, #sheet:not([hidden])'));
  ok('Answered "the same": no duplicates, the new line added', q("SELECT COUNT(*) n FROM transactions WHERE account_id=2")[0].n === 3, q("SELECT COUNT(*) n FROM transactions WHERE account_id=2")[0].n);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
