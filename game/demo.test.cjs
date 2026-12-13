const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||'out/GitFighter.html','utf8');
const ctx=new Proxy({},{get:(o,k)=>o[k]??(()=>ctx)});
const element=()=>({getContext:()=>ctx,append(){},focus(){},close(){},select(){},querySelectorAll(){return []}});
let doc={};
const environment=vm.createContext({console,assert,window:{},Path2D:function(){},onkeydown:null,onkeyup:null,onblur:null,requestAnimationFrame(){},
 localStorage:{getItem(){return null},setItem(){}},document:{createElement:element,querySelector:element,getElementById:id=>doc[id]??=element()}});
for(let match of html.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(match[1],environment);
vm.runInContext(`
for(let trial=1;trial<30;trial++){
 let seed=trial*79;
 let cmd=new Driver(1,()=>((seed=seed*16807%2147483647)/2147483647));
 launchCode("GF6-581L-0");render();
 for(let t=0;t<18000&&!series.includes(2);t++){
  if(screenName==='result'){render();nav("Enter");continue}
  let m=cmd.read(g,0);
  held.clear();
  if(m.walk)held.add(m.walk===1?'KeyD':'KeyA');
  if(m.guard)held.add('KeyS');
  for(let [k,n] of Object.entries({jump:'KeyW',kick:'KeyK',punch:'KeyJ',tap:'Space',dash:'ShiftLeft',special:'KeyE'}))if(m[k])press.add(n);
  update()
 }
 if(resultCode){
  console.log('seed',trial,'score',resultCode,series,rounds.map(r=>[r.winner,r.hp,r.clock]));render();break
 }
}
assert.ok(resultCode);
`,environment)
