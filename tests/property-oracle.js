// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// An independent calculator (nothing taken from the app's code) for rent, fees, taxes, shares between owners, settling, money received
// and net worth, compared with the app on random cases, on several days around New Year.   PORT=… node tests/property-oracle.js [cases]
const { chromium } = require('/opt/npm-tools/node_modules/playwright'), N = +process.argv[2] || 60, PORT = process.env.PORT || 8765; let seed = +process.env.SEED || 7;
const R = () => (seed = (seed * 48271) % 2147483647) / 2147483647, I = (a, b) => a + Math.floor(R() * (b - a + 1)), pick = a => a[I(0, a.length - 1)], p2 = n => String(n).padStart(2, '0');
const DIM = (y, m) => [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1], YM = (y, m) => `${y}-${p2(m)}`, DAYS = ['2026-12-31', '2027-01-01', '2027-01-31', '2027-02-28', '2028-02-29'];
const add = (ym, n) => { let [y, m] = ym.split('-').map(Number), k = y * 12 + m - 1 + n; return YM(Math.floor(k / 12), k % 12 + 1); };
function make(now) {
  const y0 = pick([2024, 2025, 2026]), share = pick([100, 100, 50, 33.3333, 60, 25]), mode = share < 100 ? pick(['all', 'all', 'mine', 'other']) : null, buy = `${y0}-${p2(I(1, 11))}-${p2(I(1, 28))}`;
  const S = { now, share, ash: pick([100, 100, 50, share]), mode, buy, price: I(80, 900) * 1000, costs: I(0, 20) * 1000, periods: [], items: [], tx: [], payday: pick([5, 15, 28, 31]), values: [] };
  let m = buy.slice(0, 7); const last = now.slice(0, 7);
  while (m <= last && S.periods.length < 4) { const s = add(m, I(0, 3)), len = I(3, 14), e = R() < 0.25 ? null : add(s, len); const sd = s + '-' + p2(pick([1, 1, 1, 15, 20])), dd = sd < buy ? buy : sd;
    S.periods.push({ s: dd, e: e && e + '-' + p2(pick([DIM(+e.slice(0, 4), +e.slice(5)), 10])), r: I(600, 3200) + pick([0, 0.5, 0.37]) }); if (!e) { if (R() < 0.5) break; m = add(s, I(4, 9)); } else m = add(e, 1); }
  for (const [k, f] of [['condo_fees', 'monthly'], ['insurance', 'yearly'], ['municipal_tax', 'yearly'], ['utilities', 'monthly'], ['repairs', 'once'], ['other_income', 'monthly']]) if (R() < 0.6) { const s = R() < 0.3 ? null : add(buy.slice(0, 7), I(0, 8)) + '-' + p2(I(1, 28)); S.items.push({ k, f, a: I(20, 2600) + pick([0, 0.25]), s: f === 'once' ? s || buy : s, e: f !== 'once' && R() < 0.3 ? add((s || buy).slice(0, 7), I(5, 20)) + '-' + p2(I(1, 28)) : null }); }
  /* real payments: rent (some early or late, for another month), repairs not planned, a refund, settling */
  for (let ym = buy.slice(0, 7); ym <= last; ym = add(ym, 1)) { const put = (d, kind, a, l, o = {}) => { if (d >= buy && d <= now) S.tx.push({ d, kind, a, l, ...o }); };
    if (R() < 0.55) { const how = R(), a = I(300, 3300) + pick([0, 0.13]); if (how < 0.15) put(add(ym, -1) + '-28', 'in', a, 'rent', { fm: ym }); else if (how < 0.3) put(add(ym, 1) + '-03', 'in', a, 'rent', { fm: ym }); else if (how < 0.38) put(ym + '-02', 'in', 0, 'rent', { np: 1 }); else if (how < 0.44) put(ym + '-02', 'in', a, 'rent', { exp: 1 }); else put(ym + '-0' + I(1, 9), 'in', a, 'rent'); if (R() < 0.08) put(ym + '-20', 'out', I(10, 90), 'rent'); }
    if (R() < 0.15) put(ym + '-11', 'out', I(30, 2000) + 0.11, 'management'); if (R() < 0.05) put(ym + '-12', 'in', I(5, 60), 'management'); if (R() < 0.12) put(ym + '-13', pick(['in', 'out']), I(30, 900), ''); if (R() < 0.08) put(ym + '-14', 'in', 1000, 'capital');
    if (share < 100 && mode !== 'mine' && R() < 0.5) { const x = R(); put(ym + '-25', mode === 'all' ? 'out' : 'in', I(50, 900) + 0.5, 'payout', x < 0.2 ? { exp: 1 } : x < 0.3 ? { fg: 1 } : x < 0.5 ? { fm: add(ym, -1) } : x < 0.6 ? { pend: 1 } : {}); } }
  for (let i = 0; i < I(0, 3); i++) S.values.push([add(buy.slice(0, 7), I(6, 30)) + '-10', I(80, 1200) * 1000]); S.values = S.values.filter((v, i, A) => v[0] <= now && A.findIndex(x => x[0] === v[0]) === i).sort((a, b) => a[0] < b[0] ? -1 : 1); return S; }
function oracle(S) {   /* day by day: what was due each day, no formulas shared with the app */
  const k = S.share / 100, M = {}, now = S.now, dayRent = (ds) => { let best = null; for (const p of S.periods) if (p.s <= ds && (!best || p.s >= best.s)) best = p; return best && (!best.e || best.e >= ds) ? best.r : 0; };
  const slot = ym => M[ym] || (M[ym] = { rent: 0, inc: 0, cost: 0, kind: {} });
  const endY = now.slice(0, 4);
  for (let ym = S.buy.slice(0, 7); ym <= endY + '-12'; ym = add(ym, 1)) { const [y, m] = ym.split('-').map(Number), n = DIM(y, m), x = slot(ym);
    for (let d = 1; d <= n; d++) { const ds = ym + '-' + p2(d); if (ds < S.buy) continue; x.rent += dayRent(ds) / n;
      for (const it of S.items) { let v = 0; if (it.f === 'once') v = it.s === ds ? it.a : 0; else if ((!it.s || it.s <= ds) && (!it.e || it.e >= ds)) v = it.a / n / (it.f === 'yearly' ? 12 : 1); if (!v) continue; x.kind[it.k] = (x.kind[it.k] || 0) + v; if (it.k === 'other_income') x.inc += v; else x.cost += v; } } }
  const real = S.tx.filter(t => !t.exp && !t.pend), by = {}; const ash = S.ash / 100, div = S.mode === 'mine' && k < 1 && !(ash < 1 && Math.abs(ash - k) < 0.001) ? k : 1;   /* how much of the whole goes through the account */
  for (const t of real) { const mo = t.l === 'rent' ? t.fm || t.d.slice(0, 7) : t.d.slice(0, 7), a = t.a / div, x = slot(mo);
    if (t.l === 'rent') by[mo] = (by[mo] || 0) + (t.kind === 'in' ? a : -a); else if (t.l === 'management') x.cost += t.kind === 'out' ? a : -a; else if (t.l === '') { if (t.kind === 'in') x.inc += a; else x.cost += a; } }
  for (const [mo, v] of Object.entries(by)) slot(mo).rent = v;
  const Y = {}; for (const [ym, x] of Object.entries(M)) if (ym <= now.slice(0, 7)) { const y = (Y[ym.slice(0, 4)] = Y[ym.slice(0, 4)] || { rent: 0, inc: 0, cost: 0 }); y.rent += x.rent; y.inc += x.inc; y.cost += x.cost; }
  /* settling */
  let due = 0, paid = 0; if (k < 1 && S.mode !== 'mine') { const from = S.buy.slice(0, 7); for (const [ym, x] of Object.entries(M)) { const [y, m] = ym.split('-').map(Number); if (ym < from || ym + '-' + p2(Math.min(S.payday, DIM(y, m))) > now) continue; due += (x.rent + x.inc - x.cost) * (S.mode === 'all' ? 1 - k : k); }
    for (const t of S.tx) if (t.l === 'payout' && !t.exp && !t.pend && (t.fm || t.d.slice(0, 7)) >= from) paid += (t.kind === (S.mode === 'all' ? 'out' : 'in') ? 1 : -1) * t.a; }
  /* actual money, your share, by the day it moved */
  let inc = 0, spend = 0; for (const t of real) { if (t.np || t.fg || t.l === 'capital' || t.l === 'payout') continue; const a = t.a / div * k, s = t.kind === 'in' ? 1 : -1; if (t.l === 'management') spend -= s * a; else if (t.l === '' && t.kind === 'out') spend += a; else inc += s * a; }
  /* a pending entry is in your own balance (shown as not cleared), but is not yet paid for the property */
  const value = S.values.length ? S.values[S.values.length - 1][1] : S.price; let bal = 0; for (const t of S.tx) if (!t.np && !t.fg && !t.exp) bal += t.kind === 'in' ? t.a : -t.a;
  let cash = 0; for (const t of real) if (!t.np && !t.fg) cash += (t.kind === 'in' ? t.a : -t.a) * ash;   /* every cent that moved is somewhere: income, spending, or passed on */
  return { cash, Y, due, paid, inc, spend, net: inc - spend, worth: value * k + bal * ash, bal };
}
(async () => { const b = await chromium.launch(); let bad = 0, n = 0, cmp = 0;
  for (const now of DAYS) { const ctx = await b.newContext({ viewport: { width: 400, height: 800 } }), p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\//, r => r.abort()); await p.clock.install({ time: new Date(now + 'T12:00:00') }); await p.goto(`http://localhost:${PORT}/index.html`); await p.clock.runFor(3000); await p.waitForTimeout(600);
    for (let c = 0; c < N; c++) { const S = make(now), O = oracle(S); n++;
      const A = await p.evaluate(S => { for (const t of ['transactions', 'accounts', 'properties', 'rent_periods', 'property_items', 'property_values', 'account_balances']) run('DELETE FROM ' + t); run('DELETE FROM trash'); clearCats();
        run("INSERT INTO accounts(id,name,type,currency,share_pct,owners) VALUES(1,'A','chequing','CAD',?,?)", [S.ash, S.ash < 100 ? 2 : 1]); run('INSERT INTO properties(id,name,currency,purchase_date,purchase_price,purchase_costs,share_pct,owners,type,rent_mode,rent_from,payout_day,coowner) VALUES(1,?,?,?,?,?,?,?,?,?,?,?,?)', ['Elm', 'CAD', S.buy, S.price, S.costs, S.share, S.share < 100 ? 2 : 1, 'condo', S.mode, S.share < 100 ? S.buy : null, S.payday, 'Sam']);
        for (const x of S.periods) run('INSERT INTO rent_periods(property_id,start_date,end_date,monthly_rent) VALUES(1,?,?,?)', [x.s, x.e, x.r]); for (const x of S.items) run('INSERT INTO property_items(property_id,kind,amount,freq,start_date,end_date) VALUES(1,?,?,?,?,?)', [x.k, x.a, x.f, x.s, x.e]); for (const v of S.values) run('INSERT INTO property_values(property_id,date,value) VALUES(1,?,?)', v);
        for (const t of S.tx) run('INSERT INTO transactions(account_id,date,kind,amount,link,for_month,nobal,clr,note,created) VALUES(1,?,?,?,?,?,?,?,?,1)', [t.d, t.kind, t.a, 'property:1' + (t.l ? ':' + t.l : ''), t.fm || null, t.exp || t.np || t.fg ? 1 : null, t.pend ? 'p' : null, t.np ? 'Not paid: rent' : t.fg ? 'Forgiven: part' : t.exp ? 'Expected' : null]);
        BALC = {}; const s = propertyStats(q('SELECT * FROM properties')[0]), E = moneyEvents('0000-01-01', today()).ev, T = totals(), f = c => E.filter(e => e.cls === c && e.prop === 1 && !e.payout).reduce((x, e) => x + e.v, 0); const cash = E.filter(e => e.cash).reduce((x, e) => x + (e.cls === 'inc' ? e.v : e.cls === 'spend' ? -e.v : e.inflow ? e.v : -e.v), 0), wm = worthAt(today());
        return { Y: Object.fromEntries(s.rows.map(r => [r.year, { rent: r.rent, inc: r.income, cost: r.costs }])), o: s.owner, inc: f('inc'), spend: f('spend'), worth: T.total, cash, net: s.sumNetHome, wm: wm.missing ? null : Object.values(wm).reduce((a, b) => a + b, 0), bal: acctBalance(1)?.balance ?? 0, ex: errs => 0 }; }, S).catch(e => ({ err: e.message }));
      const near = (x, y) => { cmp++; return Math.abs((x || 0) - (y || 0)) < 0.006; }, W = []; if (A.err) W.push(A.err); else {
        for (const y of new Set([...Object.keys(O.Y), ...Object.keys(A.Y)])) for (const k of ['rent', 'inc', 'cost']) if (!near((O.Y[y] || {})[k], (A.Y[y] || {})[k])) W.push([y, k, 'should be', (O.Y[y] || {})[k], 'app', (A.Y[y] || {})[k]]);
        if (A.o) { if (!near(A.o.due, O.due)) W.push(['owner due', O.due, A.o.due]); if (!near(A.o.paid, O.paid)) W.push(['owner paid', O.paid, A.o.paid]); if (!near(Math.abs(A.o.rest), Math.abs(O.due - O.paid))) W.push(['owner rest', O.due - O.paid, A.o.rest]); } else if (S.share < 100 && S.mode !== 'mine') W.push('no owner');
        if (!near(A.inc, O.inc)) W.push(['income', O.inc, A.inc]); if (!near(A.spend, O.spend)) W.push(['spending', O.spend, A.spend]); if (!near(A.worth, O.worth)) W.push(['net worth', O.worth, A.worth]); if (!near(A.wm, O.worth)) W.push(['net worth over time', O.worth, A.wm]); if (!near(A.bal, O.bal)) W.push(['balance', O.bal, A.bal]); if (!near(A.cash, O.cash)) W.push(['money in less money out', O.cash, A.cash]); if (S.mode !== 'other' && !near(A.net, O.net)) W.push(['net of the property', O.net, A.net]); }
      if (W.length) { bad++; if (bad <= 6) console.log('case', now, c, S.share, S.mode, JSON.stringify(W).slice(0, 600)); if (process.env.FULL && bad === 1) console.log(JSON.stringify(S)); } }
    if (errs.length) { bad++; console.log('errors', errs.slice(0, 3)); } await ctx.close(); }
  console.log(bad ? 'FAIL' : 'PASS', `${n} random properties, ${cmp} figures compared with an independent calculator, ${bad} differ`); await b.close(); process.exit(bad ? 1 : 0); })();
