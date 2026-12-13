'use strict';
let rounds=[],resultCode=null;
function resetSet(){habits=[0,0,0,0,0];clubNote='';series=[0,0];rounds=[];reward=null;resultCode=null}
function lobby(){
 challenge=null;show=true;resetSet();installPair(opt.boost);go('showdown')
}
function swapCorners(){opt.pair.reverse();save();lobby()}
function duel(m){resetSet();show=true;play(m)}
function recordRound(){
 series[g.winner]++;
 rounds.push({played:!!g.moved,winner:g.winner,hp:g.p[g.winner].hp,clock:g.clock,stats:g.p.map(p=>({...p.stats}))})
}
function setStats(i){
 return rounds.reduce((s,r)=>{
  const p=r.stats[i];
  s.hits+=p.hits;s.counters+=p.counters;s.best=Math.max(s.best,p.best);
  return s
 },{hits:0,counters:0,best:0})
}
function sideButtons(x,y,width){
 const half=(width-14)/2;
 for(let i=0;i<2;i++){
  const p=roster[8+i];
  btn(x+(i?1:-1)*(half+14)/2,y,half,55,i?'PLAY RIGHT':'PLAY LEFT',()=>duel(i?'right':'solo'),p.c,width>400?22:18)
 }
}
function setReport(){
 const win=g.winner,w=g.p[win];
 const peers=g.p.map(p=>repoAlias(p.repo)),totals=[setStats(0),setStats(1)];
 text('SET WINNER   /   '+(win?'RIGHT':'LEFT')+' CORNER',844,107,18,mint,'center',0,550,true);
 slant(peers[win]+' WINS!',844,164,60,w.c,0,562);
 const status=resultCode?((challenge?.target?(resultCode.points>challenge.target?'TARGET BEATEN':'TARGET '+challenge.target):resultCode.record?'NEW BEST':'BEST '+resultCode.best)+'   /   '+resultCode.points+' PTS   /   '+resultCode.code):w.name+'   /   '+(boosted()?'Exhibition':'Balanced');
 text(status,844,214,18,milk,'center',0,559,true);
 rect(564,244,560,78,'#282143',12);
 for(let i=0;i<2;i++){
  text(peers[i],i?1018:670,282,24,g.p[i].light,'center',0,171);
 }
 slant(series.join(' - '),844,282,40,milk,0,140);
 for(let [j,k,label] of [[0,'hits','HITS'],[1,'best','BEST COMBO'],[2,'counters','PARRIES']]){
  let y=355+j*40;
  text(label,844,y,17,milk,'center',0,200,true);
  for(let i=0;i<2;i++)text(totals[i][k],i?1018:670,y,24,totals[i][k]>totals[1-i][k]?mint:milk)
 }
 line(565,470,1123,470,'#45385f',3);
 btn(844,517,518,56,mode==='watch'?'WATCH AGAIN':'NEW SET',()=>duel(mode),mint,24);
 if(mode==='watch'){
  sideButtons(844,592,518);
  btn(297,677,302,44,'SHOWDOWN',lobby,ink,18)
 }else btn(844,592,518,55,'SHOWDOWN',lobby)
 if(clubNote)text(clubNote,844,628,15,mint,'center',0,565,true);
 if(['solo','right'].includes(mode))btn(297,583,354,45,'GET GHOST CODE',showGhost,ink,18);
 btn(297,mode==='watch'?616:647,354,49,resultCode?'SAVE CHALLENGE PNG':'SAVE SCORE PNG',scoreCard,'#ffce49',19)
}
function portrait(p,x,y,i,w=363){
 at(x,y);
 rect(-w/2,-228,w,470,'#090821',21,p.c,4);
 c.save();c.beginPath();c.roundRect(-w/2+4,-224,w-8,462,17);c.clip();
 rect(-w/2,-227,w,470,grad(-227,138,p.shade,'#262148','#18152e'));
 c.globalAlpha=.27;
 for(let j=-6;j<=6;j++)line(-293+j*56,91,-130+j*56,-184,p.c,22);
 c.globalAlpha=1;
 oval(0,-43,133,133,'#201b42a6',p.c,3);arc(0,-43,143,3.75,5.61,milk,2);
 rect(-w/2,-229,w,46,ink);text(repoTitle(p.repo),0,-204,19,milk,'center',0,w-36,true);
 c.save();c.translate(0,2);fighter({...p,pose:'idle'},0,84,i?-1:1,sec,.77);c.restore();
 rect(-w/2,87,w,165,ink);
 rect(-w/2,88,w,4,p.c);
 slant(p.name.toUpperCase(),0,120,35,milk,0,w-32);
 const data=career(p.repo);
 text('LV '+p.rank+'  /  '+p.repo.main+'  /  '+p.dna.style.toUpperCase()+'  /  '+(data.xp%100)+' XP',0,149,16,p.light,'center',0,w-30,true);
 xpBar(-w/2+28,163,w-56,data.xp,p.c,0,(sec-revealAt)*1.45);
 slant(p.super.toUpperCase(),0,192,24,p.c,0,w-22);
 text(moveHint(p),0,220,16,milk,'center',0,w-26);
 c.restore();end()
}
function exportCard(i){
 let card=document.createElement('canvas');card.width=900;card.height=1350;
 let prev=c;c=card.getContext('2d');
 try{
  c.lineJoin=c.lineCap='round';const p=roster[8+i];
  rect(0,0,900,1350,'#14112b');at(450,674,0,2.18);portrait(p,0,0,0);end();
  slant('GIT FIGHTER',450,87,81,'#ffcf38');text('REPO SHOWDOWN     /     '+(opt.boost?'EXHIBITION':'BALANCED'),450,1266,29,p.light);
  text(career(p.repo).wins+' WINS   •   '+p.repo.files.toLocaleString()+' FILES   •   '+p.repo.langs+' LANGUAGES',450,1219,24,milk,'center',0,800,true)
 }finally{c=prev}
 let a=document.createElement('a');a.download=roster[8+i].name+'-GitFighter.png';a.href=card.toDataURL('image/png');a.click()
}
function showdown(){
 stage(sec);rect(0,0,1280,720,'#110e2acb');
 slant('REPO SHOWDOWN',640,52,51,'#ffce49',7,480);
 text('FIRST TO TWO   /   '+(opt.boost?'REPO PERKS ON':'NO ACTIVITY BONUSES'),640,103,17,milk,'center',0,426,true);
 for(let i=0;i<2;i++)portrait(roster[8+i],i?1039:241,333,i);
 slant('VS',640,181,82,milk,10);sparkle(550,181,1.6,mint);sparkle(730,181,1.6,mint);
 sideButtons(640,267,334);
 btn(640,342,334,61,'WATCH CPUs',()=>duel('watch'),'#ffcc4b',26);
 btn(640,410,334,50,'LOCAL VERSUS',()=>duel('local'));
 btn(640,470,334,48,'SWAP SIDES',swapCorners);
 btn(640,530,334,48,opt.boost?'EXHIBITION':'BALANCED',()=>{opt.boost=!opt.boost;installPair(opt.boost);save()},ink,21);
 btn(640,589,334,47,'CPU   /   '+names[opt.level].toUpperCase(),change,ink,20);
 for(let i=0;i<2;i++){
  let x=i?1039:241;
  btn(x-76,612,205,50,'ROSTER',()=>openRoster(i),roster[8+i].c,21);
  btn(x+109,612,138,50,'IMPORT',()=>openRepo(i),ink,18);
  btn(x,668,356,40,'SAVE PNG CARD',()=>exportCard(i),ink,17)
 }
 text(opt.boost?'History adds perks':'Win a set to level up',640,629,15,mint);
 btn(640,667,265,44,'MAIN MENU',menu,ink,19);
 btn(122,49,177,43,'DAILY DUEL',()=>launchCode(dailyCode()),'#ffce49',18);
 btn(297,49,147,43,'RIVAL CODE',openTicket,ink,16);
 drawReveal();
 if(!savedOK)text('Storage unavailable • session only',640,713,13,milk)
}
