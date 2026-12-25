// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 2.2: more cases around the audit's findings (variants, so the fixes are not tuned to the 18 cases only)
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
p.on('pageerror', e => console.log('PAGEERROR', e.stack.split('\n').slice(0, 2).join(' ')));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : ''));
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const fresh = () => { db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {}; };
  const acct = (id, type = 'chequing', cur = 'CAD') => run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)', [id, 'A' + id, type, cur]);
  // amounts
  const M = [['1,234.56', 1234.56], ['1 234,56', 1234.56], ['1.234,56', 1234.56], ['12,50', 12.5], ['(12.50)', -12.5], ['12.50-', -12.5], ['1,234', 1234], ['1.234', 1.234], ['1.234.567', 1234567], ['12,5', 12.5], ['abc', null], ['1,23,4', null], ['$-5.00', -5], ['-1,234.50 CR', -1234.5], ['12.50 DR', -12.5], ['1 234,56', 1234.56]];
  const mbad = M.filter(([s0, v]) => moneyNum(s0) !== v).map(([s0, v]) => s0 + '→' + moneyNum(s0) + ' (want ' + v + ')');
  ok('Amounts in every common style, or refused', !mbad.length, mbad.join('; '));
  const D = [['2024-02-29', null, '2024-02-29'], ['2023-02-29', null, null], ['31/04/2026', true, null], ['30/04/2026', true, '2026-04-30'], ['04/31/2026', false, null], ['20261131', null, null]];
  const dbad = D.filter(([s0, df, w]) => toIso(s0, df) !== w).map(([s0, df, w]) => s0 + '→' + toIso(s0, df));
  ok('Dates: real calendar days only', !dbad.length, dbad.join('; '));
  // CSV
  let rows = csvRows('Date,Description,Amount,Balance\n2026-11-01,A,-10,990\n2026-11-02,B,-50,940\n2026-11-02,C,-40,900');
  ok('CSV oldest-first: closing is the last line of the day', csvToTxs(rows, guessCsv(rows)).balance === 900);
  rows = csvRows('Date,Description,Amount,Balance\n2026-11-02,B,-50,700\n2026-11-02,C,-40,900');
  const cx = csvToTxs(rows, guessCsv(rows)); ok('CSV whose balances do not chain: no closing balance taken', cx.balance == null && cx.balDate == null, JSON.stringify([cx.balance, cx.balDate]));
  // possible duplicate: explicit choice only
  fresh(); acct(1); run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2026-11-01',1000,1)");
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,'2026-11-15','out',87.13,'Groceries Maxi',5)");
  let file = { txs: [{ date: '2026-11-20', amount: -87.13, payee: 'PRVL 0045', ref: 'Q1' }], acctId: 'x' };
  let prep = prepareImport(file, 1, {}); ok('Same amount 5 days apart, other name: asked', prep.rows[0].dup === 'maybe');
  prep.rows[0].same = true; commitImport(file, 1, prep); BALC = {};
  ok('"The same": nothing added, yours confirmed', q('SELECT COUNT(*) n FROM transactions')[0].n === 1 && q('SELECT import_id FROM transactions')[0].import_id === 'ref:x:Q1');
  fresh(); acct(1); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,'2026-11-15','out',87.13,'Groceries Maxi',5)");
  prep = prepareImport(file, 1, {}); prep.rows[0].include = true; commitImport(file, 1, prep);
  ok('"Both real": the bank line is added', q('SELECT COUNT(*) n FROM transactions')[0].n === 2);
  // undo an import exactly
  fresh(); acct(1); acct(2); run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2026-11-01',1000,1)");
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,'2026-11-10','out',40,'Mine',5),(2,'2026-11-04','in',300,'TRANSFER FROM CHQ',6)");
  const snap = () => JSON.stringify(q('SELECT * FROM transactions ORDER BY id').map(r => { delete r.mod; return r; })) + JSON.stringify(q('SELECT * FROM account_balances ORDER BY id'));
  const s0 = snap(); file = { txs: [{ date: '2026-11-10', amount: -40, payee: 'Mine', ref: 'U1' }, { date: '2026-11-02', amount: -300, payee: 'TRANSFER TO SAV', ref: 'U2' }, { date: '2026-11-12', amount: -9.99, payee: 'New', ref: 'U3' }], balance: 650.01, balDate: '2026-11-12', acctId: 'u' };
  prep = prepareImport(file, 1, {}); commitImport(file, 1, prep); BALC = {};
  const tr = q("SELECT * FROM transactions WHERE kind='transfer'")[0];
  ok('Bank transfer out joined with the deposit there: each keeps its own day', tr && tr.date === '2026-11-02' && tr.to_date === '2026-11-04' && acctBalance(2, '2026-11-03') == null && acctBalance(2, '2026-11-04').balance === 300, tr && JSON.stringify([tr.date, tr.to_date]));
  const bt = q('SELECT * FROM import_batches')[0]; ok('The import wrote down its changes', !!bt && JSON.parse(bt.changes).ins.length >= 2);
  undoBatch(JSON.parse(bt.changes)); BALC = {};
  ok('Undo puts every row back exactly', snap() === s0);
  // MT940
  const mt = ':20:X\n:25:ACC1\n:28C:1\n:60F:C261101CAD1000,00\n:61:2611020000D50,00NTRFREF1//R1\n:86:SHOP\n:62F:C261102CAD950,00\n:64:C261102CAD900,00\n-';
  let pm = parseMt940(mt)[0]; ok('MT940: the booked closing balance, not "available"', pm.balance === 950 && !pm.stmtGap, JSON.stringify([pm.balance, pm.stmtGap]));
  pm = parseMt940(mt.replace(':62F:C261102CAD950,00', ':62F:C261102CAD940,00'))[0]; ok('MT940 that does not add up: balance not used, gap shown', pm.balance == null && Math.abs(pm.stmtGap + 10) < 0.005, JSON.stringify([pm.balance, pm.stmtGap]));
  // CAMT
  const camt = (bal, sts) => `<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt><Acct><Id><IBAN>X1</IBAN></Id><Ccy>CAD</Ccy></Acct>${bal}<Ntry><Amt Ccy="CAD">25.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>${sts}</Sts><BookgDt><Dt>2026-11-03</Dt></BookgDt><NtryDtls><TxDtls><Refs><AcctSvcrRef>C1</AcctSvcrRef></Refs></TxDtls></NtryDtls></Ntry></Stmt></BkToCstmrStmt></Document>`;
  let pc = parseCamt(camt('<Bal><Tp><CdOrPrtry><Cd>CLAV</Cd></CdOrPrtry></Tp><Amt Ccy="CAD">500</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-11-03</Dt></Dt></Bal>', 'BOOK'))[0];
  ok('CAMT: an "available" balance is not taken as the statement balance', pc.balance == null && pc.txs.length === 1, JSON.stringify([pc.balance, pc.txs.length]));
  pc = parseCamt(camt('', 'PDNG'))[0]; ok('CAMT: a pending entry is not booked', pc.txs.length === 0);
  // opening balance then the same day
  fresh(); acct(1); const now = Date.now(); run('INSERT INTO account_balances(account_id,date,balance,created,cut) VALUES(1,?,500,?,?)', [today(), now, now]);
  run("INSERT INTO transactions(account_id,date,kind,amount,created) VALUES(1,?,'out',20,?)", [today(), now + 5]); BALC = {};
  ok('Opening balance today, then an expense today: counted', acctBalance(1).balance === 480, acctBalance(1).balance);
  // bank statement end of day
  fresh(); acct(1); run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2026-11-02',900,1000)");
  run("INSERT INTO transactions(account_id,date,kind,amount,created) VALUES(1,'2026-11-02','out',100,500),(1,'2026-11-02','out',100,2000),(1,'2026-11-03','out',30,10)"); BALC = {};
  ok('End-of-day check: the whole day is in it, whenever entered', acctBalance(1, '2026-11-03').balance === 870, acctBalance(1, '2026-11-03').balance);
  // invalid rows refused by the database
  fresh(); acct(1); let refused = false; try { run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id) VALUES(1,'2026-11-02','transfer',10,1)"); } catch (e) { refused = true; }
  let refused2 = false; try { run("INSERT INTO transactions(account_id,date,kind,amount) VALUES(1,'2026-11-02','out',-5)"); } catch (e) { refused2 = true; }
  ok('The database refuses a transfer to the same account and a minus amount', refused && refused2);
  // unknown FX visible
  fresh(); acct(1); acct(2, 'chequing', 'EUR'); run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(2,'2026-11-01',100,1)");
  run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,created) VALUES(1,'2026-11-02','transfer',100,2,5)"); BALC = {};
  const ub = acctBalance(2); ok('Unknown amount received: balance unknown (—), listed in To check', ub.balance == null && ub.unknown && checkItems().all.some(x => /^fxleg/.test(x.key)), JSON.stringify(ub));
  ok('…and net worth says something is missing', totals().missing === true);
  // legacy part-of-day check
  fresh(); acct(1); run("INSERT INTO account_balances(account_id,date,balance,created,cut) VALUES(1,'2026-11-02',900,1000,1000)");
  run("INSERT INTO transactions(account_id,date,kind,amount,created) VALUES(1,'2026-11-02','out',100,2000)"); BALC = {};
  ok('Old check kept as it was (balance unchanged by 2.2)', acctBalance(1, '2026-11-03').balance === 800);
  ok('…and listed to choose', checkItems().all.some(x => /^cut:/.test(x.key)));
  return res; });
R.forEach(l => console.log(l)); console.log(R.filter(l => l.startsWith('PASS')).length + '/' + R.length + ' passed');
await b.close(); })();
