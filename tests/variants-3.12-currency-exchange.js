// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.12: currency exchange: rate / received / fee linked, fee is spending, market comparison for information, new cash account
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8769/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0'); setSetting('home_currency', 'CAD');
  const T = today(), d0 = dstr(dnum(T) - 10);
  for (const [c, v] of [['EUR', 1], ['CAD', 1.5]]) { run('INSERT OR REPLACE INTO fx(currency,per_eur,updated,source) VALUES(?,?,?,?)', [c, v, T, 't']); run('INSERT OR REPLACE INTO fx_history(currency,date,per_eur) VALUES(?,?,?)', [c, d0, v]); }
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Cash CAD','cash','CAD')"); run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,?,1000,1)", [dstr(dnum(T) - 60)]);
  BALC = {}; save(); await saveNow();
  const day = dstr(dnum(T) - 2);
  txForm(); await W(250); let box = document.querySelector('#sheet .sheet-box'); const $ = n => box.querySelector(`[name=${n}]`), inp = (n, v) => { $(n).value = v; $(n).dispatchEvent(new Event('input', { bubbles: true })); $(n).dispatchEvent(new Event('change', { bubbles: true })); };
  box.querySelector('[name=kind][value=transfer]').click(); await W(100);
  $('to_account_id').value = 'new'; $('to_account_id').dispatchEvent(new Event('change', { bubbles: true })); await W(100);
  ok('Choosing "+ New cash account" shows its currency and name', !box.querySelector('#newcash-wrap').hidden);
  $('nc_cur').value = 'EUR'; $('nc_cur').dispatchEvent(new Event('change', { bubbles: true })); ok('…named "Cash EUR" by itself', $('nc_name').value === 'Cash EUR');
  box.querySelector('[data-f=nc-make]').click(); await W(150);
  const eur = q("SELECT * FROM accounts WHERE name='Cash EUR'")[0]; ok('The EUR cash account is made and chosen', eur && eur.currency === 'EUR' && +$('to_account_id').value === eur.id);
  ok('The rate, fee and received fields show (two currencies)', box.querySelector('#fx-wrap').style.display !== 'none' && box.querySelector('#toamt-wrap').style.display !== 'none');
  inp('date', day); inp('amount', '300'); inp('xrate', '0.64'); await W(50);
  ok('Rate typed: received = 300 × 0.64 = 192', Math.abs(num($('to_amount').value) - 192) < 0.001, $('to_amount').value);
  inp('to_amount', '195'); await W(50); ok('Received typed: the rate follows (0.65)', Math.abs(num($('xrate').value) - 0.65) < 1e-6, $('xrate').value);
  const info = box.querySelector('[data-r=xinfo]').textContent; ok('Compared with the market rate (0.666667), for information', /Market rate that day: 1 CAD = 0\.666667 EUR/.test(info) && /lower/.test(info) && /information only/.test(info), info);
  inp('fee', '5'); $('fee_side').value = 'from'; $('fee_side').dispatchEvent(new Event('input', { bubbles: true })); await W(50);
  ok('A fee on top: received stays 195, the info says 305 leaves Cash CAD', Math.abs(num($('to_amount').value) - 195) < 0.001 && /305/.test(box.querySelector('[data-r=xinfo]').textContent), box.querySelector('[data-r=xinfo]').textContent);
  box.querySelector('[data-f=save]').click(); await W(400); BALC = {};
  const t = q("SELECT * FROM transactions WHERE kind='transfer'")[0];
  ok('Saved: 305 out of CAD (300 + fee 5), 195 EUR in, fee 5 on the CAD side', t && t.amount === 305 && t.to_amount === 195 && t.fee === 5 && t.fee_side === 'from' && !t.to_est, JSON.stringify(t));
  ok('Balances: Cash CAD 695, Cash EUR 195', Math.abs(acctBalance(1).balance - 695) < 0.01 && Math.abs(acctBalance(eur.id).balance - 195) < 0.01);
  const S = spendBy(day.slice(0, 8) + '01', ymEnd(day.slice(0, 7)));
  ok('Reports: only the fee (5) is spending, under "Currency exchange fees"; the margin is not', Math.abs((S.out['Currency exchange fees'] || 0) - 5) < 0.01 && Math.abs(S.total - 5) < 0.01, JSON.stringify(S.out));
  // open again: the form shows 300 exchanged and the fee 5
  txForm(t.id); await W(250); box = document.querySelector('#sheet .sheet-box');
  ok('Opened again: 300 exchanged, fee 5, rate 0.65', num($('amount').value) === 300 && num($('fee').value) === 5 && Math.abs(num($('xrate').value) - 0.65) < 1e-6, [$('amount').value, $('fee').value, $('xrate').value]);
  closeSheet();
  // coming home: 40 EUR left, shop takes a 2 EUR fee out of it, rate 1 EUR = 1.45 CAD on the 38 EUR
  txForm(); await W(250); box = document.querySelector('#sheet .sheet-box'); box.querySelector('[name=kind][value=transfer]').click(); await W(100);
  $('account_id').value = String(eur.id); $('account_id').dispatchEvent(new Event('change', { bubbles: true })); $('to_account_id').value = '1'; $('to_account_id').dispatchEvent(new Event('change', { bubbles: true })); await W(100);
  inp('date', T); inp('amount', '40'); inp('fee', '2'); $('fee_side').value = 'to'; $('fee_side').dispatchEvent(new Event('change', { bubbles: true })); inp('xrate', '1.45'); await W(50);
  ok('Coming home, fee taken from what you receive: 40 × 1.45 − 2 = 56 CAD', Math.abs(num($('to_amount').value) - 56) < 0.001, $('to_amount').value);
  box.querySelector('[data-f=save]').click(); await W(400); BALC = {};
  ok('Cash EUR back to 155, Cash CAD 751', Math.abs(acctBalance(eur.id).balance - 155) < 0.01 && Math.abs(acctBalance(1).balance - 751) < 0.01, [acctBalance(eur.id).balance, acctBalance(1).balance]);
  const S2 = spendBy(T.slice(0, 8) + '01', T); ok('The 2 CAD fee is spending too (with the 5 before: 7)', Math.abs((S2.out['Currency exchange fees'] || 0) - (day.slice(0, 7) === T.slice(0, 7) ? 7 : 2)) < 0.01, JSON.stringify(S2.out));
  BALC = {}; ok('The books agree', booksCheck().off.length === 0, JSON.stringify(booksCheck().off.map(x => x.a.name)));
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
