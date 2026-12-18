(async()=>{
SQL=SQLtest;today=()=> '2026-12-18'; save=()=>{}; toast=()=>{}; bad=()=>false;closeSheet=()=>{};render=()=>{};
let failures=0;const check=(name,actual,expected)=>{let pass=JSON.stringify(actual)===JSON.stringify(expected); console.log(JSON.stringify({name,actual,expected,pass}));if(!pass)failures++;};
const fresh=()=>{db=new SQL.Database();prepareDb();clearCats();loadFx();BALC={};};
const acct=(id=1,cur='CAD')=>run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)',[id,'Bank '+id,'chequing',cur]);
const n=t=>q('SELECT COUNT(*) n FROM '+t)[0].n;
const rec=()=>q('SELECT * FROM recurring')[0];
const addRec=()=>run("INSERT INTO recurring(account_id,kind,amount,payee,freq,next_date,auto,active) VALUES(1,'out',12.345,'Recurring','monthly','2026-12-01',1,1)");
// Sync different local integer IDs, preserve semantic link suffix and all split parts.
fresh();acct();run("INSERT INTO properties(id,name,currency,purchase_date) VALUES(7,'Property','CAD','2020-01-01')");run("INSERT INTO loans(id,person,amount,currency,date,dir) VALUES(8,'Lender',1000,'CAD','2026-01-01','owe')");
loanPaymentWrite(q('SELECT * FROM loans')[0],{}, {date:'2026-12-01',principal:'100',interest:'20',account_id:'1'});
run("INSERT INTO transactions(account_id,kind,date,amount,link) VALUES(1,'in','2026-12-01',500,'property:7:rent')");
run("INSERT INTO transactions(account_id,kind,date,amount,link,link_split) VALUES(1,'out','2026-12-02',300,'split',?)",[JSON.stringify([{l:'property:7:condo',a:100},{l:'loan:8:int',a:200}])]);
let remote=db;fresh();acct(1);run("INSERT INTO properties(id,name,currency) VALUES(7,'Other property','CAD')");run("INSERT INTO loans(id,person,amount,currency,date) VALUES(8,'Other loan',10,'CAD','2026-01-01')");
mergeDb(remote,false);const p=q("SELECT id FROM properties WHERE name='Property'")[0].id,l=q("SELECT id FROM loans WHERE person='Lender'")[0].id;
check('Sync preserves property link suffix',q("SELECT link FROM transactions WHERE amount=500")[0].link,'property:'+p+':rent');
check('Sync remaps split link IDs and keeps suffixes',splitParts(q('SELECT * FROM transactions WHERE amount=300')[0]),[{l:'property:'+p+':condo',a:100},{l:'loan:'+l+':int',a:200}]);
check('Sync preserves exact linked loan payment',splitParts(q('SELECT * FROM transactions WHERE amount=120')[0]),[{l:'loan:'+l,a:100},{l:'loan:'+l+':int',a:20}]);
const before=JSON.stringify(q('SELECT * FROM transactions ORDER BY id'));mergeDb(remote,false);check('Repeated identical sync is idempotent',JSON.stringify(q('SELECT * FROM transactions ORDER BY id'))===before,true);remote.close();
// Atomic import direct call with failure after the transaction rows were written.
fresh();acct();let f={format:'OFX',acctId:'1',txs:[{date:'2026-12-01',amount:25,payee:'Deposit',ref:'abc'}]};db.exec("CREATE TRIGGER fail_batch BEFORE INSERT ON import_batches BEGIN SELECT RAISE(ABORT,'forced batch failure'); END");let thrown=false;try{commitImport(f,1,prepareImport(f,1,{}));}catch(e){thrown=true;}check('Import rolls back all writes if batch log fails',[thrown,n('transactions'),n('import_batches'),n('bank_lines')],[true,0,0,0]);
db.exec('DROP TRIGGER fail_batch');commitImport(f,1,prepareImport(f,1,{}));commitImport(f,1,prepareImport(f,1,{}));check('Retry and repeat after rollback does not duplicate transaction',n('transactions'),1);
// Recurring entries, interruption, sealed account.
fresh();acct(1,'KWD');addRec();db.exec("CREATE TRIGGER fail_rec BEFORE UPDATE ON recurring BEGIN SELECT RAISE(ABORT,'forced advance failure'); END");thrown=false;try{postRecurring(rec(),rec().next_date);}catch(e){thrown=true;}check('Recurring write rolls back when schedule update fails',[thrown,n('transactions'),rec().next_date],[true,0,'2026-12-01']);db.exec('DROP TRIGGER fail_rec');postRecurring(rec(),rec().next_date);check('Recurring amount retains three decimals',[q('SELECT amount FROM transactions')[0].amount,rec().next_date],[12.345,'2027-01-01']);run("UPDATE recurring SET next_date='2026-12-01'");postRecurring(rec(),rec().next_date);check('Recurring replay does not duplicate',[n('transactions'),rec().next_date],[1,'2027-01-01']);
fresh();acct();addRec();run('UPDATE accounts SET sealed=1 WHERE id=1');check('Sealed recurring account is not silently advanced',[postRecurring(rec(),rec().next_date),n('transactions'),rec().next_date],[null,0,'2026-12-01']);
// Do not overwrite unreadable remote data.
fresh();acct();SYNC.on=true;let calls=[];native=async(k,d)=>{calls.push(k);if(k==='syncList')return {files:[{name:SYNC_FILE,mtime:1,size:100}]};if(k==='syncRead')return {error:'read failed'};throw Error('unexpected native '+k);};await syncNow(true);check('Unreadable sync source is not overwritten or marked read',[calls.includes('syncWrite'),getSetting('sync_seen',''),!!SYNC.err],[false,'',true]);
// Backup/reopen retains exact ledger rows and values.
fresh();acct(1,'KWD');run("INSERT INTO account_balances(account_id,date,balance) VALUES(1,'2026-01-01',100.123)");run("INSERT INTO transactions(account_id,date,kind,amount) VALUES(1,'2026-12-01','out',1.234)");let b=db.export(),rows=JSON.stringify(q('SELECT * FROM transactions'));db.close();db=new SQL.Database(b);prepareDb();loadFx();clearCats();check('Backup reopen preserves three-decimal ledger',[JSON.stringify(q('SELECT * FROM transactions'))===rows,acctBalance(1).balance],[true,98.889]);
// Payment total explicit must match components.
fresh();acct();run("INSERT INTO loans(person,amount,currency,date,dir) VALUES('Lender',1000,'CAD','2026-01-01','owe')");loanPaymentWrite(q('SELECT * FROM loans')[0],{},{date:'2026-12-01',account_id:'1',principal:'100',interest:'20',total:'150'});check('Reject mismatched loan form total',[n('transactions'),n('loan_payments')],[0,0]);
// Post-import reconciliation: cleared balance, book balance and pending entries are distinct.
const start=(amt=1000,cur='CAD')=>{fresh();acct(1,cur);run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2026-11-01',?,1)",[amt]);};
const statement=(amount=-100,balance=850,day='2026-12-10')=>({format:'OFX',acctId:'77',txs:[{date:'2026-12-01',amount,payee:'Bank line',ref:'b1'}],balance,balDate:day});
const imp=f=>commitImport(f,1,prepareImport(f,1,{}));
start();run("INSERT INTO transactions(account_id,date,kind,amount,payee,clr) VALUES(1,'2026-12-02','out',30,'Pending cheque','p')");run("INSERT INTO transactions(account_id,date,kind,amount,payee) VALUES(1,'2026-12-15','in',20,'Later deposit')");imp(statement());let g=bankGaps([1])[0];
check('Import preserves book balance and separates bank-date cleared estimate',[g.bank,g.app,g.diff,g.pendNet,acctBalance(1).balance],[850,900,-50,-30,890]);
let state=JSON.stringify(q('SELECT * FROM transactions ORDER BY id'));let prev=bankChoicePreview(g);check('Bank choice preview is non-mutating and includes pending and later entries',[prev.after,prev.correction,JSON.stringify(q('SELECT * FROM transactions ORDER BY id'))===state],[840,-50,true]);
let html='',handler;openSheet=(h,fn)=>{html=h;handler=fn;};bankBalanceAsk([1]);check('Dialog defaults to defer, not bank; no transaction deletion controls',[html.includes('value="later" checked'),!html.includes('data-od'),!html.includes('value="bank" checked')],[true,true,true]);
let box={querySelector(){return {value:'keep'}}};handler(box);box.onclick({target:{dataset:{f:'ok'}}});check('App is right leaves book and bank evidence unchanged',[acctBalance(1).balance,bankGaps([1])[0].diff,JSON.stringify(q('SELECT * FROM transactions ORDER BY id'))===state],[890,-50,true]);
check('Bank is right records only explicit correction',[bankApply(g.chk.id,[]),acctBalance(1).balance,n('transactions')],[-50,840,4]);check('Repeated bank reconciliation is idempotent',[bankApply(g.chk.id,[]),n('transactions')],[0,4]);
imp(statement());check('Reimport does not duplicate transactions or corrections',[acctBalance(1).balance,n('transactions'),n('account_balances')],[840,4,2]);
start();imp(statement());g=bankGaps([1])[0];db.exec("CREATE TRIGGER fail_correction BEFORE INSERT ON transactions BEGIN SELECT RAISE(ABORT,'forced correction failure'); END");let snap=JSON.stringify(q('SELECT * FROM account_balances'));thrown=false;try{bankApply(g.chk.id,[])}catch(e){thrown=true;}check('Failed correction retains bank evidence and original balance',[thrown,acctBalance(1).balance,JSON.stringify(q('SELECT * FROM account_balances'))===snap,n('transactions')],[true,900,true,1]);
start();run("INSERT INTO transactions(account_id,date,kind,amount,payee) VALUES(1,'2026-12-02','out',30,'Manual')");imp(statement());g=bankGaps([1])[0];thrown=false;try{bankApply(g.chk.id,[q("SELECT id FROM transactions WHERE payee='Manual'")[0].id])}catch(e){thrown=true;}check('Reconcile cannot delete user transactions',[thrown,n('transactions')],[true,2]);
start();acct(2,'USD');run("INSERT INTO transactions(account_id,to_account_id,date,kind,amount) VALUES(2,1,'2026-12-02','transfer',30)");imp(statement());g=bankGaps([1])[0];prev=bankChoicePreview(g);check('Missing FX receipt blocks reconciliation rather than hiding unknown balance',[!!prev.err,acctBalance(1).balance,n('account_balances')],[true,null,2]);
fresh();acct();imp(statement());g=bankGaps([1])[0];check('No opening balance requires explicit setup',[!!bankChoicePreview(g).err,n('account_balances')],[true,1]);
start(10,'KWD');imp(statement(-1.234,8.765));g=bankGaps([1])[0];check('KWD one fils discrepancy is corrected exactly',[bankApply(g.chk.id,[]),acctBalance(1).balance],[-0.001,8.765]);
start();imp(statement(-100,850,'2027-01-01'));check('Future bank statement not offered as present reconciliation',[bankGaps([1]).length,acctBalance(1).balance],[0,900]);
start();let invalid=statement();invalid.rejected=[{date:'bad date',amount:'50',why:'date not valid'}];thrown=false;try{imp(invalid)}catch(e){thrown=true;}check('Unreadable statement transaction cannot be hidden behind a closing balance',[thrown,n('transactions'),n('account_balances')],[true,0,1]);
start();run("UPDATE accounts SET type='credit' WHERE id=1");imp(statement(-100,1100));g=bankGaps([1])[0];prev=bankChoicePreview(g,true);check('Credit sign preview is calculated and leaves bank evidence unchanged',[prev.correction,prev.after,q('SELECT balance FROM account_balances WHERE id=?',[g.chk.id])[0].balance],[0,-1100,-1100]);
if(failures)throw Error(failures+' failures');
})()
