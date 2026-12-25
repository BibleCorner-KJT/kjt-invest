// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.21: KJT balances against the formula Money Manager Ex (Android: AccountService.calculateBalanceOn, CalculateRunningBalanceTask2)
// and My Expenses (DbConstants accountQueryCTE) both use: opening balance + every transaction up to that day that is not void;
// a transfer counts its amount where it leaves and the amount received (TOTRANSAMOUNT) where it arrives.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext()).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; let pass = 0, fail = 0, first = [];
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  for (let seed = 1; seed <= 40; seed++) { let s = seed * 9973; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
    db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {}; PFROM = {};
    const T = today(), D = k => dstr(dnum(T) - k), cur = { 1: 'CAD', 2: 'CAD', 3: 'USD', 4: 'CAD' }, open = {};
    for (const i of [1, 2, 3, 4]) { open[i] = Math.round(rnd() * 500000) / 100; run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)', [i, 'A' + i, i === 4 ? 'credit' : 'chequing', cur[i]]);
      run("INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(?,?,?,'Opening',1)", [i, D(400), open[i]]); }
    const tx = [], n = 30 + Math.floor(rnd() * 60);
    for (let k = 0; k < n; k++) { const kind = pick(['in', 'out', 'out', 'transfer']), a = 1 + Math.floor(rnd() * 4), d = D(Math.floor(rnd() * 420) - 20), amt = Math.round(rnd() * 90000 + 100) / 100;
      if (kind !== 'transfer') { run('INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(?,?,?,?,?,?)', [a, d, kind, amt, 'p' + k, 100 + k]); tx.push({ a, d, kind, amt }); continue; }
      let bb = 1 + Math.floor(rnd() * 4); if (bb === a) bb = a % 4 + 1;
      const toAmt = cur[a] === cur[bb] ? null : Math.round(amt * (0.6 + rnd() * 0.8) * 100) / 100, toDate = rnd() < 0.3 ? dstr(dnum(d) + 1 + Math.floor(rnd() * 4)) : null;
      run('INSERT INTO transactions(account_id,to_account_id,date,to_date,kind,amount,to_amount,payee,created) VALUES(?,?,?,?,?,?,?,?,?)', [a, bb, d, toDate, 'transfer', amt, toAmt, 'x' + k, 100 + k]);
      tx.push({ a, b: bb, d, kind, amt, toAmt: toAmt ?? amt, toDate: toDate || d }); }
    for (let k = 0; k < 4; k++) run("INSERT INTO account_balances(account_id,date,balance,note,compare,created) VALUES(?,?,?,'bank check',1,?)", [1 + Math.floor(rnd() * 4), D(Math.floor(rnd() * 300)), Math.round(rnd() * 100000) / 100, 200 + k]);
    const mmex = (i, day) => { let t = i === 4 ? -open[i] : open[i]; for (const x of tx) { if (x.kind === 'in' && x.a === i && x.d <= day) t += x.amt; if (x.kind === 'out' && x.a === i && x.d <= day) t -= x.amt;
      if (x.kind === 'transfer') { if (x.a === i && x.d <= day) t -= x.amt; if (x.b === i && x.toDate <= day) t += x.toAmt; } } return Math.round(t * 100) / 100; };
    for (const i of [1, 2, 3, 4]) for (const day of [T, D(30), D(200), D(-30)]) { BALC = {}; PFROM = {}; const k = Math.round(((acctBalance(i, day) || {}).balance) * 100) / 100, m = mmex(i, day);
      if (Math.abs(k - m) < 0.005) pass++; else { fail++; if (first.length < 5) first.push(`seed ${seed} account ${i} on ${day}: KJT ${k}, MMEX/My Expenses ${m}`); } } }
  res.push(`${fail ? 'FAIL' : 'PASS'} KJT = Money Manager Ex = My Expenses on ${pass + fail} balances (40 random histories, 4 accounts, 2 currencies, transfers arriving later, future-dated entries, bank checks)`);
  for (const f of first) res.push('FAIL ' + f); return res; });
for (const l of R) console.log(l); if (errs.length) console.log('FAIL page errors', errs); await b.close(); })();
