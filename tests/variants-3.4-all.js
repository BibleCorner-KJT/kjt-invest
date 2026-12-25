// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.4: one charge for several entries; undo says what; prices arranged; overdue folded; colours; vacant; one import button; links visible
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
(async () => { const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 400, height: 900 } })).newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.route(/^https:\/\/(?!localhost)/, r => r.abort());
await p.goto('http://localhost:8765/index.html'); await p.waitForTimeout(1300);
const R = await p.evaluate(async () => { const res = []; const ok = (n, c, i) => res.push((c ? 'PASS ' : 'FAIL ') + n + (i != null ? '  [' + i + ']' : '')); const W = ms => new Promise(r => setTimeout(r, ms)); try {
  setSetting('auto_update', '0'); setSetting('auto_prices', '0');
  const n = s => q(s)[0].n, bal = id => { BALC = {}; const x = acctBalance(id); return x ? x.balance : null; };
  run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'Chequing','chequing','CAD'),(2,'Savings','savings','CAD')");
  run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2026-11-01',5000,1)");
  run("INSERT INTO properties(id,name,type,currency,purchase_date,purchase_price) VALUES(1,'Elm','condo','CAD','2020-01-01',1),(2,'Maple','condo','CAD','2020-01-01',1)");
  // two expected insurance costs (one per property) + one hand-typed one with another payee
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,note,link,import_id,nobal,created) VALUES(1,'2026-12-01','out',300,'Intact Insurance','Expected insurance for Elm','property:1:insurance','pitem:1:2026-12',1,2),(1,'2026-12-01','out',450,'Intact Insurance','Expected insurance for Maple','property:2:insurance','pitem:2:2026-12',1,3),(1,'2026-12-02','out',300,'Bell','',NULL,NULL,NULL,4)");
  save(); await saveNow(); await W(200);
  const file = () => ({ acctId: '777', inst: '003', format: 'OFX', txs: [{ date: '2026-12-03', amount: -750, payee: 'INTACT INS', ref: 'G1' }, { date: '2026-12-04', amount: -40, payee: 'Shop', ref: 'G2' }] });
  let f = file(), pr = prepareImport(f, 1, {});
  const g = pr.rows[0];
  ok('One charge of 750 = the two expected insurance costs (300 + 450), asked about', g.dup === 'maybe' && g.group && g.group.length === 2 && g.group.every(m => /Intact/.test(m.payee)), JSON.stringify(g.group && g.group.map(m => m.amt)));
  ok('Bell (300, another payee) is not taken into it', !g.group.some(m => m.payee === 'Bell'));
  importReview(file(), 1); await W(300); let box = document.querySelector('#sheet');
  ok('The import screen shows the entries and their total', /adds up exactly to 2 of yours/.test(box.textContent) && /Together\$750\.00/.test(box.textContent.replace(/\s+/g, '')), box.querySelector('.grp') && box.querySelector('.grp').textContent.replace(/\s+/g, ' '));
  box.querySelector('[data-mbx][value="same"]').click(); box.querySelector('[data-mbx]').dispatchEvent(new Event('change', { bubbles: true })); await W(150);
  box.querySelector('[data-f=go]').click(); await W(700); if (saveTimer) await saveNow(); await W(200);
  ok('Both stay, each confirmed by the bank and no longer "expected"', n("SELECT COUNT(*) n FROM transactions WHERE payee='Intact Insurance' AND nobal IS NULL AND bank_ok=2 AND date='2026-12-03'") === 2);
  ok('No extra line for the charge', n("SELECT COUNT(*) n FROM transactions WHERE amount=750") === 0 && n("SELECT COUNT(*) n FROM transactions WHERE payee='Shop'") === 1);
  ok('Each property keeps its own cost', n("SELECT COUNT(*) n FROM transactions WHERE link='property:1:insurance' AND amount=300") === 1 && n("SELECT COUNT(*) n FROM transactions WHERE link='property:2:insurance' AND amount=450") === 1);
  ok('Balance: 5000 − 300 − 450 − 300 (Bell) − 40 = 3910', bal(1) === 3910, bal(1));
  f = file(); pr = prepareImport(f, 1, {});
  ok('The same file again: the charge is already here (nothing asked, nothing added)', pr.rows[0].dup === 'dup' && pr.rows[1].dup === 'dup', pr.rows.map(r => r.dup).join());
  // a scheduled (not yet added) entry pair
  run("INSERT INTO recurring(account_id,kind,amount,payee,freq,next_date) VALUES(1,'out',120,'Condo Board','monthly','2026-12-05'),(1,'out',80,'Condo Board','monthly','2026-12-05')");
  const f2 = { acctId: '777', inst: '003', format: 'OFX', txs: [{ date: '2026-12-06', amount: -200, payee: 'CONDO BOARD', ref: 'G3' }] };
  pr = prepareImport(f2, 1, {}); ok('Two scheduled entries due then (120 + 80) for one charge of 200', pr.rows[0].group && pr.rows[0].group.every(m => m.rec), JSON.stringify(pr.rows[0].why));
  pr.rows[0].same = true; db.exec('BEGIN'); commitImport(f2, 1, pr); db.exec('COMMIT');
  ok('They are added on the bank\'s day, confirmed, and move to next month', n("SELECT COUNT(*) n FROM transactions WHERE payee='Condo Board' AND date='2026-12-06' AND bank_ok=2") === 2 && n("SELECT COUNT(*) n FROM recurring WHERE next_date='2027-01-05'") === 2);
  const f3 = { acctId: '777', inst: '003', format: 'OFX', txs: [{ date: '2026-12-07', amount: -333.33, payee: 'X', ref: 'G4' }] };
  ok('Nothing that adds up: no question', !prepareImport(f3, 1, {}).rows[0].group);
  save(); await saveNow(); await W(200);
  // undo says what it will undo
  run("INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(1,'2026-12-08','out',9.99,'Spotify',9)"); save(); await saveNow(); await W(200);
  await undoAsk(false); await W(200); box = document.querySelector('#sheet');
  ok('Undo first says what it takes back', /Added 1 transaction/.test(box.textContent) && /Spotify/.test(box.textContent) && /Dec 8, 2026/.test(box.textContent), box.textContent.replace(/\s+/g, ' ').slice(0, 160));
  box.querySelector('[data-f=go]').click(); await W(500);
  ok('…and Undo on it does it', n("SELECT COUNT(*) n FROM transactions WHERE payee='Spotify'") === 0);
  ok('The button names the next step', /^Redo: Added 1 transaction/.test(document.getElementById('redo').title), document.getElementById('redo').title);
  // prices arranged
  setSetting('prices_order', JSON.stringify(['conv', 'fx'])); state.tab = 'markets'; render(); await W(200);
  const hs = [...view().querySelectorAll('h2.sect')].map(h => h.textContent.trim());
  ok('Prices: the converter first when you put it there', /Currency converter/.test(hs[0]) && !hs.some(h => /Favourite currencies/.test(h)), hs.slice(0, 3).join(' | '));
  arrangePrices(); await W(100); document.querySelector('#sheet [data-mv^="metals|top"]').click(); await W(150);
  ok('Arrange: ⤒ puts a section at the top', priceOrder()[0] === 'metals' && priceOrder()[1] === 'conv'); closeSheet();
  // overdue
  run("INSERT INTO recurring(account_id,kind,amount,payee,freq,next_date) VALUES(1,'out',10,'Late 1','monthly',?),(1,'out',10,'Late 2','monthly',?),(1,'out',10,'Soon','monthly',?)", [dstr(dnum(today()) - 3), dstr(dnum(today()) - 1), dstr(dnum(today()) + 3)]);
  state.tab = 'overview'; render(); await W(200); const ch = [...view().querySelectorAll('h2.sect')].find(h => /Coming up/.test(h.textContent));
  const nod = n(`SELECT COUNT(*) n FROM recurring WHERE active=1 AND next_date<'${today()}'`);
  ok('Coming up says how many are overdue', ch && new RegExp(nod + ' overdue').test(ch.textContent), ch && ch.textContent);
  ok('…folded until you open it', !view().querySelector('details.odfold').open);
  // colours
  coloursSheet(); await W(100); document.querySelector('#sheet [data-col="type:savings|#d64e8a"]').click(); await W(150);
  document.querySelector('#sheet [data-col="acct:1|#19a979"]').click(); await W(150); closeSheet();
  state.tab = 'accounts'; state.accountId = null; render(); await W(150);
  ok('A colour for a kind of account and for an account', typeColor('savings') === '#d64e8a' && /--tc:#d64e8a/.test(view().querySelector('.acard[data-t="savings"]').getAttribute('style') || '') && q('SELECT color FROM accounts WHERE id=1')[0].color === '#19a979');
  ok('No coloured line on top of the boxes', getComputedStyle(view().querySelector('.acard')).borderTopWidth === '0px');
  // vacant
  state.tab = 'property'; state.propertyId = 2; render(); await W(150);
  ok('A vacant property says Vacant (amber) in the header', /Vacant/.test(document.getElementById('title').textContent) && getComputedStyle(document.querySelector('#title .rbadge')).backgroundColor === 'rgb(242, 165, 22)');
  // one import button
  state.tab = 'more'; state.propertyId = null; render(); await W(200);
  const ib = [...view().querySelectorAll('[data-act="app-import"]')];
  ok('One import button, naming every program', ib.length === 1 && /MMEX, GnuCash, KMyMoney, HomeBank, YNAB, Actual Budget or Grisbi/.test(ib[0].textContent) && !view().querySelector('[data-act="mmex-import"]'));
  const a0 = view().querySelector('.srcrow a'); ok('About › Sources: links are not white on white', a0 && getComputedStyle(a0).color !== 'rgb(255, 255, 255)', a0 && getComputedStyle(a0).color);
  const sn = view().querySelector('.subnav button') || null;
  state.tab = 'money'; render(); await W(100); const sb = view().querySelector('.subnav button');
  ok('The menu at the top is bigger (at least 14px)', parseFloat(getComputedStyle(sb).fontSize) >= 14, getComputedStyle(sb).fontSize);
  BALC = {}; ok('The books agree', booksCheck().off.length === 0);
  } catch (e) { res.push('FAIL threw: ' + (e.stack || e)); } return res; });
console.log(R.join('\n')); if (errs.length) console.log('PAGEERRORS', errs.slice(0, 3)); const f = R.filter(x => x.startsWith('FAIL')).length; console.log(`${R.length - f}/${R.length} passed`); await b.close(); })();
