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
// Real separate receipts explicitly defined in each fixture; ambiguous matches must not silently suppress.
test('unrelated uncategorized deposit must not suppress separate retained dividend',200,()=>{acct();stock();tr('div',0,0,100);add('in',100,{payee:'Birthday gift'});return report()[0]});
test('combined dividend deposit plus a third unrelated dividend',150,()=>{acct();stock();tr('div',0,0,40);tr('div',0,0,60);tr('div',0,0,50);add('in',100,{cat:cat('Dividends')});return report()[0]});
test('one dividend split across two bank deposits',100,()=>{acct();stock();tr('div',0,0,100);let c=cat('Dividends');add('in',40,{cat:c});add('in',60,{cat:c});return report()[0]});
test('future bank deposit cannot suppress dividend already received as of today',100,()=>{acct();stock();tr('div',0,0,100,'2026-12-09');add('in',100,{date:'2026-12-12',cat:cat('Dividends')});return report('2026-12-01','2026-12-10')[0]});
test('future dividend cannot cause unrelated current deposit to be classified as dividend',0,()=>{acct();stock();tr('div',0,0,100,'2026-12-12');add('in',100,{date:'2026-12-09'});return n(line('tax','Dividends',{year:'2026'}),1)});
test('three-decimal distinct dividend and deposit do not match',2.465,()=>{acct(1,'chequing','KWD');setSetting('home_currency','KWD');stock();run("UPDATE investments SET currency='KWD'");tr('div',0,0,1.231);add('in',1.234,{cat:cat('Dividends')});return report()[0]});
test('property actual all-time net excludes pending rent',0,()=>{acct();prop();add('in',1000,{link:'property:1:rent',clr:'p'});return propertyStats(q('SELECT * FROM properties')[0]).sumNet});
test('property actual all-time net excludes detail-only expense',0,()=>{acct();prop();add('out',300,{link:'property:1',nobal:1});return propertyStats(q('SELECT * FROM properties')[0]).sumNet});
test('property actual all-time net excludes pending expense',0,()=>{acct();prop();add('out',300,{link:'property:1',clr:'p'});return propertyStats(q('SELECT * FROM properties')[0]).sumNet});
/* 3.34: was 500. A property that is all yours: its rent is your income, whatever account it lands in; half the CASH is the other account owner's (variants-3.34-audit F2b) */
test('property personal return follows the ownership of the property',1000,()=>{acct();prop();run('UPDATE accounts SET share_pct=50');add('in',1000,{link:'property:1:rent'});return totals().reIncome});
test('tax rent only is not counted as other property income control',1000,()=>{acct();prop();add('in',1000,{link:'property:1:rent'});let t=rd('tax',{year:'2026'})[0];return n(t.rows.find(r=>r[1]==='Net'),2)});
test('property report net does not count rent twice',1000,()=>{acct();prop();add('in',1000,{link:'property:1:rent'});let r=rd('property')[0];return n(r.rows[0],7)});
test('budget missing FX must not show full budget as available',null,()=>{acct(1,'chequing','USD');let c=cat('Custom food','out');add('out',100,{cat:c});setSetting('budgets',JSON.stringify({[c]:100}));return n(line('budget','Custom food',{month:'2026-11'}),3)});
test('savings unknown expense cannot appear as zero',null,()=>{acct(1,'chequing','USD');add('out',100);return n(rd('savings')[0].rows.find(x=>x[0]===ymName('2026-11',1)),2)});
test('runway monthly spending unknown FX must be unknown',null,()=>{acct();acct(2,'chequing','USD');anchor(1,start,1000);add('out',100,{acct:2});return n(line('runway','Spending a month (6 months)'),1)});
test('debt repayment not yet received must not count as payment',0,()=>{acct();acct(2,'credit');anchor(2,start,1000);tx(1,d,'transfer',600,{to:2});run('UPDATE transactions SET transit=1');return n(rd('debt')[0].rows[0],5)||0});
test('pending debt interest excluded from actual paid charges',0,()=>{acct(1,'credit');anchor(1,start,1000);add('out',100,{cat:cat('Interest fees','out'),clr:'p'});return n(rd('debt')[0].rows[0],7)});
test('loan interest received outside tracked accounts is cash inflow',100,()=>{loan();run("INSERT INTO loan_payments(loan_id,date,principal,interest) VALUES(1,?,0,100)",[d]);return report()[2]});
test('writeoff loss at writeoff date unaffected by future recovery',1000,()=>{loan();run("UPDATE loans SET written_off='2026-11-10',closed=1");run("INSERT INTO loan_payments(loan_id,date,principal,interest) VALUES(1,'2027-01-01',500,0)");return report()[1]});
test('historical net worth preserves transfer between sending and receipt dates',1000,()=>{acct();acct(2);anchor(1,start,1000);tx(1,'2026-11-29','transfer',100,{to:2});run("UPDATE transactions SET to_date='2026-12-02'");return Object.values(worthAt('2026-11-30',worthModel())).reduce((x,y)=>x+y,0)});
test('future purchase exclusion control',0,()=>{prop();run("UPDATE properties SET purchase_date='2027-01-01'");return totals().re});
test('confirmed GIC receipt categorized as interest control',120,()=>{acct();gic();add('in',120,{date:'2026-11-01',cat:cat('Interest')});return n(line('tax','Interest',{year:'2026'}),1)});
test('period partition for confirmed dividend control',100,()=>{acct();stock();tr('div',0,0,100,'2026-11-30');add('in',100,{date:'2026-12-02',cat:cat('Dividends')});return report()[0]+report('2026-12-01','2026-12-10')[0]});
test('property report other income excludes rental receipt',0,()=>{acct();prop();add('in',1000,{link:'property:1:rent'});return n(rd('property')[0].rows[0],5)});
test('partial rent with detail-only expected entry leaves only unpaid remainder',600,()=>{acct();prop();rent();add('in',1000,{link:'property:1:rent',nobal:1});add('in',400,{link:'property:1:rent'});return spendBy(start,end).notReceived.reduce((x,e)=>x+e.v,0)});
test('pending rent forecast counts each payment only once',1000,()=>{acct();prop();rent();add('in',400,{link:'property:1:rent',date:'2026-12-05',clr:'p'});return spendBy('2026-12-01','2026-12-31').expIn});
test('runway foreign expense missing rate control with actual CAD expense',null,()=>{acct();acct(2,'chequing','USD');anchor(1,start,1000);add('out',60);add('out',100,{acct:2});return n(line('runway','Spending a month (6 months)'),1)});
test('tax property total unknown with missing linked foreign receipt',null,()=>{acct();acct(2,'chequing','USD');prop();add('in',1000,{link:'property:1:rent'});add('in',100,{acct:2,link:'property:1:rent'});return n(rd('tax',{year:'2026'})[0].rows.find(r=>r[1]==='Net'),2)});
test('XIRR same-day purchase and valuation has no annualized return',null,()=>xirr([['2026-12-10',-100],['2026-12-10',100]]));
test('current-year review unknown net worth not shown as zero',null,()=>{acct(1,'chequing','USD');anchor(1,start,1000);return n(line('review','Net worth at the end',{year:'2026'}),1)});
