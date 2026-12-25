// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.3: deleting an account is always allowed; you choose what happens to transfers with your other accounts
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const bal = id => { BALC = {}; const x = acctBalance(id); return x ? x.balance : null; }, n = s => q(s)[0].n;
  const setup = () => { db.exec('DELETE FROM transactions; DELETE FROM account_balances; DELETE FROM accounts;'); BALC = {};
    run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD'),(2,'Old savings','savings','CAD'),(3,'US','chequing','USD')");
    run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2026-01-01',1000,1),(2,'2026-01-01',5000,1)");
    run("INSERT INTO transactions(account_id,date,kind,amount,created,import_id) VALUES(2,'2026-02-01','out',50,2,'ref:s:1')");
    run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,to_date,created,import_id,import_id2) VALUES(2,'2026-03-01','transfer',700,1,'2026-03-03',3,'ref:s:2','ref:c:9')");
    run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,created) VALUES(1,'2026-04-01','transfer',200,2,4)"); BALC = {}; save(); };
  setup(); if (saveTimer) await saveNow(); await W(300); const c0 = bal(1);
  ok('Before: chequing has the two transfers', c0 === 1500, c0);
  deleteAccountSheet(2); await W(200); let box = document.querySelector('#sheet');
  ok('Delete is offered, with the three choices and what they do', /Delete Old savings\?/.test(box.textContent) && box.querySelectorAll('[name=how]').length === 4 && /Keep their side/.test(box.textContent) && /merge them/.test(box.textContent));
  box.querySelector('[data-f=go]').click(); await W(400); if (saveTimer) await saveNow(); await W(200);
  ok('Deleted (keep their side): the account and its own lines are gone', !n("SELECT COUNT(*) n FROM accounts WHERE id=2") === false ? false : n("SELECT COUNT(*) n FROM accounts WHERE id=2") === 0 && n("SELECT COUNT(*) n FROM transactions WHERE account_id=2 OR to_account_id=2") === 0);
  ok('…chequing\'s balance does not change', bal(1) === c0, bal(1));
  const kin = q("SELECT * FROM transactions WHERE account_id=1 AND kind='in'")[0], kout = q("SELECT * FROM transactions WHERE account_id=1 AND kind='out'")[0];
  ok('…the 700 that arrived stays as money in, on the day it arrived, with its bank id', kin && kin.amount === 700 && kin.date === '2026-03-03' && kin.import_id === 'ref:c:9' && /Old savings \(deleted account\)/.test(kin.note));
  ok('…and counts as a transfer, not income', kin.category_id === transferCat() && kout.category_id === transferCat() && spendBy('2026-01-01', '2026-12-31').total === 0);
  await undo(); await W(300); BALC = {};
  ok('Undo brings it all back', n("SELECT COUNT(*) n FROM accounts WHERE id=2") === 1 && n("SELECT COUNT(*) n FROM transactions WHERE kind='transfer'") === 2 && bal(1) === c0 && bal(2) === 5000 - 50 - 700 + 200, [n("SELECT COUNT(*) n FROM accounts WHERE id=2"), bal(1), bal(2)].join());
  setup(); deleteAccountSheet(2); await W(200); box = document.querySelector('#sheet'); box.querySelector('[name=how][value=all]').checked = true; box.dispatchEvent(new Event('change')); box.querySelector('[data-f=go]').click(); await W(400);
  ok('Delete them too: the transfers go, chequing changes by them (1000)', bal(1) === 1000 && n("SELECT COUNT(*) n FROM transactions") === 0, bal(1));
  setup(); deleteAccountSheet(2); await W(200); box = document.querySelector('#sheet'); box.querySelector('[name=how][value=close]').checked = true; box.dispatchEvent(new Event('change')); box.querySelector('[data-f=go]').click(); await W(400);
  ok('Or close it instead, as before', q("SELECT status FROM accounts WHERE id=2")[0].status === 'closed');
  // no transfers: simple delete
  setup(); run("DELETE FROM transactions WHERE kind='transfer'"); save(); deleteAccountSheet(2); await W(200); box = document.querySelector('#sheet');
  ok('No transfers: a plain "Delete?"', box.querySelectorAll('[name=how]').length === 0); box.querySelector('[data-f=go]').click(); await W(300);
  ok('…deleted', n("SELECT COUNT(*) n FROM accounts WHERE id=2") === 0);
  BALC = {}; ok('The books agree afterwards', booksCheck().off.length === 0);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
