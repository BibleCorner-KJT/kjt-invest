function reset(){db=new SQLtest.Database(); prepareDb(); clearCats(); loadFx();}
function acct(id=1,type='chequing',cur='CAD'){run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)',[id,'Account '+id,type,cur]);}
function tx(id,date,kind,amount,opts={}){run('INSERT INTO transactions(account_id,date,kind,amount,created,payee,to_account_id,to_amount,import_id,import_id2,bank_ok,nobal) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',[id,date,kind,amount,opts.created??100,opts.payee??'Shop',opts.to??null,opts.toAmount??null,opts.ref??null,opts.ref2??null,opts.ok??null,opts.nobal??null]);}
function anchor(id,date,balance,created=1000,compare=null){run('INSERT INTO account_balances(account_id,date,balance,created,compare) VALUES(?,?,?,?,?)',[id,date,balance,created,compare]);}
function imp(id,rows,extra={},opts={}){let p={txs:rows.map(r=>({...r})),...extra};let prep=prepareImport(p,id,opts);commitImport(p,id,prep);return prep.rows.map(x=>({dup:x.dup,iid:x.iid,pair:!!x.pair,linkPair:x.linkPair}));}
function row(date,amount,payee='Shop',ref=null){return {date,amount,payee,ref};}
function bal(id=1,date='2026-11-30'){return acctBalance(id,date)?.balance??null;}
function test(name,expected,fn){try{reset();let actual=fn();console.log(JSON.stringify({name,expected,actual,pass:JSON.stringify(actual)===JSON.stringify(expected)}));}catch(e){console.log(JSON.stringify({name,error:String(e),stack:e.stack}));}}
test('basic signed ledger control',1050,()=>{acct();anchor(1,'2026-11-01',1000);tx(1,'2026-11-02','in',100);tx(1,'2026-11-03','out',50);return bal()});
test('credit balance control',-90,()=>{acct(1,'credit');anchor(1,'2026-11-01',100);tx(1,'2026-11-02','in',30);tx(1,'2026-11-03','out',20);return bal()});
test('credit statement positive asset preserved',50,()=>{acct(1,'credit');imp(1,[row('2026-11-02',50)],{balance:50,balDate:'2026-11-02'});let b=q('SELECT * FROM account_balances')[0];run('UPDATE account_balances SET compare=NULL WHERE id=?',[b.id]);return bal()});
test('same-day late imported transaction already included in closing balance',900,()=>{acct();anchor(1,'2026-11-02',900,1000);tx(1,'2026-11-02','out',100,{created:2000,ref:'ref:b:1',ok:2});return bal()});
test('compare-only first statement mismatch listed',1,()=>{acct();tx(1,'2026-11-02','out',100);anchor(1,'2026-11-02',900,1000,1);return reconPeriods(q('SELECT * FROM accounts')[0]).length});
test('two comparison gaps not summed twice',-100,()=>{acct();anchor(1,'2026-11-01',1000);anchor(1,'2026-11-10',900,1000,1);anchor(1,'2026-11-20',900,1000,1);return monthsOf(reconPeriods(q('SELECT * FROM accounts')[0]))[0].diff});
test('distinct FITIDs same merchant same amount retained',800,()=>{acct();anchor(1,'2026-11-01',1000);imp(1,[row('2026-11-02',-100,'Shop','1')],{acctId:'b'});imp(1,[row('2026-11-03',-100,'Shop','2')],{acctId:'b'});return bal()});
test('repeat exact FITID across imports idempotent',900,()=>{acct();anchor(1,'2026-11-01',1000);for(let i=0;i<2;i++)imp(1,[row('2026-11-02',-100,'Shop','1')],{acctId:'b'});return bal()});
test('duplicate FITID within single file idempotent',900,()=>{acct();anchor(1,'2026-11-01',1000);imp(1,[row('2026-11-02',-100,'Shop','1'),row('2026-11-02',-100,'Shop','1')],{acctId:'b'});return bal()});
test('different FITID nearby amount does not mutate previous import',[100,101],()=>{acct();imp(1,[row('2026-11-02',-100,'Shop','1')],{acctId:'b'});imp(1,[row('2026-11-03',-101,'Other','2')],{acctId:'b'});return q('SELECT amount FROM transactions ORDER BY id').map(x=>x.amount)});
test('unmatched older transaction not dropped by last manual date',850,()=>{acct();anchor(1,'2026-11-01',1000);tx(1,'2026-11-10','out',100);imp(1,[row('2026-11-05',-50,'Other','1')],{acctId:'b'},{cutoff:lastOwnDate(1)});return bal()});
test('transfer linking preserves receiving posting date',0,()=>{acct();acct(2);tx(1,'2026-11-02','out',100);tx(2,'2026-11-04','in',100);let [o,i]=q('SELECT * FROM transactions ORDER BY id');linkTransfer(o,i);return bal(2,'2026-11-03')??0});
test('FX incoming transfer matching uses receiving amount',1,()=>{acct();acct(2,'chequing','USD');tx(1,'2026-11-02','transfer',100,{to:2,toAmount:70,ref:'ref:a:1',ok:2,payee:'Transfer'});imp(2,[row('2026-11-03',70,'Transfer','2')],{acctId:'b'});return q('SELECT COUNT(*) n FROM transactions')[0].n});
test('FX without receiving amount not silently zero',null,()=>{acct();acct(2,'chequing','USD');tx(1,'2026-11-02','transfer',100,{to:2});return bal(2)});
test('CSV descending same-day running balance selects final',900,()=>{const rows=csvRows('Date,Description,Amount,Balance\n2026-11-02,Second,-50,900\n2026-11-02,First,-50,950');return csvToTxs(rows,guessCsv(rows)).balance});
test('CSV invalid calendar date rejected',null,()=>toIso('2026-02-31',false));
test('European amount grouped correctly',1234.56,()=>moneyNum('1.234,56'));
test('QIF repeated check number is not unique bank ID',2,()=>{acct();let p=parseQif('!Type:Bank\nD11/02/2026\nT-100\nN123\nPShop\n^\n');commitImport(p,1,prepareImport(p,1,{}));let p2=parseQif('!Type:Bank\nD11/20/2026\nT-50\nN123\nPOther\n^\n');commitImport(p2,1,prepareImport(p2,1,{}));return q('SELECT COUNT(*) n FROM transactions')[0].n});
