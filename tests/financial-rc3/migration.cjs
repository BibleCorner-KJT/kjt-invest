// Generate a synthetic database using the original 3.25 engine, then test 3.27 against independent ledger arithmetic.
// Usage: node tests/financial-rc3/migration.cjs [original-3.25-app.js]
// Without the optional original source, use the bundled synthetic 3.25 fixture.
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.resolve(__dirname,'../../src/www'),fixture=path.join(__dirname,'fixtures','synthetic-3.25.sqlite');
const el={addEventListener(){},style:{},classList:{add(){},remove(){}},querySelector(){return el},querySelectorAll(){return []}};
function context(SQL,source){const c=vm.createContext({console,window:{addEventListener(){}},document:{addEventListener(){},getElementById(){return el},querySelector(){return el}},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},localStorage:{getItem(){return null}},crypto:require('crypto').webcrypto,TextEncoder,TextDecoder,atob,btoa,performance,SQLtest:SQL});vm.runInContext(source.replace(/\(async function start\(\) \{[\s\S]*?\n\}\)\(\);/,'/* startup disabled */'),c);vm.runInContext("SQL=SQLtest; today=()=> '2026-12-18'; save=()=>{}; toast=()=>{}; render=()=>{};",c);return c;}
(async()=>{
const SQL=await require(path.join(root,'sql-wasm.js'))({wasmBinary:Buffer.from(fs.readFileSync(path.join(root,'sql-wasm-b64.js'),'utf8').match(/"([A-Za-z0-9+/=]+)"/)[1],'base64')});
if(process.argv[2]){const old=context(SQL,fs.readFileSync(process.argv[2],'utf8'));const bytes=vm.runInContext(`db=new SQL.Database();prepareDb();loadFx();clearCats();
run("INSERT INTO accounts(id,name,type,currency) VALUES(1,'CAD current','chequing','CAD'),(2,'CAD savings','savings','CAD'),(3,'Card','credit','CAD'),(4,'USD cash','chequing','USD')");
run("INSERT INTO account_balances(account_id,date,balance,created) VALUES(1,'2026-11-01',1000,1),(2,'2026-11-01',500,1),(3,'2026-11-01',100,1),(4,'2026-11-01',100,1)");
let f={format:'OFX',acctId:'synthetic-CAD',currency:'CAD',txs:[{date:'2026-12-01',amount:200,payee:'Salary',ref:'income-1'},{date:'2026-12-02',amount:-100,payee:'Purchase',ref:'expense-1'}],balance:1100,balDate:'2026-12-03'};commitImport(f,1,prepareImport(f,1,{}));
run("INSERT INTO transactions(account_id,to_account_id,date,to_date,kind,amount,to_amount,created,payee) VALUES(1,2,'2026-12-10','2026-12-20','transfer',250,250,100,'Delayed transfer')");
run("INSERT INTO transactions(account_id,date,kind,amount,clr,created,payee) VALUES(1,'2026-12-12','out',30,'p',101,'Pending cheque'),(3,'2026-12-04','out',30,NULL,102,'Credit purchase'),(4,'2026-12-05','in',25,NULL,103,'USD salary')");
run("INSERT INTO fx(currency,per_eur) VALUES('CAD',1.5),('USD',1)");run("INSERT INTO fx_history(currency,date,per_eur) VALUES('CAD','2026-11-01',1.5),('USD','2026-11-01',1)");
run("INSERT INTO loans(id,person,amount,currency,date,dir) VALUES(1,'Debt',200,'CAD','2026-11-01','owe'),(2,'Loan asset',300,'CAD','2026-11-01',NULL)");
run("INSERT INTO properties(name,currency,purchase_date,purchase_price) VALUES('Synthetic house','CAD','2026-11-01',100000)");
run("INSERT INTO metal_holdings(metal,quantity,weight,unit,purity,cost,currency,purchase_date) VALUES('XAU',1,1,'ozt',1,1500,'CAD','2026-11-01')");run("INSERT INTO prices(symbol,price,currency) VALUES('XAU',2000,'CAD')");
run("INSERT INTO investments(id,name,currency,price,price_date) VALUES(1,'Synthetic stock','CAD',20,'2026-12-01')");run("INSERT INTO inv_trades(inv_id,date,kind,qty,price) VALUES(1,'2026-11-01','buy',5,10)");
run("INSERT INTO other_assets(name,currency,purchase_date,purchase_price) VALUES('Synthetic car','CAD','2026-11-01',500)");
run("INSERT INTO attachments(tx_uid,name,mime,b64,created) VALUES(?,?,?,?,1)",[q('SELECT uid FROM transactions ORDER BY id')[0].uid,'receipt.pdf','application/pdf','AAECAwQ=']);
loadFx();db.export();`,old);fs.writeFileSync(fixture,Buffer.from(bytes));vm.runInContext('db.close()',old);}
const c=context(SQL,fs.readFileSync(path.join(root,'app.js'),'utf8'));c.fixtureBytes=new Uint8Array(fs.readFileSync(fixture));vm.runInContext(`
const snapshot=()=>JSON.stringify(q("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map(r=>[r.name,q('SELECT * FROM "'+r.name+'"').map(x=>JSON.stringify(x)).sort()]));
let fails=0;const check=(name,actual,expected)=>{const pass=JSON.stringify(actual)===JSON.stringify(expected);console.log(JSON.stringify({name,actual,expected,pass}));if(!pass)fails++;};
db=new SQL.Database(fixtureBytes);const original=snapshot();const n0=q('SELECT COUNT(*) n FROM transactions')[0].n;prepareDb();loadFx();clearCats();
check('3.25-generated database: every user table and stored row preserved by prepareDb',snapshot()===original,true);
const bal=(i,d)=>acctBalance(i,d).balance;check('Migrated ledger balances from independent arithmetic',[bal(1),bal(2),bal(3),bal(4)],[820,500,-130,125]);
check('Migrated statement check matches independent 1100 closing balance',reconPeriods(q('SELECT * FROM accounts WHERE id=1')[0]).filter(p=>p.compare).map(p=>[p.bank,p.expected,p.gap]),[[1100,1100,0]]);
check('Historical account balances before delayed transfer',[bal(1,'2026-12-03'),bal(2,'2026-12-03')],[1100,500]);
const t=totals();check('Migrated overview net worth from independent asset and liability calculation',[t.cash,t.transit,t.loans,t.borrowed,t.metals,t.inv,t.re,t.other,t.total],[1377.5,250,300,200,2000,100,100000,500,104327.5]);
const w=worthAt(today());check('Migrated current history and overview both equal independent net worth',[Object.values(w).reduce((a,b)=>a+b,0),w.missing],[104327.5,0]);
let f={format:'OFX',acctId:'synthetic-CAD',currency:'CAD',txs:[{date:'2026-12-01',amount:200,payee:'Salary',ref:'income-1'},{date:'2026-12-02',amount:-100,payee:'Purchase',ref:'expense-1'}],balance:1100,balDate:'2026-12-03'};commitImport(f,1,prepareImport(f,1,{}));check('Previously imported 3.25 statement remains idempotent after upgrade',[q('SELECT COUNT(*) n FROM transactions')[0].n,bal(1),q('SELECT b64 FROM attachments')[0].b64],[n0,820,'AAECAwQ=']);
if(fails)throw Error(fails+' migration checks failed');`,c);
})().catch(e=>{console.error(e);process.exitCode=1;});
