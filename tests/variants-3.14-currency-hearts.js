// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.14: hearts to favourite currencies; the sources panel explains itself
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0'); setSetting('home_currency', 'CAD');
  for (const [src, code, v] of [['ecb', 'CAD', 1.37], ['boc', 'CAD', 1.38], ['erapi', 'CAD', 1.375], ['fawaz', 'CAD', 1.372], ['erapi', 'KWD', 0.307], ['fawaz', 'KWD', 0.3072], ['ecb', 'EUR', 0.92], ['boc', 'EUR', 0.921], ['erapi', 'EUR', 0.92], ['fawaz', 'EUR', 0.919]])
    run("INSERT INTO source_quotes(source,kind,code,value,updated) VALUES(?,'fx',?,?,?)", [src, code, v, today()]);
  for (const [c, v] of [['EUR', 1], ['USD', 1.09], ['CAD', 1.49], ['KWD', 0.334], ['GBP', 0.85], ['JPY', 160], ['CHF', 0.95], ['AED', 4], ['QAR', 3.97], ['BHD', 0.41]]) run('INSERT OR REPLACE INTO fx(currency,per_eur,updated,source) VALUES(?,?,?,?)', [c, v, today(), 't']);
  loadFx && loadFx(); BALC = {}; save();
  state.tab = 'markets'; setSetting('conv_from', 'USD'); setSetting('conv_to', 'CAD'); render(); await W(300);
  ok('No separate "Favourite currencies" section any more', ![...view().querySelectorAll('h2.sect')].some(h => /Favourite currencies/.test(h.textContent)));
  const card = view().querySelector('#cv-amt').closest('.card');
  ok('Favourites sit at the bottom of the converter, under the result', !!card.querySelector('.convfav') && card.querySelector('.convres').compareDocumentPosition(card.querySelector('.convfav')) & Node.DOCUMENT_POSITION_FOLLOWING);
  view().querySelector('[data-cpick=to]').click(); await W(200); let box = document.querySelector('#sheet .sheet-box');
  ok('The To list opens with a heart on every currency', box.querySelectorAll('#clist [data-fh]').length === allCurrencies().length);
  const si = box.querySelector('#csearch'), seen = () => [...box.querySelectorAll('[data-cc]')].filter(r => r.offsetParent !== null).map(r => r.dataset.cc);
  const before = seen().length; const type = v => { si.value = v; si.dispatchEvent(new Event('input', { bubbles: true })); };
  type('q'); ok('Typing Q shows only matches (really shown, not just marked), QAR first', seen()[0] === 'QAR' && seen().length < before && seen().every(c => /q/i.test(c + curName(c))), seen().join());
  type('qa'); ok('Typing QA leaves QAR alone', seen().join() === 'QAR', seen().join());
  type('dinar'); ok('Search by name finds the dinars', seen().includes('KWD') && seen().every(c => /dinar/i.test(curName(c))), seen().join());
  type('zzz'); ok('No match: says so', seen().length === 0 && !box.querySelector('#cnone').hidden);
  type(''); ok('Cleared: the whole list is back', seen().length === before, [seen().length, before]);
  const hk = box.querySelector('#clist [data-fh=KWD]'); hk.click(); await W(50);
  ok('Tapping the heart adds KWD to favourites (♥) and the list stays open', favs().includes('KWD') && hk.textContent === '♥' && !document.getElementById('sheet').hidden);
  hk.click(); await W(50); ok('Tapping again removes it (♡)', !favs().includes('KWD') && hk.textContent === '♡'); hk.click(); await W(50);
  box.querySelector('#clist [data-cc=EUR]').click(); await W(250);
  ok('Tapping a currency chooses it and closes the list', getSetting('conv_to') === 'EUR' && document.getElementById('sheet').hidden);
  const fv = view().querySelector('.convfav [data-favto=KWD]'); ok('KWD is now among the favourites in the converter', !!fv);
  fv.click(); await W(200); ok('Tapping a favourite converts to it', getSetting('conv_to') === 'KWD');
  view().querySelector('[data-act=fav-reorder]').click(); await W(150); ok('Reorder shows the arrows only when asked', view().querySelectorAll('.convfav [data-favmv]').length > 0);
  view().querySelector('[data-act=fav-reorder]').click(); await W(150); ok('…Done hides them again', view().querySelectorAll('.convfav [data-favmv]').length === 0);
  view().querySelector('[data-cpick=from]').click(); await W(150); box = document.querySelector('#sheet .sheet-box'); box.querySelector('#clist [data-fh=JPY]').click(); closeSheet(); await W(200);
  ok('Closing the list after a heart updates the favourites at once', !!view().querySelector('.convfav [data-favto=JPY]'));
  setSetting('conv_from', 'KWD'); setSetting('conv_to', 'KWD'); render(); await W(200); v = view().textContent.replace(/\s+/g, ' ');
  ok('Same currency both sides: it says so instead of "1 +0.00%"', /the same currency, so every source says 1/.test(v));
  setSetting('conv_from', 'KWD'); setSetting('conv_to', 'CAD'); render(); await W(200); v = view().textContent.replace(/\s+/g, ' ');
  ok('KWD → CAD: the ECB and the Bank of Canada "do not publish KWD"', (v.match(/does not publish KWD/g) || []).length === 2, v.slice(v.indexOf('Sources for'), v.indexOf('Sources for') + 300));
  ok('…the other two give a rate', /ExchangeRate-API\s*\d/.test(v.slice(v.indexOf('Sources for'))));
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
