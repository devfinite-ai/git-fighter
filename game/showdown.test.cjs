'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'web',file),'utf8');
const {Arena,Driver,roster}=require('./web/arena.js');
const {forge}=require('./web/forge.js');
const samples=vm.runInNewContext(read('snapshots.js')+'\nexamples');
samples.forEach((sample,i)=>{
 const p=roster[8+i]=forge(sample);
 assert.equal(p.dna.move,6+i);
 assert.ok(p.dna.bonus.every(x=>x===0));
 assert.ok(forge(sample,true).dna.bonus.every(x=>x>=0&&x<=4));
});
for(const ids of [[8,9],[9,8]]){
 const fight=new Arena(ids);
 fight.tick([{special:true},{special:true}]);
 for(let i=0;i<25;i++)fight.tick([{},{}]);
 assert.ok(fight.p[ids.indexOf(8)].x>fight.p[ids.indexOf(9)].x === (ids[0]===8));
 assert.deepEqual(fight.p.map(p=>p.hp),[100,100]);
 assert.equal(fight.p[ids.indexOf(9)].shield,0);
}
for(const langs of [1,2,3]){
 roster[10]=forge({...samples[0],langs,second:langs>1?'Rust':''});
 const g=new Arena([10,9]);
 g.tick([{walk:-1,tap:true},{}]);
 for(let i=0;i<5;i++)g.tick([{},{}]);
 assert.deepEqual(g.shots.map(s=>s.y),[[113],[60],[54,183]][langs-1]);
}
roster.length=10;
let wins=[0,0];
for(let level=0;level<3;level++){
 let count=[0,0];
 for(let n=0;n<200;n++){
  let seed=1+171*n;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  const ids=[8+n%2,9-n%2],g=new Arena(ids),bots=ids.map(()=>new Driver(level,random));
  for(let t=0;t<5500&&g.mode!=='done';t++){
   const right=bots[1].read(g,1);
   g.tick([bots[0].read(g,0),right]);
  }
  assert.equal(g.mode,'done');
  const i=ids[g.winner]-8;
  wins[i]++;count[i]++;
 }
 console.log('Level',level,'React / Vue',count);
 assert.ok(count.every(n=>n>=70),'Large per-level imbalance');
}
console.log('Balanced CPU wins',wins);
assert.ok(wins.every(n=>n>=270));

// Exercise menu navigation, automatic sets and controls with a no-op drawing surface.
const ctx=new Proxy({},{get:(o,k)=>o[k]??(()=>ctx)});
const element=()=>({getContext:()=>ctx,append(){},close(){this.open=false},focus(){},select(){},querySelectorAll(){return []}});
const html=process.argv[2]?fs.readFileSync(process.argv[2],'utf8'):read('index.html').replace(/<script src="([^"]+)"><\/script>/g,(_,name)=>'<script>'+read(name)+'</script>');
assert.ok(!html.includes('<script src='));
const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
assert.equal(scripts.length,12);
const doc={},environment=vm.createContext({console,assert,window:{},Path2D:function(){},onkeydown:null,onkeyup:null,onblur:null,requestAnimationFrame(){},
 localStorage:{getItem(){return null},setItem(){}},document:{createElement:element,querySelector:element,getElementById:id=>doc[id]??=element()}});
vm.runInContext('{let seed=5;Math.random=()=>((seed=seed*16807%2147483647)/2147483647)}',environment);
for(let script of scripts)vm.runInContext(script,environment);
vm.runInContext(`
 render();assert.equal(screenName,'opening');unlock();render();nav('ArrowDown');nav('ArrowDown');nav('Enter');render();assert.equal(screenName,'showdown');
 nav('ArrowRight');nav('ArrowRight');nav('Enter');assert.equal(mode,'watch');
 for(let i=0;i<18000&&!series.includes(2);i++)update();
 assert.ok(series.includes(2));assert.equal(rounds.length,series[0]+series[1]);
 for(let i=0;i<2;i++){
  const stats=setStats(i);
  assert.equal(stats.best,Math.max(...rounds.map(r=>r.stats[i].best)));
  for(let k of ['hits','counters'])assert.equal(stats[k],rounds.reduce((n,r)=>n+r.stats[i][k],0))
 }
 for(let t=0;t<140;t++)update();
 assert.equal(screenName,'result');render();
 nav('ArrowDown');nav('ArrowDown');nav('Enter');render();
 assert.equal(mode,'right');assert.equal(rounds.length,0);assert.equal(series.join(','),'0,0');
 assert.equal(g.p[1].repo.slug,'vuejs/core');
 press.add('KeyE');update();assert.equal(g.p[1].charge,0);assert.equal(g.p[0].charge,100);
 const before=opt.wins;
 g.end(1,'test');for(let i=0;i<76;i++)update();render();
 assert.equal(opt.wins,before+1);nav('Enter');assert.equal(mode,'right');assert.equal(series.join(','),'0,1');
 pause();render();nav('Escape');assert.equal(screenName,'fight');
 duel('watch');pause();render();buttons.find(b=>b.x<640&&b.y>600).fn();assert.equal(mode,'solo');
 press.add('KeyE');update();assert.equal(g.p[0].charge,0);
 duel('local');press.add('ShiftRight');update();assert.equal(g.p[1].charge,0);
 menu();play('practice');assert.ok(g.practice);assert.equal(g.p[0].name,'Ashley');
 console.log('Set scoring, side selection, restart, local and practice passed');
`,environment);

// Use the actual pointer and keyboard handlers with a controllable Web Audio clock.
vm.runInContext(`
 menu();render();
 let contexts=0,starts=0,stops=0,timers=new Set();
 const param=()=>({value:0,setValueAtTime(){},cancelScheduledValues(){},linearRampToValueAtTime(n){this.value=n},exponentialRampToValueAtTime(){}});
 const node=()=>({connect(){},start(){starts++},stop(){stops++},gain:param(),frequency:param(),Q:param(),threshold:param(),ratio:param()});
 window.AudioContext=class{
  constructor(){contexts++;this.state='running';this.currentTime=0;this.sampleRate=8000}
  createDynamicsCompressor(){return node()}createGain(){return node()}
  createBuffer(){return {getChannelData:()=>new Float32Array(8000)}}
  createOscillator(){return node()}createBufferSource(){return node()}createBiquadFilter(){return node()}
 };
 const setInterval=f=>{assert.ok(!timers.size);timers.add(f);return f},clearInterval=f=>timers.delete(f);
 canvas.setPointerCapture=()=>{};canvas.getBoundingClientRect=()=>({x:0,y:0,width:1280,height:720});
 const clickAt=(x,y)=>{render();canvas.onpointerdown({pointerId:1,clientX:x,clientY:y})};
 const tapKey=code=>onkeydown({code,preventDefault(){}});
 unlocked=false;go('opening');render();assert.equal(contexts,0);
 tapKey('KeyM');assert.ok(opt.muted);assert.equal(contexts,0);
 tapKey('KeyM');assert.equal(screenName,'title');assert.equal(contexts,1);assert.equal(timers.size,1);
 assert.ok(starts>0);assert.equal(arrangement,'title');assert.ok(musicBus.gain.value<.25);
 const position=beat;clickAt(640,442);assert.equal(screenName,'showdown');
 assert.equal(beat,position);assert.equal(timers.size,1);
 for(let j=0;j<48;j++){ac.currentTime+=.12;score()}
 assert.equal(arrangement,'menu');clickAt(640,342);assert.equal(mode,'watch');
 series=[1,1];ac.currentTime+=.55;beat+=4-beat%4;score();assert.equal(arrangement,'final');
 const beforeMute=starts,queued=sources.size,stopped=stops;
 tapKey('KeyM');assert.equal(stops-stopped,queued);assert.equal(sources.size,0);
 assert.equal(musicBus.gain.value,0);assert.equal(fxBus.gain.value,0);
 score();audioCue('ko',0);assert.equal(starts,beforeMute);assert.equal(timers.size,0);
 tapKey('KeyM');ac.currentTime=900;score();assert.ok(starts-beforeMute<36);
 for(let i=0;i<5;i++){
  pause();assert.equal(timers.size,1);
  pause();assert.equal(timers.size,1);score()
 }
 document.hidden=true;document.onvisibilitychange();assert.equal(screenName,'pause');assert.equal(timers.size,0);
 document.hidden=false;document.onvisibilitychange();lobby();
 const count=starts;nav('ArrowDown');ac.currentTime+=.5;score();assert.ok(starts>count);assert.equal(contexts,1);
 assert.equal(timers.size,1);assert.ok(sources.size);
 console.log('Music from first input, continuity, mute, final round, pause and visibility passed');
`,environment);

// Test the shipped UI code with fresh progress and simulated results.
vm.runInContext(`
 opt.muted=true;opt.careers={};opt.records={};opt.boost=false;
 for(const p of featured)syncProfile(p);
 assert.equal(featured.length,8);
 assert.equal(new Set(featured.map(x=>projectRig(x).head)).size,8);
 assert.equal(new Set(featured.map(x=>projectRig(x).body)).size,8);
 assert.equal(projectRig(featured[3]).armour,'bare');
 assert.equal(projectRig(featured[4]).armour,'bracers');
 assert.equal(healthTint('#010305',0),'#ffcc55');
 assert.equal(healthTint('#010305',1),mint);
 assert.equal(healthTint('#FF508A',0),'#FF508A');
 const pinned=['database','physics',''].map(x=>buildFighter(identify(profile([{path:'hello.js',code:x}],[],x),'github:someone/code','someone/code')));
 assert.equal(new Set(pinned.map(p=>p.c+p.super+p.dna.style)).size,1);
 const files=[{path:'lib/test/a.py',size:45},{path:'src/a.js',size:20}];
 assert.deepEqual(projectRig(profile(files,[])),projectRig(profile(files.reverse(),[9,0,0,0])));
 console.log('Deterministic project rigs and eight unique silhouettes');
 assert.equal(new Set(featured.map(p=>forge(p).super)).size,8);
 for(let i=0;i<8;i++){
  openRoster(0);focusIndex=i;render();assert.equal(spot,i);
  nav('Enter');render();assert.equal(roster[8].repo.identity,featured[i].identity);
  assert.equal(roster[8].rank,1)
 }
 menu();
 for(let i=0;i<8;i++){
  opt.pick=i;play();g.end(0,'win');for(let f=0;f<76;f++)update();
  assert.equal(opt.careers['arcade-'+i].xp,30);
  awardRound();assert.equal(opt.careers['arcade-'+i].xp,30)
 }
 opt.pick=6;
 for(let sample of featured){
  const keep=opt.pair;opt.pair=[sample,featured[1]];duel('solo');g.end(0,'win');
  for(let f=0;f<76;f++)update();assert.equal(career(sample).xp,30);
  career(sample).xp=0;opt.pair=keep
 }
 console.log('All 16 careers earn cosmetic XP');
 const original=JSON.stringify(opt.pair);
 assert.equal(parseTicket('GF6-110L-0'),null);
 assert.equal(parseTicket('GF6-129R-0'),null);
 assert.equal(parseTicket('GF6-120L-99999'),null);
 assert.ok(launchCode('gf6-581l-1000'));
 assert.equal(g.p[0].repo.slug,'duckdb/duckdb');assert.equal(difficulty(),1);
 const finish=i=>{g.end(i,'fixture');for(let f=0;f<76;f++)update();render()};
 const seq=()=>{const rng=seededCPU(1);return [rng(),rng(),rng()].join(',')};
 const firstSeed=seq();
 finish(0);assert.equal(career(featured[4]).xp,30);
 nav('Enter');finish(0);
 assert.equal(career(featured[4]).xp,100);
 assert.equal(career(featured[4]).sets,1);assert.ok(reward.up);
 assert.equal(resultCode.points,2380);
 assert.ok(launchCode(resultCode.code));assert.equal(seq(),firstSeed);
 assert.equal(g.p[0].rank,2);
 assert.equal(g.p[0].power,forge(featured[4]).power);
 finish(1);nav('Enter');finish(1);assert.equal(career(featured[4]).streak,0);
 assert.equal(career(featured[7]).xp,0);
 lobby();assert.equal(JSON.stringify(opt.pair),original);
 duel('watch');finish(0);nav('Enter');finish(0);assert.equal(reward,null);
 assert.equal(career(opt.pair[0]).xp,0);
 const source=opt.pair[0];source.revision='fixed';source.partial=false;
 assert.equal(preferComplete({...source,partial:true,tests:0}).tests,source.tests);
 delete source.revision;
 const fresh=identify(profile([{path:'test.py',code:'numpy',size:10}],[0,0,10,0]),'folder:test');
 assert.equal(syncProfile(fresh),0);
 const refresh=n=>({...fresh,stats:[0,0,n,0]});
 assert.equal(syncProfile(refresh(15)),60);
 assert.equal(syncProfile(refresh(15)),0);assert.equal(syncProfile(refresh(null)),0);
 assert.equal(syncProfile(refresh(7)),0);assert.equal(syncProfile(refresh(16)),0);
 ledgerFor(fresh).day--;assert.equal(syncProfile(refresh(19)),60);
 assert.equal(career(fresh).xp,120);assert.equal(buildFighter(fresh).rank,2);
 const custom=codeFor([fresh,featured[0]],0,0);
 assert.ok(custom&&!custom.includes('test'));assert.equal(parseTicket(custom).pair[0].main,'Python');
 for(let p of [...featured,fresh]){
  const guest={...p,seed:p.seed+1};
  const match=codeFor([guest,featured[0]],1,1,1880);
  const decoded=parseTicket(match);
  const remote=decoded.pair[0];
  assert.equal(codeFor(decoded.pair,1,1,1880),match);assert.ok(!remote.slug);
  assert.equal(remote.xp,0);
  const a=buildFighter(guest),b=buildFighter(remote);
  for(let k of ['id','name','speed','reach','power','super','c'])assert.equal(a[k],b[k],k);
  assert.equal(a.dna.aspect,b.dna.aspect)
 }
 assert.ok(!parseTicket('GF6-ZZZZZZZ.122L-0'));
 assert.ok(parseTicket(dailyCode()));assert.ok(dailyCode().startsWith('GF7-'));
 assert.equal(parseTicket('GF6-581L-1764').classic,true);
 challenge=null;
 opt.outfits[featured[0].identity]=baseSuit(arcadeBase[6]);
 const newCode=codeFor(featured.slice(0,2),1,0);
 assert.equal(parseTicket(newCode).pair[0].ticketSkill,6);
 assert.ok(launchCode(newCode));assert.equal(g.p[0].super,'Cherry Pick');
 assert.equal(codeFor(activePair(),1,0),newCode);
 lobby();assert.equal(parseTicket(dailyCode()).pair[0].ticketSkill,undefined);
 challenge={boss:'Dusk'};series=[2,0];mode='solo';g.winner=0;clubResult();clubResult();
 assert.equal(opt.parts.filter(v=>v==='Dusk').length,1);challenge=null;
 const ghost=ghostCode(baseSuit(arcadeBase[6]),[8,1,2,3,4]);assert.ok(readGhost(ghost));
 assert.equal(readGhost(ghost+'0'),null);
 assert.ok(!ghost.includes('Ashley'));
 opt.daily=null;challenge={daily:true};rounds=[{played:false},{played:false}];clubResult();assert.equal(opt.daily,null);
 rounds[0].played=true;clubResult();assert.equal(opt.daily.streak,1);
 challenge=null;opt.reveal={profile:fresh};assert.equal(linkedFighter(fresh.identity).repo.identity,fresh.identity);opt.reveal=null;
 opt.daily=null;markDaily(10);markDaily(10);markDaily(12);assert.equal(opt.daily.streak,2);
 markDaily(14);assert.equal(opt.daily.streak,1);
 console.log('Eight fighters, XP, merge deduplication, levels, streaks, seeded rivals and score bounds passed');
`,environment);
