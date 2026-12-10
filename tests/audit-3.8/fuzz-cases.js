function reset(){if(db)db.close();db=new SQLtest.Database(); prepareDb(); clearCats(); loadFx();}
function acct(id=1,type='chequing',cur='CAD'){run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)',[id,'Account '+id,type,cur]);}
function tx(id,date,kind,amount,opts={}){run('INSERT INTO transactions(account_id,date,kind,amount,created,payee,to_account_id,to_amount,import_id,import_id2,bank_ok,nobal) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',[id,date,kind,amount,opts.created??100,opts.payee??'Shop',opts.to??null,opts.toAmount??null,opts.ref??null,opts.ref2??null,opts.ok??null,opts.nobal??null]);}
function anchor(id,date,balance,created=1000,compare=null){run('INSERT INTO account_balances(account_id,date,balance,created,compare) VALUES(?,?,?,?,?)',[id,date,balance,created,compare]);}
function imp(id,rows,extra={},opts={}){let p={txs:rows.map(r=>({...r})),...extra};let prep=prepareImport(p,id,opts);commitImport(p,id,prep);return prep.rows.map(x=>({dup:x.dup,iid:x.iid,pair:!!x.pair,linkPair:x.linkPair}));}
function row(date,amount,payee='Shop',ref=null){return {date,amount,payee,ref};}
function bal(id=1,date='2026-11-30'){return acctBalance(id,date)?.balance??null;}
function test(name,expected,fn){try{reset();let actual=fn();console.log(JSON.stringify({name,expected,actual,pass:JSON.stringify(actual)===JSON.stringify(expected)}));}catch(e){console.log(JSON.stringify({name,error:String(e),stack:e.stack}));}}
const start='2026-11-01', end='2026-11-30', d='2026-11-10';
function prop(){run("INSERT INTO properties(id,name,currency,purchase_date,purchase_price) VALUES(1,'Maple Condo','CAD','2026-11-01',100000)");}
function rent(){run("INSERT INTO rent_periods(property_id,start_date,monthly_rent,tenant) VALUES(1,?,1000,'Jane Smith')",[start]);}
function cat(name,kind='in'){run('INSERT INTO categories(name,kind) VALUES(?,?)',[name,kind]);clearCats();return q('SELECT last_insert_rowid() id')[0].id;}
function add(kind,amt,o={}){run('INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,link,link_split,nobal,clr,created) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[o.acct??1,o.date??d,kind,amt,o.payee??'Other',o.cat??null,o.link??null,o.split??null,o.nobal??null,o.clr??null,100]);}
function report(a=start,b=end){let s=spendBy(a,b);return [s.totalIn,s.total,s.moneyIn,s.moneyOut];}
function month(){let x=ieModel()['2026-11']||{};return [ieInc(x),x.costs||0,x.rent||0,x.hin||0];}
function stock(){run("INSERT INTO investments(id,kind,name,currency,price) VALUES(1,'stock','Test stock','CAD',15)");}
function gic(closed=0){run("INSERT INTO investments(id,kind,name,currency,principal,rate,start_date,maturity,comp,closed,price_date) VALUES(1,'gic','Test GIC','CAD',12000,12,'2026-10-01','2027-10-01','paid',?,?)",[closed,closed?'2026-10-15':null]);}
function loan(share=100){run("INSERT INTO loans(id,person,amount,currency,date,share_pct) VALUES(1,'Borrower',1000,'CAD','2026-11-01',?)",[share]);}
function item(kind,amt){run("INSERT INTO property_items(property_id,kind,amount,freq,start_date) VALUES(1,?,?,'monthly',?)",[kind,amt,start]);}
function tr(kind,qty,price,amount=0,date=d){run('INSERT INTO inv_trades(inv_id,date,kind,qty,price,amount) VALUES(1,?,?,?,?,?)',[date,kind,qty,price,amount]);}
const rd=(k,o)=>reportData(k,o).tables;
const line=(k,label,o)=>rd(k,o).flatMap(t=>t.rows).find(r=>r[0]===label);
const moneyVal=s=>s==null||s===''||s==='—'?null:Number(String(s).replace(/[^0-9.-]/g,''));
const n=(r,i)=>moneyVal(r[i]);
// Randomized conservation and partition checks (3.9)
let seed = 1; const rr = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, pick = L => L[Math.floor(rr() * L.length)], amt = (lo, hi) => Math.round((lo + rr() * (hi - lo)) * 100) / 100;
const ymd = (m, dd) => `2026-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
const nr = (x, y) => x == null && y == null || (x != null && y != null && Math.abs(x - y) < 0.011);
for (let s = 1; s <= 40; s++) test('random history #' + s + ': months add up, lists add up, net worth parts add up', true, () => {
  seed = s * 7919; setSetting('home_currency', 'CAD');
  acct(1); acct(2, 'savings'); acct(3, 'credit'); if (s % 3 === 0) { acct(4, 'chequing', 'USD'); } if (s % 4 === 0) run('UPDATE accounts SET share_pct=50 WHERE id=1');
  anchor(1, '2026-06-01', 5000); anchor(2, '2026-06-01', 10000); anchor(3, '2026-06-01', 0);
  prop(); run("UPDATE properties SET purchase_date='2026-01-01'"); run("INSERT INTO rent_periods(property_id,start_date,monthly_rent,tenant) VALUES(1,'2026-06-01',1000,'Jane Smith')");
  const food = cat('Food', 'out'), sal = cat('Salary'), divc = cat('Dividends'), sav = (() => { run("INSERT INTO categories(name,kind) VALUES('Savings','save')"); clearCats(); return q('SELECT last_insert_rowid() id')[0].id; })();
  stock(); if (s % 2) run("INSERT INTO investments(id,kind,name,currency,principal,rate,start_date,maturity,comp) VALUES(2,'gic','GIC','CAD',12000,6,'2026-05-15','2027-05-15','paid')");
  if (s % 3 === 0) { run("INSERT INTO fx_history(currency,date,per_eur) VALUES('USD','2026-06-01',1.08),('CAD','2026-06-01',1.46)"); }
  for (let m = 6; m <= 11; m++) {
    add('in', amt(3000, 4000), { date: ymd(m, 1), cat: sal, payee: 'Employer' });
    for (let k = 0; k < 6; k++) add('out', amt(5, 200), { date: ymd(m, 1 + Math.floor(rr() * 27)), cat: food, acct: pick([1, 1, 3]) });
    if (rr() < 0.5) add('in', amt(5, 40), { date: ymd(m, 20), cat: food, payee: 'Refund' });
    if (rr() < 0.8) add('in', pick([400, 1000, 1000]), { date: ymd(m, 2), link: 'property:1:rent', payee: 'Jane Smith' });
    if (rr() < 0.3) add('in', 1000, { date: ymd(m, 3), payee: 'JANE SMITH', cat: null });
    if (rr() < 0.4) add('out', 300, { date: ymd(m, 10), link: 'split', split: JSON.stringify([{ l: 'property:1:condo_fees', a: 200 }, { l: 'property:1:repairs', a: 50 }]) });
    if (rr() < 0.3) add('in', 500, { date: ymd(m, 15), clr: 'p' });
    if (rr() < 0.3) add('out', 120, { date: ymd(m, 16), nobal: 1 });
    if (rr() < 0.5) { const v = amt(20, 80); tr('div', 0, 0, v, ymd(m, 27)); if (rr() < 0.6) add('in', v, { date: ymd(Math.min(12, m + (rr() < 0.3 ? 1 : 0)), rr() < 0.3 ? 2 : 28), cat: divc }); }
    if (rr() < 0.5) add('out', 500, { date: ymd(m, 5), cat: sav });
    tx(1, ymd(m, 25), 'transfer', amt(100, 900), { to: pick([2, 3]) });
    if (s % 3 === 0) add('out', 50, { date: ymd(m, 12), acct: 4, cat: food });
  }
  BALC = {};
  const keys = ['totalIn', 'total', 'moneyIn', 'moneyOut'], whole = spendBy('2026-06-01', '2026-11-30'), bad = [];
  const months = [6, 7, 8, 9, 10, 11].map(m => spendBy(ymd(m, 1), ymd(m, new Date(Date.UTC(2026, m, 0)).getUTCDate())));
  for (const k of keys) { const parts = months.map(x => x[k]), sum = parts.some(v => v == null) ? null : parts.reduce((a, b) => a + b, 0); if (!nr(sum, whole[k])) bad.push(k + ': months ' + sum + ' vs period ' + whole[k]); }
  // split into two halves at a random day too
  const cut = ymd(6 + Math.floor(rr() * 5), 1 + Math.floor(rr() * 27)), h1 = spendBy('2026-06-01', cut), h2 = spendBy(dstr(dnum(cut) + 1), '2026-11-30');
  for (const k of keys) if (!nr(h1[k] == null || h2[k] == null ? null : h1[k] + h2[k], whole[k])) bad.push(k + ' split at ' + cut);
  // lists add up to the figures they explain
  const sumKeys = (S, pre) => Object.entries(S.items).filter(([k]) => pre.some(p => k.startsWith(p))).reduce((a, [, L]) => a + L.reduce((x, i) => x + i.v, 0), 0);
  if (whole.total != null) { if (!nr(sumKeys(whole, ['out:', 'outr:', 'ncout:']), whole.total)) bad.push('spending list'); if (!nr(sumKeys(whole, ['in:', 'inr:', 'ncin:']), whole.totalIn)) bad.push('income list');
    if (!nr(sumKeys(whole, ['out:', 'fout:']), whole.moneyOut)) bad.push('money out list'); if (!nr(sumKeys(whole, ['in:', 'fin:']), whole.moneyIn)) bad.push('money in list'); }
  // overview months agree with the reports
  const IE = ieModel(); for (let m = 6; m <= 11; m++) { const x = IE[ymd(m, 1).slice(0, 7)] || {}, S = months[m - 6]; if (!nr(ieInc(x), S.totalIn)) bad.push('overview income ' + m + ': ' + ieInc(x) + ' vs ' + S.totalIn); if (S.total != null && !x.missing && !nr(x.costs || 0, S.total)) bad.push('overview spending ' + m); }
  // net worth parts add up
  const t = totals(); if (!t.missing && !nr(t.cash + t.re + t.metals + t.inv + t.loans + t.other + (t.transit || 0), t.total)) bad.push('totals parts');
  const nw = reportData('networth').tables[0].rows[0]; const p = nw.slice(1, 7).map(moneyVal); if (!p.some(v => v == null) && moneyVal(nw[7]) != null && !nr(p.reduce((a, b) => a + b, 0), moneyVal(nw[7]))) bad.push('net worth row parts');
  // books agree
  if (booksCheck().off.length) bad.push('books off');
  return bad.length ? bad.join(' | ') : true;
});
