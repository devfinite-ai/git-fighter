'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {Arena,Driver,roster}=require('./web/arena.js'),{forge,signatures}=require('./web/forge.js');
const featured=vm.runInNewContext(fs.readFileSync(require('path').join(__dirname,'web/snapshots.js'),'utf8')+'\nfeatured');
const bases=[...roster.map((p,id)=>({...p,id})),...featured.map(p=>forge(p))];
const names=bases.slice(0,8).map(p=>p.super).concat(signatures.map(s=>s[0]));
const stats=names.map(()=>[0,0]);
function simulate(i,j,x,y,seed,level,cosmetic=false){
 const ids=[i,j];
 [x,y].forEach((base,k)=>roster[16+k]={...bases[base],skill:ids[k],super:names[ids[k]],...(cosmetic?{name:'Test',rank:8,rig:{body:'pilot',head:'duo'}}:{})});
 const g=new Arena([16,17]),bots=ids.map(n=>{
  let state=seed+19*n;return new Driver(level,()=>((state=state*16807%2147483647)/2147483647))
 });
 for(let t=0;t<5500&&g.mode!=='done';t++)g.tick(bots.map((bot,k)=>bot.read(g,k)));
 assert.equal(g.mode,'done');return [ids[g.winner],g.age,...g.p.map(p=>p.hp)]
}
for(let i=0;i<16;i++)for(let j=i+1;j<16;j++)for(let k=0;k<16;k++){
 const b=(k+7)%16,seed=1009+k*113+i*379+j*17,level=(i+j+k)%3;
 const result=simulate(i,j,k,b,seed,level);
 if(!k)assert.deepEqual(result,simulate(i,j,k,b,seed,level,true));
 for(const [w] of [result,simulate(j,i,b,k,seed,level)]){
  stats[i][1]++;stats[j][1]++;stats[w][0]++
 }
}
const rates=stats.map(([w,n],i)=>{console.log(names[i],w,n,(w/n*100).toFixed(2)+'%');return w/n});
assert.ok(rates.every(r=>r>=.45&&r<=.55),'Special outside 45–55%');
