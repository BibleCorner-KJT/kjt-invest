// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.3: merge two accounts that are really one
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const bal = id => { BALC = {}; const x = acctBalance(id); return x ? x.balance : null; }, n = s => q(s)[0].n;
  db.exec('DELETE FROM transactions; DELETE FROM account_balances; DELETE FROM accounts;');
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Savings Plus','savings','CAD'),(2,'Savings Plus (RBC)','savings','CAD'),(3,'Chequing','chequing','CAD'),(4,'US','chequing','USD')");
  run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2026-01-01',5000,1),(2,'2026-01-01',5000,1),(3,'2026-01-01',1000,1)");
  run("INSERT INTO account_balances(account_id,date,balance,created,compare) VALUES(2,'2026-03-31',5650,2,1)");
  // the same bank lines imported into both, plus one only in each
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created,import_id,bank_ok) VALUES(1,'2026-02-01','in',100,'Interest',2,'ref:r/9:A',2),(2,'2026-02-01','in',100,'INTEREST',3,'ref:r/9:A',2),(1,'2026-02-15','in',50,'Gift',4,NULL,NULL),(2,'2026-03-01','in',200,'Deposit',5,'ref:r/9:B',2)");
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,created) VALUES(3,'2026-03-05','transfer',300,2,6),(1,'2026-03-10','transfer',40,2,7)");
  run("INSERT INTO recurring(account_id,kind,amount,freq,next_date) VALUES(2,'in',10,'monthly','2026-05-01')");
  save(); if (saveTimer) await saveNow(); await W(300);
  const b1 = bal(1), b3 = bal(3);
  mergeAccountSheet(2); await W(250); const box = document.querySelector('#sheet');
  ok('It suggests the account with the closest name (same currency)', box.querySelector('[name=into]').value === '1' && ![...box.querySelectorAll('[name=into] option')].find(o => o.value === '4').selected);
  ok('…and shows what will happen', /Moved into Savings Plus/.test(box.textContent) && /Inboth\(keptonce\)1/.test(box.textContent.replace(/\s+/g, '')) && /Transfersbetweenthetwo\(removed\)1/.test(box.textContent.replace(/\s+/g, '')), box.querySelector('#mg-out').textContent.replace(/\s+/g, ' ').slice(0, 300));
  box.querySelector('[name=into]').value = '4'; box.querySelector('[name=into]').dispatchEvent(new Event('change', { bubbles: true })); await W(100);
  ok('A different currency cannot be merged', box.querySelector('[data-f=go]').disabled, [box.querySelector('[name=into]').value, box.querySelector('#mg-out').textContent.slice(0, 120)].join(' | '));
  box.querySelector('[name=into]').value = '1'; box.querySelector('[name=into]').dispatchEvent(new Event('change', { bubbles: true })); await W(100);
  box.querySelector('[data-f=go]').click(); await W(400); if (saveTimer) await saveNow(); await W(200);
  ok('One account left', n("SELECT COUNT(*) n FROM accounts WHERE id=2") === 0);
  ok('The same bank line is kept once; the one only in the other one moved', n("SELECT COUNT(*) n FROM transactions WHERE import_id='ref:r/9:A'") === 1 && n("SELECT COUNT(*) n FROM transactions WHERE import_id='ref:r/9:B' AND account_id=1") === 1);
  ok('Transfers between the two are gone; the one from Chequing now arrives in the kept account', n("SELECT COUNT(*) n FROM transactions WHERE kind='transfer' AND (account_id=to_account_id)") === 0 && n("SELECT COUNT(*) n FROM transactions WHERE kind='transfer' AND account_id=3 AND to_account_id=1") === 1 && n("SELECT COUNT(*) n FROM transactions WHERE kind='transfer' AND account_id=1 AND to_account_id=2") === 0);
  ok('Chequing\'s balance does not change', bal(3) === b3);
  ok('The kept account: 5000 + 100 + 50 + 200 + 300 = 5650', bal(1) === 5650, bal(1));
  ok('Its bank balance moved over to compare with, and agrees', n("SELECT COUNT(*) n FROM account_balances WHERE account_id=1 AND compare=1") === 1 && reconPeriods(q('SELECT * FROM accounts WHERE id=1')[0]).every(x => x.status === 'ok'));
  ok('The repeating entry moved too', n("SELECT COUNT(*) n FROM recurring WHERE account_id=1") === 1);
  await undo(); await W(300); BALC = {};
  ok('Undo brings both accounts back as they were', n("SELECT COUNT(*) n FROM accounts") === 4 && bal(1) === b1 && n("SELECT COUNT(*) n FROM transactions") === 6, [n("SELECT COUNT(*) n FROM accounts"), bal(1), n("SELECT COUNT(*) n FROM transactions")].join());
  BALC = {}; ok('The books agree', booksCheck().off.length === 0);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
