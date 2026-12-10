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
test('control salary and groceries',[2000,300,2000,300],()=>{acct();add('in',2000,{cat:cat('Salary')});add('out',300,{cat:cat('Groceries','out')});return report()});
test('control internal transfer not income or outflow',[0,0,0,0],()=>{acct();acct(2);tx(1,d,'transfer',100,{to:2});return report()});
test('control principal repayment not income, cash receipt counted',[0,0,500,0],()=>{acct();add('in',500,{cat:cat('Loan principal','save')});return report()});
test('control actual rent linked once',[1000,0,1000,0],()=>{acct();prop();rent();add('in',1000,{link:'property:1:rent'});return report()});
test('heuristically matched rent counted once in reports',[1000,0,1000,0],()=>{acct();prop();rent();add('in',1000,{cat:cat('Rent'),payee:'Jane Smith'});return report()});
test('heuristic rent control overview removes ordinary income',[1000,0,1000,0],()=>{acct();prop();rent();add('in',1000,{cat:cat('Rent'),payee:'Jane Smith'});return month()});
test('unreceived untracked rent is not actual cash',[0,0,0,0],()=>{acct();prop();rent();return report()});
test('unpaid modeled property cost is not actual cash out',[0,0,0,0],()=>{acct();prop();item('condo_fees',300);return report()});
test('planned other property income is not actual cash',[0,0,0,0],()=>{acct();prop();item('other_income',200);return report()});
test('split rent deposit is not doubled',[1000,0,1000,0],()=>{acct();prop();rent();add('in',1000,{link:'split',split:JSON.stringify([{l:'property:1:rent',a:600},{l:'property:1:other_income',a:400}])});return report()});
test('split property cost is not doubled',[0,300,0,300],()=>{acct();prop();add('out',300,{link:'split',split:JSON.stringify([{l:'property:1:utilities',a:100},{l:'property:1:repairs',a:200}])});return report()});
test('dividend logged in holdings and bank counts once',[100,0,100,0],()=>{acct();stock();tr('div',0,0,100);add('in',100,{cat:cat('Dividends')});return report()});
test('GIC scheduled interest plus matching bank deposit counts once',[120,0,120,0],()=>{acct();gic();add('in',120,{date:'2026-11-01',cat:cat('Interest')});return report()});
test('closed GIC does not earn interest after cash-out',{},()=>{gic(1);return fixedIncome(q('SELECT * FROM investments')[0],start,end)});
test('loan write-off is not a cash withdrawal',0,()=>{acct();loan();run("UPDATE loans SET written_off='2026-11-10',closed=1");return spendBy(start,end).moneyOut});
test('joint loan write-off uses ownership share',500,()=>{acct();loan(50);run("UPDATE loans SET written_off='2026-11-10',closed=1");return spendBy(start,end).total});
test('outside-account joint loan interest uses ownership share',50,()=>{acct();loan(50);run("INSERT INTO loan_payments(loan_id,date,interest) VALUES(1,?,100)",[d]);return ieModel()['2026-11'].hin});
test('detail-only income excluded from overview actuals',[0,0,0,0],()=>{acct();add('in',800,{nobal:1});return month()});
test('detail-only property expense excluded from actual cash flow',[0,0,0,0],()=>{acct();prop();add('out',300,{nobal:1,link:'property:1:repairs'});return report()});
test('exact date report excludes earlier linked rental deposit',[0,0,0,0],()=>{acct();prop();rent();add('in',1000,{link:'property:1:rent',date:'2026-11-02'});return report('2026-11-15','2026-11-30')});
test('exact date report excludes later linked rental deposit',[0,0,0,0],()=>{acct();prop();rent();add('in',1000,{link:'property:1:rent',date:'2026-11-25'});return report('2026-11-01','2026-11-15')});
test('tenant name alone must not reclassify salary',0,()=>{acct();prop();rent();add('in',2000,{cat:cat('Salary'),payee:'Smith Payroll'});return month()[2]});
test('refund larger than rent is not omitted from expense/income net',-100,()=>{acct();prop();rent();add('out',100,{link:'property:1:rent'});const s=spendBy(start,end);return s.totalIn-s.total});
test('equal rent receipt and refund nets to zero',0,()=>{acct();prop();rent();add('in',1000,{link:'property:1:rent'});add('out',1000,{link:'property:1:rent'});return month()[0]});
test('unknown FX balance flags net worth as missing',true,()=>{acct();acct(2,'chequing','USD');tx(1,d,'transfer',100,{to:2});return totals().missing});
test('future stock trade does not inflate current position',1,()=>{stock();tr('buy',1,10);tr('buy',5,10,0,'2027-01-01');return invStats(q('SELECT * FROM investments')[0]).qty});
test('control investment average cost and realized gain',[5,50,25],()=>{stock();tr('buy',10,10);tr('sell',5,15);let x=invPos(q('SELECT * FROM investments')[0]);return [x.qty,x.cost,x.realized]});
test('journal split uses postings for each property part',3,()=>{acct();prop();add('in',1000,{link:'split',split:JSON.stringify([{l:'property:1:rent',a:600},{l:'property:1:other_income',a:400}])});journalSync(true);return q("SELECT COUNT(*) n FROM postings p JOIN journal j ON j.id=p.jid WHERE j.kind='tx'")[0].n});
test('explicit pending withdrawal carried past bank anchor',850,()=>{acct();add('out',50,{clr:'p'});anchor(1,'2026-11-20',900);return bal()});
test('explicit pending withdrawal excluded from cleared reconciliation',0,()=>{acct();anchor(1,start,1000);add('out',50,{clr:'p'});anchor(1,'2026-11-20',1000,1000,1);return reconPeriods(q('SELECT * FROM accounts')[0])[0].gap});
test('noncash balance correction excluded from income and cash flow',[0,0,0,0],()=>{acct();add('in',100,{cat:corrCat()});return report()});
test('control joint account income uses share',[500,0,500,0],()=>{acct();run('UPDATE accounts SET share_pct=50 WHERE id=1');add('in',1000);return report()});
test('excluded account not included in net worth',0,()=>{acct();run('UPDATE accounts SET no_total=1 WHERE id=1');add('in',1000);return totals().cash});
test('three-decimal CSV amount with explicit currency rejects ambiguity',null,()=>moneyNum('1,234','KWD'));
test('missing historical exchange rate does not silently report zero income',false,()=>{acct(1,'chequing','USD');add('in',100);return spendBy(start,end).totalIn===0});
test('joint loan current worth and chart agree',[500,500],()=>{loan(50);return [totals().loans,worthAt(today()).l]});
test('future property valuation does not inflate present worth',100000,()=>{prop();run("INSERT INTO property_values(property_id,date,value) VALUES(1,'2027-01-01',150000)");return totals().re});
test('future other asset valuation does not inflate present worth',1000,()=>{run("INSERT INTO other_assets(id,name,purchase_price,currency,purchase_date) VALUES(1,'Car',1000,'CAD','2026-11-01')");run("INSERT INTO asset_values(asset_id,date,value) VALUES(1,'2027-01-01',2000)");return totals().other});
test('joint loan closure does not zero historic receivable before repayment',1000,()=>{loan();run("INSERT INTO loan_payments(loan_id,date,principal) VALUES(1,'2026-11-20',1000)");run('UPDATE loans SET closed=1 WHERE id=1');return loanStats(q('SELECT * FROM loans')[0],'2026-11-10').owed});
test('journal sync refreshes anchor after clearing status changes',[900,900],()=>{acct();add('out',50,{clr:'p'});anchor(1,'2026-11-20',900);journalSync(true);run("UPDATE transactions SET clr='c'");journalSync();return [bal(),jBalance(1,end)]});
test('GIC monthly payment on month end uses February last day',{'2026-02':120},()=>fixedIncome({kind:'gic',comp:'paid',principal:12000,rate:12,start_date:'2026-01-31',maturity:'2027-01-31'},'2026-02-01','2026-02-28'));
test('cash flow report preserves three-decimal monetary precision','1.234',()=>{setSetting('home_currency','KWD');acct(1,'chequing','KWD');add('in',1.234);return reportSpec(start,end).tables[0].rows[0][1]});
test('control credit card purchase and repayment does not double expenses',[0,100,0,100],()=>{acct();acct(2,'credit');add('out',100,{acct:2});tx(1,d,'transfer',100,{to:2});return report()});
test('bookkeeping preserves in-transit funds in net worth',1000,()=>{acct();acct(2);anchor(1,start,1000);tx(1,d,'transfer',100,{to:2});run('UPDATE transactions SET transit=1');return totals().total});
test('account-specific breakdown groups incoming transfer by receiving date','2026-12',()=>{acct();acct(2);tx(1,'2026-11-30','transfer',100,{to:2});run("UPDATE transactions SET to_date='2026-12-02'");state.bdAcct=2;state.bdBy='month';let v=breakdownData('2026-12-01','2026-12-05').list[0].k;delete state.bdAcct;delete state.bdBy;return v});
test('foreign currency report applies transaction date FX instead of month midpoint',150,()=>{acct(1,'chequing','USD');FX.USD=1;FX.CAD=1.2;run("INSERT INTO fx_history(currency,date,per_eur) VALUES('USD','2026-11-10',1),('CAD','2026-11-10',1.5),('USD','2026-11-15',1),('CAD','2026-11-15',1.2)");clearHist();add('in',100);return spendBy(start,end).totalIn});
test('prior-period comparison range does not count same rent twice',0,()=>{acct();prop();rent();add('in',1000,{link:'property:1:rent',date:'2026-11-25'});return spendBy('2026-11-01','2026-11-24').moneyIn});
test('current-month rent not received remains outside actual income',0,()=>{acct();prop();rent();run('UPDATE properties SET rent_account=1');return ieInc(ieModel()[today().slice(0,7)])});
test('outside-account interest appears consistently in reports and overview',[100,100],()=>{acct();loan();run("INSERT INTO loan_payments(loan_id,date,interest) VALUES(1,?,100)",[d]);return [ieInc(ieModel()['2026-11']),spendBy(start,end).totalIn]});
test('property linked deposit in future is not current cash',0,()=>{acct();prop();add('in',300,{date:today().slice(0,7)+'-28',link:'property:1:other_income'});return spendBy(today().slice(0,7)+'-01',today()).moneyIn});
test('overlapping rental schedules do not duplicate one unit rental plan',1000,()=>{prop();rent();rent();return propertyStats(q('SELECT * FROM properties')[0]).rows[0].months[10].rent});
test('asset disposal proceeds categorized as capital not ordinary income',[0,0,5000,0],()=>{acct();add('in',5000,{cat:cat('Asset sales','save')});return report()});
test('unclassified loan principal must not be ordinary income',0,()=>{acct();loan();add('in',500,{link:'loan:1'});return spendBy(start,end).totalIn});
test('cash flow for a joint account correctly applies share, raw account breakdown is whole amount',[500,1000],()=>{acct();run('UPDATE accounts SET share_pct=50 WHERE id=1');add('in',1000);state.bdAcct=1;let result=[spendBy(start,end).totalIn,breakdownData(start,end).dep];delete state.bdAcct;return result});
test('QIF three-decimal amount without source currency is ambiguous',0,()=>parseQif('!Type:Bank\nD11/10/2026\nT1,234\nPShop\n^\n').txs.length);
test('manual entry parser does not turn malformed grouped amount into 1234',true,()=>Number.isNaN(num('1,2,34')));
test('control database rejects unbalanced journal entry',true,()=>{run("INSERT INTO journal(id,kind,sealed) VALUES(1,'tx',0)");run("INSERT INTO postings(jid,acct,cur,amt) VALUES(1,'A:1','CAD',100)");try{run('UPDATE journal SET sealed=1 WHERE id=1');return false;}catch(e){return true}});
