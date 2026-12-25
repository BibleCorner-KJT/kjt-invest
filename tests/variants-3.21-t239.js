// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.21: back up some accounts on their own and bring back only those
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const fresh = () => { db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {}; PFROM = {}; };
  const T = today(), D = k => dstr(dnum(T) - k), bal = id => { BALC = {}; PFROM = {}; return Math.round(((acctBalance(id) || {}).balance || 0) * 100) / 100; };
  const snap = id => JSON.stringify(q('SELECT uid, date, kind, amount, payee, account_id, to_account_id, category_id FROM transactions WHERE account_id=? OR to_account_id=? ORDER BY uid', [id, id]));
  const reopen = c => { const x = new SQL.Database(c.export()); c.close(); return x; };
  const setup = () => { fresh();
    run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD'),(2,'Savings','savings','CAD'),(3,'Visa','credit','CAD')");
    for (const i of [1, 2, 3]) run("INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(?,?,?,'Opening',1)", [i, D(90), i === 3 ? 0 : 1000]);
    const food = q("SELECT id FROM categories WHERE kind='out' LIMIT 1")[0].id;
    for (let k = 0; k < 12; k++) run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,created) VALUES(1,?,'out',?,'Shop " + k + "',?,?)", [D(80 - k * 5), 10 + k, food, 10 + k]);
    run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'in',2000,'Pay',50)", [D(40)]);
    run("INSERT INTO transactions(account_id,to_account_id,date,kind,amount,payee,created) VALUES(1,2,?,'transfer',300,'To savings',60)", [D(30)]);
    run("INSERT INTO transactions(account_id,to_account_id,date,kind,amount,payee,created) VALUES(1,3,?,'transfer',120,'Card payment',61)", [D(20)]);
    run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(3,?,'out',55,'Fuel',62)", [D(25)]);
    run("INSERT INTO recurring(account_id,kind,amount,payee,freq,next_date) VALUES(1,'out',80,'Phone','monthly',?)", [D(-5)]); };
  // 1. replace: a big mistake in Chequing is undone, and only there
  setup(); const s1 = snap(1), b1 = bal(1), b2 = bal(2), b3 = bal(3);
  let { c } = acctBackupDb([1]); c = reopen(c);
  ok('The backup file is a KJT Finance database marked as an account backup', isOurDb(c) && isAcctBackup(c) && dbHealth(c).ok);
  ok('…holding only that account', qd(c, 'SELECT COUNT(*) n FROM accounts')[0].n === 1 && qd(c, 'SELECT COUNT(*) n FROM transactions')[0].n === 15 && qd(c, 'SELECT COUNT(*) n FROM acct_peers')[0].n === 2);
  run("DELETE FROM transactions WHERE payee LIKE 'Shop%' AND amount < 15"); run("UPDATE transactions SET amount=9999 WHERE payee='Pay'");
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',777,'Mistake',70)", [D(2)]);
  run("INSERT INTO transactions(account_id,to_account_id,date,kind,amount,payee,created) VALUES(1,2,?,'transfer',50,'Mistaken transfer',71)", [D(1)]);
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(2,?,'in',5,'Interest',72)", [D(1)]);
  ok('Mistakes change Chequing and Savings', bal(1) !== b1 && bal(2) === b2 + 55);
  let st = acctRestoreRun(c, { 1: { how: 'replace', to: 1 } });
  ok('Replace: Chequing is exactly as in the backup', snap(1) === s1 && bal(1) === b1, [bal(1), b1]);
  ok('…Savings keeps its own later entry, only the mistaken transfer left it', bal(2) === b2 + 5, [bal(2), b2]);
  ok('…Visa untouched', bal(3) === b3);
  ok('…counts', st.added === 5 && st.removed === 2 && st.changed === 1, JSON.stringify(st));
  ok('…the removed entries leave a sync note (other devices remove them too), the brought-back ones none', q("SELECT COUNT(*) n FROM sync_tomb WHERE tbl='transactions' AND uid IN (SELECT uid FROM transactions)")[0].n === 0 && q("SELECT COUNT(*) n FROM sync_tomb WHERE tbl='transactions'")[0].n === 2);
  ok('…the repeating payment is still there once', q("SELECT COUNT(*) n FROM recurring WHERE payee='Phone'")[0].n === 1);
  ok('…the books still add up', (() => { BALC = {}; const B = booksCheck(); return !B.bad.length && !B.off.length; })());
  // 2. deleted completely, then brought back
  setup(); const s2 = snap(1), c2b1 = bal(1), c2b2 = bal(2), c2b3 = bal(3); ({ c } = acctBackupDb([1])); c = reopen(c);
  deleteAccountRun(1, 'keep'); ok('Deleted (their side kept): Savings and Visa unchanged', bal(2) === c2b2 && bal(3) === c2b3 && !q('SELECT 1 FROM accounts WHERE id=1').length);
  st = acctRestoreRun(c, { 1: { how: 'back' } }); const nid = st.accts[0];
  ok('Brought back: Chequing has its balance again', bal(nid) === c2b1, [bal(nid), c2b1]);
  ok('…Savings and Visa unchanged (their kept side became the transfer again, not twice)', bal(2) === c2b2 && bal(3) === c2b3, [bal(2), bal(3)]);
  ok('…same entries, same lasting ids', snap(nid) === s2.replace(/"account_id":1,/g, `"account_id":${nid},`).replace(/"to_account_id":1,/g, `"to_account_id":${nid},`));
  setup(); ({ c } = acctBackupDb([1])); c = reopen(c); deleteAccountRun(1, 'all'); const d2 = bal(2), d3 = bal(3);
  st = acctRestoreRun(c, { 1: { how: 'back' } });
  ok('Deleted with its transfers, then brought back: all three balances as before', bal(st.accts[0]) === c2b1 && bal(2) === c2b2 && bal(3) === c2b3 && d2 !== c2b2, [bal(st.accts[0]), bal(2), bal(3)]);
  // 3. keep both: the copy does not change any other account
  setup(); ({ c } = acctBackupDb([1])); c = reopen(c); const k2 = bal(2), k3 = bal(3), k1 = bal(1);
  st = acctRestoreRun(c, { 1: { how: 'new', to: 1 } }); const cp = st.accts[0];
  ok('Keep both: a separate "Chequing (restored)" with the backup\'s balance', q('SELECT name FROM accounts WHERE id=?', [cp])[0].name === 'Chequing (restored)' && bal(cp) === k1, [bal(cp), k1]);
  ok('…and nothing else changes', bal(1) === k1 && bal(2) === k2 && bal(3) === k3);
  ok('…its transfers stay on its side only', q("SELECT COUNT(*) n FROM transactions WHERE account_id=? AND kind='transfer'", [cp])[0].n === 0);
  // 4. two accounts in one file, one left out
  setup(); ({ c } = acctBackupDb([1, 3])); c = reopen(c); const t3 = bal(3);
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(3,?,'out',40,'Later on Visa',80)", [D(1)]);
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',40,'Later on chequing',81)", [D(1)]);
  st = acctRestoreRun(c, { 1: { how: 'replace', to: 1 }, 3: { how: 'skip', to: 3 } });
  ok('Two accounts in the file, Visa left: only Chequing goes back', q("SELECT COUNT(*) n FROM transactions WHERE payee='Later on chequing'")[0].n === 0 && q("SELECT COUNT(*) n FROM transactions WHERE payee='Later on Visa'")[0].n === 1 && bal(3) === t3 - 40);
  // 5. the window
  setup(); ({ c } = acctBackupDb([1])); c = reopen(c); run("INSERT INTO transactions(account_id,to_account_id,date,kind,amount,payee,created) VALUES(1,2,?,'transfer',50,'Mistaken transfer',71)", [D(1)]);
  acctRestoreSheet(c); await W(250); const box = document.querySelector('#sheet .sheet-box'), tx = box.textContent;
  ok('The window: one choice per account, replace by default, keep both offered', box.querySelector('[name=how]').value === 'replace' && /keep both/.test(tx), tx.slice(0, 300));
  ok('…shows the balance after and the other account that changes', /After:/.test(tx) && /Savings: \$1,350\.00 → \$1,300\.00/.test(tx), tx);
  box.querySelector('[name=how]').value = 'skip'; box.querySelector('[name=how]').dispatchEvent(new Event('change', { bubbles: true })); await W(100);
  ok('…"Leave it": nothing chosen', /Nothing chosen/.test(box.textContent));
  box.querySelector('[name=how]').value = 'replace'; box.querySelector('[name=how]').dispatchEvent(new Event('change', { bubbles: true }));
  closeSheet(); await W(300);
  // 6. buttons
  state.tab = 'settings'; render(); await W(200); ok('Settings has "Back up some accounts…"', !!view().querySelector('[data-act=acct-backup]'));
  acctBackupSheet(2); await W(250); const cbs = [...document.querySelectorAll('#sheet [name=a]')];
  ok('From an account: only that one is ticked', cbs.filter(x => x.checked).map(x => +x.value).join() === '2'); closeSheet(); await W(250);

  // 8. from a whole copy of the database (the safety copies): only the chosen account comes back
  setup(); let full = new SQL.Database(db.export()); const fs1 = snap(1), fv = bal(3);
  run("UPDATE transactions SET amount=1 WHERE payee='Fuel'"); run("DELETE FROM transactions WHERE payee='Pay'"); const v3 = bal(3), v2 = bal(2);
  st = acctRestoreRun(full, { 1: { how: 'replace', to: 1 }, 2: { how: 'skip', to: 2 }, 3: { how: 'skip', to: 3 } });
  ok('From a whole copy: Chequing back as it was', snap(1) === fs1);
  ok('…the edit on Visa since then stays (not taken back)', bal(3) === v3 && v3 !== fv && q("SELECT amount FROM transactions WHERE payee='Fuel'")[0].amount === 1, [bal(3), v3, fv]);
  ok('…Savings unchanged', bal(2) === v2);
  acctRestoreSheet(full, { from: 'Dec 1' }); await W(250); ok('…the window starts with every account on "Leave it"', [...document.querySelectorAll('#sheet [name=how]')].every(x => x.value === 'skip') && /The copy of Dec 1 has 3 accounts/.test(document.querySelector('#sheet').textContent)); closeSheet(); await W(250);
  // 9. the daily safety copy
  window.__kept = {}; await autoCopy(); const ls = (await native('fileList', { prefix: 'auto-' })).files.map(x => x.name);
  ok('A safety copy of today is kept', ls.includes('auto-' + today() + '.sqlite'), ls);
  for (const d of ['2026-01-03', '2026-01-20', '2026-02-02', '2026-03-05', '2026-04-01', '2026-05-09', '2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06', '2026-06-07']) window.__kept['auto-' + d + '.sqlite'] = 'x';
  await autoCopy(); const ls2 = (await native('fileList', { prefix: 'auto-' })).files.map(x => x.name.slice(5, 15)).sort();
  ok('…old ones thinned out: last 7 days and the first of the last 4 months', ls2.length === 10 && !ls2.includes('2026-01-03') && ls2.includes('2026-06-01') && ls2.includes('2026-04-01'), ls2.join());
  state.tab = 'settings'; render(); await W(200); ok('Settings has "Safety copies…"', !!view().querySelector('[data-act=copies]'));
  // 7.
  ok('isAcctBackup is false for a whole database', !isAcctBackup(db));
} catch (e) { res.push('FAIL exception ' + e.message + ' ' + e.stack.split('\n').slice(0, 3).join(' | ')); } return res; });
for (const l of R) console.log(l); if (errs.length) console.log('FAIL page errors', errs);
console.log(R.filter(l => l.startsWith('PASS')).length + '/' + R.length); await b.close(); })();
