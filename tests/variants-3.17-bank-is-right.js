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
  const choose = async (untick) => { closeSheet(); bankBalanceAsk([1]); await W(200); if (document.getElementById('sheet').hidden) return { txt: 'NO DIALOG', shown: 'NO DIALOG' }; const box = document.querySelector('#sheet .sheet-box'); const txt = box.textContent;
    if (untick) for (const c of box.querySelectorAll('[data-od]')) { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); }
    const shown = (box.querySelector('[data-aft="0"]') || {}).textContent; if (/more is counted on top that is not listed/.test(txt)) res.push("FAIL false warning: " + txt.slice(0, 200)); box.querySelector('[data-f=ok]').click(); await W(300); return { txt, shown }; };
  const setup = () => { fresh(); run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD')"); run("INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(1,?,1000,'Opening',1)", [D(60)]);
    const f0 = { acctId: '77', format: 'OFX', txs: [{ date: D(50), amount: -100, payee: 'Grocer', ref: 'A1' }] }; commitImport(f0, 1, prepareImport(f0, 1, {})); };
  // case 1: the bank's file has a balance that differs from the app by a line the app does not have
  setup(); let f = { acctId: '77', format: 'OFX', txs: [{ date: D(20), amount: -40, payee: 'Hydro', ref: 'A2' }], balance: 700, balDate: D(10) }; commitImport(f, 1, prepareImport(f, 1, {}));
  ok('Case 1: the app counts 860, the bank says 700', bal() === 860, bal());
  let r = await choose(); ok('…the dialog says the balance becomes 700', /700/.test(r.shown), r.shown);
  ok('…and after "The bank\'s is right" the balance is 700', bal() === 700, bal());
  ok('…by one visible correction of −160 on the bank\'s day (Balance corrections), as Money Manager Ex would; no hidden starting balance', q("SELECT COUNT(*) n FROM transactions WHERE payee='Balance correction' AND kind='out' AND ABS(amount-160)<0.005 AND date=?", [D(10)])[0].n === 1 && q('SELECT COUNT(*) n FROM account_balances WHERE compare IS NULL')[0].n === 1, JSON.stringify(q('SELECT date,balance,compare FROM account_balances')));
  ok('…the dialog said so', /One correction of −\$160\.00/.test(r.txt), r.txt.slice(0, 400));
  ok('…balance = opening + every entry', Math.abs(bal() - (1000 + q("SELECT SUM(CASE kind WHEN 'in' THEN amount ELSE -amount END) s FROM transactions WHERE account_id=1")[0].s)) < 0.005);
  // case 2: an entry typed by hand 8 days before the bank's balance, on a day the bank's file covers, never in it: the gap
  setup(); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',150,'Typed by hand',5)", [D(18)]);
  f = { acctId: '77', format: 'OFX', txs: [{ date: D(20), amount: -40, payee: 'Hydro', ref: 'A2' }], balance: 860, balDate: D(10) }; commitImport(f, 1, prepareImport(f, 1, {}));
  ok('Case 2: the app counts 710, the bank says 860', bal() === 710, bal());
  ok('…To check raises it (before: "the balances match")', checkItems().all.some(x => /entr(y|ies) the bank does not have/.test(x.title)));
  r = await choose(); ok('…the dialog lists the entry the bank never showed', /Typed by hand/.test(r.txt) && /not in the bank’s file/.test(r.txt), r.txt.slice(0, 400));
  ok('…says the balance becomes 860', /860/.test(r.shown), r.shown);
  ok('…and the balance is 860 (it was the same wrong 710 before this fix)', bal() === 860, bal());
  ok('…the entry was removed', q("SELECT COUNT(*) n FROM transactions WHERE payee='Typed by hand'")[0].n === 0);
  // case 2b: untick it: it stays and is counted
  setup(); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',150,'Typed by hand',5)", [D(18)]); commitImport(f, 1, prepareImport(f, 1, {}));
  r = await choose(true); ok('Unticked: the dialog says it stays 710, and it does', /710/.test(r.shown) && bal() === 710 && q("SELECT COUNT(*) n FROM transactions WHERE payee='Typed by hand'")[0].n === 1, [r.shown, bal()]);
  // case 3: an entry from 2 days before the bank's balance: really on its way, stays counted on top
  setup(); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',30,'Cheque',5)", [D(12)]);
  f = { acctId: '77', format: 'OFX', txs: [{ date: D(20), amount: -40, payee: 'Hydro', ref: 'A2' }], balance: 850, balDate: D(10) }; commitImport(f, 1, prepareImport(f, 1, {}));
  r = await choose(); ok('Case 3: a recent entry the bank has not shown yet stays counted on top (850 − 30 = 820)', bal() === 820 && !/Cheque/.test(r.txt.split('not in the bank’s file')[1] || ''), [bal(), r.txt.slice(0, 300)]);
  // case 4: the same payment typed by hand AND in the bank's file as a separate line (counted twice), 3 days before the balance
  setup(); f = { acctId: '77', format: 'OFX', txs: [{ date: D(20), amount: -40, payee: 'Hydro', ref: 'A2' }, { date: D(13), amount: -75.5, payee: 'PHARMACY 123', ref: 'A3' }], balance: 784.5, balDate: D(10) };
  const pr = prepareImport(f, 1, {}); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',75.5,'Pharmacy',5)", [D(12)]); commitImport(f, 1, pr);
  ok('Case 4: counted twice: the app says 709, the bank 784.50', bal() === 709, bal());
  r = await choose(); ok('…the dialog says it is probably the same as the bank\'s line', /Pharmacy/.test(r.txt) && /probably the same as the bank’s line “PHARMACY 123”/.test(r.txt), r.txt.slice(0, 500));
  ok('…and the balance becomes the bank\'s, 784.50', bal() === 784.5, bal());
  setup(); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',30,'Cheque',5)", [D(12)]);
  f = { acctId: '77', format: 'OFX', txs: [{ date: D(20), amount: -40, payee: 'Hydro', ref: 'A2' }], balance: 850, balDate: D(10) }; commitImport(f, 1, prepareImport(f, 1, {})); await choose();
  // case 5 (the phone): a second starting balance on the same day as the bank's, made earlier but with a newer number (as from a sync)
  setup(); f = { acctId: '77', format: 'OFX', txs: [{ date: D(20), amount: -40, payee: 'Hydro', ref: 'A2' }], balance: 500, balDate: D(10) }; commitImport(f, 1, prepareImport(f, 1, {}));
  run("INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(1,?,950,'typed',2)", [D(10)]); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'in',100,'Later',9)", [D(3)]);
  const b5 = bal(); r = await choose();
  ok('Case 5: the dialog says the balance becomes the bank\'s 500 + 100 after = 600 (not the other starting balance)', /600/.test(r.shown || ''), [b5, r.shown]);
  ok('…and it does', bal() === 600, bal());
  ok('…the other starting balance is kept, set aside', q("SELECT COUNT(*) n FROM account_balances WHERE balance=950 AND compare=2 AND note LIKE '%set aside%'")[0].n === 1);
  ok('…no more question about it', bankGaps([1]).length === 0);
  // case 6: a balance correction the app made earlier (to match an older bank balance), on a day the bank's file covers
  setup(); f = { acctId: '77', format: 'OFX', txs: [{ date: D(20), amount: -40, payee: 'Hydro', ref: 'A2' }], balance: 500, balDate: D(10) }; commitImport(f, 1, prepareImport(f, 1, {}));
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,created) VALUES(1,?,'in',300,'Balance correction',?,5)", [D(15), corrCat()]);
  const b6 = bal(); r = await choose();
  ok('Case 6: a balance correction is not carried on top: the balance becomes the bank\'s 500', /500/.test(r.shown || '') && bal() === 500, [b6, r.shown, bal()]);
  setup(); run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',30,'Cheque',5)", [D(12)]);
  f = { acctId: '77', format: 'OFX', txs: [{ date: D(20), amount: -40, payee: 'Hydro', ref: 'A2' }], balance: 850, balDate: D(10) }; commitImport(f, 1, prepareImport(f, 1, {})); await choose();
  const a = await assets(); ok('The Assets page shows the same balance', /820/.test(a) || /820/.test(view().textContent), a.slice(0, 200));
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
