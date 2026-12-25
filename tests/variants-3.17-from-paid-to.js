// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.17: "From" on money in, "Paid to" on money out, "Description" on a transfer
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD'),(2,'Savings','savings','CAD')"); save();
  txForm(); await W(250); const box = document.querySelector('#sheet .sheet-box'), lab = () => box.querySelector('[name=payee]').closest('label').querySelector('span').textContent;
  ok('Money out: "Paid to"', /^Paid to/.test(lab()), lab());
  box.querySelector('[name=kind][value=in]').click(); await W(80); ok('Money in: "From"', /^From/.test(lab()), lab());
  box.querySelector('[name=kind][value=transfer]').click(); await W(80); ok('Transfer: "Description"', /^Description/.test(lab()), lab());
  ok('Nowhere left saying "Payee" on screen', !/Payee/.test(document.body.innerText), (document.body.innerText.match(/.{0,30}Payee.{0,30}/) || [''])[0]);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
