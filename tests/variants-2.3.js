// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 2.3: more cases around the 2.2 follow-up findings
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
p.on('pageerror', e => console.log('PAGEERROR', e.stack.split('\n').slice(0, 2).join(' ')));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(() => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : ''));
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const fresh = () => { db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {}; };
  const acct = (id, type = 'chequing', cur = 'CAD') => run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)', [id, 'A' + id, type, cur]);
  const imp = (id, txs, extra = {}, choose) => { const f = Object.assign({ txs }, extra), pr = prepareImport(f, id, {}); if (choose) pr.rows.forEach((r, i) => choose(r, i)); commitImport(f, id, pr); return pr; };
  // changed payload under the same bank id
  fresh(); acct(1); imp(1, [{ date: '2026-11-02', amount: -100, payee: 'Shop', ref: '1' }], { acctId: 'b' });
  let pr = imp(1, [{ date: '2026-11-02', amount: -101, payee: 'Shop', ref: '1' }], { acctId: 'b' }, r => { r.same = true; });
  ok('Same bank id, new amount, "the same": the line takes the file\'s version', pr.rows[0].conflict && q('SELECT COUNT(*) n FROM transactions')[0].n === 1 && q('SELECT amount FROM transactions')[0].amount === 101);
  fresh(); acct(1); imp(1, [{ date: '2026-11-02', amount: -100, payee: 'Shop', ref: '1' }], { acctId: 'b' });
  imp(1, [{ date: '2026-11-02', amount: -101, payee: 'Shop', ref: '1' }], { acctId: 'b' }, r => { r.include = true; });
  ok('…"both real": both kept, each with its own id', q('SELECT COUNT(*) n FROM transactions')[0].n === 2 && new Set(q('SELECT import_id FROM transactions').map(r => r.import_id)).size === 2);
  // same id-less file twice: asked; "the same" adds nothing
  fresh(); acct(1); imp(1, [{ date: '2026-11-02', amount: -40, payee: 'Cafe' }]);
  pr = imp(1, [{ date: '2026-11-02', amount: -40, payee: 'Cafe' }], {}, r => { r.same = true; });
  ok('A file without bank ids imported again: asked, "the same" adds nothing', pr.rows[0].dup === 'maybe' && pr.rows[0].fp && q('SELECT COUNT(*) n FROM transactions')[0].n === 1);
  // opening not used when history exists
  fresh(); acct(1); run("INSERT INTO transactions(account_id,date,kind,amount,created) VALUES(1,'2026-10-15','in',300,1)");
  imp(1, [{ date: '2026-11-02', amount: -100, payee: 'X', ref: 'o1' }], { opening: 1000, acctId: 'o' }); BALC = {};
  ok('Opening balance from a file is not used when the account has older entries', !q("SELECT 1 FROM account_balances WHERE note LIKE 'Opening%'").length && acctBalance(1).balance === 200);
  fresh(); acct(1); imp(1, [{ date: '2026-11-02', amount: -100, payee: 'X', ref: 'o1' }], { opening: 1000, openDate: '2026-11-01', acctId: 'o' }); BALC = {};
  ok('…and used on a new account, on its own date', q("SELECT date FROM account_balances WHERE note LIKE 'Opening%'")[0].date === '2026-11-01' && acctBalance(1).balance === 900);
  // confirmed own entry keeps its typed day
  fresh(); acct(1); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,'2026-11-02','out',55,'Shop',1)");
  imp(1, [{ date: '2026-11-04', amount: -55, payee: 'Shop', ref: 'k1' }], { acctId: 'k' });
  const t = q('SELECT * FROM transactions')[0]; ok('Confirmed: the bank\'s day counts, your typed day is kept', t.date === '2026-11-04' && t.plan_date === '2026-11-02', JSON.stringify([t.date, t.plan_date]));
  // undo after an edit leaves it; undo dry run reports kept
  fresh(); acct(1); imp(1, [{ date: '2026-11-02', amount: -100, payee: 'A', ref: 'u1' }, { date: '2026-11-03', amount: -20, payee: 'B', ref: 'u2' }], { acctId: 'u' });
  run("UPDATE transactions SET note='mine' WHERE payee='A'"); const r = undoBatch(Object.assign(JSON.parse(q('SELECT changes FROM import_batches')[0].changes), {}));
  ok('Undo: the edited line stays, the other goes', r.done === 1 && r.kept === 1 && q('SELECT payee FROM transactions').map(x => x.payee).join() === 'A');
  // three decimals
  fresh(); acct(1, 'chequing', 'KWD'); run("INSERT INTO transactions(account_id,date,kind,amount,created) VALUES(1,'2026-11-02','in',1.234,1),(1,'2026-11-03','out',0.001,2)"); BALC = {};
  ok('Dinars keep 3 decimals', acctBalance(1).balance === 1.233, acctBalance(1).balance);
  // rejected lines kept in the record
  fresh(); acct(1); const rows = csvRows('Date,Description,Amount\n2026-11-02,Shop,abc\n2026-02-30,Bad date,-5\n2026-11-03,Ok,-50'); const pc = csvToTxs(rows, guessCsv(rows));
  commitImport(pc, 1, prepareImport(pc, 1, {}));
  ok('Unreadable lines listed and kept in the import record', pc.rejected.length === 2 && q("SELECT COUNT(*) n FROM bank_lines WHERE status LIKE 'could not be read%'")[0].n === 2 && q("SELECT COUNT(*) n FROM bank_lines WHERE status='added'")[0].n === 1);
  // estimated amount received flagged
  fresh(); acct(1); acct(2, 'chequing', 'USD'); run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,to_amount,to_est,created) VALUES(1,'2026-11-02','transfer',100,2,70,1,1)");
  ok('An estimated amount received is listed in To check', checkItems().all.some(x => /^fxleg/.test(x.key)));
  // bank confirms the arriving leg: estimate cleared, its day and amount
  imp(2, [{ date: '2026-11-04', amount: 71, payee: 'Transfer', ref: 'z1' }], { acctId: 'zz' }, r => { r.same = true; });
  const tt = q("SELECT * FROM transactions WHERE kind='transfer'")[0]; ok('The bank confirms it: real amount and day, no longer an estimate', tt.to_amount === 71 && tt.to_date === '2026-11-04' && !tt.to_est, JSON.stringify([tt.to_amount, tt.to_date, tt.to_est]));
  // reused id: legacy and new
  fresh(); acct(1); acct(2); let refused = false; try { run("INSERT INTO transactions(account_id,date,kind,amount) VALUES(7,'2026-11-02','out',5)"); } catch (e) { refused = true; }
  ok('The database refuses a transaction in an account that does not exist', refused);
  return res; });
R.forEach(l => console.log(l)); console.log(R.filter(l => l.startsWith('PASS')).length + '/' + R.length + ' passed');
await b.close(); })();
