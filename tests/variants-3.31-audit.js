// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.31 audit. Made-up data only. PORT=<port where src/www is served> node this-file
let pw; try{pw=require('/opt/npm-tools/node_modules/playwright')}catch(e){pw=require('playwright')}
const PORT=process.env.PORT||8801;
(async()=>{const b=await pw.chromium.launch();
const mk=async(o={})=>{const c=await b.newContext({timezoneId:o.tz||'America/Toronto'});const p=await c.newPage();p.on('pageerror',e=>console.log('PAGEERR',e.message));await p.route(/^https:\/\//,r=>r.abort());if(o.clock)await p.clock.setFixedTime(new Date(o.clock));if(o.init)await p.addInitScript(o.init);await p.goto(`http://localhost:${PORT}/index.html`);await p.waitForTimeout(1500);return p;};
const out=(n,ok,i)=>console.log((ok?'PASS ':'FAIL ')+n+'  '+JSON.stringify(i));
const pinUI=`window.typePin=async(s)=>{for(const d of s){for(let i=0;i<100;i++){const b=document.querySelector('#lock [data-k="'+d+'"]');if(b&&!document.getElementById('lock').hidden){b.click();break;}await new Promise(r=>setTimeout(r,50));}}};window.W=ms=>new Promise(r=>setTimeout(r,ms));`;
// 1 read error at start
{const p=await mk();await p.evaluate(async()=>{run("INSERT INTO accounts(name,type,currency) VALUES('Real','chequing','CAD')");await saveNow();});
 const before=await p.evaluate(()=>localStorage.getItem('it-db').length);
 const p2=await p.context().newPage();await p2.route(/^https:\/\//,r=>r.abort());
 await p2.addInitScript(()=>{window.webkit={messageHandlers:{native:{postMessage(m){m=JSON.parse(m);if(m.cmd==='loadDb')setTimeout(()=>window.__nativeReply(m.id,{error:'No space left on device'}),5);else browserNative(m.id,m.cmd,m.args);}}}};});
 await p2.goto(`http://localhost:${PORT}/index.html`);await p2.waitForTimeout(1500);
 const n=await p2.evaluate(()=>{const d=new SQL.Database(b64ToBytes(localStorage.getItem('it-db')));return d.exec("SELECT COUNT(*) FROM accounts")[0].values[0][0]});
 out('1 a failed read at start never overwrites the data',n===1,{accountsLeft:n});}
// 1b read error when switching back to main
{const p=await mk();const n=await p.evaluate(async()=>{const W=ms=>new Promise(r=>setTimeout(r,ms));run("INSERT INTO accounts(name,type,currency) VALUES('Real','chequing','CAD')");await saveNow();
 const w=await native('fileWrite',{name:'db-x1.kjtdb',b64:bytesToB64(await fileBytes())});PREFS.dbs=[{id:'x1',name:'Biz'}];await switchDb('x1');
 const o=browserNative;const real=window.__nativeReply;browserNative=async(id,cmd,a)=>cmd==='loadDb'?window.__nativeReply(id,{error:'read failed'}):o(id,cmd,a);await switchDb(null);await W(300);browserNative=o;
 const d=new SQL.Database(b64ToBytes(localStorage.getItem('it-db')));return d.exec("SELECT COUNT(*) FROM accounts")[0].values[0][0];});out('1b a failed read when going back to the main database never overwrites it',n===1,n);}
// 1c switching with a failing save
{const p=await mk();const r=await p.evaluate(async()=>{const o=browserNative;await native('fileWrite',{name:'db-x1.kjtdb',b64:bytesToB64(await fileBytes())});PREFS.dbs=[{id:'x1',name:'Biz'}];
 run("INSERT INTO accounts(name,type,currency) VALUES('New','chequing','CAD')");save();browserNative=async(id,cmd,a)=>cmd==='saveDb'?window.__nativeReply(id,{error:'disk full'}):o(id,cmd,a);await switchDb('x1');browserNative=o;return {cur:DBCUR,n:q("SELECT COUNT(*) n FROM accounts WHERE name='New'")[0].n};});out('1c switching database is refused while the last change is unsaved',r.cur===null&&r.n===1,r);}
// 2 passcode off / on with a second database
{const p=await mk({init:pinUI});const r=await p.evaluate(async()=>{const R={};await native('fileWrite',{name:'db-x1.kjtdb',b64:bytesToB64(await fileBytes())});await native('fileWrite',{name:'auto-2026-12-01.sqlite',b64:bytesToB64(await fileBytes())});PREFS.dbs=[{id:'x1',name:'Biz'}];
 localStorage.setItem('fs-on','1');SYNC.on=true;await syncNow(true);
 let a=securityAction('pin-on');await W(200);await typePin('739184');document.querySelector('#lock [data-k=ok]').click();await W(200);await typePin('739184');await a;await W(6000);
 const enc=async n=>isEncrypted(b64ToBytes((await native('fileRead',{name:n})).b64));R.dbEnc=await enc('db-x1.kjtdb');R.copyEnc=await enc('auto-2026-12-01.sqlite');R.syncEnc=isEncrypted(b64ToBytes((await native('syncRead',{name:SYNC_FILE})).b64));
 SYNC.on=false;await switchDb('x1');await switchDb(null);R.mid=DBCUR;
 a=securityAction('pin-off');await W(300);await typePin('739184');await W(1500);const y=document.querySelector('#dlg [data-y]');y.click();await a;await W(500);
 await switchDb('x1');R.afterOff=DBCUR;return R;});
 out('2a passcode on: other databases encrypted',r.dbEnc,r.dbEnc);out('2b passcode on: safety copies encrypted',r.copyEnc,r.copyEnc);out('2c passcode on: file in the sync folder encrypted',r.syncEnc,r.syncEnc);out('2d passcode off: the other database still opens',r.afterOff==='x1',r.afterOff);}
// 3 merging a file changes passcode
{const p=await mk({init:pinUI});const r=await p.evaluate(async()=>{await setPasscode('9999');const f=await fileBytes();CRYPT=null;PREFS.pinLength=null;await setPasscode('1234');const k=bytesToB64(CRYPT.raw);
 const o=browserNative;browserNative=async(id,cmd,a)=>cmd==='importDb'?window.__nativeReply(id,{b64:bytesToB64(f)}):o(id,cmd,a);const m=mergeFile();await W(200);await typePin('9999');const ok=document.querySelector('#lock [data-k=ok]');if(ok)ok.click();await W(1500);const y=document.querySelector('#dlg:not([hidden]) [data-y]');if(y)y.click();await m;return bytesToB64(CRYPT.raw)===k;});out('3 combining with a file keeps this device\'s own passcode',r,r);}
// 4 evening prices
for(const [nm,clock] of [['afternoon','2026-12-15T19:00:00Z'],['evening 9 pm','2026-12-16T02:00:00Z']]){const p=await mk({clock});const r=await p.evaluate(()=>{const now=new Date().toISOString();run("INSERT INTO investments(name,kind,symbol,currency,account) VALUES('Fund','stock','XEQT.TO','CAD','tfsa')");const i=q('SELECT MAX(id) id FROM investments')[0].id;run("INSERT INTO inv_trades(inv_id,date,kind,qty,price,fees) VALUES(?,?,'buy',10,30,0)",[i,'2026-12-01']);run("INSERT INTO prices(symbol,price,currency,updated,source) VALUES('S:XEQT.TO',40,'CAD',?,'Yahoo Finance')",[now]);BALC={};return {today:today(),value:invTotals().value,total:totals().total};});out('4 investments keep their value, '+nm,r.value===400&&r.total===400,r);}
// 5 sealed account blocks recurring
{const p=await mk();const r=await p.evaluate(()=>{const D=k=>dstr(dnum(today())-k);run("INSERT INTO accounts(name,type,currency) VALUES('Old','chequing','CAD')");run("INSERT INTO accounts(name,type,currency) VALUES('Main','chequing','CAD')");const [a,b]=q('SELECT id FROM accounts ORDER BY id').map(x=>x.id);run("INSERT INTO recurring(account_id,kind,amount,payee,freq,next_date,auto,active) VALUES(?,'out',5,'x','monthly',?,1,1)",[a,D(3)]);run("INSERT INTO recurring(account_id,kind,amount,payee,freq,next_date,auto,active) VALUES(?,'out',7,'y','monthly',?,1,1)",[b,D(1)]);run('UPDATE accounts SET sealed=1 WHERE id=?',[a]);processRecurring();return q("SELECT payee FROM transactions").map(x=>x.payee);});out('5 a sealed account does not stop other repeating payments',r.includes('y')&&!r.includes('x'),r);}
// 6 unknown property return
{const p=await mk();const r=await p.evaluate(()=>{const D=k=>dstr(dnum(today())-k);run("DELETE FROM fx");run("DELETE FROM fx_history");loadFx();run("INSERT INTO accounts(name,type,currency) VALUES('EU','chequing','EUR')");const a=q('SELECT id FROM accounts')[0].id;run("INSERT INTO properties(name,currency,purchase_date,purchase_price,share_pct,type,owners) VALUES('Flat','CAD',?,100000,100,'house',1)",[D(1000)]);const id=q('SELECT id FROM properties')[0].id;run("INSERT INTO transactions(account_id,date,kind,amount,link) VALUES(?,?,'in',500,?)",[a,D(300),'property:'+id+':rent']);BALC={};const s=propertyStats(q('SELECT * FROM properties')[0]);return{overall:s.overall,annual:s.annual};});out('6 a property return that cannot be known is not shown as 0%',r.annual===null,r);}
// 7 editing a cashed GIC
{const p=await mk();const r=await p.evaluate(async()=>{const D=k=>dstr(dnum(today())-k);run("INSERT INTO investments(name,kind,principal,rate,start_date,comp,currency,account,closed,price_date) VALUES('G','gic',1000,0,?,'simple','CAD','tfsa',1,?)",[D(400),D(100)]);const id=q('SELECT id FROM investments')[0].id;fixedForm('gic',id);await new Promise(r=>setTimeout(r,100));document.querySelector('#sheet [data-f=save]').click();const i=q('SELECT * FROM investments')[0];BALC={};return{pd:i.price_date,worth30:fixedValue(i,D(30))};});out('7 editing a cashed GIC keeps the day it was cashed',r.worth30===0,r);}
// 8 OFX comma
{const p=await mk();const r=await p.evaluate(()=>{const x=parseOfx('<OFX><STMTRS><CURDEF>CAD<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261201<TRNAMT>-12,50<FITID>1<NAME>L&apos;Oiseau</STMTTRN></BANKTRANLIST></STMTRS></OFX>');return{t:x.txs.map(t=>[t.amount,t.payee]),rej:x.rejected.length};});out('8 OFX amounts with a decimal comma, and names with an apostrophe',r.t.length===1&&r.t[0][0]===-12.5&&r.t[0][1]==="L'Oiseau",r);}
// 9 QIF ambiguous
{const p=await mk();const r=await p.evaluate(()=>{const x=parseQif('!Type:Bank\nD03/04/2026\nT-10.00\nPA\n^\n','CAD');return{d:x.txs[0].date,flag:!!x.dateAmbiguous};});out('9 a QIF file whose dates have two meanings is flagged',r.flag,r);}
// 10 bond paid
{const p=await mk();const r=await p.evaluate(()=>{const D=k=>dstr(dnum(today())-k);run("INSERT INTO investments(name,kind,principal,rate,start_date,maturity,currency,account) VALUES('B','bond',1000,3,?,?,'CAD','tfsa')",[D(100),D(-1000)]);const id=q('SELECT id FROM investments')[0].id;run("INSERT INTO inv_trades(inv_id,date,kind,qty,price,fees) VALUES(?,?,'buy',1,900,0)",[id,D(100)]);BALC={};return worthModel().find(i=>i.kind==='i').paid(today());});out('10 chart: what you paid for a bond is the price paid, not the face value',r===900,r);}
// 11 lock while a file window is open
{const p=await mk();const r=await p.evaluate(async()=>{await setPasscode('1234');PREFS.lockAfter=1;nativeBusy=1;const set=h=>{Object.defineProperty(document,'hidden',{value:h,configurable:true});document.dispatchEvent(new Event('visibilitychange'));};const n0=Date.now;set(true);Date.now=()=>n0()+3600e3;set(false);await new Promise(r=>setTimeout(r,300));return !document.getElementById('lock').hidden;});out('11 locks after an hour away even if a file window was open',r,r);}
await b.close();})().catch(e=>{console.error(e);process.exit(1)});
