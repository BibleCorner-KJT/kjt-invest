// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// Runs inside the Mac app and the Windows app (test builds): every ability the screens ask of the computer
const R = [], ck = (n, c, i) => R.push((c ? 'PASS ' : 'FAIL ') + n + (i === undefined ? '' : '  ' + JSON.stringify(i).slice(0, 300))), W = ms => new Promise(r => setTimeout(r, ms));
try {
for (let i = 0; i < 60 && !APP_READY; i++) await W(500);
ck('the app opened', APP_READY, document.getElementById('view').innerText.slice(0, 120)); ck('fast database engine', typeof WebAssembly === 'object' && !document.querySelector('script[src="sql-asm.js"]')); ck('the file is read directly', STARTT.how === 'direct', STARTT);
ck('encryption is there', !!(window.crypto && crypto.subtle)); ck('it knows where it is', (MAC || WIN) && (await native('appInfo', {})).platform === (WIN ? 'windows' : 'mac'));
setSetting('auto_prices', '0');
const big = bytesToB64(crypto.getRandomValues(new Uint8Array(60000))).repeat(1); await native('fileWrite', { name: 'zz-test', b64: big });
ck('own files: write, read, list, delete', (await native('fileRead', { name: 'zz-test' })).b64 === big && (await native('fileList', { prefix: 'zz' })).files.length === 1 && (await native('fileDelete', { name: 'zz-test' })).ok && !(await native('fileRead', { name: 'zz-test' })).b64);
const esc1 = []; for (const n of ['../portfolio.sqlite', '.x', 'a/b', '', 'a\n', 'é']) esc1.push((await native('fileRead', { name: n })).error); ck('a wrong file name is refused', esc1.every(x => x === 'bad file name'), esc1);
ck('damaged data is never written', (await native('saveDb', { b64: '%%%' })).error === 'bad data' && (await native('saveDb', {})).error === 'bad data');
ck('only https', (await native('httpGet', { url: 'http://example.com' })).error === 'only https' && (await native('httpGet', { url: 'file:///etc/passwd' })).error === 'only https' && !!(await native('openUrl', { url: 'tel:1' })).error);
const u = await native('httpGet', { url: UPDATE_URLS[1] }); ck('the internet is reached', u.status === 200 && /android/.test(u.body), u.status);
ck('no answer is said, not guessed', (await native('httpGet', { url: 'https://nowhere.invalid/' })).status === 0);
const other = []; for (const x of [...(WIN ? ['https://example.com/', 'https://kjt-finance.invalid/..%5Cprefs.json', 'https://kjt-finance.invalid/C:/Windows/win.ini', 'file:///C:/Windows/win.ini', 'https://kjt-finance.invalid/%2e%2e%2fLICENSE.txt'] : []), 'kjt://app/../Info.plist', 'kjt://app/%2e%2e/Info.plist', 'kjt://other/index.html', 'file:///etc/passwd']) other.push(await fetch(x).then(r => r.ok, () => false)); ck('the page cannot read other files', other.every(x => !x), other);
const p0 = (await native('getPrefs', {})).json; await native('setPrefs', { json: '{"t":"é"}' }); ck('small settings', (await native('getPrefs', {})).json === '{"t":"é"}'); await native('setPrefs', { json: p0 });
ck('sync folder: none chosen yet', (await native('syncInfo', {})).set === false && (await native('syncList', {})).error === 'no sync folder');
ck('an unknown wish is refused', (await native('nope', {})).error === 'unknown command');
/* the same sums as on the other apps, with fixed rates */
run("INSERT OR REPLACE INTO fx(currency,per_eur,updated,source) VALUES('CAD',1.5,'2026-01-01','t'),('USD',1.1,'2026-01-01','t'),('EUR',1,'2026-01-01','t')"); loadFx(); BALC = {};
const sums = q('SELECT id FROM accounts ORDER BY id').map(a => { const b = acctBalance(a.id, '2026-12-31'); return b ? b.balance : null; }); journalSync(); const bk = booksCheck(); ck('the books add up', !bk.bad.length && !bk.off.length && sums.length > 3); R.push('SUMS ' + JSON.stringify(sums));
/* what fits the screen */
const T = ['overview', 'assetsgroup', 'money', 'markets', 'stewardship', 'more']; const wide = []; for (const t of T) { state.tab = t; render(); await W(700); if (document.documentElement.scrollWidth > innerWidth + 1) wide.push(t); } ck('every page fits the screen', !wide.length, [innerWidth, wide]);
const cs = getComputedStyle(document.documentElement), top = document.getElementById('top').getBoundingClientRect(), bt = document.getElementById('settings').getBoundingClientRect(); ck('the top bar keeps clear of the notch', bt.top > 5, bt.top);
ck('Settings speak of this computer', (WIN ? /installed when you press Restart/ : /for Mac/).test(document.getElementById('view').textContent)); const sec = await securityCard(); ck('…and Security too', (MAC || /hidden in screenshots/.test(sec)) && !/list of open apps/.test(sec) && !/Works on Android/.test(sec));
state.tab = 'overview'; render();
} catch (e) { R.push('FAIL threw ' + (e.stack || e)); }
return R.join('\n');
