// 3.14: hearts to favourite currencies; the sources panel explains itself
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0'); setSetting('home_currency', 'CAD');
  for (const [src, code, v] of [['ecb', 'CAD', 1.37], ['boc', 'CAD', 1.38], ['erapi', 'CAD', 1.375], ['fawaz', 'CAD', 1.372], ['erapi', 'KWD', 0.307], ['fawaz', 'KWD', 0.3072], ['ecb', 'EUR', 0.92], ['boc', 'EUR', 0.921], ['erapi', 'EUR', 0.92], ['fawaz', 'EUR', 0.919]])
    run("INSERT INTO source_quotes(source,kind,code,value,updated) VALUES(?,'fx',?,?,?)", [src, code, v, today()]);
  for (const [c, v] of [['EUR', 1], ['USD', 1.09], ['CAD', 1.49], ['KWD', 0.334], ['GBP', 0.85], ['JPY', 160], ['CHF', 0.95], ['AED', 4]]) run('INSERT OR REPLACE INTO fx(currency,per_eur,updated,source) VALUES(?,?,?,?)', [c, v, today(), 't']);
  loadFx && loadFx(); BALC = {}; save();
  favPickSheet(); await W(200); let box = document.querySelector('#sheet .sheet-box');
  ok('Every currency has a heart', box.querySelectorAll('[data-fh]').length === allCurrencies().length - 1, box.querySelectorAll('[data-fh]').length);
  const s = box.querySelector('#fsearch'); s.value = 'dinar'; s.dispatchEvent(new Event('input', { bubbles: true }));
  ok('Search finds the dinars', [...box.querySelectorAll('#flist .item')].filter(r => !r.hidden).some(r => r.dataset.fc0 === 'KWD'));
  const hk = box.querySelector('[data-fh=KWD]'); hk.click(); await W(50);
  ok('Tapping the heart makes KWD a favourite (♥)', favs().includes('KWD') && hk.textContent === '♥' && hk.classList.contains('on'));
  hk.click(); await W(50); ok('Tapping again removes it (♡)', !favs().includes('KWD') && hk.textContent === '♡'); hk.click();
  box.querySelector('[data-f=done]').click(); await W(200);
  state.tab = 'markets'; render(); await W(300); let v = view().textContent.replace(/\s+/g, ' ');
  ok('The Prices page lists KWD with a filled heart, and the button to all currencies', /KWD/.test(v) && view().querySelector('[data-unfav=KWD]').textContent === '♥' && !!view().querySelector('[data-act=fav-pick]'));
  setSetting('conv_from', 'KWD'); setSetting('conv_to', 'KWD'); render(); await W(200); v = view().textContent.replace(/\s+/g, ' ');
  ok('Same currency both sides: it says so instead of "1 +0.00%"', /the same currency, so every source says 1/.test(v));
  setSetting('conv_from', 'KWD'); setSetting('conv_to', 'CAD'); render(); await W(200); v = view().textContent.replace(/\s+/g, ' ');
  ok('KWD → CAD: the ECB and the Bank of Canada "do not publish KWD"', (v.match(/does not publish KWD/g) || []).length === 2, v.slice(v.indexOf('Sources for'), v.indexOf('Sources for') + 300));
  ok('…the other two give a rate', /ExchangeRate-API\s*\d/.test(v.slice(v.indexOf('Sources for'))));
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
