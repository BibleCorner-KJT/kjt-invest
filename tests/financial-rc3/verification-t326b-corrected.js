// Reference browser suite, corrected for 3.27 candidate on the migrated 3.25 database: a new bank file, both choices, pending entries, history, backups
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const errs = []; const B64 = require('fs').readFileSync('/tmp/c326t/db-3.25.b64', 'utf8');
const run1 = async (mode) => { const p = await (await b.newContext()).newPage(); p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort()); await p.goto('http://localhost:8766/index.html'); await p.waitForTimeout(1200);
 const r = await p.evaluate(async ([B64, mode]) => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms));
  setSetting('auto_update', '0'); db = new SQL.Database(Uint8Array.from(atob(B64), c => c.charCodeAt(0))); prepareDb(); loadFx(); FXH = {}; BALC = {}; PFROM = {};
  const T = today(), D = k => dstr(dnum(T) - k), bal = (id, d) => { BALC = {}; PFROM = {}; const r = acctBalance(id, d); return r && r.balance != null ? Math.round(r.balance * 100) / 100 : null; };
  const snapAll = () => JSON.stringify([q('SELECT id, uid, date, kind, amount, to_amount, account_id, to_account_id, clr FROM transactions ORDER BY id'), q('SELECT id, date, balance, compare FROM account_balances ORDER BY id')]);
  const hist0 = [60, 40, 30, 21, 20, 19, 10, 3, 0].map(k => bal(1, D(k)));
  const uids0 = q('SELECT uid FROM transactions').map(x => x.uid), pend0 = q("SELECT id FROM transactions WHERE payee IN ('Cheque 104','Hydro')").length;
  // a new bank file: the last 18 days of CHQ, minus the Hydro the bank has not taken yet, closing balance 2 days ago
  const L = q("SELECT date, kind, amount, payee FROM transactions WHERE account_id=1 AND kind<>'transfer' AND date BETWEEN ? AND ? AND payee NOT IN ('Hydro','Mistake') ORDER BY date", [D(18), D(2)]).map((t, i) => ({ date: t.date, amount: t.kind === 'out' ? -t.amount : t.amount, payee: t.payee.toUpperCase(), ref: 'N' + i }));
  L.push({ date: D(4), amount: -15.75, payee: 'NETFLIX', ref: 'N99' });
  const f = { acctId: '777', format: 'OFX', txs: L, balance: 6000, balDate: D(2) };
  const pi = prepareImport(f, 1, {}), n0 = q('SELECT COUNT(*) n FROM transactions')[0].n; commitImport(f, 1, pi);
  const n1 = q('SELECT COUNT(*) n FROM transactions')[0].n; ok('Bank file imported on the migrated database: only the new line added (the rest matched)', n1 === n0 + 1 && q("SELECT COUNT(*) n FROM transactions WHERE payee LIKE 'NETFLIX%'")[0].n === 1, n1 - n0);
  const pi2 = prepareImport(f, 1, {}); commitImport(f, 1, pi2); ok('…the same file again adds nothing', q('SELECT COUNT(*) n FROM transactions')[0].n === n1);
  BALC = {}; PFROM = {}; const G = bankGaps([1]); ok('The bank’s 6,000.00 differs from the app: the question comes up', G.length === 1 && Math.abs(G[0].bank - 6000) < 0.005, JSON.stringify(G.map(g => [g.bank, g.app])));
  const g = G[0], before = snapAll(), today0 = bal(1), hidx = [60, 40, 30, 21, 20, 19, 10, 3, 0].map(k => bal(1, D(k)));   /* after the import (it added Netflix) */
  bankBalanceAsk([1]); await W(80); const box = document.querySelector('#sheet .sheet-box'); const txt = box.textContent;
  ok('The window shows the bank, the app’s cleared amount, the difference and today’s book balance; "Decide later" is chosen', /Bank reported balance/.test(txt) && /Unexplained difference/.test(txt) && box.querySelector('[name=g0][value=later]').checked);
  const preview = (box.querySelector('[name=g0][value=bank]').closest('label').textContent.match(/becomes\s*([^·]+?)\s*·/) || [])[1];
  if (mode === 'app') { box.querySelector('[name=g0][value=keep]').checked = true; box.querySelector('[data-f=ok]').click(); await W(80); closeSheet();
    ok('"The app’s is right": nothing changes at all', snapAll() === before && bal(1) === today0);
    BALC = {}; PFROM = {}; ok('…and the difference stays visible under Reconcile', bankGaps([1]).length === 1 && reconPeriods(q('SELECT * FROM accounts WHERE id=1')[0]).some(x => x.check.id === g.chk.id && Math.abs(x.gap) > 0.005)); }
  else { box.querySelector('[name=g0][value=bank]').checked = true; box.querySelector('[data-f=ok]').click(); await W(80); closeSheet();
    const uids1 = new Set(q('SELECT uid FROM transactions').map(x => x.uid));
    ok('"The bank’s is right": no entry deleted', uids0.every(u => uids1.has(u)));
    ok('…pending entries kept (Cheque 104, Hydro)', q("SELECT id FROM transactions WHERE payee IN ('Cheque 104','Hydro')").length === pend0);
    const cor = q("SELECT * FROM transactions WHERE note LIKE 'Explicit reconciliation%'"); ok('…one visible correction, on the bank’s day, under Balance corrections', cor.length === 1 && cor[0].date === D(2) && cor[0].category_id === corrCat(), JSON.stringify(cor.map(c => [c.date, c.kind, c.amount])));
    BALC = {}; PFROM = {}; const pp = reconPeriods(q('SELECT * FROM accounts WHERE id=1')[0]).find(x => x.check.id === g.chk.id);
    ok('…the cleared balance now equals the bank’s 6,000.00', pp && Math.abs(pp.gap) < 0.005, pp && pp.gap);
    ok('…today’s balance is what the window said', preview && Math.abs(num(preview.replace(/[^\d.,-]/g, '')) - bal(1)) < 0.01, preview + ' vs ' + bal(1));
    const hist1 = [60, 40, 30, 21, 20, 19, 10, 3, 0].map(k => bal(1, D(k)));
    ok('…balances before the bank’s day unchanged (history kept)', hist1.slice(0, 7).every((v, i) => v === hidx[i]), JSON.stringify([hidx, hist1]));
    ok('…and from that day on moved by exactly the correction', Math.abs((hist1[8] - hidx[8]) - (cor[0].kind === 'in' ? cor[0].amount : -cor[0].amount)) < 0.01);
    const s2 = snapAll(); bankBalanceAsk([1]); await W(60); const b2 = document.querySelector('#sheet .sheet-box'); if (b2 && b2.querySelector('[name=g0][value=bank]')) { b2.querySelector('[name=g0][value=bank]').checked = true; b2.querySelector('[data-f=ok]').click(); await W(60); } closeSheet();
    ok('…choosing it again changes nothing', snapAll() === s2);
    BALC = {}; const B = (() => { journalSync(); return booksCheck(); })(); ok('…double-entry books still add up', !B.bad.length && !B.off.length); }
  // backups: whole file, protected file, one account, safety copy
  const snapAcc = () => JSON.stringify(q("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map(({name}) => {
    const rows = q('SELECT * FROM "' + name.replace(/"/g, '""') + '"');
    return [name, rows.map(row => JSON.stringify(row)).sort()];
  }));
  const s0 = snapAcc(), bals = [1, 2, 3, 4, 5].map(i => bal(i)), plain = db.export();
  { const c = new SQL.Database(plain), keep = db; db = c; prepareDb(); const ok1 = snapAcc() === s0 && [1, 2, 3, 4, 5].every((i, k) => bal(i) === bals[k]); db = keep; BALC = {}; ok('Backup → restore of the whole database: same records, same balances', ok1); }
  await setPasscode('9753'); const enc = await fileBytes(plain); CRYPT = null; const o = await decryptWith(enc, '9753'); const bad = await decryptWith(enc, '1111');
  { const c = new SQL.Database(o.plain), keep = db; db = c; prepareDb(); const ok2 = snapAcc() === s0; db = keep; BALC = {}; ok('Passcode-protected backup → restore: same records; a wrong passcode opens nothing', ok2 && !bad); }
  { const chq0 = JSON.stringify(q('SELECT uid, date, kind, amount FROM transactions WHERE account_id=1 OR to_account_id=1 ORDER BY uid')), b1 = bal(1), b2_ = bal(2);
    let { c } = acctBackupDb([1]); c = new SQL.Database(c.export());
    run("DELETE FROM transactions WHERE account_id=1 AND payee LIKE 'METRO%'"); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',5000,'Big mistake',999)", [D(1)]);
    acctRestoreRun(c, { 1: { how: 'replace', to: 1 } });
    ok('One account backed up, damaged, brought back: exactly as it was; the other accounts untouched', JSON.stringify(q('SELECT uid, date, kind, amount FROM transactions WHERE account_id=1 OR to_account_id=1 ORDER BY uid')) === chq0 && bal(1) === b1 && bal(2) === b2_, [bal(1), b1]); }
  const dailyBefore = snapAcc(); window.__kept = {}; await autoCopy(); const rr = await native('fileRead', { name: 'auto-' + today() + '.sqlite' });
  { const c = new SQL.Database(Uint8Array.from(atob(rr.b64), ch => ch.charCodeAt(0))), keep = db; db = c; prepareDb(); const ok4 = snapAcc() === dailyBefore; db = keep; BALC = {}; ok('The daily safety copy opens with the same records', ok4); }
  return res; }, [B64, mode]); return r; };
const a = await run1('app'), k = await run1('bank'); console.log('— with "The app\'s is right":'); console.log(a.join('\n')); console.log('— with "The bank\'s is right":'); console.log(k.join('\n'));
const all = [...a, ...k]; console.log(all.filter(x => x.startsWith('PASS')).length + '/' + all.length); if (errs.length) console.log('PAGE ERRORS', errs.slice(0, 5)); await b.close(); if (errs.length || !all.length || all.some(x => !x.startsWith("PASS "))) process.exitCode = 1; })().catch(e => { console.error(e); process.exitCode = 1; });
