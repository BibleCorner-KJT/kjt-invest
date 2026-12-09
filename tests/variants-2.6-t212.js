// 2.6: rhodium, iridium, ruthenium; default account for a new transaction; Payee
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  db = new SQL.Database(); prepareDb(); clearCats(); loadFx(); BALC = {};
  // metals-api answer, mocked
  const nat0 = native; setSetting('metalsapi_key', 'k');
  window.native = async (cmd, a) => cmd === 'httpGet' && /metals-api/.test(a.url) ? { status: 200, body: JSON.stringify({ success: true, base: 'USD', rates: { XRH: 1 / 4650, USDXIR: 4500, XRU: 1 / 450, XAU: 1 / 2650 } }) } : cmd === 'httpGet' ? { status: 0 } : nat0(cmd, a);
  const o = await fetchMetalSource('metalsapi'); window.native = nat0;
  ok('Metals-API: rhodium, iridium, ruthenium read (both answer styles)', Math.round(o.XRH) === 4650 && o.XIR === 4500 && Math.round(o.XRU) === 450, JSON.stringify(o));
  ok('…asked at most once a day (free plan: 50 a month)', !!getSetting('metalsapi_last', ''));
  let none = true; window.native = async (cmd, a) => { if (cmd === 'httpGet' && /gold-api|yahoo/.test(a.url) && /XRH|XIR|XRU/.test(a.url)) none = false; return cmd === 'httpGet' ? { status: 0 } : nat0(cmd, a); };
  await fetchMetalSource('goldapi'); await fetchMetalSource('yahoo'); window.native = nat0;
  ok('Free sources are not asked for metals they do not have', none);
  run("INSERT INTO prices(symbol,price,currency,updated,source) VALUES('XRH',4650,'USD',?,'entered by you')", [new Date().toISOString()]);
  ok('A rhodium price typed in is used', spot('XRH') && spot('XRH').price === 4650);
  state.tab = 'markets'; render();
  ok('The Prices page shows rhodium, iridium, ruthenium', /Rhodium.*Iridium.*Ruthenium/.test(document.getElementById('view').textContent));
  // default account
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'A','chequing','CAD'),(2,'B','savings','CAD'),(3,'C','chequing','CAD')");
  state.txAcct = ''; setSetting('tx_acct_last', '3'); txForm(); let sel = document.querySelector('#sheet select[name=account_id]');
  ok('New transaction starts in the last account used', sel && sel.value === '3', sel && sel.value); closeSheet();
  setSetting('tx_acct_def', '2'); txForm(); sel = document.querySelector('#sheet select[name=account_id]');
  ok('…or in the account chosen in Settings', sel && sel.value === '2', sel && sel.value);
  ok('The field is called Payee', /Payee/.test(document.querySelector('#sheet').textContent) && !/Paid to \/ received from/.test(document.querySelector('#sheet').textContent)); closeSheet();
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
