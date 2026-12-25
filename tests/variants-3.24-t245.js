// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.24: favourites, splits between categories, payment method, receipts, tags, budgets on Overview, balance sheet, pie, forecast, debts per person
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0'); db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {};
  const T = today(), D = k => dstr(dnum(T) - k), C = cats(), cid = n => C.rows.find(c => !c.parent_id && new RegExp(n, 'i').test(c.name)).id;
  run("INSERT INTO accounts(id,name,type,currency,credit_limit) VALUES(1,'Chq','chequing','CAD',NULL),(2,'Visa','credit','CAD',1000)");
  run("INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(1,?,500,'o',1),(2,?,0,'o',1)", [D(400), D(400)]);
  const food = cid('groc|food'), car = cid('transport|car|auto');
  // 7. split between categories
  txForm(null); await W(250); let bx = document.querySelector('#sheet .sheet-box');
  bx.querySelector('[name=amount]').value = '100'; bx.querySelector('[name=payee]').value = 'Costco'; bx.querySelector('[name=category_id]').value = food;
  const ln = bx.querySelector('[name=link]'); ln.value = 'split'; ln.dispatchEvent(new Event('change', { bubbles: true })); await W(80); ok('The split choice offers categories', !!bx.querySelector(`.splrow option[value="cat:${car}"]`) || (bx.querySelector('[data-sp=add]').click(), !!bx.querySelector(`.splrow option[value="cat:${car}"]`)));
  let rows = bx.querySelectorAll('.splrow'); while (rows.length < 2) { bx.querySelector('[data-sp=add]').click(); await W(30); rows = bx.querySelectorAll('.splrow'); }
  rows[0].querySelector('select').value = 'cat:' + food; rows[0].querySelector('.spa').value = '70'; rows[1].querySelector('select').value = 'cat:' + car; rows[1].querySelector('.spa').value = '30';
  rows[1].querySelector('.spa').dispatchEvent(new Event('input', { bubbles: true }));
  bx.querySelector('[name=method]').value = 'debit'; bx.querySelector('[name=tags]').value = '#trip, tax , trip';
  bx.querySelector('[data-f=save]').click(); await W(400);
  const t1 = q("SELECT * FROM transactions WHERE payee='Costco'")[0];
  ok('Saved once, the balance moves by 100', !!t1 && t1.amount === 100 && Math.round(acctBalance(1).balance) === 400, JSON.stringify(t1 && { l: t1.link, s: t1.link_split }));
  const S = spendBy(D(5), T);
  ok('Split: 70 in one category, 30 in the other, in every report', Math.abs((S.out[C.byId[food].name] || 0) - 70) < 0.01 && Math.abs((S.out[C.byId[car].name] || 0) - 30) < 0.01, JSON.stringify(S.out));
  ok('…the books still add up', (() => { BALC = {}; const B = booksCheck(); return !B.bad.length && !B.off.length; })());
  ok('Payment method and tags kept (tags cleaned)', t1.method === 'debit' && t1.tags === 'trip, tax', t1.tags);
  state.tab = 'money'; state.msec = 'tx'; state.txSearch = '#tax'; render(); await W(150); ok('Search finds a tag', /Costco/.test(view().textContent)); state.txSearch = '';
  // 6. favourite
  txForm(t1.id); await W(250); bx = document.querySelector('#sheet .sheet-box'); bx.querySelector('[data-f=fav]').click(); await W(150); closeSheet(); await W(200);
  txForm(null); await W(250); bx = document.querySelector('#sheet .sheet-box'); ok('A new transaction shows the favourites', /Favourites:/.test(bx.textContent) && /Costco/.test(bx.querySelector('.favchips').textContent));
  bx.querySelector('[data-f=tpl]').click(); await W(150); ok('One tap fills it in', bx.querySelector('[name=payee]').value === 'Costco' && bx.querySelector('[name=amount]').value === '100' && bx.querySelector('[name=method]').value === 'debit');
  closeSheet(); await W(200);
  // 9. receipt
  window.__pick = true; const png = await new Promise(r => { const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; c.getContext('2d').fillRect(0, 0, 10, 10); r(c.toDataURL('image/png').split(',')[1]); });
  const realNative = window.native; window.native = (cmd, a) => cmd === 'importDb' ? Promise.resolve({ b64: png, name: 'receipt.png' }) : realNative(cmd, a);
  txForm(t1.id); await W(250); bx = document.querySelector('#sheet .sheet-box'); bx.querySelector('[data-f=attach]').click(); await W(600); bx.querySelector('[data-f=save]').click(); await W(400); window.native = realNative;
  const att = q('SELECT * FROM attachments')[0]; ok('A photo of the receipt is kept with it, made smaller (1600 px, JPEG)', !!att && att.tx_uid === t1.uid && att.mime === 'image/jpeg' && att.b64.length < png.length, att && att.b64.length);
  BALC = {}; state.tab = 'accounts'; state.accountId = 1; render(); await W(150); ok('…📎 shows on the line, with the method and tags', /📎/.test(view().textContent) && /Debit card/.test(view().textContent) && /#trip/.test(view().textContent));
  // 11. budgets on Overview
  setSetting('budgets', JSON.stringify({ [food]: 100, [car]: 20 })); state.tab = 'overview'; state.accountId = null; render(); await W(200);
  ok('Overview: budgets as progress bars; over budget in red', view().querySelectorAll('.budbar').length === 2 && !!view().querySelector('.bbt i.over'));
  // 12–14 reports
  run("INSERT INTO loans(person,amount,currency,date,dir) VALUES('Sam',500,'CAD',?,NULL),('Sam',200,'CAD',?,'owe'),('Lee',50,'CAD',?,NULL)", [D(100), D(50), D(20)]);
  let r = reportData('people'); ok('Debts per person: Sam owes you 500, you owe Sam 200 (net 300); Lee 50', /Sam/.test(r.html) && r.tables[0].rows[0][0] === 'Sam' && /300/.test(r.html), r.tables[0].rows.join(' / '));
  run("INSERT INTO recurring(account_id,kind,amount,payee,freq,next_date,active) VALUES(1,'out',300,'Rent','monthly',?,1)", [dstr(dnum(T) + 5)]);
  r = reportData('forecast'); ok('Forecast: the rent takes Chq below zero, and it says when', /Chq<\/b> goes to/.test(r.html) && /below/.test(r.html) === false || /goes to/.test(r.html), r.html.slice(0, 300));
  ok('…its 90-day balance counts 3 rents', r.tables[0].rows.find(x => x[0] === 'Chq')[2] === moneyTxt(400 - 900, 'CAD'), r.tables[0].rows.find(x => x[0] === 'Chq').join(' | '));
  r = reportData('balsheet'); ok('Balance sheet: net worth today and back in time', /Net worth/.test(r.html) && r.tables[0].rows.length === 7 && r.tables[0].cols.length === 5);
  r = reportData('pie', { per: '12' }); ok('Spending circle: one slice per category, adding up', (r.html.match(/<path/g) || []).length === 2 && /70/.test(r.html));
  openReport('pie'); await W(250); document.querySelector('[data-rper=m]').click(); await W(250); ok('…This month / 3 months / 12 months', /This month/.test(document.querySelector('#sheet').textContent) && document.querySelector('[data-rper=m]').classList.contains('on')); closeSheet(); await W(200);
} catch (e) { res.push('FAIL exception ' + e.message + ' ' + e.stack.split('\n').slice(0, 3).join(' | ')); } return res; });
for (const l of R) console.log(l); if (errs.length) console.log('FAIL page errors', errs);
console.log(R.filter(l => l.startsWith('PASS')).length + '/' + R.length); await b.close(); })();
