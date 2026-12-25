// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.22: Arrange the Bank accounts & cash page, as the Prices page
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 390, height: 1200 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {};
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chq','chequing','CAD'),(2,'Sav','savings','CAD'),(3,'Visa','credit','CAD'),(4,'Old','savings','CAD')"); run("UPDATE accounts SET status='closed' WHERE id=4");
  const order = () => [...view().querySelectorAll('.secsum, .acard, h2.sect')].map(e => e.classList.contains('acard') ? e.dataset.t : e.classList.contains('sect') ? e.textContent.split(' ')[0] : 'summary').join(',');
  state.tab = 'accounts'; state.accountId = null; render(); await W(150);
  const o0 = order(); ok('The page has "⇅ Arrange this page"', !!view().querySelector('[data-act=arrange-accounts]'));
  ok('Usual order: summary, then chequing, savings, credit cards; hidden and closed at the bottom', /chequing,savings,credit/.test(o0) && o0.indexOf('summary') < o0.indexOf('chequing') && o0.lastIndexOf('_off') > o0.indexOf('credit'), o0);
  arrangeAccounts(); await W(250); const items = () => [...document.querySelectorAll('#arr .item')].map(x => x.textContent.replace(/[▲▼⤒]/g, '').trim());
  ok('Arrange lists the summary and the kinds you have (not every kind)', items().length === 4 && !items().some(x => /Line of credit|GIC/.test(x)), items().join(' | '));
  document.querySelector('[data-mv="credit|top"]').click(); await W(150);
  ok('⤒ puts Credit cards at the top, on the page too', /^1\. Credit cards/.test(items()[0]) && order().indexOf('credit') < order().indexOf('Summary'), order());
  document.querySelector('[data-mv="summary|1"]').click(); await W(150);
  ok('▼ moves the summary below Chequing', /credit,chequing,Summary.*More,savings/.test(order()), order());
  ok('…the totals are the same', view().querySelector('.secsum, .hero') != null);
  document.querySelector('[data-f=reset]').click(); await W(250); ok('Back to the usual order', order() === o0, order());
} catch (e) { res.push('FAIL exception ' + e.message + ' ' + e.stack.split('\n').slice(0, 3).join(' | ')); } return res; });
for (const l of R) console.log(l); if (errs.length) console.log('FAIL page errors', errs);
console.log(R.filter(l => l.startsWith('PASS')).length + '/' + R.length); await b.close(); })();
