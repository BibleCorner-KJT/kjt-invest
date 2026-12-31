// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.21: one rule for every balance (opening + every entry); old starting points become checks + visible corrections, balances unchanged
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const T = today(), D = k => dstr(dnum(T) - k);
  // random old-style histories with starting points in the middle: every balance on every day must stay the same
  let same = 0, diff = 0, accts = 0, firsts = [];
  for (let seed = 1; seed <= 40; seed++) { let s = seed * 7919; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {}; PFROM = {};
    for (const i of [1, 2, 3]) { run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)', [i, 'A' + i, i === 3 ? 'credit' : 'chequing', i === 2 ? 'USD' : 'CAD']);
      const na = 1 + Math.floor(rnd() * 5); for (let k = 0; k < na; k++) run('INSERT INTO account_balances(account_id,date,balance,note,created,cut) VALUES(?,?,?,?,?,?)', [i, D(Math.floor(400 - k * 80 - rnd() * 60)), Math.round(rnd() * 400000) / 100, 'typed ' + k, 50 + k, rnd() < 0.2 ? 1e12 + k : null]); }
    for (let k = 0; k < 80; k++) { const a = 1 + Math.floor(rnd() * 3), kind = ['in', 'out', 'out', 'transfer'][Math.floor(rnd() * 4)], d = D(Math.floor(rnd() * 420) - 10), amt = Math.round(rnd() * 50000 + 100) / 100;
      if (kind === 'transfer') { const bb = a % 3 + 1; run('INSERT INTO transactions(account_id,to_account_id,date,kind,amount,to_amount,payee,created) VALUES(?,?,?,?,?,?,?,?)', [a, bb, d, kind, amt, (a === 2) !== (bb === 2) ? Math.round(amt * 1.3 * 100) / 100 : null, 'x', 100 + k]); }
      else run('INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(?,?,?,?,?,?)', [a, d, kind, amt, 'p' + k, 100 + k]); }
    const days = [...new Set(q('SELECT date FROM transactions UNION SELECT date FROM account_balances').map(r => r.date).concat([T, D(-15)]))].sort();
    const bal = () => { BALC = {}; PFROM = {}; return [1, 2, 3].map(i => days.map(d => { const r = acctBalance(i, d); return r ? r.balance : null; })); };
    const B0 = bal(); const st = ledgerV2(true); const B1 = bal(); accts += st.accts;
    for (let i = 0; i < 3; i++) for (let k = 0; k < days.length; k++) { if (B0[i][k] === B1[i][k] || Math.abs(B0[i][k] - B1[i][k]) < 0.004) same++; else { diff++; if (firsts.length < 4) firsts.push(`seed ${seed} A${i + 1} ${days[k]} ${B0[i][k]} → ${B1[i][k]}`); } }
    const left = q('SELECT account_id, COUNT(*) n FROM account_balances WHERE compare IS NULL OR compare=0 GROUP BY account_id HAVING n > 1').length;
    if (left) firsts.push(`seed ${seed}: ${left} accounts still with starting points in the middle (${st.kept.join()})`);
    const again = ledgerV2(true); if (again.corr) firsts.push(`seed ${seed}: running it again added ${again.corr}`); }
  ok(`Old starting points → checks + visible corrections: ${same} balances on every day of 40 random histories unchanged`, !diff && same > 3000, diff + ' differ');
  for (const f of firsts) ok(f, false);
  ok('Every account now has one opening balance only (' + accts + ' converted)', accts > 50);
  // the account page shows the arithmetic
  state.tab = 'accounts'; state.accountId = 1; render(); await W(200); const PR = [...view().querySelectorAll('.proof')], pr = PR.find(x => /Opening .* = .*✓/.test(x.textContent)) || PR[0];
  ok('The account page shows: opening + in − out ± transfers ± corrections = balance ✓', pr && /Opening .* = .*✓/.test(pr.textContent), pr && pr.textContent);
  // typing a balance later: a check + one correction if you say yes
  db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {}; PFROM = {};
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chq','chequing','CAD')"); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',100,'Shop',5)", [D(20)]);
  balanceForm(1); await W(250); let bx = document.querySelector('#sheet .sheet-box'); bx.querySelector('[name=date]').value = D(10); bx.querySelector('[name=balance]').value = '900'; bx.querySelector('[data-f=save]').click(); await W(400);
  BALC = {}; ok('No opening yet: the balance typed sets the opening before the first entry, so it all adds up to it', (acctBalance(1) || {}).balance === 900 && q('SELECT date, balance FROM account_balances')[0].balance === 1000 && q('SELECT date FROM account_balances')[0].date === D(21), JSON.stringify(q('SELECT date,balance FROM account_balances')));
  balanceForm(1); await W(250); bx = document.querySelector('#sheet .sheet-box'); bx.querySelector('[name=date]').value = D(5); bx.querySelector('[name=balance]').value = '850'; bx.querySelector('[data-f=save]').click(); await W(600);
  const dl = document.getElementById('dlg'); ok('A later balance that differs: asks to add one correction of −$50.00', !dl.hidden && /correction of -?−?\$50\.00/.test(dl.textContent), dl.textContent); dl.querySelector('[data-y]').click(); await W(400);
  BALC = {}; ok('…yes: the balance is 850, one opening only, the typed one a check', (acctBalance(1) || {}).balance === 850 && q('SELECT COUNT(*) n FROM account_balances WHERE compare IS NULL')[0].n === 1 && q("SELECT COUNT(*) n FROM transactions WHERE payee='Balance correction' AND kind='out' AND amount=50")[0].n === 1);
  balanceForm(1); await W(250); bx = document.querySelector('#sheet .sheet-box'); bx.querySelector('[name=date]').value = D(1); bx.querySelector('[name=balance]').value = '850'; bx.querySelector('[data-f=save]').click(); await W(500);
  ok('A balance that matches: no question, "it matches"', document.getElementById('dlg').hidden && /matches/.test(document.getElementById('toast').textContent));
} catch (e) { res.push('FAIL exception ' + e.message + ' ' + e.stack.split('\n').slice(0, 3).join(' | ')); } return res; });
for (const l of R) console.log(l); if (errs.length) console.log('FAIL page errors', errs);
console.log(R.filter(l => l.startsWith('PASS')).length + '/' + R.length); await b.close(); })();
