// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.3: MMEX asset accounts: clear wording, "what is it?", and the asset made with what was paid
const fs = require('fs'), { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 1400 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const b64 = fs.readFileSync('' + require('path').join(__dirname, 'mmex/test-assets.mmb') + '').toString('base64');
const R = await p.evaluate(async b64 => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const m = new SQL.Database(b64ToBytes(b64)), info = mmexRead(m);
  mmexSheet(m, {}); await W(300); const box = document.querySelector('#sheet');
  const idx = n => info.accts.findIndex(a => a.name === n), sel = n => box.querySelector(`[name=ak${idx(n)}]`);
  ok('The choice says plainly it is an asset you own', /An asset you own \(not a bank account\): money put into it counts as buying it/.test(box.textContent));
  ok('"What is it?" is asked, with a guess from the name', sel('Maison Laval').value === 'property' && sel('Honda Civic').value === 'car' && sel('Gold coins').value === 'metal' && sel('Painting').value === 'other', ['Maison Laval', 'Honda Civic', 'Gold coins', 'Painting'].map(n => sel(n).value).join());
  closeSheet();
  const map = {}, akind = {}; for (const a of info.accts) { map[a.id] = MMEX_ASSET(a.mtype) ? 'asset' : 'new'; if (MMEX_ASSET(a.mtype)) akind[a.id] = assetGuess(a.name); }
  const st = mmexDo(m, info, map, { akind, prefix: 'mmex', label: 'MMEX', payees: true, bills: false, assets: false, mode: 'all', keep: {} });
  const pr = q("SELECT * FROM properties WHERE name='Maison Laval'")[0], car = q("SELECT * FROM other_assets WHERE name='Honda Civic'")[0], art = q("SELECT * FROM other_assets WHERE name='Painting'")[0];
  ok('A property is made: first payment\'s day, all that was paid (50,000 + 2,500)', pr && pr.purchase_date === '2024-03-01' && pr.purchase_price === 52500, pr && JSON.stringify([pr.purchase_date, pr.purchase_price]));
  ok('The car is made under Other assets (car)', car && car.type === 'car' && car.purchase_price === 18000);
  ok('Something else: paid 1,200, sold part for 300: 900 paid', art && art.purchase_price === 900, art && art.purchase_price);
  ok('Gold coins: nothing made (add the holding under Metals), payments recorded as Precious metals', !q("SELECT 1 FROM other_assets WHERE name='Gold coins' UNION ALL SELECT 1 FROM properties WHERE name='Gold coins'").length && /Precious metals/.test(cats().label(q("SELECT category_id FROM transactions WHERE payee='Gold coins'")[0].category_id) || ''), cats().label((q("SELECT category_id FROM transactions WHERE payee='Gold coins'")[0] || {}).category_id));
  ok('The payments into the house are linked to it', q("SELECT COUNT(*) n FROM transactions WHERE link=?", ['property:' + pr.id])[0].n === 2);
  ok('No bank account was made for them', !q("SELECT 1 FROM accounts WHERE name IN ('Maison Laval','Honda Civic','Gold coins','Painting')").length);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; }, b64);
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
