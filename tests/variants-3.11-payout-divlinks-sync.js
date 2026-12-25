// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.11: the month a late payout is for; saved dividend links; import history synced
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const T = today(), cm = T.slice(0, 7), pm = ymAdd(cm, -1), p2 = ymAdd(cm, -2), p3 = ymAdd(cm, -3);
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD')"); run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,?,1000,1)", [p3 + '-01']);
  run("INSERT INTO properties(id,name,type,currency,purchase_date,purchase_price,share_pct,coowner) VALUES(1,'Lake condo','condo','CAD','2024-01-01',400000,50,'Marc')");
  run("INSERT INTO rent_periods(property_id,start_date,monthly_rent,tenant) VALUES(1,'2024-01-01',2000,'Tenant')");
  run("INSERT INTO property_items(property_id,kind,amount,freq,start_date) VALUES(1,'condo_fees',400,'monthly','2024-01-01')");
  BALC = {}; save(); await saveNow();
  rentAutoForm(1); await W(200); let box = document.querySelector('#sheet');
  box.querySelector('input[name=mode][value=other]').checked = true; box.querySelector('[name=acct]').value = '1'; box.querySelector('[name=from]').value = p2 + '-01'; box.querySelector('[name=pday]').value = '28';
  box.querySelector('[data-f=save]').click(); await W(400); BALC = {};
  const expd = ym => q("SELECT * FROM transactions WHERE import_id=? AND nobal=1", ['coown:1:' + ym])[0];
  ok('Expected payouts for ' + p2 + ' and ' + pm, !!expd(p2) && !!expd(pm));
  // Marc pays the p2 share late, on the 5th of pm, and it is entered by hand (as a bank file would): link payout, no month
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,link,created) VALUES(1,?,'in',800,'Marc','property:1:payout',1)", [pm + '-05']); const lid = q('SELECT MAX(id) i FROM transactions')[0].i;
  // the user says which month it is for, in the transaction form
  txForm(lid); await W(250); box = document.querySelector('#sheet .sheet-box'); const fw = box.querySelector('#formonth-wrap');
  ok('The form asks which month a payment from the other owner is for', fw && !fw.hidden, fw && fw.hidden);
  box.querySelector('[name=for_month]').value = p2; box.querySelector('[data-f=save]').click(); await W(400); BALC = {};
  ok('…it is kept', q('SELECT for_month f FROM transactions WHERE id=?', [lid])[0].f === p2);
  ok('payMonth gives ' + p2, payMonth(q('SELECT * FROM transactions WHERE id=?', [lid])[0]) === p2);
  rentAuto(); BALC = {};
  ok('The expected payout for ' + p2 + ' is gone (paid late), the one for ' + pm + ' stays expected', !expd(p2) && !!expd(pm), JSON.stringify([!!expd(p2), !!expd(pm)]));
  const ME = moneyEvents(pm + '-01', ymEnd(pm)).ev, rent = ME.filter(e => e.payout && e.rent).reduce((x, e) => x + e.v, 0);
  ok('The money counts on the day it came (' + pm + '), made of ' + p2 + "'s rent and costs", Math.abs(rent - 1000) < 0.01 && ME.some(e => e.payoutOf === 1 && e.forYm === p2), rent);
  const X = expectedEvents(p2 + '-01', ymEnd(pm), moneyEvents(p2 + '-01', ymEnd(pm)).ev);
  ok(p2 + ' is not listed as missing', !X.miss.some(e => e.ym === p2 && /Marc/.test(e.label)), JSON.stringify(X.miss.map(e => e.ym + ' ' + e.label)));
  const st = propertyStats(q('SELECT * FROM properties WHERE id=1')[0]); ok('Property: Marc has paid 800 of what is due', Math.abs(st.owner.paid - 800) < 0.01, JSON.stringify(st.owner));
  // automatic: the pm expected entry confirmed by the bank on the 3rd of the next month keeps its month
  const e2 = expd(pm); run('UPDATE transactions SET nobal=NULL, plan_date=date, date=? WHERE id=?', [cm + '-03' <= T ? cm + '-03' : T, e2.id]); BALC = {};
  ok('An expected payout confirmed late keeps its own month by itself', payMonth(q('SELECT * FROM transactions WHERE id=?', [e2.id])[0]) === pm);
  // ---- dividends: one dividend, two same-amount deposits (one far, one near)
  run("INSERT INTO categories(id,name,kind) VALUES(90,'Dividends','in')"); clearCats();
  run("INSERT INTO investments(id,kind,name,symbol,currency) VALUES(1,'stock','Bank Co','BNK','CAD')"); run("INSERT INTO inv_trades(inv_id,date,kind,amount) VALUES(1,?,'div',50)", [p3 + '-10']);
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,created) VALUES(1,?,'in',50,'BANK CO DIV',90,1)", [p3 + '-11']); const dep1 = q('SELECT MAX(id) i FROM transactions')[0].i;
  BALC = {}; let IM = invMatch(); ok('The dividend matches the deposit by itself', IM.isInv.has(dep1) && IM.gone.size === 1);
  ok('A match older than a week is saved', pinDivLinks() === 1 && q("SELECT COUNT(*) n FROM div_links WHERE how='link'")[0].n === 1);
  // a nearer deposit of the same amount added later does not move it
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,created) VALUES(1,?,'in',50,'OTHER',90,1)", [p3 + '-10']); const dep2 = q('SELECT MAX(id) i FROM transactions')[0].i;
  BALC = {}; IM = invMatch(); ok('A deposit added later, even nearer, does not move a saved link', IM.isInv.has(dep1) && !IM.isInv.has(dep2));
  // unlink by hand: both count
  divLinksSheet(); await W(200); box = document.querySelector('#sheet .sheet-box');
  ok('Dividends and deposits lists it as linked (saved)', /Linked \(saved\)/.test(box.textContent));
  box.querySelector('[data-dl=no]').click(); await W(200); BALC = {}; IM = invMatch();
  ok('Unlinked: never matched to that deposit again (the other one of the same amount is matched instead)', !IM.isInv.has(dep1) && IM.isInv.has(dep2) && q("SELECT COUNT(*) n FROM div_links WHERE how='no'")[0].n === 1);
  box = document.querySelector('#sheet .sheet-box'); box.querySelector('[data-dl=no]').click(); await W(200); BALC = {}; IM = invMatch();
  ok('Unlinked from that one too: the dividend counts on its own', IM.gone.size === 0);
  box = document.querySelector('#sheet .sheet-box'); const sel = box.querySelector('[data-dsel]'); const u1 = q('SELECT uid FROM transactions WHERE id=?', [dep1])[0].uid;
  ok('…and it offers the deposits near it to link by hand', !!sel && [...sel.options].some(o => o.value === u1));
  sel.value = u1; box.querySelector('[data-dl=link]').click(); await W(200); BALC = {}; IM = invMatch();
  ok('Linked by hand to the first deposit again: counted once', IM.isInv.has(dep1) && !IM.isInv.has(dep2) && IM.gone.size === 1);
  const S = spendBy(p3 + '-01', ymEnd(p3)); ok('Report: dividends 50 (the linked deposit) + 50 (the other deposit, its own income)', Math.abs((S.inc['Dividends'] || 0) - 100) < 0.01 && !S.inc['Dividends (kept on investments)'], JSON.stringify(S.inc));
  ok('div_links goes to other devices', SYNC_TABLES.includes('div_links') && SYNC_TABLES.includes('import_batches') && SYNC_TABLES.indexOf('import_batches') < SYNC_TABLES.indexOf('bank_lines'));
  // ---- import history from another device
  save(); await saveNow(); const rdb = new SQL.Database(db.export());
  rdb.run("INSERT INTO import_batches(created,account_id,file,n,a,b,changes,gen) VALUES(?,1,'OFX',3,?,?,'{}','OTHERDEVICE')", [Date.now() - 1000, p2 + '-01', pm + '-01']);
  const rb = rdb.exec('SELECT MAX(id) FROM import_batches')[0].values[0][0];
  rdb.run("INSERT INTO bank_lines(batch_id,account_id,iid,raw,status,created) VALUES(?,1,'X1','{}','added',?)", [rb, Date.now()]);
  mergeDb(rdb, false); BALC = {};
  const ib = q("SELECT * FROM import_batches WHERE gen='OTHERDEVICE'")[0];
  ok('An import made on another device arrives', !!ib && ib.account_id === 1);
  const bl = q("SELECT * FROM bank_lines WHERE iid='X1'")[0]; ok('…its bank lines point to it here', bl && bl.batch_id === ib.id, JSON.stringify([bl && bl.batch_id, ib && ib.id]));
  ok('Import history says to undo it on that device (no Undo button)', /imported on another device/.test(importsHtml()));
  const mine = q("SELECT COUNT(*) n FROM import_batches WHERE gen IS NULL")[0].n; ok('No import without its device', mine === 0);
  BALC = {}; ok('The books agree', booksCheck().off.length === 0);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
