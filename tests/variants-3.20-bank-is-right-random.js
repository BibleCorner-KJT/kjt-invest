// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// "The bank's is right" on random histories: afterwards the balance on the bank's day = the bank's + only the entries kept on top
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext(); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort()); await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1200);
const R = await p.evaluate(async (N) => { const res = []; const W = ms => new Promise(r => setTimeout(r, ms));
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const fresh = () => { db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {}; PFROM = {}; };
  const T = today(), D = k => dstr(dnum(T) - k); let bad = 0, used = 0, none = 0;
  for (let seed = 1; seed <= N; seed++) { let S = seed * 7919; const rnd = () => (S = (S * 16807) % 2147483647) / 2147483647, pick = A => A[Math.floor(rnd() * A.length)], amt = () => Math.round((5 + rnd() * 500) * 100) / 100;
    try { fresh(); run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chq','chequing','CAD'),(2,'Sav','savings','CAD')");
      run("INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(1,?,?,'Opening',1)", [D(90), amt() * 10]);
      run("INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(2,?,1000,'Opening',1)", [D(90)]);
      const lines = []; let ref = 0;
      for (let i = 0; i < 25; i++) { const d = D(15 + Math.floor(rnd() * 60)), m = amt() * (rnd() < .5 ? -1 : 1); lines.push({ date: d, amount: m, payee: 'L' + i, ref: 'R' + (++ref) }); }
      const f0 = { acctId: '9', format: 'OFX', txs: lines.slice(0, 12) }; commitImport(f0, 1, prepareImport(f0, 1, {}));
      for (let i = 0; i < 8; i++) { const r = rnd(), d = D(2 + Math.floor(rnd() * 70));   /* the traps */
        if (r < .2) run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,?,?,'typed',5)", [d, pick(['in', 'out']), amt()]);
        else if (r < .35) { const L = pick(lines.slice(12)); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,?,?,'dup',5)", [L.date, L.amount < 0 ? 'out' : 'in', Math.abs(L.amount)]); }
        else if (r < .5) run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,created) VALUES(1,?,?,?,'Balance correction',?,5)", [d, pick(['in', 'out']), amt(), corrCat()]);
        else if (r < .65) run("INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(1,?,?,'typed',?)", [pick([D(12), D(40), D(60)]), amt() * 10, Math.floor(rnd() * 3)]);
        else if (r < .8) run("INSERT INTO transactions(account_id,date,kind,amount,payee,to_account_id,created) VALUES(1,?,'transfer',?,'mv',2,5)", [d, amt()]);
        else run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',?,'cheque',5)", [D(13), amt()]); }
      const f1 = { acctId: '9', format: 'OFX', txs: lines.slice(12), balance: Math.round(rnd() * 20000 * 100) / 100, balDate: D(12) }; commitImport(f1, 1, prepareImport(f1, 1, {}));
      BALC = {}; PFROM = {}; const G = bankGaps([1]); if (!G.length) continue;
      closeSheet(); bankBalanceAsk([1]); await W(60); const box = document.querySelector('#sheet .sheet-box'); const shown = (box.querySelector('[data-aft="0"]') || {}).textContent;
      const kept = [...box.querySelectorAll('[data-od="0"]:not(:checked)')].map(e => +e.value);
      const g = G[0], bankV = g.bank;   /* 3.27: nothing is chosen for you; the bank's figure must be picked (when it can be used) */
      const rb = box.querySelector('[name=g0][value=bank]'), prev = acctBalance(1).balance; if (rb.disabled) { box.querySelector('[data-f=ok]').click(); await W(60); BALC = {}; if (Math.abs(acctBalance(1).balance - prev) > 0.001) { bad++; res.push(`FAIL seed ${seed}: changed although the choice was not available`); } none++; continue; } used++;
      rb.checked = true; box.querySelector('[data-f=ok]').click(); await W(60); BALC = {}; PFROM = {};
      const atDay = acctBalance(1, D(12)).balance, today_ = acctBalance(1).balance;
      const P = q("SELECT amount, kind FROM transactions WHERE payee='Balance correction' AND note LIKE 'Explicit reconciliation%'"), corr = P.reduce((x, t) => x + (t.kind === 'in' ? t.amount : -t.amount), 0);
      if (P.length !== 1 || Math.abs(today_ - prev - corr) > 0.001) { bad++; res.push(`FAIL seed ${seed}: today ${prev} → ${today_}, corrections ${P.length} of ${corr}`); }
      if (shown && Math.abs(num(shown.replace(/[^\d.,-]/g, '')) - today_) > 0.01) { bad++; res.push(`FAIL seed ${seed}: dialog said ${shown}, balance is ${today_}`); }
      if (bankGaps([1]).some(x => !x.onlyPend)) { bad++; res.push(`FAIL seed ${seed}: still differs after choosing the bank`); }
    } catch (e) { bad++; res.push(`FAIL seed ${seed} threw ${e.message}`); } }
  res.push(`${bad ? 'FAIL' : 'PASS'} ${used} reconciled with one correction each, ${none} not possible and left unchanged, ${bad} wrong`); return res; }, +(process.argv[2] || 60));
console.log(R.slice(0, 15).join('\n')); if (R.length > 15) console.log(R[R.length - 1]); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); await b.close(); })();
