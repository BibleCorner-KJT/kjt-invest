// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.0: the double-entry journal: balanced entries enforced by the database, balances from the journal = the app's
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 400, height: 900 } });
const errs = []; const open = async port => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort()); await p.goto(`http://localhost:${port}/index.html`); await p.waitForTimeout(1300); return p; };
const p = await open(8765);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const fresh = () => { db = new SQL.Database(); prepareDb(); syncMeta(); clearCats(); run("INSERT OR REPLACE INTO fx(currency,per_eur) VALUES('CAD',1.5),('USD',1.1),('KWD',0.33),('JPY',160)"); loadFx(); BALC = {}; };
  const acct = (id, type = 'chequing', cur = 'CAD') => run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)', [id, 'A' + id, type, cur]);
  const B = () => { BALC = {}; return booksCheck(); };
  fresh(); acct(1); acct(2, 'savings'); acct(3, 'credit'); acct(4, 'chequing', 'USD'); acct(5, 'chequing', 'KWD'); acct(6, 'chequing', 'JPY'); acct(7, 'cash');
  run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2026-10-01',1000,1),(3,'2026-10-01',200,1),(5,'2026-10-01',10.5,1)");
  run("INSERT INTO account_balances(account_id,date,balance,created,compare) VALUES(1,'2026-10-20',5,1,1)");
  const c = q("SELECT id FROM categories WHERE parent_id IS NOT NULL LIMIT 1")[0].id;
  run("INSERT INTO transactions(account_id,date,kind,amount,category_id,created) VALUES(1,'2026-10-02','out',12.5,?,2),(1,'2026-10-03','in',100,NULL,3),(3,'2026-10-03','out',40,?,4),(5,'2026-10-04','out',1.234,NULL,5),(6,'2026-10-04','in',5000,NULL,6)", [c, c]);
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,to_date,created) VALUES(1,'2026-10-04','transfer',250,2,'2026-10-06',7),(1,'2026-10-04','transfer',60,3,NULL,8),(1,'2026-10-05','transfer',20,7,NULL,9)");
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,to_amount,created) VALUES(1,'2026-10-05','transfer',100,4,73,10),(4,'2026-10-06','transfer',10,5,3.071,11)");
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,to_amount,to_est,created) VALUES(1,'2026-10-06','transfer',50,4,36,1,12)");
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,transit,created) VALUES(1,'2026-10-07','transfer',30,2,1,13),(2,'2026-10-07','transfer',15,1,2,14)");
  run("INSERT INTO transactions(account_id,date,kind,amount,nobal,created) VALUES(1,'2026-10-08','out',999,1,15)");
  run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(2,'2026-10-15',400,16)");
  let X = B();
  ok('Every entry adds up, in each currency', X.bad.length === 0 && X.trial.every(t => t.s === 0), JSON.stringify(X.trial));
  ok('Balances from the journal = the app\'s (CAD, credit, USD, KWD, JPY, cash, transfers, in transit, starting points)', X.off.length === 0, JSON.stringify(X.off.map(x => [x.a.name, x.theirs, x.mine])));
  ok('…the one with an estimate shows — on both sides, "cannot be checked"', X.unv.length === 1 && X.unv[0].a.id === 4);
  ok('In transit is its own account in the books', q("SELECT SUM(amt) s FROM postings WHERE acct='T'")[0].s === 1500, q("SELECT SUM(amt) s FROM postings WHERE acct='T'")[0].s);
  ok('Exchange holds both currencies (CAD +, USD −)', q("SELECT COUNT(DISTINCT cur) n FROM postings WHERE acct='X'")[0].n >= 2);
  // the database refuses an unbalanced entry
  let refused = false; try { db.exec('BEGIN'); run("INSERT INTO journal(kind,ref,src,day,sealed) VALUES('tx','x','x','2026-10-01',0)"); const jid = q('SELECT last_insert_rowid() id')[0].id; run("INSERT INTO postings(jid,acct,cur,amt,k) VALUES(?,'A:1','CAD',100,'x'),(?,'E','CAD',-90,'x')", [jid, jid]); run('UPDATE journal SET sealed=1 WHERE id=?', [jid]); db.exec('COMMIT'); } catch (e) { refused = /does not balance/.test(e.message); db.exec('ROLLBACK'); }
  ok('The database refuses an entry that does not add up', refused);
  refused = false; try { run("UPDATE postings SET amt=amt+1 WHERE id=(SELECT MIN(id) FROM postings)"); } catch (e) { refused = /cannot be changed/.test(e.message); }
  ok('…and any change to a sealed entry', refused);
  // kept in step
  run("UPDATE transactions SET amount=13.5 WHERE created=2"); run("DELETE FROM transactions WHERE created=3"); run("INSERT INTO transactions(account_id,date,kind,amount,created) VALUES(2,'2026-10-20','in',7,20)");
  X = B(); ok('Edits, deletions and new entries: the journal follows, still equal', X.off.length === 0 && X.bad.length === 0 && X.n === q('SELECT COUNT(*) n FROM transactions WHERE nobal IS NULL OR nobal=0')[0].n, JSON.stringify(X.off.map(x => [x.a.name, x.theirs, x.mine])));
  run("UPDATE account_balances SET balance=1200 WHERE account_id=1 AND (compare IS NULL)"); X = B();
  ok('A starting balance changed: the journal follows', X.off.length === 0 && Math.abs(jBalance(1, today()) - acctBalance(1).balance) < 0.005);
  run("UPDATE transactions SET to_est=NULL"); X = B(); ok('An estimate confirmed: now checked and equal', X.unv.length === 0 && X.off.length === 0);
  run("UPDATE transactions SET to_amount=21 WHERE created=9"); X = B();
  ok('A same-currency transfer where more arrived than left is listed (Differences)', X.bad.length === 1 && X.diffs.length === 1);
  run("UPDATE accounts SET currency='EUR' WHERE id=7"); run("INSERT OR REPLACE INTO fx(currency,per_eur) VALUES('EUR',1)"); X = B();
  ok('An account\'s currency changed: the journal is rebuilt', X.off.length === 0, JSON.stringify(X.off.map(x => [x.a.name, x.theirs, x.mine])));
  // transactions themselves untouched
  const before = JSON.stringify(q('SELECT * FROM transactions ORDER BY id')); journalSync(true); ok('Building the journal changes nothing in your transactions', JSON.stringify(q('SELECT * FROM transactions ORDER BY id')) === before);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n'));
console.log(errs.length ? 'PAGEERRORS ' + errs.slice(0, 3).join(' | ') : ''); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
