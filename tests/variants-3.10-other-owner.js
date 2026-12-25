// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.10: a property the other owner takes care of
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const T = today(), cm = T.slice(0, 7), pm = ymAdd(cm, -1), p2 = ymAdd(cm, -2);
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD')"); run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,?,1000,1)", [p2 + '-01']);
  run("INSERT INTO properties(id,name,type,currency,purchase_date,purchase_price,share_pct,coowner) VALUES(1,'Lake condo','condo','CAD','2024-01-01',400000,50,'Marc')");
  run("INSERT INTO rent_periods(property_id,start_date,monthly_rent,tenant) VALUES(1,'2024-01-01',2000,'Tenant')");
  run("INSERT INTO property_items(property_id,kind,amount,freq,start_date) VALUES(1,'condo_fees',400,'monthly','2024-01-01')");
  BALC = {}; save(); await saveNow();
  // set it up as the partner: Marc takes care of it, pays my share on the 28th into Chequing
  rentAutoForm(1); await W(200); let box = document.querySelector('#sheet');
  ok('The setup offers "The other owner takes care of it"', !!box.querySelector('input[name=mode][value=other]'));
  box.querySelector('input[name=mode][value=other]').checked = true; box.querySelector('[name=acct]').value = '1'; box.querySelector('[name=from]').value = p2 + '-01'; box.querySelector('[name=pday]').value = '28';
  box.querySelector('[data-f=save]').click(); await W(400); BALC = {};
  const exp = q("SELECT * FROM transactions WHERE link='property:1:payout' AND nobal=1 ORDER BY date");
  ok('Each past month, your share of what is left is expected from Marc: (2000 − 400) × 50% = 800', exp.length >= 2 && exp.every(t => t.amount === 800 && t.kind === 'in' && t.payee === 'Marc'), exp.map(t => t.date + ' ' + t.amount).join(', '));
  ok('No rent or condo fees of the property are put in your account', q("SELECT COUNT(*) n FROM transactions WHERE link IN ('property:1:rent','property:1:condo_fees')")[0].n === 0);
  // Marc pays last month's share
  const e1 = exp.find(t => t.date.startsWith(pm)); run('UPDATE transactions SET nobal=NULL, bank_ok=2 WHERE id=?', [e1.id]); BALC = {}; save(); await saveNow();
  const S = spendBy(pm + '-01', ymEnd(pm));
  ok('Reports: money in = the 800 Marc paid', Math.abs(S.moneyIn - 800) < 0.01, S.moneyIn);
  ok('…income: your share of the rent 1000; spending: your share of the condo fees 200', Math.abs(S.inc['Rent: Lake condo'] - 1000) < 0.01 && Math.abs(S.out['Condo fees (Lake condo)'] - 200) < 0.01, JSON.stringify(S.inc) + JSON.stringify(S.out));
  ok('Income − spending = what you received', Math.abs(S.totalIn - S.total - 800) < 0.01);
  const x = ieModel()[pm]; ok('Overview: rent 1000, costs 200 that month', Math.abs(x.rent - 1000) < 0.01 && Math.abs(x.costs - 200) < 0.01, JSON.stringify([x.rent, x.costs]));
  const st = propertyStats(q('SELECT * FROM properties WHERE id=1')[0]);
  ok('Property: Marc has paid 800; the month before is still owed to you', st.owner && st.owner.other && Math.abs(st.owner.paid - 800) < 0.01 && st.owner.rest < -0.5, JSON.stringify(st.owner));
  const p2x = spendBy(p2 + '-01', ymEnd(p2)); ok('A month Marc has not paid yet: your share is listed as not received, nothing counted', p2x.totalIn === 0 && p2x.notReceived.some(e => /Marc/.test(e.label) && Math.abs(e.v - 800) < 0.01), JSON.stringify(p2x.notReceived));
  state.tab = 'property'; state.propertyId = 1; render(); await W(300); const v = view().textContent.replace(/\s+/g, ' ');
  ok('The property page says Marc takes care of it and what is still owed to you', /Marc takes care of it/.test(v) && /still owe you/.test(v), v.slice(0, 200));
  ok('The property card net cashflow is your actual 800 (not 0)', Math.abs(st.sumNet * st.share - 800) < 0.01, st.sumNet);
  BALC = {}; ok('The books agree', booksCheck().off.length === 0);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
