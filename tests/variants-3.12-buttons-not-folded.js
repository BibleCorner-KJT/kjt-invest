// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.12: "+ Add account" stays visible with a folded "Hidden and closed" section
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD'),(2,'Old card','credit','CAD')"); run("UPDATE accounts SET status='closed' WHERE id=2");
  BALC = {}; save(); state.tab = 'accounts'; state.accountId = null; render(); await W(300);
  const sec = [...view().querySelectorAll('h2.sect')].find(h => /Hidden and closed/.test(h.textContent));
  ok('"Hidden and closed" is there, folded', sec && sec.classList.contains('closed'));
  const add = view().querySelector('[data-act=add-account]'); ok('"+ Add account" is visible at the bottom', add && add.offsetParent !== null && !add.closest('.foldbody'));
  const all = [...view().children]; ok('…after the hidden section', all.indexOf(add) > all.indexOf(sec));
  const yours = [...view().querySelectorAll('h2.sect')].find(h => /Your accounts/.test(h.textContent)); yours.click(); await W(100);
  ok('Folding "Your accounts" does not hide it either', add.offsetParent !== null);
  state.tab = 'loans'; render(); await W(200); ok('Loans: "+ Add a loan" is visible', view().querySelector('[data-act=add-loan]').offsetParent !== null);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
