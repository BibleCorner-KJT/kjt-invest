const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const src = fs.readFileSync('src/www/app.js','utf8');
const fn = src.slice(src.indexOf('async function pickAttachment('), src.indexOf('function attachView('));
let reply, calls=[], errors=[];
const ctx = vm.createContext({native:async(cmd,args)=>{calls.push(cmd);return reply},toast:x=>errors.push(x),bad:x=>errors.push(x),Image:class{constructor(){this.width=3200;this.height=2400}async decode(){if(reply.bad)throw Error('bad image')}},document:{createElement:()=>({getContext:()=>({drawImage(){}}),toDataURL:()=> 'data:image/jpeg;base64,COMPRESSED'})}});
vm.runInContext(fn,ctx);
(async()=>{
reply={name:'receipt.jpg',b64:'PHOTO'}; let r=await ctx.pickAttachment(true);assert.equal(calls.pop(),'captureReceipt');assert.equal(r.b64,'COMPRESSED');assert.equal(r.mime,'image/jpeg');
reply={name:'saved.pdf',b64:'JVBER'};r=await ctx.pickAttachment();assert.equal(calls.pop(),'importDb');assert.equal(r.mime,'application/pdf');assert.equal(r.b64,'JVBER');
reply={};assert.equal(await ctx.pickAttachment(true),null);assert.equal(errors.length,0);
reply={error:'Camera unavailable'};assert.equal(await ctx.pickAttachment(true),null);assert.equal(errors.pop(),'Camera unavailable');
reply={name:'bad.jpg',b64:'INVALID',bad:true};assert.equal(await ctx.pickAttachment(true),null);assert.match(errors.pop(),/not a photo/);
assert.match(src,/LEAVES_APP = .*'captureReceipt'/);assert.match(src,/box\.isConnected && box\.querySelector\('\.attlist'\)/);
console.log('PASS: camera routing, image processing, PDF routing, cancellation, native error, invalid photo, lifecycle guard. Mock bridge only.');
})().catch(e=>{console.error(e);process.exit(1)});
