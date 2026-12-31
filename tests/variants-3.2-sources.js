// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.2: About › Sources lists every place the app takes information from
const fs = require('fs'), { chromium } = require('/opt/npm-tools/node_modules/playwright');
const src = fs.readFileSync(require('path').join(process.env.TREE || '.', 'src/www/app.js'), 'utf8');
const code = src.replace(/const SOURCES = \[[\s\S]*?\n\];/, '');
const hosts = [...new Set([...code.matchAll(/https:\/\/([a-z0-9.-]+)/gi)].map(m => m[1]).filter(h => h !== 'query'))];
const covered = { 'knowingjesus.today': '' /* our own page: a link and the printed footer, nothing is asked from it */, 'query1.finance.yahoo.com': 'finance.yahoo.com', 'api.gold-api.com': 'gold-api.com', 'raw.githubusercontent.com': 'github.com/BibleCorner-KJT', 'cdn.jsdelivr.net': 'fawazahmed0', 'latest.currency-api.pages.dev': 'fawazahmed0', 'open.er-api.com': 'exchangerate-api.com', 'api.frankfurter.dev': 'frankfurter.dev', 'assets.parqet.com': 'parqet.com' };
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 2600 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const listed = await p.evaluate(() => { state.tab = 'more'; render(); return { urls: SOURCES.flatMap(g => g[1].map(x => x[1])).filter(Boolean).join(' '), shown: /Sources/.test(document.getElementById('view').textContent) && document.querySelectorAll('.srcrow').length }; });
const res = [], ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : ''));
const missing = hosts.filter(h => !listed.urls.includes(covered[h] ?? h));
ok('Every web address the app asks is in Sources (' + hosts.length + ' addresses)', !missing.length, missing.join(', '));
ok('About shows the Sources section with every entry', listed.shown >= 20, listed.shown);
await p.evaluate(() => { const h = [...document.querySelectorAll('h2.sect')].find(x => /Sources/.test(x.textContent)); h.scrollIntoView(); });
await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'v32-sources.png') });
console.log(res.join('\n')); if (errs.length) console.log('PAGEERRORS', errs); const f = res.filter(x => x.startsWith('FAIL')).length; console.log(`${res.length - f}/${res.length} passed`); await b.close(); })();
