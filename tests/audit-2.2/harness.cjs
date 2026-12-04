const fs=require('fs'),vm=require('vm'),path=require('path');
const root=process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname,'kjt-invest-linux/www');
const src=fs.readFileSync(path.join(root,'app.js'),'utf8').replace(/\(async function start\(\) \{[\s\S]*?\n\}\)\(\);/, '/* startup disabled in isolated tests */');
const node={addEventListener(){},style:{},classList:{add(){},remove(){},toggle(){}},querySelector(){return node},querySelectorAll(){return []}};
const ctx=vm.createContext({console,window:{addEventListener(){}},document:{addEventListener(){},getElementById(){return node},querySelector(){return node}},setTimeout(){},setInterval(){},clearTimeout(){},clearInterval(){},crypto:require('crypto').webcrypto,TextDecoder,TextEncoder,localStorage:{getItem(){return null}},atob,btoa});
(async()=>{ctx.SQLtest=await require(path.join(root,'sql-asm.js'))();vm.runInContext(src,ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'cases.js'),'utf8'),ctx);})().catch(e=>{console.error(e);process.exitCode=1});
