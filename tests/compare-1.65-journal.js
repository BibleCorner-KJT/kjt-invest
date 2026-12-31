// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 2.0: balances must be identical before (1.65) and after (2.0) on a rich random database
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch();
const open = async port => { const p = await (await b.newContext()).newPage(); p.on('pageerror', e => console.log('PAGEERROR', port, e.message));
  await p.route(/^https:\/\/(?!localhost)/, r => r.abort()); await p.goto(`http://localhost:${port}/index.html`); await p.waitForTimeout(1300); return p; };
const old = await open(8766);
const dbb64 = await old.evaluate(() => { setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(R() * a.length)];
  run("INSERT OR REPLACE INTO fx(currency,per_eur,updated,source) VALUES('CAD',1.5,'2026-01-01','t'),('USD',1.1,'2026-01-01','t')"); loadFx();
  const acs = [[1,'Chq','chequing','CAD'],[2,'Sav','savings','CAD'],[3,'Visa','credit','CAD'],[4,'USD acct','chequing','USD'],[5,'Cash','cash','CAD'],[6,'MC','credit','USD']];
  for (const a of acs) run('INSERT INTO accounts(id,name,type,currency,owners) VALUES(?,?,?,?,1)', a);
  const T = dnum(today());
  for (const a of acs) for (let k = 0; k < 4; k++) run('INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(?,?,?,?,?)', [a[0], dstr(T - 400 + k * 110 + Math.floor(R() * 20)), Math.round((R() * 4000 - (a[2] === 'credit' ? 1500 : 500)) * 100) / 100, 'chk', Math.floor(R() * 2e12)]);
  for (let i = 0; i < 1500; i++) { const a = pick(acs), d = dstr(T - Math.floor(R() * 420)), kind = pick(['in', 'out', 'out', 'transfer']), amt = Math.round(R() * 50000) / 100;
    const to = kind === 'transfer' ? pick(acs.filter(x => x !== a))[0] : null;
    run('INSERT INTO transactions(account_id,date,kind,amount,to_account_id,created,nobal,to_amount) VALUES(?,?,?,?,?,?,?,?)', [a[0], d, kind, amt, to, Math.floor(R() * 2e12), R() < 0.05 ? 1 : null, to && R() < 0.3 ? Math.round(amt * 1.3 * 100) / 100 : null]); }
  save(); BALC = {};
  return bytesToB64(db.export()); });
const dates = await old.evaluate(() => { const T = dnum(today()); return [0, 5, 30, 77, 150, 260, 399, 410, 430].map(k => dstr(T - k)); });
const snap = (p) => p.evaluate(ds => { BALC = {}; const out = {}; for (const a of q('SELECT * FROM accounts')) { const bf = balanceFn(a); out[a.id] = ds.map(d => { const x = acctBalance(a.id, d); return [x ? x.balance : null, bf(d), x ? x.date : null, x ? x.checked : null]; }); } return out; }, dates);
const before = await snap(old);
const neu = await open(8765);
await neu.evaluate(b64 => { const u = b64ToBytes(b64); db = new SQL.Database(u); prepareDb(); loadFx(); run('UPDATE transactions SET to_est=NULL WHERE to_est IN (1,2)'); BALC = {}; }, dbb64);
const after = await snap(neu);
let bad = 0, n = 0;
for (const id in before) before[id].forEach((r, i) => { const s = after[id][i]; n++;
  const eq = (x, y) => (x == null && y == null) || (x != null && y != null && Math.abs(x - y) < 0.0101);
  if (!eq(r[0], s[0]) || !eq(r[1], s[1]) || r[2] !== s[2] || r[3] !== s[3]) { bad++; if (bad < 12) console.log('DIFF acct', id, dates[i], JSON.stringify(r), JSON.stringify(s)); } });
console.log(`${bad ? 'FAIL' : 'PASS'} compared ${n} balances: ${bad} differ`);
const J = await neu.evaluate(ds => { BALC = {}; const B = booksCheck(); let n = 0, off = [];
  for (const a of q('SELECT * FROM accounts')) for (const d of ds) { const x = (acctBalance(a.id, d) || {}).balance ?? null, y = jBalance(a.id, d); n++; if (!((x == null && y == null) || (x != null && y != null && Math.abs(x - y) < 0.005))) off.push([a.id, d, x, y]); }
  const dd = q("SELECT p.amt, p.cur, j.ref FROM postings p JOIN journal j ON j.id=p.jid WHERE p.acct='D' LIMIT 4").map(x => [x, q('SELECT kind, amount, to_amount, account_id, to_account_id, (SELECT currency FROM accounts WHERE id=account_id) c1, (SELECT currency FROM accounts WHERE id=to_account_id) c2 FROM transactions WHERE uid=?', [x.ref])[0]]);
  return { dd, entries: B.n, postings: B.np, bad: B.bad.length, trial: B.trial, n, off: off.slice(0, 8), offN: off.length }; }, dates);
console.log('journal (1.65 data): ' + JSON.stringify(J));
await b.close(); })();
