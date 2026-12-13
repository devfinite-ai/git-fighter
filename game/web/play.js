'use strict';
const defaults=['KeyA','KeyD','Space','KeyE','ShiftLeft','KeyW','KeyJ','KeyK','KeyS','ArrowLeft','ArrowRight','Enter','ShiftRight','Slash','ArrowUp','Comma','Period','ArrowDown'];
let opt={outfits:{},parts:[],ledger:{},music:3,fx:4,muted:false,motion:true,flash:true,wide:false,keys:defaults.slice(),level:0,pick:6,foe:7,wins:0,careers:{},records:{},pair:examples.slice(),boost:false};
try{
 const stored=JSON.parse(localStorage.getItem('git-fighter-07')||localStorage.getItem('git-fighter-06')||localStorage.getItem('git-fighter-05'));
 if(stored)Object.assign(opt,stored);
 else{
  const prev=JSON.parse(localStorage.getItem('git-fighter-04'));
  if(prev)for(let k of ['music','fx','motion','flash','wide','keys','level','wins'])opt[k]=prev[k]
 }
}catch{}
const panel=el('forgePanel');
setupTickets();
for(const p of [...opt.pair,...featured])if(!opt.careers[p.identity])syncProfile(p);
const repoTitle=p=>p.slug||(p.guest?'GUEST FIGHTER':'LOCAL PROJECT');
const repoAlias=p=>p.guest?p.guest.name.toUpperCase():p.slug==='vuejs/core'?'VUE':p.slug==='FreeRTOS/FreeRTOS-Kernel'?'FREERTOS':p.slug?p.slug.split('/').pop().toUpperCase():forge(p).name.toUpperCase();
function installPair(boost=false){
 for(let i=0;i<8;i++){
  const f=arcadeBase[i],rank=rankOf(career({identity:'arcade-'+i}).xp);
  roster[i]=dress({...f,rank},opt.outfits['arcade-'+i])
 }
 for(let i=0;i<2;i++)roster[8+i]=buildFighter(activePair()[i],boost);
}
installPair();
let corner=0,draft,job=0,request,show=false,series=[0,0],cpuLeft,savedOK=true;
const metricLabels=['Stars','Forks','Merged PRs','Issues solved'];
for(let label of metricLabels){
 let l=document.createElement('label'),n=document.createElement('input');l.textContent=label;n.type='number';n.min=0;n.step=1;n.placeholder='0';l.append(n);el('stats').append(l)
}
function difference(p,old){
 if(!old||p.identity!==old.identity)return '';
 let a=forge(old),b=forge(p),diff=p.xp-old.xp;
 return [diff?(diff>0?'+':'')+diff.toLocaleString()+' XP':'XP unchanged',
 p.level!==old.level?'Lv '+old.level+' → '+p.level:'',
 a.super!==b.super?a.super+' → '+b.super:'',
 a.dna.style!==b.dna.style?a.dna.style+' → '+b.dna.style:'',
 p.seed!==old.seed?'Code changed':''].filter(Boolean).join('   /   ')
}
// A complete equipped revision remains authoritative when the host
// returns only a partial tree on a later lookup.
function preferComplete(data){
 if(!data?.revision||!data.partial)return data;
 const previous=opt.pair.find(old=>old.identity===data.identity&&old.revision===data.revision&&!old.partial);
 return previous?{...previous,fileMessage:'Partial tree. Kept the complete equipped revision.'}:data
}
function preview(data){
 el('follow').hidden=!data?.slug;
 el('follow').textContent='LINK XP TO '+roster[opt.pick].name.toUpperCase()+' & ENABLE CHECKS';
 el('editImport').hidden=!data;
 el('fileMessage').textContent=(data?.fileMessage||'')+(data&&opt.outfits[data.identity]?' Your saved outfit is active. Choose Edit and Reset to preview the imported look.':'');
 draft=data;el('equip').hidden=!data;el('preview').hidden=!data;el('statsView').hidden=!data;el('delta').textContent='';
 if(!data)return;
 draftStart=sec;
 const f=buildFighter(data,opt.boost),prev=el('preview'),ctx=c;
 c=prev.getContext('2d');
 try{c.clearRect(0,0,340,340);c.lineJoin=c.lineCap='round';fighter({...f,pose:'idle'},170,310,1,1.8,.82)}finally{c=ctx}
 el('report').textContent=f.name+'   /   '+repoTitle(data)+'   /   REPO LV '+data.level;
 const {move,style,signals}=f.dna;
 const reasons=move===6?data.hooks+' hook signals':move===7?data.reactive+' reactivity signals':categories[data.treeGroup??data.group][0]+' path family';
 el('statsView').textContent=[
 f.rig.version?'Outfit • '+[f.rig.head,f.rig.body,f.rig.gloves,f.rig.finish,f.rig.armour,f.rig.wear].join(' / '):explainRig(data),
 data.main+(data.second?' + '+data.second:'')+'   /   '+data.files.toLocaleString()+' files   /   '+data.langs+' languages',
 (f.rig.version?'Outfit':reasons)+' → '+f.super+' • '+moveHint(f),
 style+' style • '+data.deps+' dependency signals sampled',
 'Speed '+Number(f.speed.toFixed(2))+'   /   Power '+f.power+'   /   Reach '+f.reach,
 data.stats.map((v,i)=>(data.lab&&i===3?'Closed issues':metricLabels[i])+' '+(v??'—').toLocaleString()).join('   /   '),
 data.tests+' test files'+(data.slug?'   /   '+(data.years??'unknown')+' yrs   /   ~'+data.pace+' commits per week   /   '+data.releases+' releases sampled   /   '+data.crew+' contributors sampled':''),
 data.second?'Back + pulse at range → '+(data.langs>=3?'split shot':'low shot'):'',
 'Exhibition perks (0–4) • '+signals.map((v,i)=>['Speed','Guard','Recovery','Combo','Charge','Assist'][i]+' '+v).join(' · '),
 [data.partial?'Partial tree':'',data.treeOnly?'No source sample':'',data.limited||data.stats.includes(null)?'Missing stats award no bonus':''].filter(Boolean).join(' • ')
 ].filter(Boolean).join('\n');
 el('delta').textContent=[data===opt.pair[corner]?data.change||'':difference(data,opt.pair[corner]),mergeBonus(data)?'+'+mergeBonus(data)+' fight XP from new merges on equip':''].filter(Boolean).join('  /  ')
}
function openRepo(index=0){
 corner=index;const p=opt.pair[index];
 el('corner').textContent=(index?'RIGHT':'LEFT')+' CORNER';
 el('slug').value=p.slug?'https://'+(p.lab?'gitlab.com/':'github.com/')+p.slug:'';
 for(let n of el('stats').querySelectorAll('input'))n.value='';
 el('local').open=false;preview(p);panel.showModal();el('slug').focus();el('slug').select();panel.scrollTop=0;
 held.clear();press.clear()
}
function closeRepo(){job++;request?.abort();panel.close();el('slug').value='';el('folder').value='';canvas.focus();pointer=null}
panel.oncancel=e=>{e.preventDefault();closeRepo()};
el('close').onclick=closeRepo;
function setCorner(p){
 const gain=syncProfile(p);opt.pair[corner]=p;installPair(opt.boost);resetSet();save();closeRepo();go('showdown');reveal(corner,gain)
}
el('forget').onclick=()=>setCorner(examples.find(p=>p.identity!==opt.pair[1-corner].identity)||examples[corner]);
el('editImport').onclick=()=>{
 if(!draft)return;
 const f=buildFighter(draft);closeRepo();openEditor(f)
};
el('equip').onclick=()=>{
 if(!draft)return;
 const old=opt.pair[corner],change=draft===old?old.change:difference(draft,old);
 setCorner({...draft,change})
};
async function generate(local){
 let id=++job;request?.abort();request=new AbortController();let signal=request.signal;
 const timer=setTimeout(()=>request?.signal===signal&&request.abort(),24000);
 if(local)el('slug').value='';
 preview(null);el('report').textContent=local?'Scanning this folder on your device…':'Reading public code and activity…';
 try{
  const counts=[...el('stats').querySelectorAll('input')].map(x=>x.value===''?null:Number(x.value));
  if(local&&counts.some(n=>n!==null&&(!Number.isSafeInteger(n)||n<0||n>1e8)))throw Error('Use whole numbers between 0 and 100 million.');
  let result=local?await localProfile(el('folder').files,counts):await publicProfile(el('slug').value,signal);
  if(id===job){preview(preferComplete(result));el('equip').focus();el('equip').scrollIntoView({block:'nearest'})}
 }catch(e){if(id===job)el('report').textContent=signal.aborted?'Timed out. Try a folder.':e instanceof TypeError?'Network unavailable. Try a folder.':e.message}
 finally{clearTimeout(timer);if(id===job)el('folder').value=''}
}
el('choose').onclick=()=>el('folder').click();
el('folder').onchange=()=>{if(el('folder').files.length)generate(true)};
el('lookup').onclick=()=>generate(false);
el('slug').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();generate(false)}};
el('slug').oninput=()=>{job++;request?.abort();preview(null);el('report').textContent='Generate to preview your fighter.'};
function save(){try{localStorage.setItem('git-fighter-07',JSON.stringify(opt));savedOK=true}catch{savedOK=false}volumes()}
let screenName='opening',back='title',focusIndex=0,binding=-1,pointer=null,buttons=[],held=new Set(),press=new Set(),touch=new Map(),padHeld=new Set(),padActive=false;
let route=[],lastTiming='JAB  /  KICK  /  SPECIAL';
let g,cpu,mode='solo',sec=0,shake=0,flash=0,particles=[],notes=[],koAge=0,stageNum=0;
const names=['Friendly','Rival','Expert'];
const label=k=>k.replace(/^Key|^Digit/,'').replace('ArrowLeft','◀').replace('ArrowRight','▶').replace('ShiftLeft','SHIFT').replace('ShiftRight','R Shift').replace('ArrowUp','↑').replace('ArrowDown','↓').replace('Comma',',').replace('Period','.').replace('Slash','/').toUpperCase();
const key=(i,n)=>padActive?['◀','▶','A','Y','RB','↑','X','B','LB'][n]:label(opt.keys[i*9+n]);
function go(s){screenName=s;volumes();focusIndex=0;buttons=[];pointer=null;binding=-1;press.clear();held.clear();touch.clear()}
function unlock(mute=false){
 if(mute)opt.muted=!opt.muted;
 unlocked=true;go('title');save();checkLinked()
}
function opening(){
 const picture=el('splash');
 if(picture.naturalWidth)c.drawImage(picture,0,0,1280,720);
 else{stage(0);logo(640,289,1.42);slant('PRESS ANY KEY',640,565,54,mint,9)}
 rect(895,659,385,61,'#100D29');
 text((opt.keys.includes('KeyM')?'':'M   ')+'SOUND '+(opt.muted?'OFF':'ON'),1228,692,18,opt.muted?'#ffdb58':mint,'right',0,320,true)
}
function toggleMute(){opt.muted=!opt.muted;save()}
document.onvisibilitychange=()=>{
 if(document.hidden&&screenName==='fight')pause();else volumes()
};
function play(m='solo'){
 mode=m;
 if(m==='arcade'&&!stageNum)route=[opt.foe,...roster.map((_,i)=>i).filter(i=>i!==opt.pick&&i!==opt.foe)];
 installPair(show&&boosted());
 g=new Arena(show?[8,9]:[opt.pick,m==='arcade'?route[stageNum]:opt.foe],opt.wide,m==='practice');
 g.classic=!!challenge?.classic;
 const [left,right]=g.p;
 if(hexDistance(left.c,right.c)<95){
  right.c=hexDistance(left.c,'#FF487A')>150?'#FF487A':'#52FFE5';
  right.stripe=true
 }
 cpuLeft=new Driver(difficulty(),seededCPU(0));
 lastTiming='JAB  /  KICK  /  SPECIAL';
 cpu=new Driver(mode==='arcade'?Math.min(2,Math.floor(stageNum/2)):difficulty(),seededCPU(1));
 particles=[];notes=[];shake=flash=koAge=0;go('fight');voice(callId(g.p[playerSide()]),true)
}
function menu(){challenge=null;show=false;installPair();stageNum=0;go('title')}
function settings(){back=screenName;go('settings')}
function cycle(i,dir=1){
 let k=i?'foe':'pick',j=i?'pick':'foe',old=opt[k];
 opt[k]=(old+dir+roster.length)%roster.length;
 if(opt[k]===opt[j])opt[j]=old;
 save();voice(callId(roster[opt[k]]),true)
}
function modes(){go('modes')}
function chooseMode(){
 stage(sec);rect(0,0,1280,720,'#120e29d9');
 slant('FIGHT MODES',640,99,76);
 let list=[['ARCADE','Take on every other fighter.','arcade'],['LOCAL VERSUS','Two players. '+key(0,6)+' vs '+key(1,6)+'.','local'],['TRAINING','Practise a jab, kick and special on a training dummy.','practice']];
 list.forEach(([s,h,m],i)=>{btn(640,212+130*i,436,67,s,()=>{stageNum=0;play(m)},mint,28);text(h,640,271+130*i,21,milk)});
 btn(640,631,312,57,'BACK',menu)
}
function change(){opt.level=(opt.level+1)%3;save()}
function pause(){
 if(screenName==='roster'){lobby();return}
 if(['collection','away','club'].includes(screenName)){menu();return}
 if(screenName==='starters'||screenName==='modes'||screenName==='showdown'){menu();return}
 else if(screenName==='settings'){binding=-1;go(back)}
 else if(screenName==='pause'){g.wide=opt.wide;go('fight')}
 else if(screenName==='fight')go('pause');
 else if(screenName==='result')show?lobby():menu()
}
function hot(x,y,w,h,fn,nav=true){
 let n=buttons.filter(b=>b.nav).length;
 buttons.push({x:x-w/2,y:y-h/2,w,h,fn,nav,n});
 return pointer?Math.abs(pointer.x-x)<w/2&&Math.abs(pointer.y-y)<h/2:nav&&n===focusIndex
}
function btn(x,y,w,h,s,fn,f=ink,n=24,nav=true){
 let on=hot(x,y,w,h,fn,nav);
 at(x,y);c.transform(1,0,-.1,1,0,0);
 rect(-w/2,-h/2+5,w,h,'#0b0a1c',10);
 rect(-w/2,-h/2,w,h,on&&f===ink?'#433963':f,10,on?milk:ink,on?4:3);
 if(on)path('M'+(-w/2+9)+' -8l10 8 -10 8Z',f===ink?mint:ink);
 text(s,0,1,n,f===ink?milk:ink,'center',0,w-38);end()
}
function nav(k){
 let list=buttons.filter(b=>b.nav);
 if(!list.length)return;
 pointer=null;
 if(k==='Escape'){pause();return}
 if(screenName==='collection'&&(k==='KeyQ'||k==='KeyE')){
  category=(category+(k==='KeyE'?1:5))%6;selectedPart=0;focusIndex=6;return
 }
 if(screenName==='starters'&&focusIndex<16&&k.startsWith('Arrow')){
  const j={ArrowLeft:-1,ArrowRight:1,ArrowUp:-8,ArrowDown:8}[k];
  focusIndex=k==='ArrowDown'&&focusIndex>=8?16:(focusIndex+j+16)%16;return
 }
 if(screenName==='roster'&&focusIndex<8&&['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(k)){
  const d={ArrowLeft:-1,ArrowRight:1,ArrowDown:4,ArrowUp:-4}[k];
  focusIndex=k==='ArrowDown'&&focusIndex>=4?8:(focusIndex+d+8)%8;return
 }
 if(k==='ArrowUp'||k==='ArrowDown'||k==='Tab'){
  focusIndex=(focusIndex+(k==='ArrowUp'?-1:1)+list.length)%list.length;audioCue('pick');return
 }
 if(k==='ArrowLeft'||k==='ArrowRight'){
  if(screenName==='title')cycle(0,k==='ArrowLeft'?-1:1);else focusIndex=(focusIndex+(k==='ArrowLeft'?-1:1)+list.length)%list.length;return
 }
 if(k==='Space'||k==='Enter'){audioCue('pick');list[focusIndex]?.fn()}
}
onkeydown=e=>{
 if(el('studio').open){editKey(e);return}
 if(panel.open||el('codePanel').open)return;
 if(e.ctrlKey||e.metaKey||e.altKey||e.code==='F11')return;
 e.preventDefault();if(e.repeat||/^(Shift|Control|Alt|Meta)/.test(e.code)&&screenName==='opening')return;
 padActive=false;
 if(screenName==='opening'){unlock(e.code==='KeyM'&&!opt.keys.includes('KeyM'));return}
 wake();
 if(binding>=0){
  if(e.code!=='Escape'){
   let other=opt.keys.indexOf(e.code);if(other!==-1)opt.keys[other]=opt.keys[binding];
   opt.keys[binding]=e.code;save()
  }binding=-1;return
 }
 if(e.code==='KeyM'&&!opt.keys.includes('KeyM')){toggleMute();return}
 if(screenName==='title'&&e.code==='KeyG'){lobby();return}
 if(screenName==='title'&&e.code==='KeyR'){cycle(1);return}
 if(screenName!=='fight'){nav(e.code);return}
 if(e.code==='Escape'){pause();return}
 held.add(e.code);press.add(e.code)
};
onkeyup=e=>held.delete(e.code);
function point(e){let r=canvas.getBoundingClientRect();return {x:(e.clientX-r.x)*1280/r.width,y:(e.clientY-r.y)*720/r.height}}
canvas.onpointermove=e=>pointer=point(e);
canvas.onpointerleave=()=>pointer=null;
canvas.onpointerdown=e=>{
 if(screenName==='opening'){let q=point(e);unlock(q.y>=659&&q.x>1030);return}
 wake();if(binding>=0){binding=-1;return}
 canvas.setPointerCapture(e.pointerId);pointer=point(e);
 let {x,y}=pointer;
 for(let b of buttons.slice().reverse())if(x>b.x&&x<b.x+b.w&&y>b.y&&y<b.y+b.h){b.fn(e.pointerId);return}
 if(screenName==='fight'&&mode!=='watch')press.add(opt.keys[2])
};
canvas.onpointerup=canvas.onpointercancel=e=>{let k=touch.get(e.pointerId);if(k)held.delete(k);touch.delete(e.pointerId)};
onblur=()=>{held.clear();press.clear();if(screenName==='fight')pause()};
function pads(){
 if(panel.open||el('codePanel').open)return;
 let next=new Set();
 let list;try{list=navigator.getGamepads?.()||[]}catch{return}
 for(let i=0;i<2;i++){
  let pad=list[i];if(!pad)continue;
  let checks=[pad.axes[0]<-.45||pad.buttons[14]?.pressed,pad.axes[0]>.45||pad.buttons[15]?.pressed,pad.buttons[0]?.pressed,pad.buttons[3]?.pressed,pad.buttons[5]?.pressed,pad.axes[1]<-.45||pad.buttons[12]?.pressed,pad.buttons[2]?.pressed,pad.buttons[1]?.pressed,pad.buttons[4]?.pressed,pad.buttons[9]?.pressed,pad.axes[1]>.45||pad.buttons[13]?.pressed,pad.buttons[8]?.pressed];
  checks.forEach((on,j)=>{
   if(!on)return;
   let id='p'+i+j;next.add(id);if(padHeld.has(id))return;
   padActive=true;
   if(el('studio').open){editPad(j);return}
   if(screenName==='opening'){unlock();return}
   wake();
   if(screenName==='title'&&j===3)cycle(1);
   else if(screenName!=='fight')nav(['ArrowLeft','ArrowRight','Enter','','','ArrowUp','','Escape','','Enter','ArrowDown'][j]);
   else if(j===9)pause();else press.add(id)
  })
 }
 padHeld=next
}
function human(i){
 const test=(n,h=false)=>h?(held.has(opt.keys[9*i+n])||padHeld.has('p'+i+n)):(press.has(opt.keys[9*i+n])||press.has('p'+i+n));
 return {walk:+test(1,true)-test(0,true),tap:test(2),special:test(3),dash:test(4),jump:test(5),punch:test(6),kick:test(7),guard:test(8,true)||test(8)}
}
function eventFX(e){
 let p=g.p[e.i],k=e.kind;
 if(k!=='hit'||g.mode!=='ko')audioCue(k,callId(p),k==='hit'?e.v:1);
 if(k==='slice')notes.push({trail:true,x:e.v,to:p.x,y:431-p.y,t:13,f:p.c});
 if(['hit','ko','counter','block','merge'].includes(k)){
  let hit=k==='hit'||k==='ko';shake=hit?9:4;flash=hit?4:1;
  let x=p.x+p.face*69;
  for(let i=0;i<(hit?26:14);i++){
   let a=Math.random()*tau,v=3+Math.random()*14;
   particles.push({x,y:435-p.y,dx:v*Math.cos(a),dy:v*Math.sin(a)-3,t:13+Math.random()*10,f:[milk,mint,p.c,'#ffce49'][i%4]})
  }
 }
 if(e.i&&k==='hit')lastTiming='HIT  '+g.p[0].combo+'     /     DAMAGE  '+e.v+'     /     TOTAL  '+(100-p.hp);
 let msg={assist:'ASSIST!',chain:e.v+' HIT!',counter:'PARRY!',block:'BLOCK',break:'BREAK!',throw:'THROW!',spend:p.super.toUpperCase(),hit:'−'+e.v,wall:'RAIL HIT',merge:'MERGE CONFLICT',overtime:'OVERTIME'}[k];
 if(msg){
  let slot=['merge','overtime'].includes(k)?2:e.i*3+(k==='hit'?3:k==='spend'?4:5);
  notes=notes.filter(n=>n.slot!==slot);
  notes.push({slot,msg,x:slot===2?640:clamp(p.x,168,1112),y:k==='hit'?273:k==='spend'?164:218,t:28,f:k==='hit'?'#ff8278':k==='counter'?mint:milk})
 }
}
function playerSide(){return mode==='right'?1:0}
function update(){
 if(screenName==='result'&&mode==='watch'&&show&&!series.includes(2)&&++koAge>=135){play('watch');return}
 if(screenName!=='fight')return;
 let a=mode==='watch'||mode==='right'?cpuLeft.read(g,0):human(0);
 let b=mode==='local'?human(1):mode==='right'?human(0):cpu.read(g,1);
 const active=m=>m.walk||m.jump||m.dash||m.tap||m.punch||m.kick||m.special||m.guard;
 if(show&&mode!=='watch'&&mode!=='local'&&g.mode==='free'&&!g.freeze)observe(playerSide()?b:a);
 if(challenge?.ghost)b=imitate(b,g.p[1],g.p[0],challenge.ghost);
 if(mode==='local'?active(a)||active(b):mode!=='watch'&&active(playerSide()?b:a))g.moved=true;
 press.clear();g.tick([a,b]);
 let launches=0;
 for(let u of g.events){
  if(u.kind==='send'){
   if(launches&(1<<u.i))continue;
   launches|=1<<u.i
  }
  eventFX(u)
 }
 for(let v of particles){v.t--;v.x+=v.dx;v.y+=v.dy;v.dx*=.93;v.dy+=.48}
 for(let n of notes){n.y-=1.35;n.t--}
 particles=particles.filter(v=>v.t>0);notes=notes.filter(n=>n.t>0);
 shake=Math.max(0,shake-1);flash=Math.max(0,flash-1);
 if(g.mode==='done'){
  if(show){recordRound();koAge=0}
  awardRound();if(show&&series.includes(2))clubResult();resultCode=challengeResult();
  if(g.winner===playerSide()&&mode!=='local'&&mode!=='watch'){opt.wins++;save()}
  go('result')
 }
}
function logo(x,y,z){
 at(x,y,-.065,z);
 for(let i=0;i<2;i++){
  let s=i?'FIGHTER':'GIT',dy=i?44:-53,w=i?514:311,n=i?127:146;
  slant(s,0,dy+11,n,ink,23,w);slant(s,0,dy+6,n,i?'#c74531':'#a189ad',12,w);
  slant(s,0,dy,n,i?'#ffcf38':milk,0,w)
 }
 for(let j=0;j<3;j++)line(-159-j*9,-75+j*16,-202-j*14,-75+j*16,milk,6);
 branchMark(191,-57,2.15,mint);sparkle(-155,-119,1.2,milk);
 rect(-171,111,342,40,ink,7);text('YOUR FIGHTER  /  0.7',0,132,21,'#ffda71');
 end()
}
function title(){
 stage(sec,0);rect(0,0,1280,720,grad(0,700,'#2513373d','#45245a0a','#190e32a8'));
 for(let i=0;i<2;i++){
  let slot=i?opt.foe:opt.pick,p=roster[slot],x=i?1048:232;
  fighter({id:slot,...p,pose:'idle'},x,543,i?-1:1,sec,1.25);
  at(x,573);rect(-141,-29,282,58,ink,9);rect(-131,-21,62,42,p.c,6);text(i?'CPU':'P1',-100,1,21,ink);slant(p.name.toUpperCase(),33,1,32,milk,0,183);
  text(('LV '+p.rank)+'  /  '+p.super.toUpperCase(),0,53,18,milk,'center',5,340,true);
  text(moveHint(p),0,78,16,milk,'center',4,315);end();
  hot(x,398,300,425,()=>cycle(i),false);btn(x-175,573,55,50,'◀',()=>cycle(i,-1),ink,20,false);btn(x+175,573,55,50,'▶',()=>cycle(i),ink,20,false)
 }
 logo(640,137,.77);
 if(unlocked&&!opt.muted&&ac?.state==='suspended')text('Tap for sound',963,49,18,mint);
 if(!savedOK)text('Session only • export your fighter',640,264,16,milk,'center',4);
 btn(640,301,350,55,'MAKE MY FIGHTER',startStudio,mint,25);
 btn(640,370,348,55,'FIGHT NOW  ▶',()=>play(),milk,26);
 btn(640,442,348,54,'REPO SHOWDOWN',lobby,'#ffd25b',24);
 btn(640,505,348,51,'MORE MODES',modes);
 btn(640,568,348,51,'CPU   /   '+names[opt.level].toUpperCase(),change);
 btn(640,631,348,51,'OPTIONS',settings);
 btn(144,50,222,49,opt.reveal?'NEW REWARD':'COLLECTION',()=>opt.reveal?go('away'):openCollection(),'#ffdb58',20);
 btn(144,109,222,47,'DAILY DUEL  /  '+(opt.daily?.streak||0),()=>go('club'),ink,18);
 text('← →  FIGHTER     R  RIVAL     G  REPO VS     ENTER  START',640,694,16,'#f3d9ff','center',0,800,true)
}

function options(){
 stage(sec);rect(0,0,1280,720,'#120e29e8');slant('OPTIONS',640,68,62);
 let vol=(s,k)=>[s+'   '+(opt[k]?('▰'.repeat(opt[k])+'▱'.repeat(4-opt[k])):'OFF'),()=>{opt[k]=(opt[k]+1)%5;save();audioCue('pick')}];
 let bool=(s,k)=>[s+'    '+(opt[k]?'ON':'OFF'),()=>{opt[k]=!opt[k];save()}];
 let rows=[vol('Music','music'),vol('Effects','fx'),bool('Camera shake','motion'),bool('Flashes','flash'),bool('Easier parries','wide')];
 text('PLAY',329,150,24,mint);
 rows.forEach(([s,fn],i)=>btn(329,217+i*70,390,54,s,fn));
 text('KEYS',691,150,24,mint);text('P1',875,150,23,milk);text('P2',1062,150,23,milk);
 ['Left','Right','Pulse / grab','Special','Dash','Jump','Punch','Kick','Guard'].forEach((s,n)=>{
  text(s,688,192+n*44,19);
  for(let i=0;i<2;i++){let idx=i*9+n;btn(875+i*187,192+n*44,162,37,binding===idx?'PRESS KEY':label(opt.keys[idx]),()=>binding=idx,binding===idx?mint:ink,20)}
 });
 text('PAD    ↑  JUMP    A  PULSE    X  PUNCH    B  KICK    LB  GUARD    RB  DASH    Y  SPECIAL    START  PAUSE',640,588,17,milk,'center',0,1160,true);
 btn(460,650,300,57,'RESET KEYS',()=>{opt.keys=defaults.slice();save()});
 btn(820,650,300,57,'BACK',pause,mint)
}

// Player-chosen black or saturated blue can read as empty against the dark HP track.
function healthTint(colour,side){
 const [r,g,b]=[1,3,5].map(n=>parseInt(colour.slice(n,n+2),16));
 return .2126*r+.7152*g+.0722*b<106?(side?mint:'#ffcc55'):colour
}
function hud(){
 rect(0,0,1280,134,grad(0,134,'#18112bde','#18112b00'));
 for(let i=0;i<2;i++){
  let p=g.p[i],x=i?1242:38,d=i?-1:1;
  at(x,50,0,d,1);
  rect(0,0,520,36,ink,9);rect(6,6,508,24,'#522748',5);
  if(p.hp>0){rect(6,6,5.08*p.hp,24,healthTint(p.c,i),5);rect(6,6,5.08*p.hp,7,p.light,4)}
  for(let n=1;n<10;n++)rect(4+n*50.8,6,3,24,'#18112a7a');
  rect(0,40,183,13,ink,6);if(p.charge)rect(4,43,1.75*p.charge,7,p.charge===100?mint:p.c,4);end();
  let side=i?'right':'left';
  const marker=show&&['right','solo'].includes(mode)&&i===playerSide()?'YOU  /  ':'';
  text(marker+(show?(p.repo.identity==='ghost'?'RIVAL':repoAlias(p.repo)):i?mode==='local'?'P2':'CPU':'P1')+'   '+p.name.toUpperCase(),x,28,29,milk,side,5,418);
  text(p.hp,x+505*d,29,27,p.light,i?'left':'right',5);
  text(p.charge===100?p.super.toUpperCase()+' !':'CHARGE',x+d*193,97,16,p.charge===100?mint:milk,side,4,235,true)
 }
 at(640,56);rect(-68,-44,136,91,ink,16);text(g.practice?'LAB':'TIME',0,-24,16,mint,'center',0,125,true);slant(g.practice?'∞':Math.ceil(g.clock/60),0,14,49);end()
}
function controls(){
 rect(0,590,1280,130,grad(590,720,'#17143100','#17132bef','#16132f'));
 function action(i,j,x,w,s,lit){
  let on=hot(x,657,w,77,id=>{let k=opt.keys[i*9+j];held.add(k);press.add(k);touch.set(id,k)},false);
  let f=lit?mint:ink;
  at(x,657);rect(-w/2,-35,w,75,'#090920',10);rect(-w/2,-39,w,73,f,10,on?milk:'#58416b',2);
  text(key(i,j),0,-14,21,lit?ink:milk,'center',0,w-12);
  text(s,0,14,14,lit?ink:'#fbc761','center',0,w-10,true);end()
 }
 if(show){
  for(let i=0;i<2;i++)for(let k=0;k<2;k++)oval(i?1216-k*27:64+k*27,124,10,10,series[i]>k?'#ffcc4b':ink,milk,2)
 }
 if(challenge)text(challenge.ghost?'RIVAL GHOST':challenge.boss?'WEEKLY BOSS':challenge.classic?'CLASSIC 0.6':challenge.target?'BEAT '+challenge.target:challenge.daily?'DAILY DUEL':'RIVAL DUEL',640,128,17,mint,'center',5,240,true);
 if(mode==='watch'){
  for(let i=0;i<2;i++){
   const p=g.p[i],x=i?981:299;
   text(repoTitle(p.repo),x,632,23,milk,'center',5,365,true);
   slant(p.super.toUpperCase(),x,676,29,p.c,5,355)
  }
  rect(471,610,338,85,ink,18);text('CPU  /  ROUND '+(series[0]+series[1]+1),640,634,17,mint);
  text(series[0]+'   –   '+series[1],640,671,34,milk)
 }else if(mode==='local'){
  for(let i=0;i<2;i++){
   let x=i?895:313;
   text('P'+(i+1)+'   '+key(i,0)+' '+key(i,1)+' MOVE   '+key(i,5)+' JUMP   '+key(i,8)+' GUARD   '+key(i,4)+' DASH   '+key(i,6)+' / '+key(i,7)+' HIT',x,598,16,milk,'center',4,541,true);
   action(i,2,x-99,245,'PULSE / GRAB',false);
   action(i,3,x+136,195,g.p[i].super.toUpperCase(),g.p[i].charge>=100)
  }
 }else{
  const player=g.p[playerSide()];
  let active=Math.abs(g.p[0].x-g.p[1].x)<222&&g.p.every(p=>p.y<42);
  let x=19;
  for(let [j,w,s] of [[0,83,'LEFT'],[1,83,'RIGHT'],[5,90,'JUMP'],[4,104,'DASH'],[8,94,'GUARD'],[6,95,'PUNCH'],[7,95,'KICK'],[2,176,active?'GRAB':player.shotCd?'RECHARGE':player.repo?.second&&human(0).walk===-player.face?(player.repo.langs>=3?'SPLIT SHOT':'LOW SHOT'):'PULSE'],[3,200,player.charge>=100?player.super.toUpperCase():'SPECIAL  '+player.charge+'%']]){
   action(0,j,x+w/2,w,s,j===2&&active||j===3&&player.charge===100);x+=w+12
  }
 }
 btn(1217,655,78,66,'Ⅱ',pause,ink,24,false)
}
function projectile(s){
 at(s.x,561-s.y,0,Math.sign(s.dx),1);
 for(let j=6;j>=1;j--){
  c.globalAlpha=(7-j)*.09;oval(-j*17,0,s.r*(1-j*.09),s.r*(1-j*.13),s.color)
 }
 c.globalAlpha=1;
 if(s.kind==='spud')spud(0,0,1.5,true,s.age*.19);
 else if(s.kind==='bass'){
  for(let j=0;j<3;j++){arc(-35-j*27,0,64,-1.17,1.17,ink,14);arc(-35-j*27,0,64,-1.17,1.17,j?mint:milk,8)}
  for(let j=-2;j<=2;j++)line(-75+j*13,-34*Math.cos(j*.6),-75+j*13,34*Math.cos(j*.6),mint,7)
 }else{
  path('M-93 0L-21 -15L4 0L-21 15Z',s.color,ink,4);
  oval(0,0,s.r*1.14,s.r,s.color,ink,5);oval(3,0,s.r*.73,s.r*.64,milk);
  if(s.kind==='proxy'||s.kind==='hook'){arc(0,0,s.r+9,sec*8,sec*8+4.6,mint,6);sparkle(0,0,1.5,ink)}
  if(s.kind==='lock')branchMark(0,0,1,s.color)
 }
 if(s.returns)arc(0,0,s.r+8,0,tau,mint,4);end()
}

function fight(){
 let j=opt.motion?shake*.85:0;
 at(640+(Math.random()-.5)*j,360+(Math.random()-.5)*j,0,1+j*.002);
 c.translate(-640,-360);stage(sec,Math.max(...g.p.map(p=>p.combo))*2);
 for(let n of notes)if(n.trail){
  at(n.x,n.y);c.globalAlpha=n.t/14;
  for(let j of [-1,0,1])line(0,36*j,n.to-n.x,0,n.f,j?9:28);
  line(0,0,n.to-n.x,0,milk,8);end()
 }
 for(let i=0;i<2;i++){
  let p=g.p[i];
  if(p.dash||p.pose==='kick'||p.pose==='punch'){
   at(p.x,561-p.y,0,p.face,1);
   if(p.dash){for(let j=0;j<4;j++)line(-55,-64-j*27,-174-(j%2)*39,-64-j*27,p.light,5)}
   else if(p.anim>6){
    c.globalAlpha=.76;path(p.pose==='kick'?'M35 -32Q164 -43 236 -193Q212 -49 35 -32Z':'M35 -72Q161 -93 231 -139L145 -132Z',p.light)
   }end()
  }
  fighter(p,p.x,561,p.face,sec);
  if(p.pin){for(let j of [-1,1])rect(p.x+49*j-25,531-p.y,50,21,mint,6,ink,4)}
  if(p.shield){oval(p.x,434-p.y,141,150,'#51fff324',mint,6)}
  if(p.guard){at(p.x,436,0,p.face,1);arc(5,0,136,-1.05,1.05,p.parry?mint:'#f4fbffa1',p.parry?12:6);end()}
  if(p.pose==='wind')sparkle(p.x+p.face*108,406,2,p.light);
  if(p.charge>=100)for(let u=0;u<5;u++)sparkle(p.x+104*Math.cos(sec*3+u*1.26),550+19*Math.sin(sec*3+u*1.26),.85,mint)
 }
 for(let s of g.shots)projectile(s);
 for(let v of particles){
  at(v.x,v.y,Math.atan2(v.dy,v.dx));path('M-19 0L0 -5L9 0L0 5Z',v.f,ink,1.5);end()
 }
 end();
 if(flash&&opt.flash)rect(0,0,1280,720,'rgba(255,230,177,'+flash*.055+')');
 hud();controls();if(screenName!=='fight')buttons=[];
 for(let n of notes)if(!n.trail){at(n.x,n.y,-.07);c.globalAlpha=Math.min(1,n.t/9);slant(n.msg,0,0,35,n.f,8,248);end()}
 if(g.practice){rect(435,553,410,41,ink,11);text(lastTiming,640,574,23,mint)}
 
 if(g.mode==='free'&&g.age<156&&!g.moved&&!g.count){
  let s=g.practice?'TRAINING':mode==='arcade'?'ROUND '+(stageNum+1):'FIGHT!';
  if(g.age<50)slant(s,640,207,56,milk,10);
  else if(mode!=='local'&&mode!=='watch'){rect(449,167,382,49,ink,14);text(key(0,4)+' DASH    '+key(0,6)+' JAB    '+key(0,7)+' KICK',640,192,22,mint,'center',0,356)}
 }
 if(g.mode==='ko'){slant('K.O.!',640,252,146,'#ffcb39',21);slant(g.p[g.winner].name.toUpperCase()+' WINS',640,362,50,milk,10)}
}
function overlay(){
 rect(0,0,1280,720,'#110f28ce');
 if(screenName==='pause'){
  slant('PAUSED',640,179,71);
  btn(640,295,362,67,'RESUME',pause,mint);btn(640,380,362,60,'RESTART',()=>play(mode));btn(640,460,362,60,'OPTIONS',settings);btn(640,540,362,60,show?'SHOWDOWN':'MAIN MENU',show?lobby:menu);
  if(mode==='watch'){text('START A NEW SET',640,606,17,milk);sideButtons(640,657,444)}
  return
 }
 let w=g.p[g.winner],p=show||mode==='local'?w:g.p[0],s=p.stats;
 fighter({...w,pose:'win'},300,604,1,sec,1.42);
 rect(520,65,645,588,ink,24,milk,4);
 let more=mode==='arcade'&&!g.winner&&stageNum<route.length-1,clear=mode==='arcade'&&!g.winner&&!more;
 rewardPanel();
 if(show&&series.includes(2)){setReport();return}
 text(show?'ROUND WINNER'+'    /    '+series.join(' – '):clear?'ARCADE CLEAR   /   CHAMPION':p.name.toUpperCase()+'   /   FIGHT REPORT',844,113,20,mint,'center',0,540,true);
 slant((show?repoAlias(w.repo):w.name.toUpperCase())+' WINS!',844,193,70,w.c,0,565);
 text(g.loss,844,259,24,milk,'center',0,565);
 line(567,300,1118,300,'#45385f',3);
 [[s.best,'BEST COMBO'],[s.counters,'PARRIES'],[s.hits,'HITS']].forEach(([v,k],j)=>{
  text(v,651+j*191,363,40,milk);text(k,651+j*191,404,18,mint,'center',0,180,true)
 });
 if(show){
  if(mode==='watch')text('Next round in '+Math.max(1,Math.ceil((135-koAge)/60)),844,446,15,milk);
  btn(844,501,463,73,'NEXT ROUND',()=>play(mode),mint,31);
  btn(844,595,463,57,'SHOWDOWN',lobby);return
 }
 btn(844,501,463,73,more?'NEXT STOP':clear?'NEW RUN':'REMATCH',()=>{if(more)stageNum++;if(clear)stageNum=0;play(mode)},mint,31);
 btn(726,595,215,57,'EDIT',()=>openEditor(roster[opt.pick]),ink,20);btn(963,595,219,57,'MAIN MENU',menu,ink,20)
}
function render(){
 buttons=[];c.lineJoin=c.lineCap='round';
 if(el('studio').open){studioPreview();return}
 if(screenName==='collection')collection();else if(screenName==='away')awayScreen();else if(screenName==='club')club();else if(screenName==='starters')starterGrid();else if(screenName==='opening')opening();else if(screenName==='title')title();else if(screenName==='showdown')showdown();else if(screenName==='roster')selectScreen();else if(screenName==='modes')chooseMode();else if(screenName==='settings')options();else{fight();if(screenName!=='fight')overlay()}
 if(panel.open&&draft)animateDraft();
 if(['title','showdown','settings','pause'].includes(screenName)){
  const shortcut=opt.keys.includes('KeyM')?'':'M   /   ';
  btn(1150,49,193,43,shortcut+(opt.muted?'UNMUTE':'MUTE'),toggleMute,opt.muted?'#ffce49':ink,17)
 }
}
let last=0,acc=0;
function frame(now){
 let dt=Math.min(.1,(now-last)/1000);last=now;
 if(!document.hidden){pads();if(screenName!=='pause')sec+=dt;
  acc+=dt*60;while(acc>=1){update();acc--}render()
 }
 requestAnimationFrame(frame)
}
requestAnimationFrame(frame);
