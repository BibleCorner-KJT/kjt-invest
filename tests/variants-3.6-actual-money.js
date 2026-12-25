// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.6: actual money only; expected apart; Check my reports
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const T = today(), ym = T.slice(0, 7);
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD'),(2,'US','chequing','USD')");
  run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2024-01-01',0,1)");
  run("INSERT INTO properties(id,name,type,currency,purchase_date,purchase_price) VALUES(1,'Elm condo','condo','CAD','2024-01-01',1),(2,'Maple house','house','CAD','2024-01-01',1)");
  run("INSERT INTO rent_periods(property_id,start_date,monthly_rent,tenant) VALUES(1,'2024-01-01',1800,'John Smith'),(2,'2024-01-01',1500,'Ann Lee')");
  const rc = rentCat();
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,created) VALUES(1,?,'in',1800,'John Smith',?,3)", [ym + '-01', rc]);
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,link,link_split,created) VALUES(1,?,'out',300,'Hydro + repair','split',?,4)", [ym + '-01', JSON.stringify([{ l: 'property:1:utilities', a: 100 }, { l: 'property:1:repairs', a: 200 }])]);
  BALC = {}; save(); await saveNow();
  state.tab = 'money'; state.msec = 'reports'; state.rp = 'm'; render(); await W(300);
  const v = view().textContent.replace(/\s+/g, ' ');
  ok('Reports: income 1,800 (rent once), spending 300 (split once)', /Income\s*\$1,800/.test(v) && /Spending\s*\$300/.test(v), v.slice(0, 300));
  ok('Reports: Maple\'s rent shown as expected, apart', /Expected not happened yet/.test(v) && /Rent: Maple house/.test(v));
  const btn = view().querySelector('[data-act="rep-check"]'); ok('The Check my reports button shows a count', btn && /\d/.test(btn.textContent), btn && btn.textContent);
  btn.click(); await W(300); let box = document.querySelector('#sheet');
  ok('Check my reports lists the unlinked rent deposit', /looks like rent/.test(box.textContent));
  box.querySelector('[data-ck]').click(); await W(400); box = document.querySelector('#sheet');
  ok('…Link them all links it, and the reports do not change', q("SELECT link FROM transactions WHERE payee='John Smith'")[0].link === 'property:1:rent' && (BALC = {}, spendBy(ym + '-01', T).totalIn === 1800));
  closeSheet();
  // month card
  state.tab = 'overview'; render(); await W(200); const mc = [...view().querySelectorAll('.card')].find(c => /Difference/.test(c.textContent));
  ok('This month: income is actual (1,800); Maple\'s rent is "still expected"', mc && /Income\s*\$1,800/.test(mc.textContent.replace(/\s+/g, ' ')) && /Still expected this month: \+\$1,500(\.00)? rent/.test(mc.textContent.replace(/\s+/g, ' ')), mc && mc.textContent.replace(/\s+/g, ' ').slice(0, 200));
  // missing exchange rate: totals unknown, warned, no crash
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(2,?,'in',100,'US client',5)", [ym + '-01']); FX.USD = 0; BALC = {};
  const S = spendBy(ym + '-01', T); state.tab = 'money'; state.msec = 'reports'; render(); await W(300);
  ok('No rate: totals are unknown (not a silent zero) and a warning says why', S.totalIn === null && S.missing.length === 1 && /Totals not known/.test(view().textContent));
  const spec = reportSpec(ym + '-01', T); ok('The exported report lists it too', spec.tables.some(t => /exchange rate/.test(t.h)));
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
