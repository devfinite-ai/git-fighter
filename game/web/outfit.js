'use strict';
// Rig identifiers are visual only. Never change the combat ID to draw a different helmet.
const heads='lop ram moth duo spark spud blossom phones halo twin crest stack bill plume bubble quill'.split(' ');
const bodies='runner heavy weaver tank rush roaster pilot amp orbit spring jet crawler barrel slipstream vessel digger'.split(' ');
const finishes='enamel lacquer steel alloy ceramic copper'.split(' ');
const shell={JS:[8,10,0],TS:[9,13,1],Vue:[9,13,1],C:[11,3,2],'C++':[12,1,3],Python:[14,2,4],Rust:[15,4,5]};
function projectRig(p){
 const i=featured.findIndex(x=>p.slug&&p.slug.toLowerCase()===x.slug.toLowerCase()&&!p.lab);
 const language=i>=0?featured[i].main:p.materialLang||p.main;
 const seed=p.shape??p.seed,family=shell[language]||[seed%16,(seed>>>8)%16,0];
 const n=i>=0?i+8:family[hasher(p.secondaryLang||'',seed)%2];
 return {body:bodies[n],head:heads[i>=0?n:(seed>>>9)%16],finish:finishes[family[2]],
  armour:!p.tests?'bare':5*p.tests>=p.files?'plates':'bracers',
  wear:p.years>=8?'patina':p.years>=2?'rubbed':'clean'}
}
function explainRig(p){
 const r=projectRig(p);
 return [(p.materialLang||p.main)+' → '+r.body+' / '+r.finish+' • '+r.head+' head',
  p.tests+' test paths in '+p.files+' files → '+r.armour,
  p.years==null?'Age unavailable • clean':p.years+' years at revision → '+r.wear].join('   •   ')
}
function projectHead(p,t,hit,win){
 const h=p.rig.head,F=p.c,L=p.light,S=p.shade;
 if(h==='halo'){
  oval(0,-102,81,20,null,ink,18);oval(0,-102,81,20,null,L,9);
  oval(70*Math.cos(t*2),-102+19*Math.sin(t*2),13,13,mint,ink,4)
 }
 if(h==='twin')for(let s of [-1,1])ear(s*31,-37,s*.3,p);
 if(h==='crest')path('M-49 -26L-26 -153L8 -56L42 -34L98 -6L51 4Z',F,ink,7);
 if(h==='stack')for(let s of [-1,1]){
  rect(51*s-14,-102,28,77,S,3,ink,6);rect(51*s-22,-104,44,18,L,4,ink,6)
 }
 if(h==='bill')path('M-44 -37L-62 -94L-21 -72L-17 -105Q25 -81 29 -28Z',F,ink,6);
 if(h==='plume')path('M-9 -34Q-60 -115 -111 -103Q-159 -99 -155 -157Q-211 -57 -54 -16Z',F,ink,7);
 if(h==='bubble'){
  rect(-24,-98,48,73,L,5,ink,6);rect(-40,-104,80,23,F,6,ink,6);
  for(let j=0;j<3;j++)oval(54+j*21,-88-j*23+Math.sin(t*3+j)*5,9+j*2,9+j*2,L,ink,4)
 }
 if(h==='quill')path('M-52 42L-162 7L-114 -8L-175 -68L-96 -56L-127 -122L-39 -78L-33 -126L28 -44Z',F,ink,7);
 if(h==='stack'){
  rect(-92,-47,184,107,S,12,ink,7);rect(-86,-42,172,73,F,6);
  for(let j=-2;j<=2;j++)rect(j*23-6,39,12,10,L,2)
 }else if(h==='bubble'){
  path('M-23 -63L-86 21Q-109 61 -51 62H57Q99 62 84 24L24 -63Z',F,ink,7);
  path('M-68 33H68L79 46H-79Z',L)
 }else{
  oval(0,-2,h==='twin'?62:78,66,S,ink,7);oval(0,-10,h==='twin'?60:75,55,F);
  path('M-52 -34Q-32 -64 22 -57L-16 -45Z',L)
 }
 visor(p,9,0,h==='bubble'?.87:1.02,hit,win,t);
 if(h==='bill'){
  path('M23 16L151 21Q141 61 31 53Q1 51 23 16Z','#ffcb4f',ink,6);
  line(49,36,135,35,'#bd641f',4)
 }
 if(p.rig.wear!=='clean')for(let j=0;j<(p.rig.wear==='patina'?4:2);j++)line(-44+j*10,34,-52+j*10,44,j%2?S:milk,4)
}
function rigBack(p){
 const b=p.rig.body;
 if(b==='jet'){
  path('M-14 -91L-190 -258L-156 -177L-62 -133L-184 -165L-125 -102Z',p.c,ink,6);
  path('M-57 -135L-159 -223L-144 -188Z',p.light)
 }
 if(b==='spring')path('M-36 -110L-101 -34L-25 -56L7 -30L72 -48L36 -106Z',p.shade,ink,7);
 if(b==='slipstream')path('M13 -173Q-104 -125 -198 -182Q-178 -137 -92 -127Q-155 -103 -189 -126Q-136 -65 -18 -118Z',p.c,ink,6);
 if(b==='barrel')path('M-28 -133L-154 -168L-108 -118L-151 -120L-67 -62Z',p.shade,ink,6);
 if(b==='digger')path('M-31 -97L-158 -152L-110 -159L-144 -192L-34 -174Z',p.shade,ink,6)
}
function bodyTrim(p){
 const r=p.rig,col=['#e5eaff','#8affdd','#95abbf','#c9a2ff','#fff5d5','#f69a63'][finishes.indexOf(r.finish)];
 if(r.body==='crawler'||r.body==='barrel')rect(-72,-39,144,78,p.shade,r.body==='barrel'?33:6,ink,6);
 if(r.body==='vessel')path('M-32 -50L-93 35Q-83 60 81 41L37 -50Z',p.c,ink,6);
 if(r.armour==='plates')path('M-67 -39L0 -13L67 -39L42 14L0 39L-42 14Z',col,ink,5);
 oval(0,2,23,23,col,ink,5);branchMark(1,1,.63,ink);
 if(r.wear==='patina')for(let j=0;j<3;j++)line(-45+j*8,-18,-54+j*8,-3,'#625071',4)
}
