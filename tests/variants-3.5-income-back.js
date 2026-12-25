// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.5: income counted once, by category; Back always goes to the page before
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const T = today(), ym = T.slice(0, 7), prev = (() => { let [y, m] = ym.split('-').map(Number); m--; if (!m) { m = 12; y--; } return `${y}-${String(m).padStart(2, '0')}`; })();
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD')");
  run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2024-01-01',0,1)");
  run("INSERT INTO properties(id,name,type,currency,purchase_date,purchase_price) VALUES(1,'Elm condo','condo','CAD','2024-01-01',1),(2,'Maple house','house','CAD','2024-01-01',1)");
  run("INSERT INTO rent_periods(property_id,start_date,monthly_rent,tenant) VALUES(1,'2024-01-01',1800,'John Smith'),(2,'2024-01-01',1500,'Ann Lee')");
  const rc = rentCat(), sal = (() => { run("INSERT INTO categories(name,kind) VALUES('Salary','in')"); const id = q('SELECT last_insert_rowid() id')[0].id; clearCats(); return id; })();
  // this month: salary + Elm rent arriving NOT linked (payee = tenant) ; last month: Elm rent linked
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,created) VALUES(1,?,'in',4000,'Employer',?,2),(1,?,'in',1800,'JOHN SMITH E-TRANSFER',NULL,3)", [ym + '-01', sal, ym + '-01']);
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,link,created) VALUES(1,?,'in',1800,'John Smith',?,'property:1:rent',4)", [prev + '-02', rc]);
  save(); await saveNow(); BALC = {};
  const x = ieModel()[ym], IR = incomeRows(x), labels = IR.map(r => r[0]);
  ok('No more "Your income transactions": income by category', !labels.some(l => /income transactions/i.test(l)) && labels.includes('Salary'), labels.join(' | '));
  ok('The unlinked rent deposit is counted once, as Elm\'s rent', IR.filter(r => /^Rent: Elm condo$/.test(r[0])).reduce((n, r) => n + r[1], 0) === 1800 && !labels.includes('No category'), labels.join(' | '));
  ok('Maple (no rent arrived): expected this month, not income (3.6)', !IR.some(r => /Maple/.test(r[0])) && IR.exp.some(([nm, v]) => nm === 'Maple house' && v === 1500), JSON.stringify(IR.exp));
  ok('Income = salary 4000 + Elm 1800 = 5800 (actual money only)', Math.round(ieInc(x)) === 5800, ieInc(x));
  // Elm is followed by the accounts: a past month with no rent is not income
  const xp = ieModel()[prev] || {}; ok('Last month: linked rent counted once', incomeRows(xp).filter(r => /Elm/.test(r[0])).reduce((n, r) => n + r[1], 0) === 1800);
  const pp = (() => { let [y, m] = prev.split('-').map(Number); m--; if (!m) { m = 12; y--; } return `${y}-${String(m).padStart(2, '0')}`; })();
  ok('A month where Elm\'s rent never arrived: not income, shown as not received', incomeRows(ieModel()[pp] || {}).miss.some(([nm, v]) => nm === 'Elm condo' && v === 1800) && !incomeRows(ieModel()[pp] || {}).some(r => /Elm/.test(r[0])));
  // the month sheet: link button
  monthSheet(); await W(200); let box = document.querySelector('#sheet');
  ok('The month sheet lists the lines and offers to link the rent deposit', box && /Salary/.test(box.textContent) && /looks like rent/.test(box.textContent) && !/income transactions/.test(box.textContent), box && box.textContent.replace(/\s+/g, ' ').slice(0, 300));
  box.querySelector('[data-f=linkrent]').click(); await W(300);
  ok('Linked: the deposit now belongs to Elm\'s rent, income unchanged', q("SELECT link FROM transactions WHERE payee='JOHN SMITH E-TRANSFER'")[0].link === 'property:1:rent' && (BALC = {}, Math.round(ieInc(ieModel()[ym])) === 5800));
  await undo(); await W(300); BALC = {};
  ok('Undo unlinks it', !q("SELECT link FROM transactions WHERE payee='JOHN SMITH E-TRANSFER'")[0].link);
  // Back
  const tab = t => document.querySelector(`#tabs [data-tab="${t}"]`).click();
  state.tab = 'overview'; render(); await W(100); tab('markets'); await W(150); tab('assetsgroup'); await W(150); tab('money'); await W(150);
  ok('The back button shows after moving with the bottom bar', !document.getElementById('back').hidden);
  document.getElementById('back').click(); await W(150); const t1 = state.tab;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true })); await W(150); const t2 = state.tab;
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })); await W(150); const t3 = state.tab;
  ok('Back, Alt+← and Backspace go back one page at a time: Assets, Prices, Overview', /^(assets|accounts|assetsgroup)/.test(t1) && t2 === 'markets' && t3 === 'overview', [t1, t2, t3].join(' → '));
  tab('money'); await W(150); txForm(null); await W(200); const inp = document.querySelector('#sheet input'); inp.focus();
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })); await W(100);
  ok('Backspace while typing does not go back', !document.getElementById('sheet').hidden && state.tab === 'money'); closeSheet();
  window.dispatchEvent(new MouseEvent('mouseup', { button: 3 })); await W(150);
  ok('The mouse back button goes back', state.tab === 'overview', state.tab);
  BALC = {}; ok('The books agree', booksCheck().off.length === 0);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
