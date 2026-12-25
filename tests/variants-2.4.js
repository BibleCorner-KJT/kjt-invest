// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 2.4: cases around the 2.3 audit findings (estimates, pending vs cleared, signs, grouped undo, precision)
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
p.on('pageerror', e => console.log('PAGEERROR', e.stack.split('\n').slice(0, 2).join(' ')));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(() => { const res = []; try { const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : ''));
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const fresh = () => { db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {}; };
  const acct = (id, type = 'chequing', cur = 'CAD') => run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)', [id, 'A' + id, type, cur]);
  const imp = (id, txs, extra = {}, choose) => { const f = Object.assign({ txs }, extra), pr = prepareImport(f, id, {}); if (choose) pr.rows.forEach((r, i) => choose(r, i)); commitImport(f, id, pr); return pr; };
  // estimate between currencies: unknown until confirmed
  fresh(); acct(1); acct(2, 'chequing', 'USD');
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,to_amount,to_est,created) VALUES(1,'2026-11-02','transfer',100,2,73,1,1)"); BALC = {};
  ok('An estimated amount received is not counted: the balance shows —', acctBalance(2).balance == null && acctBalance(1).balance === -100, JSON.stringify(acctBalance(2)));
  run('UPDATE transactions SET to_est=NULL'); BALC = {};
  ok('…confirmed, it counts', acctBalance(2).balance === 73);
  run('UPDATE transactions SET to_est=2'); BALC = {};
  ok('An amount from before 2.3 that may be an estimate shows — until confirmed (2.9, strict)', acctBalance(2).balance == null);
  // pending vs cleared
  fresh(); acct(1);
  imp(1, [{ date: '2026-11-02', amount: -100, payee: 'A', ref: 'p1' }], { acctId: 'p', balance: 900, balDate: '2026-11-05', opening: 1000, openDate: '2026-11-01' });
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,'2026-11-04','out',30,'Cheque I wrote',?)", [Date.now()]); BALC = {};
  const P = reconPeriods0(q('SELECT * FROM accounts WHERE id=1')[0]), last = P[P.length - 1];
  ok('A cheque not in the bank yet does not make the bank balance a mismatch', last && last.status === 'ok' && Math.abs((last.pendingNet || 0) + 30) < 1e-9, JSON.stringify(last && { s: last.status, pn: last.pendingNet, g: last.gap }));
  ok('…and your own balance still counts it', acctBalance(1).balance === 870, acctBalance(1).balance);
  // whole-unit yen
  fresh(); acct(1, 'chequing', 'JPY'); run("INSERT INTO transactions(account_id,date,kind,amount,created) VALUES(1,'2026-11-02','in',1000,1),(1,'2026-11-03','out',1,2)"); BALC = {};
  ok('Yen: whole units, no decimals shown', acctBalance(1).balance === 999 && !/[.,]\d\d\b/.test(money(999, 'JPY').replace(/,\d{3}/g, '')), money(999, 'JPY'));
  // strict amounts
  ok('An amount with letters inside is refused', moneyNum('12x34') == null || isNaN(moneyNum('12x34')), String(moneyNum('12x34')));
  ok('Two minus signs are refused', moneyNum('--5') == null || isNaN(moneyNum('--5')), String(moneyNum('--5')));
  ok('A normal amount still reads', moneyNum('1,234.56') === 1234.56 && moneyNum('-12.5') === -12.5);
  // sign flip under the same bank id is asked
  fresh(); acct(1); imp(1, [{ date: '2026-11-02', amount: -50, payee: 'S', ref: 's1' }], { acctId: 's' });
  const pr = prepareImport({ txs: [{ date: '2026-11-02', amount: 50, payee: 'S', ref: 's1' }], acctId: 's' }, 1, {});
  ok('Same bank id with the opposite sign: asked, never matched by itself', pr.rows[0].dup === 'maybe', pr.rows[0].dup);
  // grouped undo: all or nothing
  fresh(); acct(1); imp(1, [{ date: '2026-11-02', amount: -10, payee: 'A', ref: 'g1' }, { date: '2026-11-03', amount: -20, payee: 'B', ref: 'g2' }], { acctId: 'g' });
  const u = undoBatch(JSON.parse(q('SELECT changes FROM import_batches')[0].changes)); BALC = {};
  ok('Undo of an untouched import removes all of it', q('SELECT COUNT(*) n FROM transactions')[0].n === 0 && u.done === 2, JSON.stringify(u));
  } catch (e) { res.push('FAIL threw: ' + e.message + ' after ' + res.length); } return res; });
console.log(R.join('\n')); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
