// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
// 3.31 audit. Made-up data only. PORT=<port where src/www is served> node this-file
let pw=require('/opt/npm-tools/node_modules/playwright');const PORT=process.env.PORT;
(async()=>{const b=await pw.chromium.launch();const c=await b.newContext();const p=await c.newPage();await p.route(/^https:\/\//,r=>r.abort());
await p.goto(`http://localhost:${PORT}/index.html`);await p.waitForTimeout(1500);
await p.evaluate(async()=>{run("INSERT INTO accounts(name,type,currency) VALUES('Real','chequing','CAD')");await saveNow();});await p.close();
const p2=await c.newPage();await p2.route(/^https:\/\//,r=>r.abort());p2.on('pageerror',e=>console.log('ERR',e.message));
await p2.addInitScript(()=>{window.LOG=[];window.AndroidNative={call(id,cmd,json){LOG.push(cmd);if(cmd==='loadDb')setTimeout(()=>window.__nativeReply(id,{error:'No space left on device'}),5);else browserNative(id,cmd,JSON.parse(json));}};});
await p2.goto(`http://localhost:${PORT}/index.html`);await p2.waitForTimeout(2500);
const R=JSON.parse(await p2.evaluate(()=>{const d=new SQL.Database(b64ToBytes(localStorage.getItem('it-db')));return JSON.stringify({left:d.exec("SELECT COUNT(*) FROM accounts")[0].values[0][0],LOG,screen:document.getElementById('view').innerText.slice(0,160)})}));console.log((R.left===1&&!R.LOG.includes('saveDb')&&/could not be read/.test(R.screen)?'PASS':'FAIL')+' a data file that cannot be read is never replaced, and you are told',JSON.stringify(R));
await b.close();})()
