const {Arena,Driver,roster}=require('./web/arena.js');
const {localProfile,profile,countStats,sourceOK,publicProfile}=require('./web/forge.js');
const assert=require('node:assert/strict');
const step=(g,m={},n={})=>g.tick([m,n]);
function advance(g,t,m={},n={}){for(let i=0;i<t;i++)step(g,m,n)}
const close=(id=6)=>{let g=new Arena([id,id===7?6:7]);g.p[0].x=640;return g};
for(let id=0;id<8;id++){
 let g=close(id);step(g,{special:true});advance(g,35);
 assert.ok(g.p[0].charge<100);assert.ok(g.p[1].hp<100,'special '+id);
 if(id===6||id===2)assert.equal(g.p[0].face,-1)
}
{
 let g=close();step(g,{punch:true});advance(g,3);assert.equal(g.p[1].hp,94);
 step(g,{kick:true});advance(g,9);assert.ok(g.p[1].hp<94);assert.equal(g.p[0].combo,2);
 step(g,{special:true});advance(g,15);assert.equal(g.p[0].stats.best,3)
}
{
 let g=close();step(g,{punch:true},{guard:true});advance(g,4,{},{guard:true});
 assert.equal(g.p[1].stats.counters,1);assert.equal(g.p[1].hp,100);assert.ok(g.p[0].stun);
 g=close();advance(g,10,{},{guard:true});step(g,{tap:true},{guard:true});advance(g,6,{},{guard:true});assert.ok(g.p[1].hp<100);
 g=close();step(g,{punch:true},{punch:true});advance(g,3);assert.equal(g.events[0].kind,'merge')
}
{
 let g=new Arena();g.p[1].x=995;step(g,{tap:true});advance(g,8);
 assert.equal(g.shots.length,1);step(g,{jump:true},{jump:true});assert.ok(g.p.every(p=>p.y>0));
 advance(g,45);assert.equal(g.p[1].hp,100);
 g=new Arena();step(g,{tap:true});advance(g,16);advance(g,7,{},{guard:true});
 assert.equal(g.shots[0].returns,1);advance(g,23);assert.ok(g.p[0].hp<100);
 g=close();step(g,{jump:true,walk:1});advance(g,25,{walk:1});assert.equal(g.p[0].face,-1)
}
{
 let g=close();g.p[0].shotCd=37;step(g,{tap:true});advance(g,6);
 assert.equal(g.p[1].hp,88);
 g=close();step(g,{punch:true});advance(g,18);step(g,{punch:true});advance(g,3);
 assert.equal(g.p[1].hp,90);assert.equal(g.p[1].stun,6);assert.ok(g.p[0].velocity<0)
}
let seed=165;const random=()=>((seed=seed*16807%2147483647)/2147483647);
let bouts=0,time=0,timeout=0;
for(let i=0;i<8;i++)for(let j=0;j<8;j++)if(i!==j)for(let l=0;l<3;l++){
 let g=new Arena([i,j]),a=new Driver(l,random),b=new Driver(l,random);
 for(let t=0;t<5500&&g.mode!=='done';t++){
  step(g,a.read(g,0),b.read(g,1));time++;
  for(let p of g.p)assert.ok(p.x>=117&&p.x<=1163&&p.y>=0&&p.hp>=0&&p.hp<=100&&p.charge>=0&&p.charge<=100)
 }
 assert.equal(g.mode,'done');bouts++;if(g.loss.startsWith('Time'))timeout++
}
console.log(bouts,'bouts across 56 pairings. Average seconds',time/bouts/60,'timeout',timeout);
const {parseRemote}=require('./web/forge.js');
assert.deepEqual(parseRemote('https://gitlab.com/group/sub/repo.git'),{slug:'group/sub/repo',gitlab:true});
assert.equal(parseRemote('git@github.com:owner/name.git').slug,'owner/name');
for(let url of ['https://user:token@github.com/a/b','https://gitlab.com/a/../b','https://example.com/abc/xyz','https://github.com/abc/xyz?token=a'])assert.throws(()=>parseRemote(url));
assert.equal(countStats([45,17,83,27]).xp,2240);
for(let f of ['.git/config','secrets.py','app/.env','node_modules/a/hello.ts','vendor/themes/style.css'])assert.equal(sourceOK(f),false);
let rows=[{path:'src/physics.js',code:'gamepad canvas sprite',size:250},{path:'src/view.js',code:'canvas',size:360}];
let p=profile(rows,[0,0,0,0]);assert.equal(p.group,0);assert.equal(p.seed,profile(rows.reverse(),[0,0,0,0]).seed);
assert.ok(!JSON.stringify(p).includes('physics.js'));
assert.equal(profile([{path:'src/worker.rs',code:'mutex thread kernel unsafe'}],[]).group,1);
assert.equal(profile([{path:'src/jobs.py',code:'pandas dataframe select'}],[]).group,2);
assert.equal(profile([{path:'docs/README.md',code:'router API'}],[]).main,'Markdown');
(async()=>{
 let files=[{name:'server.go',size:50,slice:()=>({text:async()=>'api server request handler'})}];
 assert.equal((await localProfile(files,[0,0,0,0])).group,4);
 await assert.rejects(publicProfile('https://github.com/../secret',new AbortController().signal));
 await assert.rejects(publicProfile('https://example.org/x/y',new AbortController().signal));
 console.log('Import and privacy assertions passed')
})().catch(e=>{console.error(e);process.exitCode=1})
