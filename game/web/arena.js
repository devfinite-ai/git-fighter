'use strict';
const roster=[
 {name:'Pip',tag:'RUSH',speed:6.2,reach:247,wind:18,power:14,super:'Rollback',c:'#ff539e',light:'#ffb6d8',shade:'#a12568'},
 {name:'Bront',tag:'HEAVY',speed:4.2,reach:272,wind:25,power:18,super:'Force Push',c:'#ffb727',light:'#ffeb72',shade:'#c94c21'},
 {name:'Spool',tag:'MOBILITY',speed:5.5,reach:251,wind:20,power:15,super:'Rebase',c:'#44e5b3',light:'#c1ffd4',shade:'#117889'},
 {name:'Mutex',tag:'TANK',speed:3.9,reach:282,wind:25,power:19,super:'Merge Lock',c:'#639aff',light:'#b9ecff',shade:'#4449b3'},
 {name:'Nix',tag:'RUSH',speed:7,reach:234,wind:17,power:13,super:'Build Break',c:'#ff654f',light:'#ffbc6a',shade:'#be2452'},
 {name:'Potato Man',tag:'ROASTER',speed:5,reach:258,wind:22,power:16,super:'Hot Potato',c:'#fe8531',light:'#ffe47b',shade:'#b84126'},
 {name:'Ashley',tag:'RUSH',speed:7.5,reach:246,power:14,super:'Cherry Pick',c:'#ff508a',shade:'#a42777',light:'#ffdbcf'},
 {name:'Michael',tag:'AMP',speed:5.6,reach:270,power:18,super:'Power Chord',c:'#23cddd',shade:'#3254aa',light:'#b7fff4'}
];
const kits=['Restore HP and strike','Smash through guard','Warp behind and kick','Pin their feet','Three quick bolts','Flaming meteor','Dash through a rival','Launch a bass wave'];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const types=['special','kick','punch','tap'];
const stepTime={punch:3,kick:6,grab:5,tap:5,special:6};
const recovery={punch:12,kick:21,grab:26,tap:19,special:22};
// The combat move has its own ID. A helmet or chassis cannot select an attack.
const skillOf=p=>p.skill??(p.dna?8+p.dna.move:p.id);
class Arena{
 constructor(ids=[6,7],wide=false,practice=false){
  this.p=ids.map((slot,i)=>({id:slot,...roster[slot],x:i?858:422,face:i?-1:1,y:0,vy:0,vx:0,velocity:0,hp:100,charge:100,cd:0,stun:0,dash:0,dashCd:0,windup:0,pose:'idle',anim:0,life:0,steps:0,combo:0,chain:0,queue:0,guard:false,parry:0,guardCd:0,pin:0,shotCd:0,burst:0,shield:0,assisted:false,airUsed:false,
   stats:{best:0,counters:0,blocks:0,hits:0}}));
  this.mode='free';this.t=0;this.age=0;this.count=0;this.freeze=0;this.practice=practice;this.wide=wide;this.events=[];this.loss='';this.shots=[];this.clock=60*60
 }
 pose(i,k,n){let p=this.p[i];p.pose=k;p.anim=p.life=n}
 emit(kind,i,v=0){this.events.push({kind,i,v,x:this.p[i].x})}
 end(i,why){
  this.winner=i;this.mode='ko';this.loss=why;this.t=76;
  this.shots=[];this.pose(1-i,'down',76);this.pose(i,'win',76);this.emit('ko',i)
 }
 move(i,m){
  let p=this.p[i],dir=clamp(m.walk||0,-1,1),oldGuard=p.guard;
  for(let k of ['anim','cd','dashCd','stun','chain','parry','guardCd','pin','shotCd','shield'])if(p[k]>0)p[k]--;
  if(!p.anim)p.pose='idle';
  if(!p.chain)p.combo=0;
  const free=!p.stun&&!p.windup&&(!p.cd||p.attack==='tap'&&p.cd<=16)&&!p.dash;
  p.guard=!!(free&&m.guard&&!p.y);
  if(p.guard&&!oldGuard&&!p.guardCd){p.parry=this.wide?11:7;p.guardCd=24}
  if(!p.guard)p.parry=0;
  if(free&&!p.guard&&!p.pin){
   if(m.jump){p.vy=16.6;p.vx=dir*(p.speed+8);this.emit('jump',i)}
   else if(m.dash&&!p.dashCd&&!p.y){p.dash=9;p.dashCd=30;p.vx=(dir||p.face)*20;this.emit('dash',i)}
  }
  if(p.dash){this.pose(i,'dash',4);p.dash--}
  else{
   let speed=(p.pin||p.stun||p.windup?0:p.speed+(p.y?3:0))*(p.guard?.24:p.cd&&!p.y?.3:1);
   p.vx+=(dir*speed-p.vx)*(p.y?.16:.49)
  }
  p.x+=p.vx+p.velocity;p.velocity*=.82;
  if(p.x<117||p.x>1163){
   if(Math.abs(p.velocity)>6){p.velocity*=-.42;this.emit('wall',i)}
   p.x=clamp(p.x,117,1163);p.vx=0
  }
  p.y+=p.vy;p.vy-=.89;
  if(p.y<=0){if(p.vy< -7)this.emit('land',i);p.y=p.vy=0;p.airUsed=false}
  if(!p.windup&&!p.stun&&p.anim<=3&&!p.dash){
   if(p.guard)this.pose(i,'guard',3);
   else if(p.y)this.pose(i,'jump',3);
   else if(Math.abs(p.vx)>.5){p.steps+=Math.abs(p.vx)*.062;this.pose(i,'walk',3)}
  }
 }
 face(){
  let [a,b]=this.p,d=b.x>=a.x?1:-1;
  if(Math.abs(b.y-a.y)<102&&Math.abs(b.x-a.x)<175){
   let x=clamp((a.x+b.x)/2,204.5,1075.5);a.x=x-d*87.5;b.x=x+d*87.5
  }
  if(!a.windup)a.face=d;if(!b.windup)b.face=-d
 }
 start(i){
  let p=this.p[i],kind=p.next;
  if(!p.queue||p.windup||p.stun||p.guard||p.dash>5)return;
  if(p.cd&&!(p.cancel&&((kind==='kick'&&p.attack==='punch')||(kind==='special'&&p.attack!=='special'))))return;
  if(kind==='tap'&&!p.y&&Math.abs(this.p[1-i].x-p.x)<222&&this.p[1-i].y<42)kind='grab';
  if(kind==='tap'&&p.shotCd||kind==='special'&&p.charge<100||p.y&&p.airUsed&&kind!=='special')return;
  p.queue=0;p.cd=p.dash=0;p.cancel=false;
  if(p.y)p.airUsed=true;
  p.alt=p.nextAlt;p.attack=kind;p.windup=stepTime[kind];
  if(kind==='special'){p.charge=0;this.emit('spend',i)}
  if(kind==='kick'||kind==='punch')p.velocity+=p.face*(kind==='kick'?4:2);
  this.pose(i,'wind',p.windup);this.emit('wind',i)
 }
 hit(i,dmg,push,lift,why,shot=null,grab=false,breaker=false){
  const a=this.p[i],p=this.p[1-i],d=shot?Math.sign(shot.dx):a.face;
  if(this.mode!=='free')return;
  if(p.shield&&!grab){p.shield=0;this.emit('block',1-i);this.freeze=2;return}
  if(p.guard&&!grab){
   if(p.parry&&(!shot||p.parry>(this.wide?11:7)-Math.max(2,(this.wide?11:7)-shot.returns))){
    p.stats.counters++;p.charge=Math.min(100,p.charge+24);
    this.emit('counter',1-i);this.freeze=3;p.parry=0;
    if(shot){shot.owner=1-i;shot.dx=-Math.sign(shot.dx)*Math.min(34,Math.abs(shot.dx)+4);shot.returns++;shot.x=p.x-d*95;shot.damage=Math.min(23,shot.damage+3);return true}
    a.stun=18;a.cd=a.windup=a.queue=0;a.velocity=-d*7;this.pose(i,'ouch',18);return
   }
   if(!breaker){this.emit('block',1-i);p.stats.blocks++;p.velocity=d*push*(.53-(p.dna?.bonus[1]||0)*.05);p.charge=Math.min(100,p.charge+9);this.freeze=2;return}
   this.emit('break',1-i)
  }
  a.combo=p.stun&&a.chain?a.combo+1:1;a.chain=31;
  a.stats.best=Math.max(a.stats.best,a.combo);a.stats.hits++;this.count++;
  if(a.combo>1)this.emit('chain',i,a.combo);
  if(!shot&&a.attack!=='special')a.cancel=true;
  if(!shot||shot.kind==='bolt')a.charge=Math.min(100,a.charge+11+(a.dna?.bonus[4]||0)+(a.dna?.aspect===2?4:0));
  const repeat=!shot&&why==='Jab'&&this.age-(a.jabTime??-100)<38;
  if(!shot)a.jabTime=why==='Jab'?this.age:-100;
  if(repeat){push=16;a.velocity=-d*12;dmg=4;a.cancel=false}
  let n=Math.max(3,Math.round(dmg*Math.max(.55,1-.13*(a.combo-1))));
  if(a.combo>1)n+=Math.floor((a.dna?.bonus[3]||0)/2);
  if(a.dna?.aspect===1&&why===a.super)push+=5;
  p.hp=Math.max(0,p.hp-n);p.charge=Math.min(100,p.charge+n*2);
  p.velocity=d*push;p.vy=lift||Math.max(0,p.vy);p.stun=repeat?6:lift?19:push<6?11:14;
  p.stun-=Math.floor((p.dna?.bonus[2]||0)/2);
  p.windup=p.cd=p.dash=p.parry=p.vx=p.combo=p.chain=0;p.guard=p.cancel=false;
  this.pose(1-i,'ouch',p.stun);this.emit('hit',1-i,n);this.freeze=push>11?5:3;
  if(!p.hp&&!this.practice)this.end(i,a.name+'  /  '+why)
 }
 fire(i,kind,damage,speed,radius,height=113){
  let p=this.p[i];
  this.shots.push({owner:i,x:p.x+p.face*114,y:p.y+height,dx:p.face*(speed+(p.dna?.aspect===0?3:0)),r:radius,kind,damage,returns:0,age:0,color:p.c});
  this.emit('send',i)
 }
 strike(i){
  let a=this.p[i],b=this.p[1-i],k=a.attack,d=a.face,air=a.y>20;
  a.cd=recovery[k]-(a.dna?.bonus[0]>>1);this.pose(i,k==='kick'?'kick':'punch',k==='kick'?16:11);
  if(k==='tap'){
   if(a.dna&&a.alt){
    if(a.repo.langs>=3){this.fire(i,'shard',5,18,17,54);this.fire(i,'shard',5,18,17,183)}
    else this.fire(i,'shard',9,22,19,60);
    a.shotCd=64;return
   }
   this.fire(i,'bolt',8,17,22);a.shotCd=48;return
  }
  if(k==='special'){
   this.pose(i,'punch',20);
   if(skillOf(a)>=8){
    const old=a.x,move=skillOf(a)-8;
    switch(move){
     case 0:
      a.vy=12;a.x=clamp(a.x+d*225,117,1163);this.face();this.pose(i,'kick',23);
      if(Math.abs(a.x-b.x)<310&&Math.abs(b.y-a.y)<166)this.hit(i,18,15,16,a.super);
      break;
     case 1:this.fire(i,'lock',23,22,40);break;
     case 2:this.fire(i,'shard',10,19,23,80);this.fire(i,'shard',10,15,23,174);break;
     case 3:
      a.x=clamp(a.x+d*245,117,1163);this.face();this.emit('slice',i,old);
      if(Math.abs(a.x-b.x)<301&&Math.abs(b.y-a.y)<136)this.hit(i,18,16,8,a.super,null,false,true);
      break;
     case 4:this.fire(i,'bass',22,21,47,74);break;
     case 5:a.burst=19;this.fire(i,'burst',5,20,22,96);break;
     case 6:
      a.x=clamp(a.x+d*Math.min(660,Math.abs(b.x-a.x)+196),117,1163);
      this.face();this.emit('slice',i,old);this.fire(i,'hook',22,21,31,121);break;
     case 7:a.shield=6;this.fire(i,'proxy',this.classic?14:16,19,32,107);break
    }
    return
   }
   switch(skillOf(a)){
    case 0:a.hp=Math.min(100,a.hp+14);a.x+=d*128;break;
    case 1:a.x+=d*120;break;
    case 2:a.x=clamp(b.x+d*184,117,1163);if(Math.abs(b.x-a.x)<130)a.x=b.x-d*179;break;
    case 3:this.fire(i,'lock',20,20,41);return;
    case 4:a.burst=19;this.fire(i,'burst',8,21,20,81);return;
    case 5:this.fire(i,'spud',21,15,50);return;
    case 6:{
     const old=a.x;
     a.x=clamp(a.x+d*540,117,1163);
     if((a.x-b.x)*d>=-85&&Math.abs(b.y-a.y)<145){
      this.hit(i,14,13,8,a.super);
      if(!a.stun)a.x=clamp(b.x+d*180,117,1163);else a.x=old
     }
     this.emit('slice',i,old);this.face();return
    }
    case 7:this.fire(i,'bass',19,22,53,87);return
   }
   a.x=clamp(a.x,117,1163);this.face();this.pose(i,skillOf(a)===2?'kick':'punch',19)
  }
  const kick=k==='kick',grab=k==='grab',sp=k==='special';
  let dx=(b.x-a.x)*a.face,dy=b.y-a.y;
  if(dx<0||dx>(grab?236:a.reach+(kick?57:sp?78:0))||dy>(grab?46:kick?99:141)||dy<-(kick?167:118)){
   this.emit('whiff',i);return
  }
  if(grab){this.hit(i,12,19,10,'Throw',null,true);this.emit('throw',i);return}
  if(sp){this.hit(i,[12,21,16][skillOf(a)],skillOf(a)===1?29:16,9,a.super,null,false,skillOf(a)===1);return}
  let strong=a.power>=18;
  this.hit(i,(kick?11:6)+(strong?(a.dna?1:2):0)+(air?3:0),kick?13:3,kick?7:0,air?'Jump strike':kick?'Kick':'Jab')
 }
 tick(moves){
  this.events=[];
  if(this.mode==='done')return;
  if(this.mode==='ko'){
   for(let p of this.p){if(p.anim)p.anim--;p.y=Math.max(0,p.y-12)}
   if(!--this.t)this.mode='done';return
  }
  for(let i=0;i<2;i++){
   const k=types.find(k=>moves[i][k]);let p=this.p[i];
   if(k){p.next=k;p.nextAlt=k==='tap'&&p.repo?.second&&moves[i].walk===-p.face;p.queue=9}
  }
  if(this.freeze){this.freeze--;return}
  this.age++;
  for(let i=0;i<2;i++)this.move(i,moves[i]);
  this.face();
  let ready=[];
  for(let i=0;i<2;i++){
   let p=this.p[i];
   if(p.dna?.bonus[5]&&!p.assisted&&p.hp<=35&&!p.stun){
    p.assisted=true;this.fire(i,'assist',4+p.dna.bonus[5],15,17,155);this.emit('assist',i)
   }
   if(p.burst&&!--p.burst)this.fire(i,'burst',skillOf(p)===13?5:8,21,19,78);
   else if(p.burst===10)this.fire(i,'burst',skillOf(p)===13?5:8,21,20,154);
   if(p.windup&&!--p.windup)ready.push(i);
   else this.start(i);
   if(p.queue)p.queue--
  }
  const [a,b]=this.p;
  if(ready.length===2&&[a,b].every(p=>['punch','kick','grab'].includes(p.attack)&&Math.abs(b.x-a.x)<=(p.attack==='grab'?236:p.reach+(p.attack==='kick'?57:0)))&&Math.abs(a.y-b.y)<75){
   this.emit('merge',0);this.freeze=4;
   for(let p of this.p){p.velocity=-p.face*10;p.cd=9;p.cancel=false}
  }else{
   // Resolve stationary casts before a crossing move, regardless of which corner casts.
   const priority=p=>p.attack!=='special'?0:[9,10,12,13,15].includes(skillOf(p))?2:1;
   ready.sort((i,j)=>priority(this.p[j])-priority(this.p[i]));
   for(let i of ready)if(!this.p[i].stun&&this.mode==='free')this.strike(i)
  }
  this.shots=this.shots.filter(s=>{
   if(this.mode!=='free')return false;
   s.age++;s.x+=s.dx;
   let b=this.p[1-s.owner];
   if(Math.abs(s.x-b.x)<s.r+66&&s.y+s.r>b.y+14&&s.y-s.r<b.y+230){
    let keep=this.hit(s.owner,s.damage,s.kind==='bolt'?8:s.kind==='burst'?4:17,s.kind==='bass'?12:0,s.returns?'Reflection':s.kind==='bolt'?'Pulse':this.p[s.owner].super,s,false,s.kind==='proxy');
    if(!keep&&s.kind==='lock'&&b.stun)b.pin=59;
    return !!keep
   }
   return s.x>0&&s.x<1280&&s.age<300
  });
  if(this.practice){
   for(let i=0;i<2;i++){let p=this.p[i];p.charge=100;if(!p.stun&&!this.p[1-i].chain)p.hp=100}
  }else if(this.mode==='free'&&--this.clock<=0){
   if(a.hp===b.hp){this.clock=600;this.emit('overtime',0)}
   else this.end(a.hp>b.hp?0:1,'Time • health lead')
  }
 }
}
// CPU samples visible positions and commits to a plan for several frames.
class Driver{
 constructor(level=0,random=Math.random){this.level=level;this.rand=random;this.wait=0;this.plan={};this.open=0}
 read(g,i){
  if(g.practice||g.freeze||g.mode!=='free'||g.age<55)return {};
  let p=g.p[i],b=g.p[1-i],l=this.level,r=this.rand,d=Math.abs(b.x-p.x),dir=p.face;
  if(p.stun){this.wait=0;this.retaliate=true;return {}}
  if(this.retaliate){
   this.retaliate=false;
   if(d<320&&r()<[.18,.49,.78][l]){
    this.wait=8;
    return this.plan={guard:true}
   }
  }
  if(this.wait-->0)return this.plan;
  this.wait=[16,10,6][l]+Math.floor(r()*[14,9,6][l]);this.plan={};
  if(p.windup||p.dash)return {};
  let close=d<p.reach+42,heavy=p.power>=18,rush=[0,4,6,8,11,14].includes(skillOf(p));
  let incoming=g.shots.some(s=>s.owner!==i&&Math.abs(s.x-p.x)<390&&(p.x-s.x)*s.dx>0);
  if(incoming&&r()<[.36,.65,.85][l])return this.plan=r()<.65?{guard:true}:{jump:true,walk:dir};
  if(p.cd&&!p.cancel)return {};
  if(g.age<86&&d>p.reach)return this.plan={walk:dir};
  if(close&&r()<[.10,.21,.29][l]&&!b.guard)return this.plan={guard:true};
  if(r()<[.27,.10,.035][l])return {};
  if(p.charge>=100&&r()<.42&&(close||skillOf(p)>=2))return {special:true};
  if(close){
   if(b.guard&&d<218)return {tap:true};
   if(p.cancel&&p.attack==='punch')return {kick:true};
   return d>p.reach||r()<(heavy?.62:.38)?{kick:true}:{punch:true}
  }
  if(!p.shotCd&&r()<(rush?.12:.38))return {tap:true,walk:p.dna&&r()<.35?-dir:0};
  this.plan={walk:dir};
  return {walk:dir,dash:d>398&&r()<.6,jump:d>360&&r()<.18}
 }
}
if(typeof module!=='undefined')module.exports={Arena,Driver,roster};
