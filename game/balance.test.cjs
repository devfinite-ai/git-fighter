const fs=require("fs"),vm=require("vm"),assert=require("node:assert/strict");
const {forge}=require("./web/forge.js"),{Arena,Driver,roster}=require("./web/arena.js");
const samples=vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'web/snapshots.js'),'utf8')+'\nfeatured');
assert.equal(new Set(samples.map(p=>forge(p).super)).size,8);
let n=0;
for(const boost of [false,true]){
 samples.forEach((s,i)=>roster[i+8]=forge(s,boost));
 let results=samples.map((s,i)=>[s.slug,roster[i+8].super,0,0]);
 for(let i=0;i<8;i++)for(let j=0;j<8;j++)if(i!==j)for(let lv=0;lv<3;lv++)for(let trial=0;trial<6;trial++){
 const ids=[8+i,8+j],g=new Arena(ids);
 const bots=ids.map(id=>{let seed=239*id+17*trial+177*lv;return new Driver(lv,()=>((seed=seed*16807%2147483647)/2147483647))});
 for(let t=0;t<5500&&g.mode!=='done';t++)g.tick(bots.map((bot,i)=>bot.read(g,i)));
 assert.equal(g.mode,'done');n++;results[ids[g.winner]-8][2]++;results[ids[1-g.winner]-8][3]++
 }
 if(!boost)assert.ok(results.every(r=>r[2]>=105&&r[2]<=147));
 console.table(results);console.log(n,'matches')
}
