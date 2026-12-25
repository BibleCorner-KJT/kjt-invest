// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 2.6: bank files byte for byte, the database refuses a second copy of a bank id, the books checked by double entry
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
p.on('pageerror', e => console.log('PAGEERROR', e.stack.split('\n').slice(0, 2).join(' ')));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const fresh = () => { db = new SQL.Database(); prepareDb(); clearCats(); run("INSERT OR REPLACE INTO fx(currency,per_eur) VALUES('CAD',1.5),('USD',1.1)"); loadFx(); BALC = {}; };
  const acct = (id, type = 'chequing', cur = 'CAD') => run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)', [id, 'A' + id, type, cur]);
  const n = sql => q(sql)[0].n;
  // a real OFX file, through the same path as the app (the file picker answers with it)
  const ofx = 'OFXHEADER:100\nDATA:OFXSGML\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>CAD<BANKACCTFROM><BANKID>1<ACCTID>99</BANKACCTFROM><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261102<TRNAMT>-12.34<FITID>X1<NAME>Café Été</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>87.66<DTASOF>20261102</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>\r\n';
  const raw = new TextEncoder().encode(ofx), b64 = bytesToB64(raw);
  fresh(); acct(1); run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2026-11-01',100,1)");
  const nat0 = native; window.native = async (cmd, a) => cmd === 'importDb' ? { b64, name: 'statement.ofx' } : nat0(cmd, a);
  await bankImport(1); await new Promise(r => setTimeout(r, 400));
  const go = document.querySelector('#sheet [data-f=go]'); if (go) go.click(); await new Promise(r => setTimeout(r, 600));
  window.native = nat0;
  const f = q('SELECT * FROM bank_files')[0];
  ok('The bank file is kept byte for byte, with its name', f && f.b64 === b64 && f.name === 'statement.ofx' && f.size === raw.length, f && [f.name, f.size, raw.length].join());
  const bt = JSON.parse(q('SELECT changes FROM import_batches')[0].changes);
  ok('…and the import knows which file it came from', f && bt.digest === f.digest);
  ok('…the Recent imports list offers the file', importBatches()[0].fd === (f && f.digest));
  // the same file again is kept once
  window.native = async (cmd, a) => cmd === 'importDb' ? { b64, name: 'statement.ofx' } : nat0(cmd, a);
  await bankImport(1); await new Promise(r => setTimeout(r, 400)); const g2 = document.querySelector('#sheet [data-f=go]'); if (g2) g2.click(); await new Promise(r => setTimeout(r, 600)); window.native = nat0;
  ok('The same file twice is kept once', n('SELECT COUNT(*) n FROM bank_files') === 1 && n('SELECT COUNT(*) n FROM transactions') === 1);
  // the database refuses a second copy of a bank id
  fresh(); acct(1); acct(2, 'savings');
  run("INSERT INTO transactions(account_id,date,kind,amount,import_id,created) VALUES(1,'2026-11-02','out',5,'ref:b/1:A',1)");
  let refused = false; try { run("INSERT INTO transactions(account_id,date,kind,amount,import_id,created) VALUES(1,'2026-11-02','out',5,'ref:b/1:A',2)"); } catch (e) { refused = /already in the app/.test(e.message); }
  ok('The database refuses the same bank id twice', refused && n('SELECT COUNT(*) n FROM transactions') === 1);
  refused = false; try { run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,import_id2,created) VALUES(2,'2026-11-02','transfer',5,1,'ref:b/1:A',3)"); } catch (e) { refused = true; }
  ok('…also on the other side of a transfer', refused);
  run("INSERT INTO transactions(account_id,date,kind,amount,import_id,created) VALUES(1,'2026-11-03','out',5,'rent:1:2026-11',4),(1,'2026-11-03','out',5,'rent:1:2026-11',5)");
  ok('Expected entries and other ids are not affected', n("SELECT COUNT(*) n FROM transactions WHERE import_id LIKE 'rent:%'") === 2);
  run("INSERT INTO sync_busy VALUES (1)"); let syncOk = true; try { run("INSERT INTO transactions(account_id,date,kind,amount,import_id,created) VALUES(1,'2026-11-02','out',5,'ref:b/1:A',6)"); } catch (e) { syncOk = false; } run('DELETE FROM sync_busy');
  ok('Two devices merging are not blocked (their own matching joins them)', syncOk);
  ok('A bank id that is now in the app twice is listed in To check', (() => { state.tab = 'check'; render(); return /in the app twice/.test(document.getElementById('view').textContent); })());
  // joining a transfer still works with the rule in place
  fresh(); acct(1); acct(2, 'savings');
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,import_id,created,uid) VALUES(1,'2026-11-02','out',300,'TFR','ref:x/1:o',1,'u1'),(2,'2026-11-03','in',300,'TFR','ref:x/2:i',2,'u2')"); BALC = {};
  const L = findTransfers()[0]; linkTransfer(L.o, L.i); BALC = {};
  const t = q('SELECT * FROM transactions')[0];
  ok('Linking a transfer moves the bank id from the joined entry (no refusal)', q('SELECT COUNT(*) n FROM transactions')[0].n === 1 && t.import_id === 'ref:x/1:o' && t.import_id2 === 'ref:x/2:i');
  // books
  fresh(); acct(1); acct(2, 'savings'); acct(3, 'credit'); acct(4, 'chequing', 'USD');
  run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2026-11-01',1000,1),(3,'2026-11-01',200,1)");
  run("INSERT INTO account_balances(account_id,date,balance,created,compare) VALUES(1,'2026-11-05',5,1,1)");
  run("INSERT INTO transactions(account_id,date,kind,amount,created) VALUES(1,'2026-11-02','out',12.5,2),(1,'2026-11-03','in',100,3),(3,'2026-11-03','out',40,4)");
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,to_date,created) VALUES(1,'2026-11-04','transfer',250,2,'2026-11-06',5),(1,'2026-11-04','transfer',60,3,NULL,6)");
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,to_amount,created) VALUES(1,'2026-11-05','transfer',100,4,73,7)");
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,to_amount,to_est,created) VALUES(1,'2026-11-06','transfer',50,4,36,1,8)"); BALC = {};
  const B = booksCheck();
  ok('The books: every transaction adds up on both sides', B.bad.length === 0 && B.n === 7, JSON.stringify(B.bad.map(x => x.why)));
  ok('Every balance worked out again agrees (credit card, transfers, other currency, unknown)', B.off.length === 0 && B.accts.length === 4, JSON.stringify(B.accts.map(x => [x.a.name, x.mine, x.theirs])));
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,to_amount,created) VALUES(1,'2026-11-07','transfer',10,2,12,9)"); BALC = {};
  ok('A transfer where money appears from nowhere is caught', booksCheck().bad.length === 1);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
