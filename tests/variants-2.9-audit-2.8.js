// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 2.9: every finding of the 2.8 audit, rebuilt from its description
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const fresh = () => { db = new SQL.Database(); prepareDb(); syncMeta(); clearCats(); run("INSERT OR REPLACE INTO fx(currency,per_eur) VALUES('CAD',1.5),('USD',1.1),('KWD',0.33)"); loadFx(); BALC = {}; };
  const acct = (id, type = 'chequing', cur = 'CAD') => run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)', [id, 'A' + id, type, cur]);
  const anchor = (id, date, bal, compare = null, cov = null) => run('INSERT INTO account_balances(account_id,date,balance,created,compare,cov_from) VALUES(?,?,?,1000,?,?)', [id, date, bal, compare, cov]);
  const tx = (id, date, kind, amount, o = {}) => run('INSERT INTO transactions(account_id,date,kind,amount,created,payee,to_account_id,to_amount,import_id,import_id2,bank_ok,to_est) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', [id, date, kind, amount, o.created ?? 100, o.payee ?? 'Shop', o.to ?? null, o.toAmount ?? null, o.ref ?? null, o.ref2 ?? null, o.ok ?? null, o.est ?? null]);
  const imp = (id, txs, extra = {}, choose) => { const f = Object.assign({ txs }, extra), pr = prepareImport(f, id, {}); if (choose) pr.rows.forEach((r, i) => choose(r, i)); commitImport(f, id, pr); BALC = {}; return pr; };
  const bal = id => { BALC = {}; return acctBalance(id).balance; }, n = s => q(s)[0].n, A = () => q('SELECT * FROM accounts')[0];
  // amounts
  ok('#68 12-34 refused', moneyNum('12-34') == null); ok('#69 12+34 refused', moneyNum('12+34') == null); ok('#70 (123 refused', moneyNum('(123') == null);
  ok('#71 "1,234" in a three-decimal currency refused (two meanings)', moneyNum('1,234', 'KWD') == null && moneyNum('1,234', 'CAD') === 1234);
  // #72 changed date under the same bank id
  fresh(); acct(1); imp(1, [{ date: '2026-11-02', amount: -40, payee: 'Shop', ref: 'D1' }], { acctId: 'd' });
  let pr = prepareImport({ txs: [{ date: '2026-11-04', amount: -40, payee: 'Shop', ref: 'D1' }], acctId: 'd' }, 1, {});
  ok('#72 the bank changed the date (2 days): asked, not taken as unchanged', pr.rows[0].dup === 'maybe' && pr.rows[0].conflict, pr.rows[0].dup);
  // #73 three decimals
  fresh(); acct(1, 'chequing', 'KWD'); tx(1, '2026-11-02', 'out', 1.231, { payee: 'Shop' });
  pr = imp(1, [{ date: '2026-11-02', amount: -1.234, payee: 'Shop', ref: 'K1' }], { acctId: 'k' }, r => { if (r.dup === 'maybe') r.same = true; });
  ok('#73 1.231 and 1.234 are not taken as equal; "the same" takes the bank\'s 1.234', q('SELECT amount FROM transactions')[0].amount === 1.234 && n('SELECT COUNT(*) n FROM transactions') === 1, JSON.stringify(q('SELECT amount FROM transactions').map(x => x.amount)));
  // #74 #75 in transit
  fresh(); acct(1); acct(2, 'savings'); learnRule('Move to savings', null, 2);
  imp(1, [{ date: '2026-11-02', amount: -100, payee: 'Move to savings', ref: 'T1' }], { acctId: 't' });
  ok('#74 a transfer only the sending bank shows: not counted as arrived', bal(2) === 0 && bal(1) === -100, [bal(1), bal(2)].join());
  imp(2, [{ date: '2026-11-04', amount: 100, payee: 'From chequing', ref: 'S1' }], { acctId: 's' }, r => { if (r.dup === 'maybe') r.same = true; });
  ok('…its own bank shows it: counted, one transfer', bal(2) === 100 && n("SELECT COUNT(*) n FROM transactions") === 1 && q('SELECT transit FROM transactions')[0].transit == null, [bal(2), n("SELECT COUNT(*) n FROM transactions")].join());
  fresh(); acct(1); acct(2, 'savings'); learnRule('From chequing', null, 1);
  imp(2, [{ date: '2026-11-02', amount: 100, payee: 'From chequing', ref: 'S2' }], { acctId: 's' });
  ok('#75 a transfer only the receiving bank shows: not taken from the sender yet', bal(1) === 0 && bal(2) === 100, [bal(1), bal(2)].join());
  // #76 #77 pending needs evidence
  fresh(); acct(1); anchor(1, '2026-11-01', 1000); tx(1, '2026-11-02', 'in', 100, { ref: 'ref:b:1', ok: 2 }); tx(1, '2026-11-03', 'out', 50); anchor(1, '2026-11-04', 1100, 1);
  ok('#76 a typed withdrawal with no evidence is not "pending": the 50 shows', reconPeriods(A())[0].gap === 50, reconPeriods(A())[0].gap);
  fresh(); acct(1); anchor(1, '2026-11-01', 1000); tx(1, '2026-11-02', 'in', 100, { ref: 'ref:b:1', ok: 2 }); tx(1, '2026-11-03', 'out', 50); anchor(1, '2026-11-04', 1050, 1);
  ok('#77 …and when the bank has it, no difference', reconPeriods(A())[0].gap === 0, reconPeriods(A())[0].gap);
  fresh(); acct(1); anchor(1, '2026-11-01', 1000); tx(1, '2026-11-03', 'out', 50); run("UPDATE transactions SET clr='p'"); anchor(1, '2026-11-04', 1000, 1);
  ok('…you said "not in the bank yet": left out of the comparison', reconPeriods(A())[0].gap === 0);
  fresh(); acct(1); anchor(1, '2026-11-01', 1000); tx(1, '2026-11-03', 'out', 50); anchor(1, '2026-11-04', 1000, 1, '2026-11-01');
  ok('…the bank\'s file covered its day without it: pending by evidence', reconPeriods(A())[0].gap === 0 && reconPeriods(A())[0].pending.length === 1);
  fresh(); acct(1); anchor(1, '2026-11-01', 1000); tx(1, '2026-11-03', 'out', 50); anchor(1, '2026-11-05', 900, null, '2026-11-02');
  ok('#78 a pending entry before a bank starting point is carried past it (850, not 900)', bal(1) === 850, bal(1));
  // #79 old undo
  fresh(); acct(1); acct(2, 'savings');
  tx(2, '2026-11-02', 'in', 100, { ref: 'ref:b:2', ok: 2 }); const gone = q('SELECT * FROM transactions')[0]; run('DELETE FROM transactions');
  tx(1, '2026-11-02', 'transfer', 100, { to: 2, ref: 'ref:a:1', ref2: 'ref:b:2' }); const tr = q('SELECT * FROM transactions')[0];
  run("UPDATE transactions SET note='mine' WHERE id=?", [tr.id]);
  let r9, thrown = null; try { r9 = undoBatch({ v: 3, ins: [{ id: tr.id, after: tr }], upd: [], del: [gone], bal: [] }); } catch (e) { thrown = e.message; }
  ok('#79 an old (2.3) undo of an edited joined transfer: no error, nothing brought back', !thrown && n('SELECT COUNT(*) n FROM transactions') === 1 && bal(2) === 100, thrown || JSON.stringify(r9));
  fresh(); acct(1); acct(2, 'savings'); tx(2, '2026-11-02', 'in', 100, { ref: 'ref:b:2', ok: 2 }); const g2 = q('SELECT * FROM transactions')[0]; run('DELETE FROM transactions');
  tx(1, '2026-11-02', 'transfer', 100, { to: 2, ref: 'ref:a:1', ref2: 'ref:b:2' }); const t2 = q('SELECT * FROM transactions')[0];
  r9 = undoBatch({ v: 3, ins: [{ id: t2.id, after: t2 }], upd: [], del: [g2], bal: [] });
  ok('…untouched: undone as a group (the transfer goes, the bank line comes back)', n('SELECT COUNT(*) n FROM transactions') === 1 && q('SELECT kind FROM transactions')[0].kind === 'in', JSON.stringify(r9));
  // #80 the bank turns a transfer round
  fresh(); acct(1); acct(2, 'savings'); tx(1, '2026-11-02', 'transfer', 100, { to: 2, ref: 'ref:x/r:R1' });
  imp(1, [{ date: '2026-11-02', amount: 100, payee: 'Transfer', ref: 'R1' }], { acctId: 'r', inst: 'x' }, r => { if (r.dup === 'maybe') r.same = true; });
  ok('#80 the bank turned a transfer round, you said "the same": one transfer, +100 here', bal(1) === 100 && n('SELECT COUNT(*) n FROM transactions') === 1, [bal(1), n('SELECT COUNT(*) n FROM transactions')].join());
  // #81 #82 files
  const mt = parseMt940(':20:X\n:25:1/2\n:60F:C261101CAD100,00\n:61:2611021102D1,2,3NTRFNONREF\n:86:Bad\n:61:2611031103D10,00NTRFNONREF\n:86:Good\n:62F:C261103CAD90,00\n');
  ok('#81 an MT940 line with an amount that cannot be read is listed as refused', mt[0] && (mt[0].rejected || []).length === 1 && mt[0].txs.length === 1, mt[0] && JSON.stringify(mt[0].rejected));
  const qf = parseQif('!Type:Bank\nD11/02/2026\nPNo amount\n^\nD11/03/2026\nT-10.00\nPShop\n^\n');
  ok('#82 a QIF record with no amount is listed as refused', qf.rejected.length === 1 && qf.txs.length === 1, JSON.stringify(qf.rejected));
  // #85 older estimates
  fresh(); acct(1); acct(2, 'chequing', 'USD'); tx(1, '2026-11-02', 'transfer', 100, { to: 2, toAmount: 70, est: 2 });
  ok('#85 an amount from before 2.3 that may be an estimate shows —', bal(2) == null);
  // #88 books
  BALC = {}; const B = booksCheck(); ok('#88 a "—" balance is not counted as agreeing in the books check', B.unv.length === 1 && !B.accts.find(x => x.a.id === 2).ok);
  // #89 #95 linking
  fresh(); acct(1); acct(2, 'chequing', 'USD'); tx(1, '2026-11-02', 'out', 100, { payee: 'Transfer', ref: 'ref:a:1', ok: 2 }); tx(2, '2026-11-03', 'in', 100, { payee: 'Transfer', ref: 'ref:b:1', ok: 2 });
  let [o, i] = q('SELECT * FROM transactions ORDER BY id'); linkTransfer(o, i);
  ok('#89 CAD 100 sent, US$100 received: the US$100 is kept (same number, other currency)', bal(2) === 100 && q('SELECT to_amount FROM transactions')[0].to_amount === 100, bal(2));
  fresh(); acct(1); acct(2, 'savings'); tx(1, '2026-11-02', 'out', 100, { payee: 'Transfer', ref: 'ref:a:1', ok: 2 }); tx(2, '2026-11-02', 'in', 100, { payee: 'Transfer', ref: 'mmex:2', ref2: 'ref:b:1', ok: 2 });
  [o, i] = q('SELECT * FROM transactions ORDER BY id'); linkTransfer(o, i);
  ok('#95 linking keeps the bank id of the arriving side (not the MMEX id)', q('SELECT import_id2 FROM transactions')[0].import_id2 === 'ref:b:1', q('SELECT import_id2 FROM transactions')[0].import_id2);
  // #90
  fresh(); acct(1, 'chequing', 'KWD'); acct(2, 'savings', 'KWD'); tx(1, '2026-11-02', 'out', 1.231, { payee: 'Transfer' }); tx(2, '2026-11-02', 'in', 1.234, { payee: 'Transfer' });
  ok('#90 1.231 out and 1.234 in are not suggested as one transfer', findTransfers0().length === 0);
  // #93 #94 sync
  const mk = fill => { const keep = db; db = new SQL.Database(); prepareDb(); syncMeta(); clearCats(); acct(1); acct(2, 'savings'); fill(); const d = db; db = keep; return d; };
  db = mk(() => { tx(1, '2026-11-02', 'transfer', 100, { to: 2, ref2: 'ref:b:1' }); run("INSERT INTO bank_files(digest,name,size,b64,created) VALUES('abc','f.ofx',3,'QUJD',1)"); }); BALC = {};
  const remote = mk(() => { tx(1, '2026-11-02', 'transfer', 100, { to: 2, ref2: 'ref:b:1' }); run("INSERT INTO bank_files(digest,name,size,b64,created) VALUES('abc','f.ofx',3,'QUJD',2)"); });
  let mErr = null; try { mergeDb(remote, false); } catch (e) { mErr = e.message; }
  ok('#94 the same bank file on two devices: sync works, kept once', !mErr && n('SELECT COUNT(*) n FROM bank_files') === 1, mErr);
  ok('#93 the same arriving bank line on two devices: one transfer after sync (100, not 200)', bal(2) === 100 && n("SELECT COUNT(*) n FROM transactions") === 1, [bal(2), n("SELECT COUNT(*) n FROM transactions")].join());
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
