// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.11: loans you owe (mortgage), the interest/principal split, linking a bank payment; Actual Budget and Grisbi files
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const T = today(), cm = T.slice(0, 7), pm = ymAdd(cm, -1), p2 = ymAdd(cm, -2), p3 = ymAdd(cm, -3);
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD')"); run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,?,5000,1)", [p3 + '-01']);
  BALC = {}; save(); await saveNow();
  const t0 = totals().total;
  // a mortgage of 200,000 at 5%, 1,500 a month, started on the 1st three months ago, money not into an account
  loanForm(null, 'owe'); await W(200); let box = document.querySelector('#sheet');
  ok('The new-loan form offers "I borrowed"', /I borrowed/.test(box.textContent) && /Payment a month/.test(box.textContent));
  const set = (n, v) => { box.querySelector(`[name=${n}]`).value = v; };
  set('person', 'Big Bank'); set('amount', '200000'); set('date', p3 + '-01'); set('rate', '5'); set('payment', '1500');
  box.querySelector('[data-f=save]').click(); await W(300); BALC = {};
  const L = q("SELECT * FROM loans")[0];
  ok('Saved as a loan you owe', L && L.dir === 'owe' && L.payment === 1500, JSON.stringify(L));
  const t1 = totals(); ok('Net worth goes down by what you owe (200,000)', Math.abs(t0 - t1.total - 200000) < 0.01 && Math.abs(t1.borrowed - 200000) < 0.01, [t0, t1.total, t1.borrowed]);
  ok('Not counted as a loan you made', Math.abs(t1.loans) < 0.01);
  // a payment from Chequing through the form: interest from the rate and days
  loanPayForm(L.id); await W(200); box = document.querySelector('#sheet');
  box.querySelector('[name=date]').value = p2 + '-01'; box.querySelector('[name=date]').dispatchEvent(new Event('input', { bubbles: true }));
  const days = dnum(p2 + '-01') - dnum(p3 + '-01'), expI = Math.round(200000 * 0.05 * days / 365 * 100) / 100;
  ok('The interest is worked out from the rate and the days', Math.abs(num(box.querySelector('[name=interest]').value) - expI) < 0.011, [box.querySelector('[name=interest]').value, expI]);
  ok('…and the principal is the rest of 1,500', Math.abs(num(box.querySelector('[name=principal]').value) - (1500 - expI)) < 0.011, box.querySelector('[name=principal]').value);
  box.querySelector('[name=account_id]').value = '1'; box.querySelector('[data-f=save]').click(); await W(300); BALC = {};
  const tx = q("SELECT * FROM transactions WHERE kind='out'"); ok('One transaction of 1,500 leaves Chequing, in two linked parts', tx.length === 1 && tx[0].amount === 1500 && tx[0].link === 'split' && splitParts(tx[0]).length === 2, JSON.stringify(tx));
  let s = loanStats(L); ok('What is owed drops by the principal only', Math.abs(s.owed - (200000 - (1500 - expI))) < 0.02, s.owed);
  const S = spendBy(p2 + '-01', ymEnd(p2));
  ok('Reports: only the interest is spending ("Interest on loans you owe")', Math.abs((S.out['Interest on loans you owe'] || 0) - expI) < 0.011 && Math.abs(S.total - expI) < 0.011, JSON.stringify(S.out));
  ok('…the 1,500 is money out', Math.abs(S.moneyOut - 1500) < 0.01, S.moneyOut);
  // a bank line of 1,500 next month, linked by hand to the loan: split by itself
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,?,'out',1500,'BIG BANK MTG',1)", [pm + '-01']);
  const id2 = q('SELECT MAX(id) i FROM transactions')[0].i; run('UPDATE transactions SET link=? WHERE id=?', ['loan:' + L.id, id2]); oweLinkFix(); BALC = {};
  const t2 = q('SELECT * FROM transactions WHERE id=?', [id2])[0], P2 = q('SELECT * FROM loan_payments WHERE tx_uid=?', [t2.uid])[0];
  const bal1 = 200000 - (1500 - expI), expI2 = Math.round(bal1 * 0.05 * (dnum(pm + '-01') - dnum(p2 + '-01')) / 365 * 100) / 100;
  ok('A bank payment linked to the loan becomes a payment, split into interest and principal', t2.link === 'split' && P2 && Math.abs(P2.interest - expI2) < 0.011 && Math.abs(P2.principal + P2.interest - 1500) < 0.01, JSON.stringify(P2));
  ok('The link list offers the loans you owe', /Big Bank: payment/.test(linkOptions('')));
  // change the split on the transaction (the statement said 800 interest): the payment follows
  run('UPDATE transactions SET link_split=? WHERE id=?', [JSON.stringify([{ l: 'loan:' + L.id, a: 700 }, { l: 'loan:' + L.id + ':int', a: 800 }]), id2]); oweLinkFix(); BALC = {};
  ok('A changed split on the transaction changes the payment', q('SELECT interest i FROM loan_payments WHERE tx_uid=?', [t2.uid])[0].i === 800);
  // delete the transaction: its payment no longer counts
  const before = loanStats(L).owed; run('DELETE FROM transactions WHERE id=?', [id2]); BALC = {};
  ok('A deleted transaction takes its payment with it', Math.abs(loanStats(L).owed - before - 700) < 0.01, [before, loanStats(L).owed]);
  oweLinkFix(); ok('…and the payment row is cleaned up', q('SELECT COUNT(*) n FROM loan_payments')[0].n === 1);
  // payoff months: 1,500 at 5% on what is left
  const pmn = payoffMonths(loanStats(L).owed, 5, 1500); ok('Payoff time at 1,500 a month is worked out (about 16 years)', pmn > 185 && pmn < 205, pmn);
  ok('A payment below the monthly interest never pays it off', payoffMonths(200000, 5, 500) === null);
  state.tab = 'loans'; state.loanId = null; render(); await W(200); let v = view().textContent.replace(/\s+/g, ' ');
  ok('The loans page lists it under "Loans you owe"', /Loans you owe/.test(v) && /Big Bank/.test(v) && !/No loans yet/.test(v), v.slice(0, 200));
  state.loanId = L.id; render(); await W(200); v = view().textContent.replace(/\s+/g, ' ');
  ok('Its page shows what is left, interest paid and the payoff', /Borrowed from Big Bank/.test(v) && /Interest paid/.test(v) && /paid off in about/.test(v), v.slice(0, 300));
  state.loanId = null; state.tab = 'overview'; render(); await W(200); v = view().textContent.replace(/\s+/g, ' ');
  ok('Overview: "What you owe" includes the loan', /Loan you owe/.test(v));
  const D = reportData('debt', {}); ok('Debts report: the loan is in what you owe', /Big Bank/.test(D.html) && D.tables[0].rows.some(r => r[0] === 'Big Bank'));
  const wm = worthAt(T); ok('Net worth history counts the loan against you', Math.abs(wm.l + loanStats(L).owed) < 1, JSON.stringify(wm));
  BALC = {}; const bc = booksCheck(); ok('The books agree', bc.off.length === 0, JSON.stringify(bc.off).slice(0, 200));
  // ---- Actual Budget: a tiny db.sqlite
  const g = new SQL.Database(); g.run("CREATE TABLE accounts(id TEXT, name TEXT, offbudget INT, closed INT, tombstone INT)"); g.run("CREATE TABLE category_groups(id TEXT, name TEXT, tombstone INT)");
  g.run("CREATE TABLE categories(id TEXT, name TEXT, cat_group TEXT, tombstone INT)"); g.run("CREATE TABLE payees(id TEXT, name TEXT, transfer_acct TEXT, tombstone INT)");
  g.run("CREATE TABLE transactions(id TEXT, acct TEXT, category TEXT, amount INT, description TEXT, notes TEXT, date INT, isParent INT, isChild INT, parent_id TEXT, transferred_id TEXT, cleared INT, tombstone INT)");
  g.run("INSERT INTO accounts VALUES('a1','Checking',0,0,0),('a2','Savings',0,0,0)"); g.run("INSERT INTO category_groups VALUES('g1','Food',0)"); g.run("INSERT INTO categories VALUES('c1','Groceries','g1',0),('c2','Restaurants','g1',0)");
  g.run("INSERT INTO payees VALUES('p1','Store',NULL,0)");
  g.run("INSERT INTO transactions VALUES('t1','a1','c1',-4550,'p1','milk',20250105,0,0,NULL,NULL,1,0),('t2','a1',NULL,-10000,NULL,'',20250106,1,0,NULL,NULL,0,0),('t2a','a1','c1',-6000,NULL,'',20250106,0,1,'t2',NULL,0,0),('t2b','a1','c2',-4000,NULL,'',20250106,0,1,'t2',NULL,0,0),('t3','a1',NULL,-20000,NULL,'',20250107,0,0,NULL,'t4',0,0),('t4','a2',NULL,20000,NULL,'',20250107,0,0,NULL,'t3',0,0),('t5','a1','c1',-1,'p1','',20250108,0,0,NULL,NULL,0,1)");
  const A = actualDb(g); ok('Actual Budget: accounts, a purchase, a split and a transfer read right (deleted rows left out)', A.accounts.length === 2 && A.txs.length === 3 && A.txs[0].amount === -45.5 && A.txs[0].cat.join('/') === 'Food/Groceries' && A.txs[1].splits.length === 2 && A.txs[2].to === 'a2' && A.txs[2].toAmount === 200, JSON.stringify(A.txs));
  // ---- Grisbi
  const gx = `<?xml version="1.0"?><Grisbi><General File_version="2.0"/><Currency Nb="1" Na="Canadian dollar" Co="$" Ico="CAD" /><Account Name="Bank" Number="0" Kind="0" Currency="1" Closed_account="0" Initial_balance="100,00" /><Account Name="Cash" Number="1" Kind="1" Currency="1" Closed_account="0" Initial_balance="0" />
  <Payee Nb="1" Na="Grocer" /><Category Nb="1" Na="Food" Kd="1" /><Sub_category Nbc="1" Nb="1" Na="Groceries" /><Sub_category Nbc="1" Nb="2" Na="Dining" />
  <Transaction Ac="0" Nb="1" Dt="01/05/2025" Am="-45,50" Pa="1" Ca="1" Sca="1" Br="0" No="milk" Ma="2" Trt="0" Mo="0" />
  <Transaction Ac="0" Nb="2" Dt="01/06/2025" Am="-100,00" Pa="1" Ca="0" Sca="0" Br="1" No="" Ma="0" Trt="0" Mo="0" />
  <Transaction Ac="0" Nb="3" Dt="01/06/2025" Am="-60,00" Ca="1" Sca="1" Br="0" Trt="0" Mo="2" /><Transaction Ac="0" Nb="4" Dt="01/06/2025" Am="-40,00" Ca="1" Sca="2" Br="0" Trt="0" Mo="2" />
  <Transaction Ac="0" Nb="5" Dt="01/07/2025" Am="-20,00" Ca="0" Br="0" Trt="6" Mo="0" /><Transaction Ac="1" Nb="6" Dt="01/07/2025" Am="20,00" Ca="0" Br="0" Trt="5" Mo="0" /></Grisbi>`;
  const G = grisbiXml(gx); ok('Grisbi: accounts, opening balance, a purchase, a split and a transfer read right', G.accounts.length === 2 && G.opening['0'].amount === 100 && G.txs.length === 3 && G.txs[0].date === '2025-01-05' && G.txs[0].amount === -45.5 && G.txs[0].cat.join('/') === 'Food/Groceries' && G.txs[1].splits.length === 2 && G.txs[2].to === '1', JSON.stringify(G.txs));
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
