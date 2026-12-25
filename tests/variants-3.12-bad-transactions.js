// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.12: "transactions that cannot be right": each named, with what is wrong and a fix
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD'),(2,'Savings','savings','CAD')");
  db.exec('DROP TRIGGER IF EXISTS tx_ok_insert');   /* rows from an older version */
  run("INSERT INTO transactions(id,account_id,date,kind,amount,payee,created) VALUES(11,7,'2024-03-02','out',42.5,'Old Grocer',1)");
  run("INSERT INTO transactions(id,account_id,date,kind,amount,payee,to_account_id,created) VALUES(12,1,'2024-03-03','transfer',100,'Move',9,1)");
  run("INSERT INTO transactions(id,account_id,date,kind,amount,payee,created) VALUES(13,1,'2024-03-04','in',-20,'Refund',1)");
  BALC = {}; save();
  const B = badTxs(); ok('All three found, each with its reason', B.length === 3 && /account \(number 7\) was deleted/.test(B.find(b => b.t.id === 11).why[0]) && /account \(number 9\) that was deleted/.test(B.find(b => b.t.id === 12).why.join()) && /below zero/.test(B.find(b => b.t.id === 13).why[0]), JSON.stringify(B.map(b => b.why)));
  const X = checkItems().all; const card = (X || []).find(x => /cannot be right/.test(x.title));
  ok('The warning names them (date, payee, amount, reason) and has a button', card && /Old Grocer/.test(card.sub) && /Refund/.test(card.sub) && /data-act="badtx"/.test(card.btns), card && card.sub);
  badTxSheet(); await W(200); let box = document.querySelector('#sheet .sheet-box');
  ok('The sheet lists the three', box.querySelectorAll('[data-bt]').length === 3);
  let c = box.querySelector('[data-bt="11"]'); c.querySelector('[data-bsel=acct]').value = '1'; c.querySelector('[data-bf=acct]').click(); await W(200);
  ok('Put in its account', q('SELECT account_id a FROM transactions WHERE id=11')[0].a === 1);
  box = document.querySelector('#sheet .sheet-box'); c = box.querySelector('[data-bt="12"]'); c.querySelector('[data-bsel=to]').value = '2'; c.querySelector('[data-bf=to]').click(); await W(200);
  ok('Transfer pointed to an account', q('SELECT to_account_id a FROM transactions WHERE id=12')[0].a === 2);
  box = document.querySelector('#sheet .sheet-box'); box.querySelector('[data-bt="13"] [data-bf=flip]').click(); await W(200);
  const t13 = q('SELECT * FROM transactions WHERE id=13')[0]; ok('Minus money in becomes money out of 20', t13.kind === 'out' && t13.amount === 20);
  ok('Nothing left', badTxs().length === 0);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
