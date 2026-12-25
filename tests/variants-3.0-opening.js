// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.0: the opening balance worked out from the balance the bank shows; new accounts ask for it
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const fresh = () => { db = new SQL.Database(); prepareDb(); syncMeta(); clearCats(); run("INSERT OR REPLACE INTO fx(currency,per_eur) VALUES('CAD',1.5),('USD',1.1)"); loadFx(); BALC = {}; };
  const bal = id => { BALC = {}; return acctBalance(id).balance; };
  fresh(); run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chq','chequing','CAD'),(2,'Visa','credit','CAD'),(3,'Sav','savings','CAD')");
  run("INSERT INTO transactions(account_id,date,kind,amount,created) VALUES(1,'2026-03-05','in',2500,1),(1,'2026-04-02','out',312.45,2),(1,'2026-06-10','out',88.1,3),(2,'2026-05-01','out',120,4),(2,'2026-05-20','out',30.5,5)");
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,created) VALUES(1,'2026-07-01','transfer',500,3,6),(1,'2026-08-01','transfer',100,2,7)");
  // chequing: bank shows 4,321.09 today
  openingSheet(1); await W(200); let box = document.querySelector('#sheet');
  const inp = box.querySelector('[name=target]'); inp.value = '4,321.09'; inp.dispatchEvent(new Event('input', { bubbles: true })); await W(150);
  ok('The screen shows the opening balance needed and today\'s balance', /Opening balance, Mar 4, 2026/.test(box.textContent) && /4,321\.09/.test(box.textContent), box.querySelector('#op-out').textContent.slice(0, 160));
  box.querySelector('[data-f=go]').click(); await W(300);
  ok('Chequing: everything now adds up to exactly what the bank shows', bal(1) === 4321.09, bal(1));
  ok('…the opening balance sits the day before the first transaction', q("SELECT date, balance FROM account_balances WHERE account_id=1")[0].date === '2026-03-04' && Math.abs(q("SELECT balance FROM account_balances WHERE account_id=1")[0].balance - (4321.09 - 2500 + 312.45 + 88.1 + 500 + 100)) < 1e-9);
  // credit card: owes 400 today
  const P = openingPlan(2, 400, today()); openingApply(P, false);
  ok('Credit card: typed as owed (400): the balance shows −400', bal(2) === -400, bal(2));
  // again with a different number: replaces, not adds
  openingApply(openingPlan(1, 5000, today()), false);
  ok('Set again: the opening balance is replaced, not added twice', bal(1) === 5000 && q("SELECT COUNT(*) n FROM account_balances WHERE account_id=1")[0].n === 1);
  // a balance on a statement's date, not today
  openingApply(openingPlan(1, 3000, '2026-06-30'), false);
  ok('From a statement\'s date: the balance that day is exactly it', (acctBalance(1, '2026-06-30') || {}).balance === 3000);
  // a later bank balance that sets the balance: told, and compared instead when you say so
  run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(3,'2026-09-01',777,9)");
  const P3 = openingPlan(3, 600, today());
  ok('A later bank balance that sets the balance is pointed out', P3.later.length === 1);
  openingApply(P3, true); ok('…chosen to compare with it instead: the opening balance is used, the later one is still compared', bal(3) === 600 && q("SELECT compare FROM account_balances WHERE date='2026-09-01'")[0].compare === 1 && reconPeriods(q('SELECT * FROM accounts WHERE id=3')[0]).length >= 1);
  // a transfer between currencies with no amount yet: refused, explained
  run("INSERT INTO accounts(id,name,type,currency) VALUES(4,'US','chequing','USD')"); run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,created) VALUES(1,'2026-09-02','transfer',100,4,10)");
  ok('An amount not known yet (—): explained, nothing changed', !!openingPlan(4, 50, today()).err);
  // journal agrees
  BALC = {}; const Bk = booksCheck(); ok('The books agree after it', Bk.off.length === 0 && Bk.bad.length === 0, JSON.stringify(Bk.off.map(x => [x.a.name, x.theirs, x.mine])));
  // new account asks for the opening balance and its date
  accountForm(); await W(200); box = document.querySelector('#sheet');
  ok('A new account asks for the opening balance and its day', !!box.querySelector('[name=balance]') && !!box.querySelector('[name=open_day]') && /Opening balance/.test(box.textContent), [!!box.querySelector('[name=balance]'), !!box.querySelector('[name=open_day]'), /Opening balance/.test(box.textContent)].join());
  box.querySelector('[name=name]').value = 'New savings'; box.querySelector('[name=balance]').value = '1,000'; box.querySelector('[name=open_day]').value = '2026-01-31';
  box.querySelector('[data-f=save]').click(); await W(300);
  const na = q("SELECT * FROM accounts WHERE name='New savings'")[0], nb = na && q('SELECT * FROM account_balances WHERE account_id=?', [na.id])[0];
  ok('…saved on its day', nb && nb.date === '2026-01-31' && nb.balance === 1000 && nb.note === 'Opening balance', nb && JSON.stringify(nb));
  // the walk-through: "are my balances right?"
  fresh(); run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chq','chequing','CAD'),(2,'Visa','credit','CAD'),(3,'Sav','savings','CAD')");
  run("INSERT INTO transactions(account_id,date,kind,amount,created) VALUES(1,'2026-03-05','in',2500,1),(1,'2026-04-02','out',312.45,2),(2,'2026-05-01','out',120,4),(3,'2026-05-02','in',50,5)");
  state.tab = 'check'; render();
  ok('To check points out accounts with no opening balance', /3 accounts have no opening balance/.test(document.getElementById('view').textContent));
  balancesCheckSheet(); await W(200); box = document.querySelector('#sheet');
  ok('Every account is listed with its balance today', box.querySelectorAll('.txn[data-aid]').length === 3 && /2,187\.55/.test(box.textContent));
  box.querySelector('[data-ok="3"]').click(); box.querySelector('[data-no="1"]').click(); box.querySelector('[data-no="2"]').click(); await W(100);
  const t1 = box.querySelector('[name=t1]'); t1.value = '9,000.00'; t1.dispatchEvent(new Event('input', { bubbles: true }));
  const t2 = box.querySelector('[name=t2]'); t2.value = '275.10'; t2.dispatchEvent(new Event('input', { bubbles: true })); await W(150);
  ok('…each "not right" one shows the opening balance it will get', /Opening balance Mar 4, 2026: \$6,812\.45/.test(box.textContent) && box.querySelector('[data-f=go]').textContent === 'Set 2 opening balances', box.querySelector('[data-f=go]').textContent);
  box.querySelector('[data-f=go]').click(); await W(300);
  ok('After it: each account shows what the bank shows; the right one is untouched', bal(1) === 9000 && bal(2) === -275.1 && bal(3) === 50, [bal(1), bal(2), bal(3)].join());
  BALC = {}; ok('…and the books agree', booksCheck().off.length === 0);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
