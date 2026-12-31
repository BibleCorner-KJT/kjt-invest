// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.32: random histories; balances, net worth and income are worked out a second time from the rows. PORT=<port> node this-file 120
const pw=require('/opt/npm-tools/node_modules/playwright');const PORT=process.env.PORT,N=+(process.argv[2]||40);
(async()=>{const b=await pw.chromium.launch();const p=await(await b.newContext()).newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.route(/^https:\/\//,r=>r.abort());await p.goto(`http://localhost:${PORT}/index.html`);await p.waitForTimeout(1300);
const r=await p.evaluate(async N=>{const bad=[],stat={};const D=k=>dstr(dnum(today())-k);
 // independent balance: straight from the rows
 const mine=id=>{const o=q('SELECT * FROM account_balances WHERE account_id=? AND COALESCE(compare,0)=0 ORDER BY date,created',[id])[0];let c=o?Math.round(o.balance*100):0;for(const t of q('SELECT * FROM transactions WHERE (account_id=? OR to_account_id=?) AND COALESCE(nobal,0)=0',[id,id])){if(t.date>today())continue;if(o&&t.date<=o.date)continue;const v=Math.round(t.amount*100);if(t.kind==='transfer'){if(t.account_id===id)c-=v;if(t.to_account_id===id)c+=v;}else c+=t.kind==='in'?v:-v;}return c/100;};
 for(let seed=1;seed<=N;seed++){let S=seed*7907;const rnd=()=>(S=S*16807%2147483647)/2147483647,pick=a=>a[Math.floor(rnd()*a.length)],m=()=>Math.round((1+rnd()*900)*100)/100;
  db=new SQL.Database();prepareDb();clearCats();loadFx();BALC={};PFROM={};run("DELETE FROM sync_busy");
  for(let i=1;i<=4;i++){run("INSERT INTO accounts(name,type,currency) VALUES(?,?,'CAD')",['A'+i,i===4?'cash':'chequing']);run("INSERT INTO account_balances(account_id,date,balance,note,created) VALUES(?,?,?,'Opening',1)",[i,D(200),m()]);}
  for(const n of ['Food','Fuel','Home'])run("INSERT INTO categories(name,kind) VALUES(?,'out')",['Z'+n]);clearCats();
  const cat=()=>pick(q("SELECT id FROM categories WHERE name LIKE 'Z%'")).id;const A=()=>pick(q('SELECT id FROM accounts WHERE COALESCE(sealed,0)=0')).id;
  const check=op=>{BALC={};PFROM={};for(const a of q('SELECT id FROM accounts')){const x=acctBalance(a.id),y=mine(a.id);if(!x||Math.abs(x.balance-y)>0.004)bad.push(`seed ${seed} after ${op}: account ${a.id} app ${x&&x.balance} rows ${y}`);}
    const nw=totals().total,sum=q('SELECT id FROM accounts').reduce((s,a)=>s+mine(a.id),0);if(nw==null||Math.abs(nw-sum)>0.02)bad.push(`seed ${seed} after ${op}: net worth ${nw} rows ${sum}`);
    const E=moneyEvents(D(199),today()).ev,inn=E.filter(e=>e.cls==='inc').reduce((s,e)=>s+e.v,0)-E.filter(e=>e.cls==='spend').reduce((s,e)=>s+e.v,0),own=q("SELECT kind,amount FROM transactions WHERE kind<>'transfer' AND COALESCE(nobal,0)=0 AND date>=? AND date<=? AND category_id IN (SELECT id FROM categories WHERE name LIKE 'Z%' OR name='Merged')",[D(199),today()]).reduce((s,t)=>s+(t.kind==='in'?t.amount:-t.amount),0);if(Math.abs(inn-own)>0.02)bad.push(`seed ${seed} after ${op}: income less spending ${inn} rows ${own}`);
    try{db.exec('BEGIN');db.exec('ROLLBACK');}catch(e){bad.push(`seed ${seed} after ${op}: left half open`);try{db.exec('ROLLBACK')}catch(x){}}
    const jb=booksCheck();if(jb&&jb.bad&&jb.bad.length)bad.push(`seed ${seed} after ${op}: books ${JSON.stringify(jb.bad).slice(0,200)}`);};
  const ops={add:()=>{const a=A();run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,created) VALUES(?,?,?,?,?,?,?)",[a,D(Math.floor(rnd()*150)),pick(['in','out','out']),m(),pick(['Shop','Gas','Rona']),cat(),Date.now()]);},
   xfer:()=>{const a=A(),c=A();if(a!==c)run("INSERT INTO transactions(account_id,date,kind,amount,to_account_id,created) VALUES(?,?,'transfer',?,?,?)",[a,D(Math.floor(rnd()*150)),m(),c,Date.now()]);},
   edit:()=>{const t=pick(q("SELECT id FROM transactions")||[]);if(t)changeAll(()=>run('UPDATE transactions SET amount=? WHERE id=?',[m(),t.id]));},
   del:()=>{const t=pick(q("SELECT id FROM transactions"));if(t)changeAll(()=>run('DELETE FROM transactions WHERE id=?',[t.id]));},
   rename:()=>changeAll(()=>run("UPDATE transactions SET payee=? WHERE payee=?",[pick(['S1','S2']),pick(['Shop','Gas'])])),
   seal:()=>run('UPDATE accounts SET sealed=? WHERE id=?',[rnd()<.5?1:null,1]),
   bank:()=>{const a=A(),tx=[];for(let i=0;i<5;i++)tx.push({date:D(Math.floor(rnd()*100)),amount:m()*(rnd()<.5?1:-1),payee:'B'+i,ref:seed+'-'+Math.floor(rnd()*1e9)});const f={acctId:'x'+a,format:'OFX',txs:tx};financeAtomic('t1',()=>commitImport(f,a,prepareImport(f,a,{})));for(const t of q('SELECT id FROM transactions WHERE category_id IS NULL AND kind<>\'transfer\''))run('UPDATE transactions SET category_id=? WHERE id=?',[cat(),t.id]);
     const n=q('SELECT COUNT(*) n FROM transactions')[0].n;financeAtomic('t2',()=>commitImport(f,a,prepareImport(f,a,{})));if(q('SELECT COUNT(*) n FROM transactions')[0].n!==n)bad.push(`seed ${seed}: the same file twice added entries`);},
   merge:()=>{const L=q("SELECT id FROM categories WHERE name LIKE 'Z%'");if(L.length>1)mergeCat(L[0].id,L[1].id);},
   reopen:()=>{const x=db.export();db=new SQL.Database(x);prepareDb();clearCats();},
   sync:()=>{const other=new SQL.Database(db.export());other.run("INSERT INTO transactions(account_id,date,kind,amount,payee,category_id,uid,mod,created) VALUES(2,?,'out',12.34,'other',?,?,?,1)",[D(3),cat(),'u'+seed+rnd(),Date.now()+5]);if(q('SELECT sealed FROM accounts WHERE id=2')[0].sealed)return;const n=q('SELECT COUNT(*) n FROM transactions')[0].n;mergeDb(other,false);mergeDb(other,false);const k=q('SELECT COUNT(*) n FROM transactions')[0].n;if(k!==n+1)bad.push(`seed ${seed}: sync twice ${n} → ${k}`);}};
  for(let i=0;i<25;i++){const k=pick(Object.keys(ops));try{ops[k]();stat[k]=(stat[k]||0)+1;}catch(e){if(!/locked entry/.test(e.message))bad.push(`seed ${seed} ${k} threw ${e.message}`);}check(k);if(bad.length>12)return{bad,stat};}
 }return{bad,stat};},N);
console.log((r.bad.length||errs.length?'FAIL ':'PASS ')+N+' random histories, 25 steps each',JSON.stringify(r.stat));r.bad.slice(0,12).forEach(x=>console.log('  ',x));if(errs.length)console.log(errs.slice(0,3));await b.close();})();
