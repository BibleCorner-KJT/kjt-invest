// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.13: "what makes up the numbers" adds up to the cent with the income and expenses, and shows each entry
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const T = today(), cm = T.slice(0, 7), d1 = cm + '-01', pm = ymAdd(cm, -1);
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD'),(2,'Savings','savings','CAD'),(3,'Joint','chequing','CAD')"); run("UPDATE accounts SET share_pct=50 WHERE id=3");
  for (const a of [1, 2, 3]) run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(?,?,10000,1)", [a, ymAdd(cm, -3) + '-01']);
  run("INSERT INTO categories(id,name,kind) VALUES(80,'Food','out'),(81,'Salary','in'),(82,'Savings','save'),(83,'Property costs','out')"); clearCats();
  run("INSERT INTO properties(id,name,type,currency,purchase_date,purchase_price) VALUES(1,'Unit 302','condo','CAD','2024-01-01',300000)");
  run("INSERT INTO rent_periods(property_id,start_date,monthly_rent,tenant) VALUES(1,'2024-01-01',1725,'A')");
  run("INSERT INTO properties(id,name,type,currency,purchase_date,purchase_price,share_pct,coowner) VALUES(2,'Unit 112','condo','CAD','2024-01-01',300000,50,'Marc')");
  run("INSERT INTO rent_periods(property_id,start_date,monthly_rent,tenant) VALUES(2,'2024-01-01',2000,'B')"); run("INSERT INTO property_items(property_id,kind,amount,freq,start_date) VALUES(2,'condo_fees',400,'monthly','2024-01-01')");
  run("UPDATE properties SET rent_mode='other', rent_account=1, rent_day=1, rent_from=?, payout_day=1, coowner='Marc' WHERE id=2", [pm + '-01']);
  const tx = (acct, kind, amt, payee, cat, link, extra) => run('INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,link,created,nobal,to_account_id) VALUES(?,?,?,?,?,?,?,1,?,?)', [acct, d1, kind, amt, payee, cat, link, (extra || {}).nobal || null, (extra || {}).to || null]);
  tx(1, 'in', 3000, 'Employer', 81, null); tx(1, 'out', 200, 'Grocer', 80, null); tx(1, 'in', 25, 'Grocer refund', 80, null);
  tx(1, 'in', 1725, 'Tenant A', null, 'property:1:rent'); tx(1, 'out', 500, 'To savings', 82, null); tx(1, 'out', 300, 'Hydro', 83, null);
  tx(3, 'out', 100, 'Restaurant', 80, null); tx(1, 'in', 800, 'Marc', null, 'property:2:payout'); tx(1, 'in', 1500, 'Security deposit', null, 'property:1');
  tx(1, 'in', 999, 'Expected thing', 81, null, { nobal: 1 }); tx(1, 'transfer', 400, 'Move', null, null, { to: 2 });
  BALC = {}; save();
  const M = monthParts(cm), x = ieModel()[cm];
  ok('Same income and expenses as the This month card', Math.abs(M.inc - ieInc(x)) < 0.005 && Math.abs(M.exp - x.costs) < 0.005, [M.inc, ieInc(x), M.exp, x.costs]);
  ok('Money in: real only (expected 999 and the transfer left out), your half of the joint account', Math.abs(M.cin - (3000 + 25 + 1725 + 800 + 1500)) < 0.005 && Math.abs(M.cout - (200 + 500 + 300 + 50)) < 0.005, [M.cin, M.cout]);
  monthSheet(); await W(300); const box = document.querySelector('#sheet .sheet-box'), tx2 = box.textContent.replace(/\s+/g, ' ');
  ok('It says it adds up to the cent', /Adds up to the cent/.test(tx2), tx2.slice(tx2.indexOf('How it adds up')));
  ok('The security deposit shows as "Other property income" with its note', /Other property income/.test(tx2) && /open it to see each one/.test(tx2));
  const og = [...box.querySelectorAll('[data-open]')].find(r => /Other property income/.test(r.textContent)); og.click(); await W(50);
  ok('…and opens to the entry behind it', /Security deposit/.test(box.querySelector('#' + og.dataset.open).textContent) && !box.querySelector('#' + og.dataset.open).hidden);
  ok('Expected entries listed one by one, not counted', /Expected, not counted above/.test(tx2) && /Expected thing/.test(tx2));
  ok('The refund lowers spending (Food 200 + 50 − 25 = 225)', Math.abs((G => (Object.values(G).find(g => g.sec === 'exp' && g.grp === 'Food') || {}).v)(M.G) - 225) < 0.005);
  ok('The check lists the deposit linked without saying what it is', reportsCheck().some(c => c.k === 'proplink' && c.n === 1));
  // mark it "not income or spending": income drops by 1,500, still adds up
  const dep = q("SELECT id FROM transactions WHERE payee='Security deposit'")[0].id; run("UPDATE transactions SET link='property:1:capital' WHERE id=?", [dep]); BALC = {};
  const M2 = monthParts(cm); ok('"Not income or spending": income goes down by 1,500, the money in stays', Math.abs(M.inc - M2.inc - 1500) < 0.005 && Math.abs(M2.cin - M.cin) < 0.005, [M.inc, M2.inc]);
  ok('…not in the property cashflow either', !reportsCheck().some(c => c.k === 'proplink'));
  closeSheet(); monthSheet(); await W(200); ok('Still adds up', /Adds up to the cent/.test(document.querySelector('#sheet .sheet-box').textContent));
  run("INSERT INTO property_items(property_id,kind,amount,freq,start_date) VALUES(1,'condo_fees',300,'monthly','2024-01-01')"); run("INSERT INTO property_items(property_id,kind,amount,freq,start_date) VALUES(1,'insurance',1200,'yearly','2024-01-01')"); BALC = {};
  const XX = expectedEvents(cm + '-01', ymEnd(cm), monthParts(cm).E);
  ok('An unlinked 300 payment in "Property costs" pays the expected 300 condo fees (not expected twice)', !XX.out.some(e => /Condo fees \(Unit 302\)/.test(e.label)) && (XX.out.paidLoose || []).some(z => /Condo fees/.test(z.label)), JSON.stringify(XX.out.map(e => e.label)));
  ok('…the insurance (100, no payment of that amount) stays expected', XX.out.some(e => /Insurance \(Unit 302\)/.test(e.label)));
  closeSheet(); monthSheet(); await W(200); const t3 = document.querySelector('#sheet .sheet-box').textContent;
  ok('The sheet names the payment that paid it', /Property costs paid, not linked to the property/.test(t3) && /Hydro = Condo fees \(Unit 302\)/.test(t3), t3.slice(t3.indexOf('Property costs paid'), t3.indexOf('Property costs paid') + 200));
  ok('The link choice is offered', /not income or spending \(a deposit held, a sale, your own money\)/.test(linkOptions('')));
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
