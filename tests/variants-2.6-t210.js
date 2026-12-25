// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 2.6: transfers between your own accounts are never income or spending
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
p.on('pageerror', e => console.log('PAGEERROR', e.stack.split('\n').slice(0, 2).join(' ')));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(() => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const fresh = () => { db = new SQL.Database(); prepareDb(); clearCats(); run("INSERT OR REPLACE INTO fx(currency,per_eur) VALUES('CAD',1.5),('USD',1.1)"); loadFx(); BALC = {}; };
  const acct = (id, type = 'chequing', cur = 'CAD') => run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)', [id, 'A' + id, type, cur]);
  const imp = (id, txs, extra = {}, choose) => { const f = Object.assign({ txs }, extra), pr = prepareImport(f, id, {}); if (choose) pr.rows.forEach((r, i) => choose(r, i)); commitImport(f, id, pr); BALC = {}; return pr; };
  const n = sql => q(sql)[0].n;
  fresh(); acct(1); acct(2, 'savings');
  imp(1, [{ date: '2026-11-02', amount: -50, payee: 'Online transfer to 1234', ref: 'a1' }], { acctId: 'a' });
  const t = q('SELECT * FROM transactions')[0], S = spendBy('2026-11-01', '2026-11-30');
  ok('A bank line saying "transfer" with no other side is counted as a transfer, not spending', t.category_id === transferCat() && S.moneyOut === 0 && S.total === 0, JSON.stringify([t.category_id, S.moneyOut, S.total]));
  imp(2, [{ date: '2026-11-06', amount: 50, payee: 'Transfer from chequing', ref: 'b1' }], { acctId: 'b' });
  ok('Its other side imported 4 days later: one transfer, both balances right', n("SELECT COUNT(*) n FROM transactions") === 1 && n("SELECT COUNT(*) n FROM transactions WHERE kind='transfer'") === 1 && acctBalance(1).balance === -50 && acctBalance(2).balance === 50);
  fresh(); acct(1); acct(2, 'savings');
  imp(1, [{ date: '2026-11-02', amount: -80, payee: 'Shop', ref: 'a1' }], { acctId: 'a' });
  imp(2, [{ date: '2026-11-07', amount: 80, payee: 'Deposit', ref: 'b1' }], { acctId: 'b' });
  ok('Same amount 5 days apart with no transfer sign: not joined', n("SELECT COUNT(*) n FROM transactions WHERE kind='transfer'") === 0);
  fresh(); acct(1); acct(2, 'chequing', 'USD');
  imp(1, [{ date: '2026-11-02', amount: -100, payee: 'Transfer to USD account', ref: 'a1' }], { acctId: 'a' });
  imp(2, [{ date: '2026-11-04', amount: 72.9, payee: 'Transfer from CAD', ref: 'b1' }], { acctId: 'b' });
  const x = q('SELECT * FROM transactions');
  ok('Between currencies at about the rate: one transfer with the real amount received', x.length === 1 && x[0].kind === 'transfer' && x[0].to_amount === 72.9 && acctBalance(2).balance === 72.9 && acctBalance(1).balance === -100, JSON.stringify(x.map(r => [r.kind, r.amount, r.to_amount])));
  fresh(); acct(1); acct(2, 'chequing', 'USD');
  imp(1, [{ date: '2026-11-02', amount: -100, payee: 'Transfer', ref: 'a1' }], { acctId: 'a' });
  imp(2, [{ date: '2026-11-03', amount: 50, payee: 'Transfer', ref: 'b1' }], { acctId: 'b' });
  ok('…far from the rate: not joined', n("SELECT COUNT(*) n FROM transactions WHERE kind='transfer'") === 0);
  // existing data: pairs in the app, linked from To check
  fresh(); acct(1); acct(2, 'savings');
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created,uid) VALUES(1,'2026-11-02','out',300,'TFR to savings',1,'u1'),(2,'2026-11-05','in',300,'TFR from chequing',2,'u2')"); BALC = {};
  ok('Already in the app: found as a transfer pair (5 days apart, says transfer)', findTransfers().filter(p => p.likely).length === 1);
  const L = findTransfers()[0]; linkTransfer(L.o, L.i); BALC = {};
  ok('…linked: balances unchanged', acctBalance(1).balance === -300 && acctBalance(2).balance === 300 && n("SELECT COUNT(*) n FROM transactions") === 1);
  // cash flow totals leave halves out
  fresh(); acct(1); run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,created) VALUES(1,?,'out',40,'Transfer',?,1),(1,?,'out',10,'Cafe',NULL,2)", [today(), transferCat(), today()]);
  state.tab = 'money'; state.msec = 'tx'; render();
  ok('Cash flow: Out is spending only; the transfer is shown apart', TXSHOWN.out === 10 && /Transfers between your accounts/.test(document.getElementById('view').textContent), TXSHOWN.out);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
