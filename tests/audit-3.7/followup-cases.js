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
console.log(JSON.stringify({clock:today()}));
test('unrelated salary equal to a dividend must not suppress dividend',200,()=>{acct();stock();tr('div',0,0,100);add('in',100,{cat:cat('Salary')});return report()[0]});
test('same dividend across month boundary counted once in full and partitioned ranges',[100,100],()=>{acct();stock();tr('div',0,0,100,'2026-11-30');add('in',100,{date:'2026-12-02',cat:cat('Dividends')});return [report(start,'2026-12-10')[0],report(start,end)[0]+report('2026-12-01','2026-12-10')[0]]});
test('scheduled GIC payout without evidence is not actual received cash',0,()=>{gic();return report()[2]});
test('one aggregate deposit representing two dividends counts once',100,()=>{acct();stock();tr('div',0,0,40);tr('div',0,0,60);add('in',100,{cat:cat('Dividends')});return report()[0]});
test('same dividend in shared account is not counted again at full value',50,()=>{acct();run('UPDATE accounts SET share_pct=50 WHERE id=1');stock();tr('div',0,0,100);add('in',100,{cat:cat('Dividends')});return report()[0]});
test('overallocated legacy split cannot inflate actual cash',100,()=>{acct();prop();add('in',100,{link:'split',split:JSON.stringify([{l:'property:1:rent',a:80},{l:'property:1:other_income',a:70}])});return report()[2]});
test('expense refund reduces spending rather than inflating income',[0,70,30,100],()=>{acct();let c=cat('Groceries','out');add('out',100,{cat:c});add('in',30,{cat:c});return report()});
test('salary repayment reduces income rather than inflating spending',[70,0,100,30],()=>{acct();let c=cat('Salary');add('in',100,{cat:c});add('out',30,{cat:c});return report()});
test('linked rent in equally shared property and account does not apply ownership twice',500,()=>{acct();prop();run('UPDATE accounts SET share_pct=50 WHERE id=1');run('UPDATE properties SET share_pct=50 WHERE id=1');add('in',1000,{link:'property:1:rent'});return report()[0]});
test('heuristic rent and explicitly linked rent use same property share',[500,500],()=>{acct();prop();rent();run('UPDATE properties SET share_pct=50 WHERE id=1');add('in',1000,{payee:'Jane Smith',cat:cat('Rent')});add('in',1000,{link:'property:1:rent'});return moneyEvents(start,end).ev.filter(e=>e.cls==='inc').map(e=>e.v)});
test('pending incoming deposit excluded from actual received cash',0,()=>{acct();add('in',100,{clr:'p'});return report()[2]});
test('unknown FX report export does not show known zero surplus','—',()=>{acct(1,'chequing','USD');add('in',100);return reportSpec(start,end).tables[0].rows[2][1]});
test('unknown FX monthly overview cannot claim zero income',false,()=>{acct(1,'chequing','USD');add('in',100);return ieInc(ieModel()['2026-11']||{})===0});
test('current net worth history includes in-transit funds',[1000,1000],()=>{acct();acct(2);anchor(1,start,1000);tx(1,d,'transfer',100,{to:2});run('UPDATE transactions SET transit=1');return [totals().total,Object.values(worthAt(today())).reduce((a,b)=>a+b,0)]});
test('future transfer in transit does not inflate present net worth',1000,()=>{acct();acct(2);anchor(1,start,1000);tx(1,'2027-01-01','transfer',100,{to:2});run('UPDATE transactions SET transit=1');return totals().total});
test('current value of GIC with future start date is zero',0,()=>{gic();run("UPDATE investments SET start_date='2027-01-01',maturity='2028-01-01'");return totals().inv});
test('property module actual rent not received must not show as actual profit',0,()=>{prop();rent();return propertyStats(q('SELECT * FROM properties')[0]).sumNet});
test('loan principal from outside tracked accounts appears in cash flow when actually received',100,()=>{loan();run("INSERT INTO loan_payments(loan_id,date,principal) VALUES(1,?,100)",[d]);return report()[2]});
test('control valid partially allocated split conserves cash',100,()=>{acct();prop();add('in',100,{link:'split',split:JSON.stringify([{l:'property:1:rent',a:60}])});return report()[2]});
test('control income independent of separate internal transfers',100,()=>{acct();acct(2);add('in',100);tx(1,d,'transfer',60,{to:2});return report()[0]});
test('cash drill money-out excludes noncash loan write-off',0,()=>{loan();run("UPDATE loans SET written_off='2026-11-10',closed=1");let s=spendBy(start,end);return Object.entries(s.items).filter(([k])=>k.startsWith('out:')||k.startsWith('fout:')).flatMap(([,v])=>v).reduce((n,e)=>n+e.v,0)});
test('cash drill money-in includes property expense refund with positive sign',30,()=>{acct();prop();add('in',30,{link:'property:1:repairs'});let s=spendBy(start,end);return Object.entries(s.items).filter(([k])=>k.startsWith('in:')||k.startsWith('fin:')).flatMap(([,v])=>v).reduce((n,e)=>n+e.v,0)});
test('partial rent receipt retains remaining expected rent',600,()=>{acct();prop();rent();add('in',400,{link:'property:1:rent'});return spendBy(start,end).notReceived.reduce((n,e)=>n+e.v,0)});
test('future property purchase not included in present net worth',0,()=>{prop();run("UPDATE properties SET purchase_date='2027-01-01'");return totals().re});
test('future other asset purchase not included in present net worth',0,()=>{run("INSERT INTO other_assets(id,name,purchase_price,currency,purchase_date) VALUES(1,'Car',1000,'CAD','2027-01-01')");return totals().other});
test('control actual property refund correctly moves cash in and reduces costs',[0,-30,30,0],()=>{acct();prop();add('in',30,{link:'property:1:repairs'});return report()});
