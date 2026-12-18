(async()=>{
SQL=SQLtest; today=()=> '2026-12-18'; save=()=>{}; toast=()=>{}; bad=()=>false; closeSheet=()=>{}; render=()=>{};
let failures=0;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b), check=(name,actual,expected)=>{const pass=equal(actual,expected);console.log(JSON.stringify({name,actual,expected,pass}));if(!pass)failures++;};
const fresh=()=>{if(db)db.close();db=new SQL.Database();prepareDb();loadFx();clearCats();BALC={};PFROM={};CRYPT=null;};
const acct=(id=1,cur='CAD',type='chequing')=>run('INSERT INTO accounts(id,name,type,currency) VALUES(?,?,?,?)',[id,'Bank '+id,type,cur]);
const anchor=(id,v,day='2026-11-01')=>run('INSERT INTO account_balances(account_id,date,balance,created) VALUES(?,?,?,1)',[id,day,v]);
const tx=(id,amt,day,who,clr=null,link=null)=>run('INSERT INTO transactions(account_id,date,kind,amount,payee,clr,link,created) VALUES(?,?,?,?,?,?,?,100)',[id,day,amt<0?'out':'in',Math.abs(amt),who,clr,link]);
const getBal=(id,day)=>{BALC={};PFROM={};return acctBalance(id,day).balance;};
const snap=(D=db)=>{const keep=db;db=D;try{return JSON.stringify(q("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map(({name})=>[name,q('SELECT * FROM "'+name.replace(/"/g,'""')+'"').map(r=>JSON.stringify(r)).sort()]));}finally{db=keep;}};
const rows=t=>q('SELECT * FROM '+t+' ORDER BY id');
const rate=(cur,day,v)=>setHistoricalFx(cur,day,v);
// Missing rates must be consistent through the monthly card, drill-down, range summary and report.
fresh();acct(1);acct(2,'USD');anchor(1,1000);anchor(2,1000);tx(1,400,'2026-09-05','Known income');tx(2,-100,'2026-09-06','Missing FX purchase');
let m=monthParts('2026-09'),r=ieRange(ieModel(),'Y'),sp=spendBy('2026-09-01','2026-09-30');
check('September missing FX: monthly drilldown, range and report show unknown, not fabricated zero',[m.inc,m.exp,m.cin,m.cout,r.income,r.costs,r.net,sp.totalIn,sp.total],[null,null,null,null,null,null,null,null,null]);
check('Missing FX identifies exact date, transaction, both currencies',[m.missing[0].day,m.missing[0].what,m.missing[0].c,m.missing[0].t.id,missingFxHtml(m.missing).includes('Enter CAD/EUR rate'),missingFxHtml(m.missing).includes('Enter USD/EUR rate')],['2026-09-06','Missing FX purchase','USD',2,true,true]);
let html='';openSheet=(h,fn)=>{html=h;};monthSheet('2026-09');check('Unknown month does not claim it adds up to the cent',[html.includes('Totals incomplete'),html.includes('✓ Adds up to the cent.'),html.includes('Missing FX purchase')],[true,false,true]);
rate('USD','2026-09-06',1);rate('CAD','2026-09-06',1.5);m=monthParts('2026-09');check('Verified historical rates resolve September at historical not current rates',[m.inc,m.exp,m.cin,m.cout,m.missing.length],[400,150,400,150,0]);
rate('CAD',today(),2);rate('USD',today(),1);check('Manual historical input leaves current rate separate',[convOn(100,'USD','CAD','2026-09-06'),conv(100,'USD','CAD'),convOn(0,'KWD','CAD','2026-09-06')],[150,200,0]);
let invalid=0;for(const [c,d,v] of [['EUR','2026-09-01',1],['USD','2026-02-30',1],['USD','2027-01-01',1],['USD','2026-09-01',0],['USD','2026-09-01',Infinity]]){try{rate(c,d,v);}catch(e){invalid++;}}check('Invalid historical rates rejected',invalid,5);
run("INSERT INTO loans(person,amount,currency,date) VALUES('Loan',50,'QAR','2026-01-01')");run("INSERT INTO investments(name,currency) VALUES('Shares','JPY')");run("INSERT INTO other_assets(name,currency) VALUES('Asset','BHD')");acct(3,'KWD');check('FX history includes currencies from accounts, loans, investments and assets',['QAR','JPY','BHD','KWD','USD','CAD'].every(c=>historyCurrencies().includes(c)),true);
// Mock provider response: unsupported currency in combined call must not block others. Historical daily data and manual rates remain distinct.
fresh();acct(1,'JPY');acct(2,'QAR');rate('CAD','2026-09-05',1.25);const calls=[];
native=async(cmd,a)=>{const cs=a.url.split('symbols=')[1];calls.push(cs);if(cs.includes(',')||cs==='QAR')return {status:400,body:'{}'};return {status:200,body:JSON.stringify({rates:{'2026-09-05':{[cs]:2},'2026-09-06':{[cs]:3},'2026-09-07':{[cs]:4},'2027-01-01':{[cs]:999},'2026-02-30':{[cs]:999}}})};};
const fxResult=await loadFxHistory();check('FX downloader isolates unsupported currency and loads daily rates without overwriting manual rates',[fxResult.missing.includes('QAR'),fxResult.got.includes('JPY'),fxOn('CAD','2026-09-05'),fxOn('JPY','2026-09-06'),fxOn('JPY','2026-09-07'),q("SELECT COUNT(*) n FROM fx_history WHERE date>'2026-12-18' OR date='2026-02-30'")[0].n],[true,true,1.25,3,4,0]);
// Co-owned property: exact receipt stays recorded, but allocations need the historical rate.
fresh();acct(1);run("INSERT INTO properties(id,name,currency,purchase_date,purchase_price,owners,rent_mode) VALUES(1,'Co-owned flat','USD','2026-09-01',100000,2,'other')");run("INSERT INTO rent_periods(property_id,start_date,monthly_rent) VALUES(1,'2026-09-01',1000)");run("INSERT INTO property_items(property_id,kind,amount,freq,start_date) VALUES(1,'condo_fees',200,'monthly','2026-09-01')");tx(1,600,'2026-09-30','Co-owner payout',null,'property:1:payout');rate('USD',today(),1);rate('CAD',today(),2);
let ev=moneyEvents('2026-09-01','2026-09-30');check('Co-owned payout does not use current FX for historic rent allocation',[ev.missing.length>0,ev.ev.filter(x=>x.cls==='inc'||x.cls==='spend').length,ev.ev.filter(x=>x.cls==='cap').map(x=>x.v)],[true,0,[600]]);
rate('USD','2026-09-30',1);rate('CAD','2026-09-30',1.5);ev=moneyEvents('2026-09-01','2026-09-30');check('Co-owner payout split at historical rate: 750 rent less 150 costs = 600 cash',[ev.missing.length,ev.ev.filter(x=>x.cls==='inc').reduce((v,x)=>v+x.v,0),ev.ev.filter(x=>x.cls==='spend').reduce((v,x)=>v+x.v,0)],[0,750,150]);
// Known net worth and debt are consistent in the report. Independent accounting: 1000 assets minus 200 debt = 800.
fresh();acct(1);anchor(1,1000);run("INSERT INTO loans(person,amount,currency,date,dir) VALUES('Debt',200,'CAD','2026-11-01','owe')");let nw=reportData('networth').tables[0].rows[0];check('Net worth report includes borrowed principal in component sum',[Number(nw[5]),Number(nw[7]),nw.slice(1,7).reduce((s,v)=>s+Number(v),0) ],[-200,800,800]);
// Whole database backup and actual autoCopy function: compare ALL stored tables against pre-copy state, not itself.
fresh();acct(1,'KWD');anchor(1,100.123);tx(1,-1.234,'2026-12-01','Attachment receipt');run("INSERT INTO attachments(tx_uid,name,mime,b64,created) VALUES(?,?,?,?,1)",[rows('transactions')[0].uid,'receipt.pdf','application/pdf','AAECAwQ=']);run("INSERT INTO loans(id,person,amount,currency,date) VALUES(1,'Loan',50,'KWD','2026-10-01')");run("INSERT INTO loan_payments(loan_id,date,principal,interest) VALUES(1,'2026-11-01',10,2)");run("INSERT INTO properties(name,currency,purchase_date,purchase_price) VALUES('Home','CAD','2020-01-01',100000)");run("INSERT INTO metal_holdings(metal,quantity,weight,unit,purity,cost,currency,purchase_date) VALUES('XAU',1,1,'ozt',1,1500,'CAD','2025-01-01')");run("INSERT INTO investments(id,name,currency,price) VALUES(1,'Stock','CAD',20)");run("INSERT INTO inv_trades(inv_id,date,kind,qty,price) VALUES(1,'2026-01-01','buy',5,10)");rate('KWD','2026-12-01',0.33);
const before=snap(), originalBytes=db.export(); const files=new Map();let failWrite=false,deleted=0;
native=async(cmd,a)=>{if(cmd==='fileList')return {files:[...files.keys()].map(name=>({name}))};if(cmd==='fileWrite'){if(failWrite)return {error:'disk full'};files.set(a.name,a.b64);return {ok:true};}if(cmd==='fileRead')return {b64:files.get(a.name)};if(cmd==='fileDelete'){deleted++;files.delete(a.name);return {ok:true};}throw Error('unexpected '+cmd);}; APP_READY=true;DBCUR=null;saveTimer=null;
await autoCopy();let c=new SQL.Database(b64ToBytes(files.get('auto-'+today()+'.sqlite')));check('Daily safety copy matches every original user table including receipt bytes',snap(c)===before,true);c.close();
tx(1,-4,'2026-12-02','Damage after copy');c=new SQL.Database(b64ToBytes(files.get('auto-'+today()+'.sqlite')));check('Daily safety copy differs from deliberately changed live database and equals original',[snap(c)!==snap(),snap(c)===before],[true,true]);c.close();
files.delete('auto-'+today()+'.sqlite');await setPasscode('9753');const encryptedBefore=snap();await autoCopy();let blob=b64ToBytes(files.get('auto-'+today()+'.sqlite'));let dec=await decryptWith(blob,'9753');c=new SQL.Database(dec.plain);check('Encrypted daily backup restores every table; wrong passcode rejected',[isEncrypted(blob),snap(c)===encryptedBefore,(await decryptWith(blob,'1111'))===null],[true,true,true]);c.close();CRYPT=null;
files.delete('auto-'+today()+'.sqlite');for(let i=1;i<=12;i++)files.set('auto-2026-11-'+String(i).padStart(2,'0')+'.sqlite','old');failWrite=true;const n0=files.size;await autoCopy();check('Disk-full daily backup never prunes previous backups',[files.size,deleted],[n0,0]);failWrite=false;
// Restore original raw data and verify application can reopen it without changing ledger balance.
c=new SQL.Database(originalBytes);db.close();db=c;prepareDb();loadFx();check('Backup reopen exact KWD balance and attachment',[getBal(1),rows('attachments')[0].b64],[98.889,'AAECAwQ=']);
// Independent integer-minor-unit ledger oracle, 60 seeded histories, each including two overlapping statements, pending and later entries.
let seed=123456789;const rand=n=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed%n;};
for(let i=0;i<60;i++){
 fresh();const cur=['CAD','JPY','KWD'][i%3],sc={CAD:100,JPY:1,KWD:1000}[cur],cr=i%5===0;acct(1,cur,cr?'credit':'chequing');const start=cr?-50000:50000;anchor(1,(cr?-start:start)/sc);
 const amounts=[-1000-rand(1000),2000+rand(1000),-3000-rand(1000)], ds=['2026-12-01','2026-12-03','2026-12-07'];
 const pend=-700-rand(200),later=500+rand(100),gap=(i%2?-1:1)*(1+rand(100));
 tx(1,pend/sc,'2026-12-08','Pending cheque','p');tx(1,later/sc,'2026-12-15','Subsequent salary');
 const L=amounts.map((v,k)=>({date:ds[k],amount:v/sc,payee:'Bank line '+k,ref:'r'+i+'-'+k}));
 // First comparison has no discrepancy; second has one deliberately unrecorded minor-unit movement.
 const bank1=start+amounts[0]+amounts[1], bank2=bank1+amounts[2]+gap;
 const imp=(ls,b,d)=>{const f={format:'OFX',credit:cr,acctId:'a'+i,currency:cur,txs:ls,balance:b/sc,balDate:d};commitImport(f,1,prepareImport(f,1,{}));};
 imp(L.slice(0,2),bank1,'2026-12-04');imp(L.slice(1),bank2,'2026-12-10');
 const before=rows('transactions').map(x=>x.uid), checks=reconPeriods(q('SELECT * FROM accounts WHERE id=1')[0]);const g=bankGaps([1])[0], pre=getBal(1), preview=g&&bankChoicePreview(g);const originalExpected=start+amounts.reduce((a,b)=>a+b,0)+pend+later;
 let actual=[Math.round(pre*sc),g&&Math.round(g.diff*sc),preview&&Math.round(preview.after*sc),checks.filter(x=>x.compare).map(x=>Math.round(x.gap*sc))];
 let expected=[originalExpected,gap,originalExpected+gap,[0,gap]];
 try{bankApply(g.chk.id,[]);imp(L.slice(1),bank2,'2026-12-10');const uids=new Set(rows('transactions').map(x=>x.uid));actual.push(Math.round(getBal(1)*sc),Math.round(getBal(1,'2026-12-04')*sc),before.every(x=>uids.has(x)),rows('transactions').length,bankApply(g.chk.id,[]));expected.push(originalExpected+gap,bank1,true,6,0);}catch(e){actual.push(String(e));}
 check('Independent reconciliation oracle '+(i+1)+' ('+cur+(cr?', credit card':'')+')',actual,expected);
}
// Legacy bulk comparison and opening balance validation.
fresh();acct(1);anchor(1,1000);tx(1,-100,'2026-12-01','Payment');run("INSERT INTO account_balances(account_id,date,balance,compare) VALUES(1,'2026-12-02',850,1),(1,'2026-12-04',850,1)");let a=q('SELECT * FROM accounts')[0];check('Bulk reconciliation corrects same persistent gap once',[fixPeriods(a),getBal(1),rows('transactions').length],[1,850,2]);
fresh();acct(1);run("INSERT INTO account_balances(account_id,date,balance,compare) VALUES(1,'2026-12-02',850,1)");a=q('SELECT * FROM accounts')[0];let blocked=false;try{fixPeriods(a);}catch(e){blocked=true;}check('Bulk reconciliation refuses missing opening balance without writing',[blocked,rows('transactions').length],[true,0]);
fresh();acct(1,'JPY');tx(1,-100,'2026-12-01','Payment');let plan=openingPlan(1,900,'2026-12-10');openingApply(plan,true);check('Explicit JPY opening balance independent oracle',[plan.stored,getBal(1),!!openingPlan(1,900.5,'2026-12-10').err,!!openingPlan(1,900,'2027-01-01').err],[1000,900,true,true]);
// Remove unsupported currency choices from both loan repayment forms, retaining the accounting guard.
fresh();acct(1,'CAD');acct(2,'USD');acct(3,'CAD','credit');acct(4,'CAD');acct(5,'CAD');run("UPDATE accounts SET status='closed' WHERE id=4");run("UPDATE accounts SET status='hidden' WHERE id=5");anchor(1,1000);anchor(2,1000);
run("INSERT INTO loans(id,person,amount,currency,date,dir) VALUES(1,'Lender',1000,'CAD','2026-01-01','owe'),(2,'Borrower',1000,'CAD','2026-01-01',NULL),(3,'Foreign lender',1000,'JPY','2026-01-01','owe')");
const getLoan=id=>q('SELECT * FROM loans WHERE id=?',[id])[0];
let payHtml='';openSheet=(h,cb)=>{payHtml=h;};
const offered=()=>[...payHtml.match(/<select name="account_id">([\s\S]*?)<\/select>/)[1].matchAll(/<option value="([^" ]*)"/g)].map(x=>x[1]);
loanPayForm(1);check('Borrowed loan form offers only open same-currency accounts and no-account option',offered(),['','1','3']);
loanPayForm(2);check('Lent loan form offers only open same-currency non-credit accounts',offered(),['','1']);
loanPayForm(3);check('Loan without matching account offers only unlinked payment',offered(),['']);
const d={date:'2026-12-01',principal:'100',interest:'0',account_id:'2',note:''};
const beforeLoans=snap();loanPaymentWrite(getLoan(1),{},d);loanPaymentWrite(getLoan(2),{},d);check('Both mismatched direct writes rejected with no database change',snap()===beforeLoans,true);
loanPaymentWrite(getLoan(1),{},{...d,account_id:'1'});check('Same-currency borrowed repayment still reduces bank and debt',[getBal(1),loanStats(getLoan(1)).owed,rows('loan_payments').length],[900,900,1]);
loanPaymentWrite(getLoan(2),{},{...d,account_id:'1'});check('Same-currency lent repayment still increases bank and reduces receivable',[getBal(1),loanStats(getLoan(2)).owed,rows('loan_payments').length],[1000,900,2]);
loanPaymentWrite(getLoan(3),{},{...d,account_id:''});check('Unlinked repayment remains available without creating bank entry',[loanStats(getLoan(3)).owed,rows('transactions').length,rows('loan_payments').length],[900,2,3]);
run("INSERT INTO loan_payments(loan_id,date,principal,interest,account_id) VALUES(1,'2026-12-02',10,0,2)");const legacy=rows('loan_payments').at(-1),beforeLegacy=snap();loanPaymentWrite(getLoan(1),legacy,d);loanPaymentWrite(getLoan(1),legacy,{},true);check('Existing mismatched repayment is preserved and flagged, not silently edited or deleted',[snap()===beforeLegacy,totals().loanFxIssues],[true,1]);
if(failures)throw Error(failures+' financial regression failures');
})()
