'use strict';
const dayNumber=()=>Math.floor(Date.now()/86400000);
let habits=[0,0,0,0,0],clubNote='',selectedPart=0,category=2;
const rewards=['overdrive','Dusk','spin','Comet'];
const bossWeek=()=>Math.floor((dayNumber()+3)/7);
function markDaily(day=dayNumber()){
 const last=opt.daily;
 if(last&&last.day>=day)return;
 const gap=last?day-last.day:0,skip=gap===2&&!last.wait,kept=gap===1||skip;
 opt.daily={day,streak:kept?last.streak+1:1,wait:skip?6:kept?Math.max(0,last.wait-1):0}
}
function clubResult(){
 if(!['solo','right'].includes(mode))return;
 if(challenge?.daily&&rounds.some(r=>r.played)){markDaily();clubNote='DAILY DUEL  /  '+opt.daily.streak+(opt.daily.streak===1?' DAY':' DAYS')}
 if(challenge?.boss&&g.winner===playerSide()){
  const reward=challenge.boss;
  if(!opt.parts.includes(reward))opt.parts.push(reward);
  clubNote='COLLECTED  /  '+reward.toUpperCase()
 }
 save()
}
function club(){
 stage(sec);rect(0,0,1280,720,'#15112ddc');
 slant('ROOFTOP CLUB',640,86,69,milk);
 const week=bossWeek(),j=week%8,boss=featured[j],prize=rewards[week%4];
 const complete=opt.daily?.day===dayNumber();
 for(let i=0;i<2;i++){
  const x=i?914:366;
  rect(x-251,149,502,422,ink,21,i?'#ffcf46':mint,3);
  slant(i?'WEEKLY BOSS':'DAILY DUEL',x,206,42,i?'#ffcf46':mint);
  const opponent=i?boss:parseTicket(dailyCode()).pair[1];
  fighter({...buildFighter(opponent),pose:'idle'},x,429,-1,sec,.59);
  text(i?repoAlias(boss)+'  /  '+prize.toUpperCase():(opt.daily?.streak||0)+' DAYS  /  '+(complete?'COMPLETE':'PLAY ONE SET'),x,458,21,milk);
  text(i?'Win the set. Reward returns in four weeks.':'One missed day forgiven. Resets at 00:00 UTC.',x,492,16,milk);
  btn(x,543,326,49,i?'CHALLENGE BOSS':complete?'PLAY AGAIN':'PLAY DUEL',()=>{
   if(i){challenge={pair:[featured[(j+3)%8],boss],side:0,level:2,boss:prize};duel('solo')}
   else launchCode(dailyCode())
  },i?'#ffcf46':mint,22)
 }
 btn(443,645,330,55,'BACK',menu);btn(837,645,330,55,'COLLECTION',openCollection)
}
function observe(m){
 habits[0]++;
 const p=g.p[playerSide()],other=g.p[1-playerSide()];
 if(m.guard)habits[1]++;
 if(m.jump)habits[2]++;
 if(m.tap&&Math.abs(p.x-other.x)<222)habits[3]++;
 if(m.special)habits[4]++
}
function ghostCode(suit,data){
 const choices=Object.entries(partList).map(([k,v])=>v.indexOf(suit[k]).toString(16)).join('');
 const bands=data.slice(1).map((v,i)=>clamp(Math.round(v/Math.max(1,data[0])*(i?300:9)),0,9)).join('');
 const body=(choices+suit.colours.map(c=>c.slice(1)).join('')+bands).toUpperCase();
 return 'GF7G-'+body+'-'+hasher(body).toString(16).toUpperCase()
}
function readGhost(value){
 const parts=/^GF7G-([0-9A-F]{27})([0-9]{4})-([0-9A-F]{1,8})$/.exec(value.toUpperCase());
 if(!parts||hasher(parts[1]+parts[2])!==parseInt(parts[3],16))return null;
 const suit={name:'Ghost',version:1,colours:parts[1].slice(9).match(/.{6}/g).map(c=>'#'+c)};
 let j=0;
 for(const [k,choices] of Object.entries(partList)){
  const v=choices[parseInt(parts[1][j++],16)];if(!v)return null;suit[k]=v
 }
 return {suit,bands:[...parts[2]].map(Number)}
}
function showGhost(){
 const f=g.p[playerSide()],s=f.rig?.version?f.rig:baseSuit(f);
 openTicket();el('ticket').value=ghostCode(s,habits);
 el('codeStatus').textContent='Copy this code to share your look and play habits. No names, history or source.';
 el('ticket').select()
}
function launchGhost(code){
 const ghost=readGhost(code);if(!ghost)return false;
 const rival={...featured[2],identity:'ghost',slug:'',guestSuit:ghost.suit};
 const mine=opt.pair[0],you={...mine,guestSuit:opt.outfits[mine.identity]||mine.suit};
 challenge={pair:[you,rival],ghost:ghost.bands,level:1,side:0};
 if(el('codePanel').open)closeTicket();duel('solo');return true
}
function imitate(plan,p,b,bands){
 if(p.stun||p.windup||p.cd||g.age%12||g.freeze)return plan;
 const r=cpu.rand,near=Math.abs(b.x-p.x)<222;
 if(near&&r()<bands[2]/12)return {tap:true};
 if(p.charge===100&&r()<bands[3]/12)return {special:true};
 if(r()<bands[1]/16)return {jump:true,walk:p.face};
 if(near&&r()<bands[0]/10)return {guard:true};
 return plan
}
el('follow').onclick=()=>{
 if(!draft?.slug)return;
 const f=roster[opt.pick],book=ledgerFor(draft);
 if(Number.isSafeInteger(draft.stats[2]))book.count=Math.max(book.count??0,draft.stats[2]);
 book.attempt=Date.now();
 opt.link={slug:draft.slug,lab:!!draft.lab,id:draft.identity,owner:ownerKey(f),name:f.name,profile:f.repo||null};
 save();closeRepo();menu()
};
async function checkLinked(){
 const link=opt.link;
 if(!link)return;
 const p={identity:link.id},book=ledgerFor(p),now=Date.now();
 if(now-book.attempt<86400000||book.retry>now)return;
 let parsed;
 try{parsed=parseRemote((link.lab?'gitlab.com/':'github.com/')+link.slug)}catch{return}
 book.attempt=now;save();
 const url=link.lab?'https://gitlab.com/api/v4/projects/'+encodeURIComponent(parsed.slug)+'/merge_requests?state=merged&per_page=1':
  'https://api.github.com/search/issues?per_page=1&q='+encodeURIComponent('repo:'+parsed.slug+' is:pr is:merged');
 const control=new AbortController(),timer=setTimeout(()=>control.abort(),4500);
 try{
  const response=await fetch(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:control.signal});
  if(!response.ok){
   const delay=response.headers.get('Retry-After'),reset=Number(response.headers.get('X-RateLimit-Reset'))*1000;
   book.retry=Math.max(reset||0,Number(delay)?now+Number(delay)*1000:Date.parse(delay)||0);save();return
  }
  const data=link.lab?null:await response.json();
  const total=link.lab?response.headers.get('X-Total'):data.incomplete_results?null:data.total_count;
  if(total==null||total===''||!Number.isSafeInteger(+total)||+total<0||+total>1e8||link!==opt.link)return;
  const previous=book.count,from=career({identity:link.owner}).xp;
  const gain=syncProfile({...p,stats:[null,null,+total]});
  if(gain){
   if(screenName==='title')installPair();
   opt.reveal={...link,from,gain,merges:+total-previous};
   reportTime=sec;
   if(screenName==='title'&&!panel.open&&!el('studio').open&&!el('codePanel').open)go('away')
  }
  save()
 }catch{/* Offline play is always available. */}finally{clearTimeout(timer)}
}
function unlink(){opt.link=null;save()}
function linkedFighter(owner){
 const current=roster.find(p=>ownerKey(p)===owner);
 if(current)return current;
 const stored=opt.reveal?.profile||featured.find(p=>p.identity===owner);
 return stored?buildFighter(stored):null
}
function awayScreen(){
 const r=opt.reveal,total=r.from+r.gain,rank=rankOf(total),f=linkedFighter(r.owner);
 if(!f){opt.reveal=null;save();openCollection();return}
 const gloves=rankOf(r.from)<8&&rank>=8?'starfall':rankOf(r.from)<4&&rank>=4?'frostbite':'';
 stage(sec);rect(0,0,1280,720,'#18102b85');path('M0 0H793L655 720H0Z',ink);
 text(r.name+'   /   '+r.slug,69,84,21,mint,'left',0,566,true);
 slant('SINCE YOU WERE',348,165,64,milk,0,572);slant('AWAY',212,250,100,'#ffdb58');
 text(r.merges+' new merge'+(r.merges===1?'':'s'),70,331,26,milk,'left');text('+'+r.gain+' XP',626,331,32,mint,'right');
 text('LEVEL '+rank,70,401,32,milk,'left');text(total%100+' / 100 XP',626,401,22,milk,'right');
 xpBar(70,436,556,total,mint,r.from,(sec-reportTime)/.85);
 text(gloves?'Your new gloves are ready to try on.':'Progress saved on this device.',70,491,21,milk,'left');
 const preview={...f,pose:'win',rank,rig:{...(f.rig||baseSuit(f)),...(gloves?{gloves}:{})}};
 fighter(preview,983,543,1,sec,1.19);slant(gloves?gloves.toUpperCase():r.name.toUpperCase(),980,606,46,'#ffdb58',8,450);
 function done(){opt.reveal=null;save();menu()}
 btn(226,581,314,63,gloves?'TRY '+gloves.toUpperCase():'EDIT FIGHTER',()=>{
  done();openEditor(f);if(gloves)changePart('gloves',gloves)
 },mint,24);
 btn(517,581,222,63,'PLAY NOW',()=>{done();play()});
 btn(248,664,354,40,'TURN OFF CHECKS',()=>{unlink();done()},ink,16)
}

const palettes={
 Sunrise:['#FF477D','#5BFFE1','#FFF8ED'],Lagoon:['#29D9FA','#FFE77D','#274599'],Arcade:['#CC61F3','#87FBFF','#6731AA'],
 Dusk:['#6352BE','#FFA8D6','#393063'],Comet:['#FF8740','#CCFF96','#C6345D']
};
const slots=['head','body','gloves','colours','voice','pose'];
function openCollection(){installPair();category=2;selectedPart=0;go('collection');focusIndex=6}
function collection(){
 const k=slots[category],pool=k==='colours'?Object.keys(palettes):partList[k];
 const f=roster[opt.pick],s=f.rig?.version?copySuit(f.rig):baseSuit(f);
 const has=v=>k==='colours'?!rewards.includes(v)||opt.parts.includes(v):available(k,v);
 const active=v=>k==='colours'?palettes[v].join()===s.colours.join():s[k]===v;
 const preview=v=>dress(f,{...s,[k]:k==='colours'?palettes[v]:v});
 rect(0,0,1280,720,grad(0,720,'#12102a','#382471','#191432'));
 rect(0,0,1280,93,ink);slant('COLLECTION',232,49,53,milk,0,392);
 text(pool.filter(has).length+' OF '+pool.length+'   /   '+f.name.toUpperCase(),1226,47,23,mint,'right',0,530,true);
 slots.forEach((name,i)=>btn(111+i*147,134,140,47,['HEADS','BODIES','GLOVES','COLOURS','VOICES','POSES'][i],()=>{
  category=i;selectedPart=0;pointer=null;focusIndex=6
 },category===i?'#ffdb58':ink,17));
 const dense=pool.length>6,w=dense?178:246,h=dense?109:213,cols=dense?4:3;
 pool.forEach((v,i)=>{
  const x=44+w*(.5+i%cols),y=173+h*(.5+Math.floor(i/cols));
  const on=hot(x,y,w-10,h-9,()=>{selectedPart=i;focusIndex=6+pool.length;pointer=null});
  if(on)selectedPart=i;
  const model=preview(v);
  at(x,y);rect(-w/2+6,-h/2+5,w-12,h-10,ink,12,on?'#ffdb58':'#645896',on?4:2);
  if(!has(v))c.globalAlpha=.48;
  if(k==='gloves')mitt(model,0,-18,-.47,1.45);
  else if(k==='head'){
   at(0,-5,0,.38);const id=heads.indexOf(v);
   if(id>=8)projectHead(model,0,false,false);else head({...model,id},0,false,false,0);end()
  }else if(k==='colours')palettes[v].forEach((col,j)=>rect(-87+j*60,-61,53,87,col,8));
  else fighter({...model,pose:k==='pose'?'win':'idle'},0,dense?13:44,1,0,dense?.2:.4);
  c.globalAlpha=1;
  text(v.toUpperCase(),0,h/2-26,17,milk,'center',0,w-25);
  if(active(v)||!has(v))text(active(v)?'ON':v==='frostbite'?'LV 4':v==='starfall'?'LV 8':'BOSS',-w/2+15,-h/2+23,13,mint,'left',3,64,true);
  end()
 });
 const v=pool[selectedPart],p=preview(v);
 rect(801,178,437,421,ink,18,'#605690',2);
 oval(1020,352,144,144,'#2d2353','#7f6bcf',2);
 fighter({...p,pose:k==='pose'?'win':'idle'},1020,478,1,opt.motion?sec:0,.78);
 slant(v.toUpperCase(),1020,526,38,mint,0,405);
 const hint=has(v)?(active(v)?'Equipped':'Fits every fighter'):v==='frostbite'?'Reach level 4':v==='starfall'?'Reach level 8':'Weekly boss • '+((rewards.indexOf(v)-bossWeek()%4+4)%4||'this')+' week';
 text(hint,1020,567,19,milk,'center',0,382);
 rect(0,626,1280,94,ink);
 btn(1020,670,418,56,has(v)?'EQUIP ON '+f.name.toUpperCase():'HOW TO EARN',()=>{
  if(!has(v)){go('club');return}
  openEditor(f);remember();edit.s[k]=k==='colours'?[...palettes[v]]:v;edit.field=k;fields();describe('Preview equipped. Save & fight to keep it.')
 },mint,23);
 btn(117,670,160,53,'BACK',menu,ink,20);btn(369,670,294,53,'DAILY & WEEKLY',()=>go('club'),ink,19);
 if(opt.link)btn(649,670,238,53,'TURN OFF CHECKS',unlink,ink,16)
}
