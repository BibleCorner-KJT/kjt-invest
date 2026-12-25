// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// audit: invariants on random histories. Every place that shows the same money must show the same number.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch();
const N = +(process.argv[2] || 30); const all = [];
for (let seed = 1; seed <= N; seed++) {
const ctx = await b.newContext({ viewport: { width: 400, height: 900 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(900);
const R = await p.evaluate(async (seed) => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : ''));
  let S = seed * 9973; const rnd = () => (S = (S * 16807) % 2147483647) / 2147483647, pick = A => A[Math.floor(rnd() * A.length)], amt = (lo, hi) => Math.round((lo + rnd() * (hi - lo)) * 100) / 100;
  try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0'); setSetting('home_currency', 'CAD');
  for (const [c, v] of [['EUR', 1], ['USD', 1.09], ['CAD', 1.49]]) { run('INSERT OR REPLACE INTO fx(currency,per_eur,updated,source) VALUES(?,?,?,?)', [c, v, today(), 't']); for (let k = 0; k < 200; k += 7) run('INSERT OR REPLACE INTO fx_history(currency,date,per_eur) VALUES(?,?,?)', [c, dstr(dnum(today()) - k), v * (1 + (k % 3) * 0.01)]); }
  loadFx();
  const T = today(), d0 = dstr(dnum(T) - 170), day = () => dstr(dnum(d0) + 1 + Math.floor(rnd() * 168));
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chq','chequing','CAD'),(2,'Sav','savings','CAD'),(3,'US','chequing','USD'),(4,'Joint','chequing','CAD'),(5,'Card','credit','CAD')");
  run("UPDATE accounts SET share_pct=50 WHERE id=4");
  for (const a of [1, 2, 3, 4]) run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(?,?,?,1)", [a, d0, amt(1000, 9000)]);
  run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(5,?,0,1)", [d0]);
  run("INSERT INTO categories(id,name,kind) VALUES(80,'Food','out'),(81,'Salary','in'),(82,'Savings','save'),(83,'Property costs','out'),(84,'Dividends','in'),(85,'Interest','in'),(86,'Gifts','out')"); clearCats();
  run("INSERT INTO properties(id,name,type,currency,purchase_date,purchase_price) VALUES(1,'P1','condo','CAD','2024-01-01',300000)"); run("INSERT INTO rent_periods(property_id,start_date,monthly_rent,tenant) VALUES(1,'2024-01-01',1500,'A')");
  run("INSERT INTO property_items(property_id,kind,amount,freq,start_date) VALUES(1,'condo_fees',300,'monthly','2024-01-01')");
  run("INSERT INTO properties(id,name,type,currency,purchase_date,purchase_price,share_pct,coowner) VALUES(2,'P2','condo','CAD','2024-01-01',300000,50,'Marc')"); run("INSERT INTO rent_periods(property_id,start_date,monthly_rent,tenant) VALUES(2,'2024-01-01',2000,'B')");
  run("INSERT INTO investments(id,kind,name,symbol,currency,price) VALUES(1,'stock','Co','CO','CAD',10)"); run("INSERT INTO inv_trades(inv_id,date,kind,amount,qty,price) VALUES(1,?,'buy',1000,100,10)", [d0]);
  run("INSERT INTO loans(id,person,amount,currency,date,rate,closed) VALUES(1,'Bob',2000,'CAD',?,5,0)", [d0]);
  run("INSERT INTO loans(id,person,amount,currency,date,rate,closed,dir,payment) VALUES(2,'Bank',50000,'CAD',?,4,0,'owe',900)", [d0]);
  const tx = (o) => run('INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,link,link_split,to_account_id,to_amount,nobal,clr,fee,fee_side,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)',
    [o.a || 1, o.d || day(), o.k || 'out', o.m, o.p || 'X', o.c || null, o.l || null, o.s || null, o.to || null, o.ta || null, o.nb || null, o.clr || null, o.fee || null, o.fs || null]);
  const n = 40 + Math.floor(rnd() * 40);
  for (let i = 0; i < n; i++) { const r = rnd(), a = pick([1, 1, 1, 3, 4, 5]);
    if (r < .25) tx({ a, k: 'out', m: amt(5, 300), c: pick([80, 86, 83]) });
    else if (r < .35) tx({ a, k: 'in', m: amt(500, 3000), c: 81 });
    else if (r < .40) tx({ a, k: 'in', m: amt(5, 50), c: 80, p: 'refund' });
    else if (r < .47) tx({ a: 1, k: 'in', m: 1500, l: 'property:1:rent' });
    else if (r < .50) tx({ a: 1, k: 'out', m: 300, l: 'property:1:condo_fees' });
    else if (r < .53) tx({ a: 1, k: 'in', m: amt(600, 1000), l: 'property:2:payout' });
    else if (r < .58) tx({ a: 1, k: 'transfer', m: amt(50, 500), to: pick([2, 5]) });
    else if (r < .61) { const m = amt(100, 400), f = pick([0, 0, 3, 5]); tx({ a: 1, k: 'transfer', m: m + (f || 0), to: 3, ta: Math.round(m * 0.72 * 100) / 100, fee: f || null, fs: f ? 'from' : null }); }
    else if (r < .65) tx({ a: 1, k: 'out', m: amt(50, 300), c: 82 });
    else if (r < .69) { const m = amt(100, 400); tx({ a: 1, k: 'out', m, l: 'split', s: JSON.stringify([{ l: 'property:1:condo_fees', a: Math.round(m * 0.4 * 100) / 100 }, { l: '', a: Math.round(m * 0.6 * 100) / 100 }]), c: 80 }); }
    else if (r < .72) tx({ a: 1, k: 'out', m: 900, l: 'loan:2' });
    else if (r < .75) tx({ a: 1, k: 'in', m: amt(50, 300), l: 'loan:1' });
    else if (r < .79) { const m = amt(10, 60), dd = day(); run("INSERT INTO inv_trades(inv_id,date,kind,amount) VALUES(1,?,'div',?)", [dd, m]); if (rnd() < .6) tx({ a: 1, k: 'in', m, c: 84, d: dstr(dnum(dd) + 1) }); }
    else if (r < .83) tx({ a, k: 'out', m: amt(10, 200), c: 80, nb: 1 });
    else if (r < .86) tx({ a, k: 'out', m: amt(10, 200), c: 86, clr: 'p' });
    else tx({ a, k: 'in', m: amt(1, 30), c: 85 }); }
  oweLinkFix(); BALC = {}; save();
  const months = []; for (let m = d0.slice(0, 7); m <= T.slice(0, 7); m = ymAdd(m, 1)) months.push(m);
  const IE = ieModel(); let sumI = 0, sumE = 0, bad = [];
  for (const m of months) { const x = IE[m] || {}, M = monthParts(m), sb = spendBy(m + '-01', m === T.slice(0, 7) ? T : ymEnd(m));
    const xi = ieInc(x) || 0, xe = x.costs || 0; sumI += M.inc; sumE += M.exp;
    if (Math.abs(M.inc - xi) > 0.01 || Math.abs(M.exp - xe) > 0.01) bad.push(`${m} card ${xi.toFixed(2)}/${xe.toFixed(2)} vs sheet ${M.inc.toFixed(2)}/${M.exp.toFixed(2)}`);
    if (Math.abs(sb.totalIn - M.inc) > 0.01 || Math.abs(sb.total - M.exp) > 0.01) bad.push(`${m} reports ${sb.totalIn.toFixed(2)}/${sb.total.toFixed(2)} vs sheet ${M.inc.toFixed(2)}/${M.exp.toFixed(2)}`);
    if (Math.abs(sb.moneyIn - M.cin) > 0.01 || Math.abs(sb.moneyOut - M.cout) > 0.01) bad.push(`${m} money in/out reports ${sb.moneyIn.toFixed(2)}/${sb.moneyOut.toFixed(2)} vs sheet ${M.cin.toFixed(2)}/${M.cout.toFixed(2)}`); }
  ok('This month card = Reports = breakdown sheet, every month', !bad.length, bad.slice(0, 3).join(' | '));
  const sy = spendBy(months[0] + '-01', T); ok('The whole period = the sum of its months', Math.abs(sy.totalIn - sumI) < 0.05 && Math.abs(sy.total - sumE) < 0.05, [sy.totalIn, sumI, sy.total, sumE]);
  const tt = totals(), w = worthAt(T), ws = Object.values(w).reduce((a, v) => a + v, 0);
  ok('Net worth now = last point of the net worth history', Math.abs(tt.total - ws) < 1, [tt.total.toFixed(2), ws.toFixed(2), JSON.stringify(w)]);
  const balBad = [];
  for (const a of q('SELECT * FROM accounts')) { const op = q('SELECT balance FROM account_balances WHERE account_id=? ORDER BY date LIMIT 1', [a.id])[0].balance;
    let s = op; for (const t of q("SELECT * FROM transactions WHERE (account_id=? OR to_account_id=?) AND date>? AND date<=? AND (nobal IS NULL OR nobal=0)", [a.id, a.id, d0, T])) s += txEffect(t, a.id, a.currency) || 0;
    const ab = acctBalance(a.id); if (!ab || Math.abs(ab.balance - s) > 0.01) balBad.push(`${a.name} app ${ab && ab.balance} vs ${s.toFixed(2)}`); }
  ok('Every balance = opening + its entries', !balBad.length, balBad.join(' | '));
  const bc = booksCheck(); ok('The books agree', bc.off.length === 0 && bc.bad.length === 0, JSON.stringify(bc.off.slice(0, 2)).slice(0, 200));
  const L2 = loanStats(q('SELECT * FROM loans WHERE id=2')[0]), paidP = q('SELECT COALESCE(SUM(principal),0) s FROM loan_payments WHERE loan_id=2')[0].s;
  ok('Loan owed = borrowed − principal paid', Math.abs(L2.owed - Math.max(0, 50000 - paidP)) < 0.01, [L2.owed, paidP]);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e).toString().slice(0, 300)); } return res; }, seed);
if (errs.length) R.push('FAIL pageerror ' + errs[0]);
for (const r of R) all.push('seed ' + seed + ': ' + r); await ctx.close(); }
const f = all.filter(x => / FAIL /.test(' ' + x.split(': ').slice(1).join(': ')) || x.includes(': FAIL'));
console.log(f.slice(0, 25).join('\n')); console.log(`${all.length - f.length}/${all.length} passed`); await b.close(); })();
