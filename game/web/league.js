'use strict';
// Fight XP belongs to a project on this device. Only equipped snapshots advance the PR watermark.
let reward=null,challenge=null,reportTime=0,draftStart=0,selectSide=0,spot=0,spotTime=0;
const rankOf=xp=>1+Math.floor(xp/100);
function career(p){
 return opt.careers[p.identity]??{xp:0,wins:0,sets:0,streak:0,best:0,merged:null}
}
function mergeDestination(p){
 return opt.link?.id===p.identity?opt.link.owner:p.identity
}
function ledgerFor(p){
 const id=p.identity;
 return opt.ledger[id]??={count:career(p).merged,day:-1,paid:0,attempt:0}
}
function mergeBonus(p){
 const book=ledgerFor(p),value=p.stats[2],used=dayNumber()<=book.day?book.paid:0;
 if(book.count==null||!Number.isSafeInteger(value)||value<=book.count)return 0;
 return Math.max(0,Math.min(60-used,20*(value-book.count)))
}
function syncProfile(p){
 const book=ledgerFor(p),gain=mergeBonus(p),info=career(p),value=p.stats[2];
 if(Number.isSafeInteger(value)&&value>=0){
  book.count=info.merged=Math.max(value,book.count??0);
  if(book.day<dayNumber()){book.day=dayNumber();book.paid=0}
  book.paid+=gain
 }
 opt.careers[p.identity]=info;
 const owner=mergeDestination(p);
 const recipient=opt.careers[owner]??=career({identity:owner});
 recipient.xp+=gain;
 return gain
}
function buildFighter(p,boost=false){
 const f=forge(p,boost);
 if(p.guest){
  const {name,hue,move}=p.guest;
  f.name=name;f.dna.hue=hue;f.dna.move=move;f.super=signatures[move][0];
  f.c=pigment(hue,.92,.62);f.shade=pigment(hue+26,.74,.33);f.light=pigment(hue-20,.98,.82)
 }
 f.rig=projectRig(p);
 f.rank=rankOf(career(p).xp);
 if(challenge&&p.ticketSkill!=null){f.skill=p.ticketSkill;f.super=moveNames[f.skill]}
 return challenge?dress(f,p.guestSuit):dress(f,opt.outfits[p.identity]||p.suit)
}
function awardRound(){
 reward=null;reportTime=sec;
 if(g.awarded||mode==='watch'||g.practice)return;
 g.awarded=true;
 const winner=g.p[g.winner],owner=p=>p.repo||{identity:'arcade-'+p.id},repo=owner(winner);
 const humanWin=mode==='local'||g.winner===playerSide(),finished=show?series.includes(2):mode==='arcade'&&humanWin&&stageNum===route.length-1;
 if(finished){
  const loser=owner(g.p[1-g.winner]);
  if(loser&&(mode==='local'||!humanWin)&&loser.identity!==repo.identity)career(loser).streak=0
 }
 if(humanWin){
  const data=career(repo),from=data.xp,gain=finished?70:30;
  data.wins++;data.xp+=gain;
  if(finished){data.sets++;data.streak++;data.best=Math.max(data.streak,data.best)}
  opt.careers[repo.identity]=data;
  winner.rank=rankOf(data.xp);
  reward={from,gain,data,up:winner.rank>rankOf(from)}
 }
 save()
}
function xpBar(x,y,w,xp,color,from=xp,t=1){
 let k=opt.motion?1-(1-clamp(t,0,1))**3:1;
 const val=Math.round(from+(xp-from)*k),v=val%100;
 rect(x,y,w,9,'#423859',5);
 if(v)rect(x,y,Math.max(5,w*v/100),9,color,5);
 return val
}
function rewardPanel(){
 if(!reward)return;
 const {from,gain,data,up}=reward,t=sec-reportTime;
 const x=286,y=103;
 if(up&&opt.motion)for(let j=0;j<22;j++){
  const ang=tau*j/22,r=148+32*Math.sin(j*83+t*3);
  sparkle(x+r*Math.cos(ang+t*.5),355+r*Math.sin(ang+t*.5),1.35,j%2?mint:'#ffce49')
 }
 rect(x-197,y-59,394,112,ink,18,up?'#ffce49':mint,3);
 const xp=xpBar(x-165,y+5,330,data.xp,up?'#ffce49':mint,from,t/.85);
 slant((up?'LEVEL UP!  ':'+')+(up?'LV '+rankOf(data.xp):gain+' FIGHT XP'),x,y-25,29,up?'#ffce49':mint,0,360);
 const perk=up?({2:'ORBIT',3:'TRIPLE ORBIT',4:'FROSTBITE',5:'GOLD AURA',8:'STARFALL'})[rankOf(data.xp)]:null;
 text(up?'+'+gain+' XP   /   '+(perk?perk+' UNLOCKED':data.wins+' WINS'):'LV '+rankOf(xp)+'   /   '+(xp%100)+' XP   /   '+data.wins+' WINS',x,y+32,15,milk,'center',0,358,true)
}
const profileIndex=p=>featured.findIndex(f=>f.identity===p.identity&&f.seed===p.seed&&f.main===p.main&&f.group===p.group&&f.deps===p.deps&&f.hooks===p.hooks&&f.reactive===p.reactive&&f.langs===p.langs);
const activePair=()=>challenge?challenge.pair:opt.pair;
const boosted=()=>!challenge&&opt.boost;
const difficulty=()=>challenge?challenge.level:opt.level;
// Compact custom codes describe visible features and gameplay only. Never encode paths,
// source fingerprints, private names, work history or the local career identifier.
const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const languageList=[...new Set(Object.values(languages))];
function cornerToken(p){
 const index=profileIndex(p);
 if(index>=0)return String(index+1);
 if(p.token)return p.token;
 const f=forge(p),id=p.identity??p.seed;
 const fields=[[languageList.indexOf(p.main),languageList.length],[f.dna.move,8],[f.dna.aspect,3],
  [Math.min(p.langs,3)-1,3],[(f.dna.hue+360)%360,360],[(p.seed>>>3)%3,3],[(id>>>9)%12,12],[(id>>>17)%12,12]];
 let value=0,token='';
 for(const [n,base] of fields)value=value*base+n;
 for(let i=0;i<7;i++){token=alphabet[value%32]+token;value=Math.floor(value/32)}
 return token
}
function decodeCorner(token){
 if(/^[1-8]$/.test(token))return featured[Number(token)-1];
 if(token.length!==7)return null;
 let value=0;
 for(const ch of token){
  const digit=alphabet.indexOf(ch);if(digit<0)return null;
  value=value*32+digit
 }
 function take(base){const digit=value%base;value=Math.floor(value/base);return digit}
 const last=take(12),first=take(12),moduleIndex=take(3),hue=take(360),langs=1+take(3),aspect=take(3),move=take(8),main=languageList[take(languageList.length)];
 if(value!==0)return null;
 const identity=0;
 const p={identity,seed:moduleIndex<<3,main,langs,second:langs>1?'Alt':'',files:1,tests:0,group:move>=6?3:move,
  hooks:move===6?4:0,reactive:move===7?4:0,deps:0,...countStats([])};
 p.deps=(aspect-traits(p).aspect+3)%3;
 return {...p,token,identity:'guest-'+token,guest:{hue,move,name:fighterName(first,last)}}
}
function codeFor(pair,level,side,target=0,classic=!!challenge?.classic,defaultsOnly=false){
 const ids=pair.map(cornerToken);
 if(ids[0]===ids[1])return '';
 const key=ids.join(ids.every(s=>s.length===1)?'':'.');
 const moves=pair.map(p=>{
  const suit=defaultsOnly||challenge?null:opt.outfits[p.identity]||p.suit;
  return p.ticketSkill??(suit?partList.special.indexOf(suit.special):null)
 });
 const suffix=classic||moves.every(m=>m==null)?'':'-'+moves.map((m,i)=>(m??(8+(pair[i].guest?.move??traits(pair[i]).move))).toString(16)).join('').toUpperCase();
 return (classic?'GF6-':'GF7-')+key+level+(side?'R':'L')+'-'+target+suffix
}
function parseTicket(value){
 const classic=/^GF6-/i.test(value.trim());
 const parts=/^GF[67]-([1-8]{2}|[A-Z1-9]{1,7}\.[A-Z1-9]{1,7})([0-2])([LR])-(\d{1,4})(?:-([0-9A-F]{2}))?$/.exec(value.trim().toUpperCase());
 if(!parts||Number(parts[4])>2380)return null;
 const ids=parts[1].split(parts[1].includes('.')?'.':'');
 const pair=ids.map(decodeCorner);
 if(ids[0]===ids[1]||pair.some(p=>!p))return null;
 if(parts[5]){
  if(classic)return null;
  for(let i=0;i<2;i++)pair[i]={...pair[i],ticketSkill:parseInt(parts[5][i],16)}
 }
 return {classic,pair,level:+parts[2],side:+(parts[3]==='R'),target:+parts[4]}
}
function dailyCode(day=new Date().toISOString().slice(0,10)){
 const h=hasher(day),i=h%8,j=(i+1+((h>>>8)%7))%8;
 return codeFor([featured[i],featured[j]],1,0,0,false,true)
}
function launchCode(code){
 if(/^GF7G-/i.test(code.trim()))return launchGhost(code.trim());
 const data=parseTicket(code);
 if(!data)return false;
 data.daily=code.toUpperCase()===dailyCode();challenge=data;
 if(el('codePanel').open)closeTicket();
 duel(data.side?'right':'solo');return true
}
function seededCPU(side){
 const code=show&&!boosted()&&['solo','right'].includes(mode)?codeFor(activePair(),difficulty(),playerSide()):'';
 if(!code)return Math.random;
 let state=hasher(code+'|'+rounds.length+'|'+side)%2147483646+1;
 return ()=>((state=state*16807%2147483647)/2147483647)
}
function challengeResult(){
 if(challenge?.ghost||challenge?.boss)return null;
 if(!show||!series.includes(2)||boosted()||!['solo','right'].includes(mode)||g.winner!==playerSide())return null;
 const i=playerSide(),key=codeFor(activePair(),difficulty(),i);
 if(!key)return null;
 const points=rounds.reduce((n,r)=>n+(r.winner===i?500+r.hp*3+Math.floor(r.clock/60)*4:0),0)+(rounds.length===2?300:0);
 const old=opt.records[key]||0;
 opt.records[key]=Math.max(old,points);save();
 return {points,record:points>old,best:opt.records[key],code:codeFor(activePair(),difficulty(),i,points)}
}
function openTicket(){
 el('ticket').value='';el('codeStatus').textContent='Today’s matchup  '+dailyCode()+'   •   Beat the demo  GF6-581L-1764';
 el('codePanel').showModal();el('ticket').focus()
}
function closeTicket(){el('codePanel').close();canvas.focus();pointer=null}
function playTicket(){if(!launchCode(el('ticket').value))el('codeStatus').textContent='Check the code. Example: GF6-121L-0'}
function setupTickets(){
 el('demoCode').onclick=()=>launchCode('GF6-581L-1764');
 el('exitCode').onclick=closeTicket;el('acceptCode').onclick=playTicket;
 el('ticket').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();playTicket()}}
}
function scoreCard(){
 const card=document.createElement('canvas');card.width=1080;card.height=1080;
 const prev=c;c=card.getContext('2d');
 try{
  const w=g.winner,f=g.p[w];
  rect(0,0,1080,1080,grad(0,1080,'#211438','#141128','#0e0c23'));
  for(let i=0;i<2;i++){
   const p=g.p[i],x=i?790:290;
   rect(x-232,150,464,535,p.shade,27,p.c,5);
   oval(x,395,186,186,ink,p.c,4);
   text(repoTitle(p.repo),x,197,24,milk,'center',4,422,true);
   fighter({...p,pose:i===w?'win':'idle',y:0},x,555,i?-1:1,1.84,1.02);
   slant(p.name.toUpperCase(),x,613,44,milk,7,411);
   text(p.super.toUpperCase(),x,654,23,p.light,'center',4,408,true)
  }
  slant('GIT FIGHTER',540,79,75,'#ffce49',9);
  rect(427,347,226,96,ink,20,milk,4);slant(series.join(' - '),540,395,63,milk);
  slant(repoAlias(f.repo)+' WINS',540,758,69,f.c,6,948);
  text((mode==='watch'?'CPU SHOWDOWN':mode==='local'?'LOCAL VERSUS':names[difficulty()].toUpperCase())+'   /   '+(boosted()?'EXHIBITION':'BALANCED')+'   /   '+setStats(w).best+' HIT COMBO',540,828,23,milk,'center',0,930,true);
  rect(60,878,960,148,ink,24,f.c,4);
  text(resultCode?'BEAT MY '+resultCode.points+'   /   ENTER RIVAL CODE':'REPO SHOWDOWN   /   FIRST TO TWO',540,923,25,milk,'center',0,904,true);
  slant(resultCode?resultCode.code:'CHALLENGE ACCEPTED?',540,978,47,mint,0,918)
 }finally{c=prev}
 const a=document.createElement('a');a.href=card.toDataURL('image/png');a.download='GitFighter-'+(resultCode?.code||'Score')+'.png';a.click()
}

let revealAt=-10,revealCorner=0,revealGain=0;
function reveal(i,gain){revealCorner=i;revealAt=sec;revealGain=gain}
function beams(x,y,t,p,r){
 if(t>=1||!opt.motion)return;
 at(x,y);c.globalAlpha=1-t;
 for(let j=0;j<18;j++){
  let a=tau*j/18,d=r*(.4+.65*t);
  line(Math.cos(a)*d,Math.sin(a)*d,Math.cos(a)*(d+20),Math.sin(a)*(d+20),j%2?p.light:p.c,4)
 }
 end()
}
function drawReveal(){
 const t=sec-revealAt;
 if(t>2.6)return;
 const x=revealCorner?1039:241,f=roster[8+revealCorner];
 beams(x,282,t,f,135);
 if(t<.68&&opt.motion)rect(x-154,154+t*369,308,4,f.light,2);
 rect(x-154,366,308,41,ink,10,f.c,2);
 text(revealGain?'+'+revealGain+' XP  /  LV '+f.rank:'READY  /  '+f.tag,x,386,18,mint,'center',0,280,true)
}
function animateDraft(){
 const prev=c,f=buildFighter(draft,opt.boost),t=opt.motion?sec-draftStart:2;
 c=el('preview').getContext('2d');
 try{
  c.clearRect(0,0,340,470);oval(170,168,153,153,ink,f.c,4);
  const q=clamp(t/.72,0,1);
  c.save();c.beginPath();c.rect(0,340*(1-q),340,340*q);c.clip();
  fighter({...f,pose:t<1.4?'win':'idle'},170,305,1,sec,.78);c.restore();
  if(q<1)rect(16,337*(1-q),308,5,mint,3);
  beams(170,168,t,f,134);
  rect(30,301,280,35,ink,9);
  text('LV '+f.rank+'  /  '+career(draft).xp%100+' OF 100 XP',170,318,20,mint,'center',0,262,true)
  const ready=clamp((t-.2)*1.6,0,1);
  for(const [j,k,v,ratio] of [[0,'SPD',+f.speed.toFixed(2),f.speed/8],[1,'PWR',f.power,f.power/20],[2,'RNG',f.reach,f.reach/290]]){
   const y=361+j*38;
   text(k,14,y,21,milk,'left',0,58,true);
   rect(75,y-8,178,16,ink,6);
   rect(75,y-8,Math.max(1,178*ratio*ready),16,f.c,6);
   text(v,328,y,21,f.light,'right',0,65,true)
  }
 }finally{c=prev}
}
function openRoster(i){
 selectSide=i;spot=Math.max(0,profileIndex(opt.pair[i]));spotTime=sec;
 go('roster');focusIndex=spot
}
function pickRoster(i){
 corner=selectSide;
 if(featured[i].identity===opt.pair[1-corner].identity&&featured[i].seed===opt.pair[1-corner].seed)swapCorners();
 else setCorner(featured[i]);
 reveal(corner,0)
}
function selectScreen(){
 stage(sec);rect(0,0,1280,720,'#110d29ed');
 slant('PICK YOUR FIGHTER',392,61,53,'#ffcf38',7,690);
 text((selectSide?'RIGHT':'LEFT')+' CORNER    /    8 PROJECTS    /    OFFLINE',392,113,18,milk,'center',0,702,true);
 for(let j=0;j<8;j++){
  let p=buildFighter(featured[j],opt.boost),x=125+(j%4)*181,y=260+Math.floor(j/4)*232;
  const on=hot(x,y,166,215,()=>pickRoster(j));
  if(on&&spot!==j){spot=j;spotTime=sec}
  at(x,y);rect(-83,-107,166,215,ink,15,on?'#ffcf38':p.shade,on?5:3);
  c.save();c.beginPath();c.roundRect(-79,-103,158,207,12);c.clip();
  rect(-80,-104,160,207,grad(-100,101,p.shade,'#241d48',ink));
  oval(0,-9,66,66,'#14112b99',p.c,2);
  fighter({...p,pose:on?'win':'idle'},0,47,1,sec,.38);
  rect(-82,49,164,61,ink);rect(-82,49,164,3,on?'#ffcf38':p.c);
  text(repoAlias(p.repo),0,71,18,milk,'center',0,146);
  text(p.repo.main+' / LV '+p.rank,0,93,13,p.light,'center',0,143,true);
  text('0'+(j+1),-62,-85,14,milk,'center',3);
  if(on)starMark(53,-84);
  c.restore();end()
 }
 const p=buildFighter(featured[spot],opt.boost),t=opt.motion?sec-spotTime:4;
 rect(792,32,451,648,ink,22,p.c,3);
 at(1017,0);
 text(repoTitle(p.repo),0,68,20,p.light,'center',0,404,true);
 oval(0,204,125,125,p.shade,p.c,2);
 arc(0,204,133,t*2,t*2+2.7,milk,3);
 const a=(t%3.6),pose=a<.42?'win':a>1.1&&a<1.5?'punch':a>1.6&&a<2?'kick':'idle';
 fighter({...p,pose,anim:11,life:16},0,335,-1,sec,.73);
 beams(0,204,t,p,127);
 slant(p.name.toUpperCase(),0,369,37,milk,0,396);
 text(p.super.toUpperCase()+'   /   '+p.dna.style.toUpperCase(),0,405,19,p.c,'center',0,411,true);
 text(p.rig.head.toUpperCase()+' / '+p.rig.body+' / '+p.rig.finish+' / '+p.rig.armour+' / '+p.rig.wear,0,432,16,milk,'center',0,406);
 for(const [j,name,value,ratio] of [[0,'SPEED',+p.speed.toFixed(2),p.speed/8],[1,'POWER',p.power,p.power/20],[2,'REACH',p.reach,p.reach/290]]){
  const y=470+j*32;
  text(name,-192,y,15,milk,'left',0,84,true);
  const q=opt.motion?1-(1-clamp((t-j*.08)*2,0,1))**3:1;
  for(let k=0;k<16;k++)rect(-107+k*14,y-8,11,16,k<Math.round(ratio*16*q)?p.c:'#372d53',3);
  text(value,190,y,17,p.light,'right',0,65,true)
 }
 const info=career(p.repo);
 text('LV '+p.rank+'   /   '+info.xp%100+' XP   /   '+info.wins+' WINS',0,578,17,mint,'center',0,395,true);
 xpBar(-191,596,382,info.xp,mint,0,t*1.6);
 text('BEST STREAK  '+info.best+'    /    '+info.sets+' SETS WON',0,640,15,milk,'center',0,400,true);
 end();
 btn(195,660,295,54,'BACK',lobby,ink,20);
 btn(550,660,380,54,'IMPORT PROJECT',()=>{lobby();openRepo(selectSide)},mint,21)
}
function starMark(x,y){sparkle(x,y,1.55,'#ffcf38')}
