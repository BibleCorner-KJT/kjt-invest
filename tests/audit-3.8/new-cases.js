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
for(const [key] of REPORTS) test('empty database report renders: '+key,true,()=>{let r=reportData(key);return !!r.title&&r.tables.length>0});
/* revised: contradicted the next case; cash basis, the schedule is listed apart as earned-not-seen */ test('tax GIC interest should be interest, not dividends',[0,0],()=>{gic();let r=rd('tax',{year:'2026'})[0].rows;return r.slice(0,2).map(x=>n(x,1))});
test('tax scheduled unconfirmed GIC amounts excluded from actual income',0,()=>{gic();let r=rd('tax',{year:'2026'})[0].rows;return n(r[0],1)+n(r[1],1)});
test('tax foreign income missing rate not presented as zero',null,()=>{acct(1,'chequing','USD');add('in',100,{cat:cat('Interest')});return n(line('tax','Interest',{year:'2026'}),1)});
test('year review unknown income makes kept unknown',null,()=>{acct(1,'chequing','USD');add('in',100);return n(line('review','Kept',{year:'2026'}),1)});
test('net worth export today components reconcile to total with transit',true,()=>{acct();acct(2);anchor(1,start,1000);tx(1,d,'transfer',100,{to:2});run('UPDATE transactions SET transit=1');let r=rd('networth')[0].rows[0];return r.slice(1,7).reduce((x,y)=>x+(moneyVal(y)||0),0)===n(r,7)});
test('runway excludes closed account cash',0,()=>{acct();anchor(1,start,1000);run("UPDATE accounts SET status='closed'");return n(line('runway','Cash you can use'),1)});
test('runway excludes pending receipt from usable cash',1000,()=>{acct();anchor(1,start,1000);add('in',500,{clr:'p'});return n(line('runway','Cash you can use'),1)});
test('runway unknown cash not zero',null,()=>{acct(1,'chequing','USD');anchor(1,start,1000);return n(line('runway','Cash you can use'),1)});
test('debt payment average excludes future scheduled transfers',0,()=>{acct();acct(2,'credit');anchor(2,start,1000);tx(1,'2027-01-01','transfer',600,{to:2});return n(rd('debt')[0].rows[0],5)||0});
test('debt payment average uses actual receiving currency amount',100,()=>{acct(1,'chequing','USD');acct(2,'credit');anchor(2,start,1000);tx(1,d,'transfer',400,{to:2,toAmount:600});return n(rd('debt')[0].rows[0],5)});
test('debt interest year to date excludes future charges',0,()=>{acct(1,'credit');anchor(1,start,1000);add('out',100,{cat:cat('Interest fees','out'),date:'2026-12-30'});return n(rd('debt')[0].rows[0],7)});
test('debt interest costs respect ownership share',50,()=>{acct(1,'credit');anchor(1,start,1000);run('UPDATE accounts SET share_pct=50');add('out',100,{cat:cat('Interest fees','out')});return n(rd('debt')[0].rows[0],7)});
test('fixed category detail distinguishes mixed scheduled and discretionary spending',true,()=>{acct();let c=cat('Custom discretionary','out');add('out',100,{cat:c});add('out',200,{cat:c});run('UPDATE transactions SET recurring_id=1 WHERE id=(SELECT MAX(id) FROM transactions)');let r=rd('fixed')[0].rows;return r.filter(x=>x[0]==='Custom discretionary').length===2||r.some(x=>x[0]==='Custom discretionary'&&/mixed/i.test(x[1]))});
test('property report partial rent unpaid remainder',600,()=>{acct();prop();rent();add('in',400,{link:'property:1:rent'});return n(rd('property')[0].rows[0],4)});
test('property report missing FX not presented as zero rent',null,()=>{acct(1,'chequing','USD');prop();add('in',400,{link:'property:1:rent'});return n(rd('property')[0].rows[0],2)});
test('investment report closed GIC interest preserved in total return',120,()=>{gic();run("UPDATE investments SET closed=1,price_date='2026-11-15'");return n(rd('invest')[0].rows[0],6)});
test('investment report unknown holding value not zero in portfolio total',null,()=>{stock();tr('buy',1,10);run('UPDATE investments SET price=NULL');return n(rd('invest')[0].rows.at(-1),1)});
test('investment control simple purchase and market appreciation',5,()=>{stock();tr('buy',1,10);return n(rd('invest')[0].rows[0],6)});
test('budget control normal expense leaves correct remainder',70,()=>{acct();let c=cat('Custom food','out');add('out',30,{cat:c});setSetting('budgets',JSON.stringify({[c]:100}));return n(line('budget','Custom food',{month:'2026-11'}),3)});
test('budget refund restores available budget',70,()=>{acct();let c=cat('Custom food','out');add('out',100,{cat:c});add('in',70,{cat:c});setSetting('budgets',JSON.stringify({[c]:100}));return n(line('budget','Custom food',{month:'2026-11'}),3)});
test('review combined dividends not duplicated',100,()=>{acct();stock();tr('div',0,0,40);tr('div',0,0,60);add('in',100,{cat:cat('Dividends')});return n(line('review','Income',{year:'2026'}),1)});
test('review control ordinary salary and spending surplus',70,()=>{acct();add('in',100);add('out',30);return n(line('review','Kept',{year:'2026'}),1)});
test('giving report personal share of gift from joint account',50,()=>{acct();run('UPDATE accounts SET share_pct=50');let c=cat('Charity','out');add('out',100,{cat:c});return n(line('giving',2026),1)});
test('giving report excludes detail-only expected gift',0,()=>{acct();let c=cat('Charity','out');add('out',100,{cat:c,nobal:1});return n(line('giving',2026),1)});
test('savings report missing FX month not represented as zero income',null,()=>{acct(1,'chequing','USD');add('in',100);let r=rd('savings')[0].rows.find(x=>x[0]===ymName('2026-11',1));return n(r,1)});
test('spending report unknown FX does not show zero spending headline',false,()=>{acct(1,'chequing','USD');add('out',100);return reportData('spending').html.includes('Spending, 12 months</div><div class="v down">'+whole(0,home())+'</div>')});
test('tax current-year capital gains excludes future-dated sale',0,()=>{stock();tr('buy',1,10,0,'2026-11-01');tr('sell',1,20,0,'2026-12-30');let r=rd('tax',{year:'2026'}).flatMap(t=>t.rows).find(x=>x[0]==='Realized gain: Test stock');return r?n(r,1):0});
test('runway excludes noncash loan writeoff from usual cash burn',0,()=>{loan();run("UPDATE loans SET written_off='2026-11-10',closed=1");return n(line('runway','Spending a month (6 months)'),1)});
test('runway counts debt repayment as required cash out when forecasting unchanged debt service',100,()=>{acct();acct(2,'credit');anchor(1,start,2000);anchor(2,start,1000);tx(1,d,'transfer',600,{to:2});return n(line('runway','Spending a month (6 months)'),1)});
test('investment annualized money-weighted return with late contribution','100%',()=>{stock();run('UPDATE investments SET price=200');tr('buy',1,100,0,'2025-12-10');tr('buy',4.5,200,0,'2026-12-10');return rd('invest')[0].rows[0][7]});
test('control fully sold stock retains realized return',10,()=>{stock();tr('buy',1,10);tr('sell',1,20,0,'2026-11-11');return n(rd('invest')[0].rows[0],6)});
test('tax control correctly labeled ordinary bank interest',[120,0],()=>{acct();add('in',120,{cat:cat('Interest')});return rd('tax',{year:'2026'})[0].rows.slice(0,2).map(x=>n(x,1))});
