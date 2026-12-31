// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.17: "The bank's is right" after an import leaves the balance exactly as the bank shows, on the Assets page too
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const fresh = () => { db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {}; PFROM = {}; };
  const T = today(), D = k => dstr(dnum(T) - k), bal = () => { BALC = {}; PFROM = {}; return Math.round((acctBalance(1) || {}).balance * 100) / 100; };
  const assets = async () => { state.tab = 'accounts'; state.accountId = null; render(); await W(150); const r = [...view().querySelectorAll('[data-acct="1"], [data-id="1"]')].map(e => e.textContent).join(' '); return r; };
  const G = () => q("SELECT date,kind,amount FROM transactions WHERE note LIKE 'Explicit reconciliation%'");
  const choose = async pick => { closeSheet(); bankBalanceAsk([1]); await W(200); if (document.getElementById('sheet').hidden) return { txt: 'NO DIALOG', shown: '' }; const box = document.querySelector('#sheet .sheet-box'), rb = box.querySelector(`[name=g0][value=${pick || 'bank'}]`), first = box.querySelector('[name=g0]:checked').value;
    const off = rb.disabled, shown = rb.closest('label').textContent; if (!off) rb.checked = true; box.querySelector('[data-f=ok]').click(); await W(300); return { txt: box.textContent, shown, off, first }; };
  const setup = () => { fresh(); run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD')"); run("INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(1,?,1000,'Opening',1)", [D(60)]);
    const f0 = { acctId: '77', format: 'OFX', txs: [{ date: D(50), amount: -100, payee: 'Grocer', ref: 'A1' }] }; commitImport(f0, 1, prepareImport(f0, 1, {})); };
  // case 1: the bank's file has a balance that differs from the app by a line the app does not have
  setup(); let f = { acctId: '77', format: 'OFX', txs: [{ date: D(20), amount: -40, payee: 'Hydro', ref: 'A2' }], balance: 700, balDate: D(10) }; commitImport(f, 1, prepareImport(f, 1, {}));
  /* 3.27: nothing is chosen for you, no entry is ever deleted, and the bank's figure becomes one visible correction */
  ok('Case 1: the app counts 860, the bank says 700', bal() === 860, bal());
  let r = await choose('later'); ok('…"Decide later" is what is chosen at first, and it changes nothing', r.first === 'later' && bal() === 860 && !G().length, [r.first, bal()]);
  r = await choose('keep'); ok('…"The app’s is right" changes nothing either', bal() === 860 && !G().length, bal());
  setup(); f = { acctId: '77', format: 'OFX', txs: [{ date: D(20), amount: -40, payee: 'Hydro', ref: 'A2' }], balance: 700, balDate: D(10) }; commitImport(f, 1, prepareImport(f, 1, {}));
  const b1 = bal(); r = await choose(); const c1 = G().reduce((x, g) => x + (g.kind === 'in' ? g.amount : -g.amount), 0);
  ok('…"The bank’s is right": one visible correction on the bank’s day, and the balance is the bank’s', G().length === 1 && G()[0].date === D(10) && Math.abs(bal() - b1 - c1) < 0.005 && bal() === 700, [b1, c1, bal(), r.shown, r.txt.slice(0, 60)]);
  ok('…the opening balance is not changed, and there is no question left', q('SELECT COUNT(*) n FROM account_balances WHERE compare IS NULL AND balance=1000')[0].n === 1 && !bankGaps([1]).length);
  for (const [name, day, amt, bank] of [['an entry typed by hand the bank never showed', 18, 150, 860], ['a cheque from two days before', 12, 30, 850], ['a payment the bank also has under another name', 12, 75.5, 784.5]]) {
    setup(); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',?,'Typed by hand',5)", [D(day), amt]);
    f = { acctId: '77', format: 'OFX', txs: [{ date: D(20), amount: -40, payee: 'Hydro', ref: 'A2' }], balance: bank, balDate: D(10) }; commitImport(f, 1, prepareImport(f, 1, {}));
    const b0 = bal(); r = await choose(); const c = G().reduce((x, g) => x + (g.kind === 'in' ? g.amount : -g.amount), 0);
    ok(`With ${name}: it is never deleted, and the balance moves only by the correction shown`, q("SELECT COUNT(*) n FROM transactions WHERE payee='Typed by hand'")[0].n === 1 && Math.abs(bal() - b0 - c) < 0.005 && G().length <= 1, [b0, bal(), c, r.txt.slice(0, 40)]); }
  setup(); f = { acctId: '77', format: 'OFX', txs: [{ date: D(20), amount: -40, payee: 'Hydro', ref: 'A2' }], balance: 700, balDate: D(10) }; commitImport(f, 1, prepareImport(f, 1, {})); run('UPDATE accounts SET sealed=1'); r = await choose();
  ok('A sealed account: refused, nothing changed', !G().length, [r.off, r.txt.slice(0, 40), document.getElementById('toast').textContent]); run('UPDATE accounts SET sealed=NULL');
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
