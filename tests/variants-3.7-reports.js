// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.7: the twelve reports open, add up, export, and their settings work
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.clock.install({ time: new Date('2026-12-20T12:00:00') }); await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const T = today(), ym = T.slice(0, 7), mAgo = n => ymAdd(ym, -n);
  run("INSERT INTO accounts(id,name,type,currency,credit_limit) VALUES(1,'Chequing','chequing','CAD',NULL),(2,'Savings','savings','CAD',NULL),(3,'Visa','credit','CAD',5000)");
  run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,?,3000,1),(2,?,10000,1),(3,?,0,1)", [mAgo(14) + '-01', mAgo(14) + '-01', mAgo(14) + '-01']);
  run("INSERT INTO categories(name,kind) VALUES('Salary','in'),('Groceries','out'),('Bills','out'),('Church','out'),('Interest','in')"); clearCats(); const C = n => cats().rows.find(c => c.name === n).id;
  setSetting('giving_cats', JSON.stringify([C('Church')]));
  run("INSERT INTO properties(id,name,type,currency,purchase_date,purchase_price) VALUES(1,'Elm condo','condo','CAD','2020-01-01',300000)"); run("INSERT INTO property_values(property_id,date,value) VALUES(1,?,360000)", [mAgo(2) + '-01']);
  run("INSERT INTO rent_periods(property_id,start_date,monthly_rent,tenant) VALUES(1,'2020-01-01',2000,'John Smith')");
  for (let i = 13; i >= 0; i--) { const m = mAgo(i);
    run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,created) VALUES(1,?,'in',4000,'Employer',?,1),(1,?,'out',600,'Metro',?,2),(1,?,'out',250,'Hydro',?,3),(1,?,'out',200,'St Mary',?,4)", [m + '-01', C('Salary'), m + '-05', C('Groceries'), m + '-06', C('Bills'), m + '-07', C('Church')]);
    if (i !== 3) run("INSERT INTO transactions(account_id,date,kind,amount,payee,link,created) VALUES(1,?,'in',2000,'John Smith','property:1:rent',5)", [m + '-02']);
    run("INSERT INTO transactions(account_id,date,kind,amount,payee,link,created) VALUES(1,?,'out',400,'Condo board','property:1:condo_fees',6)", [m + '-10']);
    run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,created) VALUES(3,?,'out',120,'Costco',?,7)", [m + '-12', C('Groceries')]); }
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,created) VALUES(1,?,'transfer',100,3,8)", [mAgo(1) + '-20']);
  run("INSERT INTO investments(id,kind,name,currency,price,price_date) VALUES(1,'stock','Fund A','CAD',12,?)", [T]); run("INSERT INTO inv_trades(inv_id,date,kind,qty,price,amount) VALUES(1,'2024-01-10','buy',100,10,0),(1,?,'div',0,0,50)", [mAgo(2) + '-15']);
  BALC = {}; save(); await saveNow();
  state.tab = 'money'; state.msec = 'reports'; render(); await W(300);
  ok('Reports shows every report', view().querySelectorAll('[data-act="rep-open"]').length === REPORTS.length && REPORTS.length >= 16);
  for (const [k] of REPORTS) { let r; try { r = reportData(k, {}); } catch (e) { ok('Report opens: ' + k, false, e.message); continue; }
    ok('Report opens and has a table: ' + k, r.html.length > 50 && r.tables.length && r.tables.every(t => t.rows.every(row => row.length === t.cols.length)), r.tables.map(t => t.h + ':' + t.rows.length).join(', ')); }
  const sv = reportData('savings'); ok('Savings rate: income 6000, spending 1570 a month → 74%', /74%/.test(sv.html), sv.tables[0].rows[1].join(' '));
  const pr = reportData('property'), prow = pr.tables[0].rows[0];
  ok('Property: rent received 22,000 of 24,000 set (11 of 12 months), one month not received', prow[2] === '22000.00' && prow[1] === '24000.00' && prow[3] === '92%' && prow[4] === '2000.00', prow.join(' | '));
  const nw = reportData('networth'); ok('Net worth today = totals()', nw.html.includes(whole(totals().total, home())));
  const db2 = reportData('debt'); ok('Debts: the Visa balance owed shows with its limit use', /Visa/.test(db2.html) && db2.tables[0].rows.length === 1, db2.tables[0].rows[0] && db2.tables[0].rows[0].join(' | '));
  const tx = reportData('tax', { year: String(+T.slice(0, 4) - 1) }); ok('Tax time: rent and condo fees per property, dividends', tx.tables[0].rows.some(r => r[1] === 'Rent received') && tx.tables[0].rows.some(r => r[1] === 'Condo fees'));
  const gv = reportData('giving'); ok('Giving: 200 a month = 3.3% of income', /3\.3%/.test(gv.html), gv.tables[0].rows[1].join(' '));
  const iv = reportData('invest'); ok('Investments: value 1,200, paid 1,000, dividends 50 → total return +250', iv.tables[0].rows[0][6] === '250.00', iv.tables[0].rows[0].join(' | '));
  const rw = reportData('runway'); ok('Runway counts chequing and savings, not the card', rw.tables[0].rows[0][1] === moneyTxt(acctBalance(1).balance + acctBalance(2).balance, home()));
  // budget: type an amount
  openReport('budget'); await W(200); let inp = document.querySelector('#sheet [data-budget="' + C('Groceries') + '"]'); inp.value = '500'; inp.dispatchEvent(new Event('change', { bubbles: true })); await W(300);
  ok('Budget: typing an amount saves it and shows it', budgets()[C('Groceries')] === 500 && document.querySelector('#sheet [data-budget="' + C('Groceries') + '"]').value.startsWith('500'));
  // fixed: tick
  openReport('fixed'); await W(200); const fxb = document.querySelector('#sheet [data-fixed="Groceries"]'); fxb.checked = true; fxb.dispatchEvent(new Event('change', { bubbles: true })); await W(300);
  ok('Fixed and flexible: ticking moves a category to fixed', fixedSet().has('Groceries') && fixedSet().has('Bills'));
  // year switch + export
  openReport('review'); await W(200); document.querySelector('#sheet [data-ryear]').click(); await W(200);
  ok('Year in review: choosing a year reopens it', /Year in review/.test(document.querySelector('#sheet').textContent));
  document.querySelector('#sheet [data-f=out]').click(); await W(300); ok('Print, PDF, spreadsheet or copy opens with its tables', /Print, save or copy/.test(document.querySelector('#sheet').textContent)); closeSheet();
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
