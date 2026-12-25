// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.23: statuses (cleared / reconciled / void), reconcile with a statement locks, sealed accounts, archived years, the bin; Settings as a list; colours
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {};
  const T = today(), D = k => dstr(dnum(T) - k), bal = i => { BALC = {}; PFROM = {}; return (acctBalance(i) || {}).balance; };
  const tries = fn => { try { fn(); return 'ok'; } catch (e) { return e.message; } };
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chq','chequing','CAD'),(2,'Old card','credit','CAD')");
  run("INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(1,?,1000,'Opening',1)", [D(800)]);
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created,bank_ok) VALUES(1,?,'out',100,'Rent',2,1),(1,?,'in',500,'Pay',3,1),(1,?,'out',40,'Cheque',4,NULL),(1,?,'out',20,'Old',5,1)", [D(30), D(20), D(10), D(500)]);
  ok('Three balances: all, cleared by the bank, reconciled', bal(1) === 1340 && /Cleared by the bank: <b>\$1,380\.00<\/b>/.test(acctProof(1)), acctProof(1));
  // void
  txForm(q("SELECT id FROM transactions WHERE payee='Cheque'")[0].id); await W(250); let bx = document.querySelector('#sheet .sheet-box');
  bx.querySelector('[name=clr]').value = 'v'; bx.querySelector('[data-f=save]').click(); await W(300);
  ok('Void: kept and shown crossed out, never counted', bal(1) === 1380 && q("SELECT clr FROM transactions WHERE payee='Cheque'")[0].clr === 'v');
  state.tab = 'accounts'; state.accountId = 1; render(); await W(150); ok('…crossed out in the list', !!view().querySelector('.voidtx'));
  txForm(q("SELECT id FROM transactions WHERE payee='Cheque'")[0].id); await W(250); bx = document.querySelector('#sheet .sheet-box'); bx.querySelector('[name=clr]').value = ''; bx.querySelector('[data-f=save]').click(); await W(300);
  ok('…and back: counted again', bal(1) === 1340);
  // reconcile with a statement
  reconLockSheet(1); await W(250); bx = document.querySelector('#sheet .sheet-box'); bx.querySelector('[name=bal]').value = '1300'; bx.dispatchEvent(new Event('input')); await W(50);
  ok('Reconcile: a statement that does not match the cleared balance cannot lock', bx.querySelector('[data-f=go]').disabled && /\$80\.00 apart/.test(bx.textContent), bx.querySelector('#rlk').textContent);
  bx.querySelector('[name=bal]').value = '1380'; bx.dispatchEvent(new Event('input')); await W(50); ok('…one that matches can', !bx.querySelector('[data-f=go]').disabled);
  bx.querySelector('[data-f=go]').click(); await W(300);
  ok('…the 3 cleared entries are reconciled; the one not cleared stays open', q("SELECT COUNT(*) n FROM transactions WHERE clr='r'")[0].n === 3 && q("SELECT clr FROM transactions WHERE payee='Cheque'")[0].clr == null);
  const rid = q("SELECT id FROM transactions WHERE payee='Rent'")[0].id;
  ok('The database refuses to change a reconciled amount', /locked/.test(tries(() => run('UPDATE transactions SET amount=1 WHERE id=?', [rid]))) && q('SELECT amount FROM transactions WHERE id=?', [rid])[0].amount === 100);
  ok('…or to delete it', /locked/.test(tries(() => run('DELETE FROM transactions WHERE id=?', [rid]))));
  ok('…its category, payee and note can still change', tries(() => run("UPDATE transactions SET note='x', payee='Landlord' WHERE id=?", [rid])) === 'ok');
  ok('…sync from another device can still change it', tries(() => { run('INSERT INTO sync_busy VALUES (1)'); run('UPDATE transactions SET amount=100 WHERE id=?', [rid]); run('DELETE FROM sync_busy'); }) === 'ok');
  txForm(rid); await W(250); bx = document.querySelector('#sheet .sheet-box'); ok('The form says it is locked, with Unlock', /reconciled with a statement/.test(bx.textContent) && !!bx.querySelector('[data-f=unlock]'));
  bx.querySelector('[name=amount]').value = '999'; bx.querySelector('[data-f=save]').click(); await W(300); ok('…saving keeps the amount', q('SELECT amount FROM transactions WHERE id=?', [rid])[0].amount === 100);
  // the account page delete path
  closeSheet(); await W(200);
  // seal
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(2,?,'out',60,'Fuel',9)", [D(40)]);
  run('UPDATE accounts SET sealed=1 WHERE id=2');
  ok('Sealed: no new entry', /locked/.test(tries(() => run("INSERT INTO transactions(account_id,date,kind,amount,payee) VALUES(2,?,'out',5,'x')", [T]))));
  ok('…no transfer into it', /locked/.test(tries(() => run("INSERT INTO transactions(account_id,to_account_id,date,kind,amount,payee) VALUES(1,2,?,'transfer',5,'x')", [T]))));
  ok('…not even its note', /locked/.test(tries(() => run("UPDATE transactions SET note='y' WHERE account_id=2"))));
  run('UPDATE accounts SET sealed=NULL WHERE id=2'); ok('Unsealed: it changes again', tries(() => run("UPDATE transactions SET note='y' WHERE account_id=2")) === 'ok');
  // archive
  run("UPDATE accounts SET archived_to=? WHERE id=1", [D(400)]); BALC = {};
  ok('Archived years: still counted', bal(1) === 1340);
  ok('…locked', /locked/.test(tries(() => run("UPDATE transactions SET amount=1 WHERE payee='Old'"))) && /locked/.test(tries(() => run("INSERT INTO transactions(account_id,date,kind,amount) VALUES(1,?,'out',1)", [D(600)]))));
  state.tab = 'accounts'; state.accountId = 1; render(); await W(150); ok('…left out of the latest list, with a line saying so', !/>Old</.test(view().innerHTML) && /are archived: still counted, locked/.test(view().textContent));
  run('UPDATE accounts SET archived_to=NULL WHERE id=1');
  // the bin
  const cid = q("SELECT id, uid FROM transactions WHERE payee='Cheque'")[0]; run('DELETE FROM transactions WHERE id=?', [cid.id]);
  ok('A deleted entry goes to the bin', q("SELECT COUNT(*) n FROM trash WHERE uid=?", [cid.uid])[0].n === 1 && bal(1) === 1380);
  trashSheet(); await W(250); document.querySelector('#sheet [data-rs]').click(); await W(300);
  ok('…and comes back as it was, same lasting id, out of the bin', q('SELECT COUNT(*) n FROM transactions WHERE uid=?', [cid.uid])[0].n === 1 && bal(1) === 1340 && !q('SELECT 1 FROM trash WHERE uid=?', [cid.uid]).length && !q("SELECT 1 FROM sync_tomb WHERE uid=?", [cid.uid]).length);
  closeSheet(); await W(200);
  // dry runs leave nothing in the bin
  dryRun(() => run("DELETE FROM transactions WHERE payee='Cheque'"), [1]); ok('A preview (dry run) leaves nothing in the bin', !q('SELECT 1 FROM trash').length);
  // settings list
  document.getElementById('settings').click(); await W(300); const items = [...view().querySelectorAll('.setitem b')].map(x => x.textContent);
  ok('Settings: a short list (as Money Manager Ex)', items.length >= 8 && items[0] === 'General' && [...view().children].filter(e => e.style.display !== 'none').length === 1, items.join(', '));
  view().querySelector('[data-sg=data]').click(); await W(300); ok('…each opens on its own page, with ‹ Settings', !!view().querySelector('.setback') && !!view().querySelector('[data-act=trash]') && !!view().querySelector('[data-act=export]') && !view().querySelector('[data-act=history]').offsetParent && !!view().querySelector('[data-act=trash]').offsetParent);
  navBack(); await W(200); ok('…Back returns to the list', !!view().querySelector('.setlist'));
  // colours
  coloursSheet(); await W(250); ok('Colours: parts of Assets and sections of Prices too', /Parts of Assets/.test(document.querySelector('#sheet').textContent) && /Sections of Prices/.test(document.querySelector('#sheet').textContent));
  document.querySelector('[data-col="page:accounts|#d64545"]').click(); await W(200); closeSheet(); await W(200);
  state.tab = 'accounts'; state.accountId = null; render(); await W(100); ok('…the Accounts page takes its colour', view().style.getPropertyValue('--tc') === '#d64545');
} catch (e) { res.push('FAIL exception ' + e.message + ' ' + e.stack.split('\n').slice(0, 3).join(' | ')); } return res; });
for (const l of R) console.log(l); if (errs.length) console.log('FAIL page errors', errs);
console.log(R.filter(l => l.startsWith('PASS')).length + '/' + R.length); await b.close(); })();
