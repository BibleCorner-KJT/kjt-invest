// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.15: rent paid late counts for the month it is for
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const T = today(), cm = T.slice(0, 7), pm = ymAdd(cm, -1), p2 = ymAdd(cm, -2);
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD')"); run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,?,1000,1)", [ymAdd(cm, -4) + '-01']);
  run("INSERT INTO properties(id,name,type,currency,purchase_date,purchase_price) VALUES(1,'Unit 9','condo','CAD','2024-01-01',300000)");
  run("INSERT INTO rent_periods(property_id,start_date,monthly_rent,tenant) VALUES(1,'2024-01-01',1500,'Jane')");
  run("UPDATE properties SET rent_account=1, rent_day=1, rent_from=? WHERE id=1", [p2 + '-01']); BALC = {}; save(); rentAuto(); BALC = {};
  const exp = ym => q("SELECT * FROM transactions WHERE import_id=? AND nobal=1", ['rent:1:' + ym])[0];
  ok('Rent expected for ' + p2 + ', ' + pm + ', ' + cm, !!exp(p2) && !!exp(pm) && (T.slice(8) < '01' || !!exp(cm)));
  // ${p2}: paid on time (confirm the expected entry). ${pm}: Jane pays it on the 2nd of ${cm}, entered by hand, linked as rent
  run('UPDATE transactions SET nobal=NULL WHERE id=?', [exp(p2).id]);
  const late = cm + '-02' <= T ? cm + '-02' : T;
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,link,created) VALUES(1,?,'in',1500,'Jane','property:1:rent',1)", [late]); const lid = q('SELECT MAX(id) i FROM transactions')[0].i;
  txForm(lid); await W(250); let box = document.querySelector('#sheet .sheet-box');
  ok('The form asks which month the rent is for', !box.querySelector('#formonth-wrap').hidden);
  box.querySelector('[name=for_month]').value = pm; box.querySelector('[data-f=save]').click(); await W(400); BALC = {};
  ok('…kept as ' + pm, q('SELECT for_month f FROM transactions WHERE id=?', [lid])[0].f === pm);
  rentAuto(); BALC = {};
  const X = expectedEvents(pm + '-01', ymEnd(pm), moneyEvents(pm + '-01', ymEnd(pm)).ev);
  ok(pm + "'s rent is not shown as missing or still expected", !X.miss.some(e => /Jane|Unit 9/.test(e.label)) && !X.out.some(e => e.ym === pm && e.inflow && /Jane|Unit 9|rent/i.test(e.label)), JSON.stringify(X.out.concat(X.miss).map(e => e.ym + ' ' + e.label)));
  const XC = expectedEvents(cm + '-01', ymEnd(cm), moneyEvents(cm + '-01', ymEnd(cm)).ev);
  ok(cm + "'s rent is still expected (the late payment was " + pm + "'s)", XC.out.some(e => e.ym === cm && e.inflow && e.v > 1499), JSON.stringify(XC.out.map(e => e.ym + ' ' + e.label + ' ' + e.v)));
  ok('The money still counts on the day it came (in ' + cm + ')', Math.abs((spendBy(cm + '-01', T).inc[Object.keys(spendBy(cm + '-01', T).inc).find(k => /rent/i.test(k))] || 0) - 1500) < 0.01);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
