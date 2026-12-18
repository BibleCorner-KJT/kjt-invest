const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.resolve(process.argv[2]||path.join(__dirname,'../../src/www'));
const src=fs.readFileSync(path.join(root,'app.js'),'utf8').replace(/\(async function start\(\) \{[\s\S]*?\n\}\)\(\);/,'/* isolated tests */');
const el={addEventListener(){},style:{},classList:{add(){},remove(){}},querySelector(){return el},querySelectorAll(){return []}};
const ctx=vm.createContext({console,window:{addEventListener(){}},document:{addEventListener(){},getElementById(){return el},querySelector(){return el}},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},localStorage:{getItem(){return null}},crypto:require('crypto').webcrypto,TextEncoder,TextDecoder,atob,btoa,performance});
(async()=>{ctx.SQLtest=await require(path.join(root,'sql-wasm.js'))({wasmBinary:Buffer.from(fs.readFileSync(path.join(root,'sql-wasm-b64.js'),'utf8').match(/"([A-Za-z0-9+/=]+)"/)[1],'base64')});vm.runInContext(src,ctx);await vm.runInContext(fs.readFileSync(path.join(__dirname,'stage2-cases.js'),'utf8'),ctx);})().catch(e=>{console.error(e);process.exitCode=1});
