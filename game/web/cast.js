'use strict';
function ear(x,y,a,p){
 at(x,y,a);path('M-15 5L-20 -64Q-22 -88 -6 -98Q3 -102 11 -92Q23 -80 18 -54L13 6Z',p.c,ink,6);
 path('M-8 -10L-11 -63Q-12 -86 0 -88Q13 -78 9 -51L6 -10Z',ink);
 path('M-3 -21L-4 -69L2 -74L4 -26Z',mint);line(-14,-73,-11,-84,milk,4);end()
}
function horn(x,y,s,p){
 at(x,y,0,s);
 path('M14 -26C-15 -61 -65 -33 -58 11C-51 53 4 53 13 19Q17 5 2 -2L-15 12Q-17 18 -25 11Q-33 2 -24 -5Q-15 -12 0 2L18 -4Z',p.shade,ink,7);
 path('M9 -23C-26 -57 -67 -18 -51 18Q-39 40 -12 33Q-41 25 -38 2Q-30 -29 4 -9Z',p.c);
 path('M-49 -11Q-34 -41 -8 -31Q-30 -30 -49 -11',milk);
 path('M-46 -25L-32 -14M-58 2L-35 3M-39 34L-31 20M-9 36L-14 18',null,ink,4);
 oval(-17,6,11,11,ink);oval(-17,6,6,6,mint);end()
}
function visor(p,x,y,scale,hit,win,t){
 at(x,y,0,scale);
 rect(-48,-25,96,55,ink,22);
 path('M-43 -4Q-42 -21 -23 -21H33L-39 9Z','#393662');
 for(let j of [-1,1]){
  at(24*j,-3,0,j,1);
  if(hit)path('M-6 -6L6 6M-6 6L6 -6',null,'#ff8080',5);
  else if(win||t%4<.12)path('M-8 0Q0 -11 8 0',null,milk,5);
  else if(p.id===4)path('M-11 -3L10 -10Q9 13 -6 5Z',p.light);
  else rect(-6,-10,13,20,p.light,6);
  end()
 }
 path(win?'M-12 8Q0 31 12 8Z':hit?'M-8 17L0 11L7 17':'M-8 11Q0 18 9 11',win?p.light:null,p.light,3);
 end()
}
function extraHead(p,t,hit,win,wind){
 const f=p.c,h=p.light,d=p.shade;
 if(p.id===2){
  for(let i of [-1,1]){
   at(i*34,-37,i*(.34+.11*Math.sin(5*t)));line(0,0,0,-56,ink,7);
   oval(0,-58,12,17,h,ink,5);end()
  }
  path('M-79 -34Q-68 -74 2 -65Q79 -72 86 -6L78 26L64 38L58 57L32 49L7 62L-10 53L-45 59L-53 41L-85 35L-73 10Z',milk,ink,6);
  path('M-75 -20Q-66 -66 -13 -63H25Q70 -60 80 -16L46 15L-44 17Z',f);
  path('M-3 -58L14 -41L30 -58L15 -60Z',h,ink,3);
  visor(p,21,0,1.18,hit,win,t);
  oval(-55,-2,32,38,d,ink,5);oval(-55,-2,23,28,f,ink,4);
  at(-55,-2,t*3);oval(0,0,12,12,ink);for(let j=0;j<3;j++){c.rotate(tau/3);oval(0,-15,5,6,h)}end()
 }else if(p.id===3){
  for(let j of [-1,1]){
   at(4+44*j,-7+j*7*Math.sin(t*5),j*.11+wind*.12,j<0?.8:.93,j<0?.8:.93);
   rect(-64,-51,128,108,d,18,ink,7);rect(-61,-48,122,79,f,16);
   rect(-66,-60,132,30,h,9,ink,6);rect(-35,-76,67,21,f,6,ink,5);
   for(let x=-54;x<42;x+=28)path('M'+x+' -55l12 20h12l-12 -20Z',ink);
   visor(p,4,2,1.09,hit,win,t+j*.35);
   for(let x=-28;x<=28;x+=14)rect(x,40,9,5,ink,2);end()
  }
 }else{
  path('M-65 -8L-107 -68L-51 -54L-49 -89L-3 -60L11 -90L39 -59Q86 -58 82 -2L96 23Q85 61 5 51L-32 61L-40 43L-91 50L-74 19L-108 7Z',f,ink,7);
  path('M-69 -31L-80 -49L-49 -38L-31 -49L-22 -34L32 -55L52 -41L34 -15Z',h);
  path('M-68 23L-19 28L83 17Q90 58 -26 43Z',milk);
  visor(p,21,-6,1.24,hit,win,t);
  oval(-54,-4,24,29,d,ink,5);path('M-45 -22L-66 1L-54 0L-60 16L-38 -8L-51 -7Z',h);
  for(let j=0;j<3;j++)oval(17+j*15,40,4,3,d)
 }
}
function head(p,t,hit,win,wind){
 if(p.id===6){
  // A white fox mask with articulated ears and a blossom over the headset.
  for(let j of [-1,1]){
   at(j*51,-33,j*(.26+.08*Math.cos(t*5+j)),j,1);
   path('M-37 -13Q-11 -64 26 -89Q42 -25 24 16Z',milk,ink,7);
   path('M-22 -11L20 -66Q29 -33 18 0Z',p.c,ink,4);end()
  }
  path('M-82 1Q-84 -65 4 -67Q82 -65 84 -4L99 12L77 16L90 34L59 34Q32 69 1 62Q-42 62 -61 39L-92 37L-80 19L-100 10Z',milk,ink,7);
  path('M-77 -12Q-67 -61 -5 -64Q60 -68 78 -20L48 -9L12 -31L-22 -9L-54 -16L-71 13Z',p.c);
  path('M-56 -45L2 -54L-22 -37L-4 -39L-37 -22Z',p.light);
  visor(p,16,4,1.18,hit,win,t);
  for(let j of [-1,1]){at(13+j*47,29,-j*.32);line(-7,0,6,0,p.c,5);end()}
  at(-61,-10,.08*Math.sin(t*4));for(let i=0;i<5;i++){c.rotate(tau/5);oval(0,-16,12,17,p.shade,ink,4);oval(0,-19,8,10,p.c)}
  oval(0,0,11,11,'#ffcc55',ink,4);sparkle(0,0,.7,milk);end();return
 }
 if(p.id===7){
  path('M-81 10Q-98 -79 -12 -89Q74 -95 81 -11',null,ink,24);
  path('M-81 10Q-98 -79 -12 -89Q74 -95 81 -11',null,p.c,10);
  rect(-79,-61,164,126,p.shade,43,ink,7);
  path('M-73 -12Q-74 -67 5 -62L47 -56Q80 -47 81 -17V10Q75 42 -9 42L-62 32Z',p.c);
  path('M-74 -24L-87 -60L-62 -55L-72 -80L-12 -67L16 -88L33 -64L74 -72L65 -47L87 -39L47 -23L19 -34L-20 -20Z','#242247',ink,6);
  path('M-58 -68L-21 -58L1 -68L-12 -46Z',p.light);
  visor(p,24,0,1.22,hit,win,t);
  path('M-21 33L11 36L24 44L37 36L65 30L43 59L14 68L-14 54Z',ink);
  for(let j=0;j<4;j++)rect(-1+j*11,42,5,7+j%2*6,p.c,2);
  rect(-96,-32,63,79,p.shade,21,ink,6);rect(-93,-27,49,67,p.c,19,ink,4);
  oval(-69,7,18,23,ink);
  for(let i=-1;i<2;i++){let h=7+6*Math.sin(t*9+i);line(-69+i*8,7-h,-69+i*8,7+h,mint,4)}
  return
 }
 if(p.id===5){
  at(0,0,.045*Math.sin(t*3));
  // A sprouted potato in a red sweatband and a riveted copper shell.
  path('M-85 12C-95 -26 -68 -83 -21 -82C18 -100 77 -67 82 -18Q101 31 52 58Q11 76 -41 60Q-82 52 -85 12Z',p.shade,ink,7);
  path('M-82 8Q-92 -17 -60 -60Q-41 -81 -19 -79Q19 -97 62 -52Q89 -23 76 11Q71 47 19 54Q-69 62 -82 8Z','#ec9e41');
  path('M-71 -28Q-55 -82 17 -78Q47 -75 61 -52Q-12 -80 -71 -28Z','#ffda72');
  at(-17,-78,Math.sin(t*6)*.11);
  path('M0 2Q-41 2 -38 -31Q-7 -33 0 -8Q11 -42 42 -36Q38 5 0 2Z','#97d74e',ink,6);
  path('M-20 -18L0 2L22 -24',null,'#35743d',4);end();
  path('M-74 -32L-118 -65L-110 -30L-92 -22L-121 -14L-103 4L-68 -12Z','#e7313c',ink,5);
  path('M-85 -35Q-8 -60 77 -42L82 -19Q-11 -34 -87 -9Z','#f03138',ink,5);
  path('M-80 -28Q-14 -51 73 -36',null,'#ff9362',4);
  at(17,-36,-.1);rect(-13,-9,26,18,milk,4);line(-5,0,4,0,'#e63639',4);end();
  for(let [x,y,r] of [[-56,22,7],[-68,4,5],[-16,-64,4],[42,-55,6],[6,51,4],[65,30,3]])oval(x,y,r,r*.74,'#a6582c');
  visor({...p,light:'#fff4ba'},18,8,1.08,hit,win,t);
  if(!hit&&!win)path('M-18 -5L1 0M33 0L51 -6',null,ink,6);
  oval(-70,7,16,20,p.c,ink,5);oval(-72,7,7,10,milk,ink,3);end();return
 }
 if(p.id>1)return extraHead(p,t,hit,win,wind);
 let B=p.id,f=p.c;
 if(!B){
  ear(22,-40,.16+.07*Math.sin(t*4),p);ear(-32,-39,-.6+.095*Math.cos(t*5)-wind*.36,p)
 }else{
  at(62,-9,0,-.83,.83);horn(0,0,1,p);end();
  path('M-37 -43L-54 -77L-15 -64L-18 -88L26 -58L52 -73L46 -42Z',f,ink,6)
 }
 at(0,0,0,B?1.11:1,1);
 path('M-75 9Q-85 -60 -24 -66L17 -66Q72 -63 78 -16L80 18Q81 52 42 58L-22 58Q-72 57 -75 9Z',p.shade,ink,7);
 path('M-72 5Q-81 -59 -23 -62L15 -62Q65 -61 74 -22L71 14Q66 36 6 40Q-62 44 -72 5',f);
 path('M-65 -25Q-56 -59 -12 -58L19 -58Q40 -56 52 -43L8 -48Q-42 -49 -65 -25',p.light);
 path('M-59 -36Q-48 -48 -31 -50',null,milk,5);
 path('M-33 33Q-19 53 32 48Q73 48 78 19L73 37Q61 58 28 55L-15 54Z',milk);
 path('M-39 1Q-37 -30 -7 -30L53 -30Q79 -30 81 -1L81 13Q74 43 35 42L-1 42Q-44 39 -39 1',ink,ink,6);
 path('M-35 -1Q-34 -27 -8 -27L58 -27Q75 -24 77 -5Q29 -20 -23 12L-34 15Z','#383358');
 if(B)path('M-49 -42L0 -39L36 -23L75 -39L76 -25L35 -11L-11 -25L-49 -26Z',p.c,ink,4);
 else{line(-28,-15,-19,-20,'#6f608f',4);line(-23,-8,-5,-19,'#6f608f',3)}
 let ec=hit?'#ff5867':B?'#ffdf62':mint;
 for(let i=0;i<2;i++){
  at(i?59:4,3,0,i?-1:1,1);
  if(hit)path('M-8 -7L7 8M7 -7L-8 8',null,ec,5);
  else if(win)path('M-10 2Q0 -14 10 2',null,ec,6);
  else if(t%3.53<.1)line(-7,0,7,0,ec,4);
  else if(B||wind)path('M-12 -10L10 -1Q11 13 0 11Q-11 10 -12 -10',ec);
  else{rect(-7,-12,14,25,ec,7);oval(-2,-7,2,4,milk)}
  if(!B&&!hit)line(-9,17,-1,17,'#fc67ac',4);end()
 }
 if(win)path('M16 13Q31 38 47 13Z',mint,mint,3);
 else if(hit)oval(33,22,6,6,ec);
 else path(B?'M21 22L39 22L47 17':'M20 18Q30 30 41 17',null,ec,4);
 if(B){
  horn(-47,-1,1.04,p);
  rect(-42,41,20,7,ink,2);rect(-16,45,9,5,ink,2)
 }else{
  oval(-63,4,25,31,p.shade,ink,6);oval(-68,3,18,23,milk,ink,4);oval(-69,3,11,15,f,ink,3);line(-72,8,-66,-3,milk,4);
  path('M-4 -61L10 -61L32 -34L18 -34Z',milk)
 }
 end()
}
function boot(p,x,y,a){
 at(x,y,a,p.id?1.15:1);
 rect(-20,-36,41,34,ink,10);rect(-17,-33,34,12,p.c,4);
 path('M-27 -3L-27 -17Q-28 -31 -15 -31L11 -27Q44 -27 45 -10L44 0H-24Z',p.c,ink,6);
 path('M4 -23Q34 -25 40 -11L14 -12Z',milk);
 rect(-28,-10,73,14,milk,5,ink,5);rect(-18,-6,19,6,p.shade,2);end()
}
function mitt(p,x,y,a,s){
 at(x,y,a,s,s);
 if(p.rig?.gloves){
  const style=p.rig.gloves;
  if(style==='frostbite')p={...p,c:'#52ffe5',light:'#efffff',shade:'#2391b9'};
  if(style==='piston')p={...p,c:'#ffcb46',light:milk,shade:'#d65b2c'};
  if(style==='starfall')p={...p,c:'#8c76fa',light:'#fff7bf'};
  if(style==='amp')for(let j=-1;j<=1;j++)path('M'+(j*18-7)+' -27l8 -26 9 26Z',milk,ink,4)
 }
 if(p.rig&&p.rig.armour!=='bare')rect(-67,-28,39,56,p.light,7,ink,6);
 rect(-52,-22,32,46,milk,9,ink,6);rect(-46,-18,7,36,p.shade,3);
 rect(-29,-36,66,70,p.shade,p.id?14:25,ink,6);rect(-27,-32,60,52,p.c,p.id?11:21);
 path('M-19 -10Q-19 -29 -4 -28H18L27 -18L-8 -18Z',p.light);
 line(-12,-22,-4,-25,milk,4);line(22,-6,34,-6,ink,3);line(21,8,34,8,ink,3);
 rect(-24,8,32,24,p.c,11,ink,5);line(-16,15,-9,15,p.light,3);
 if(p.rig?.gloves==='petal'){
  for(let j=0;j<5;j++){at(-4,-5,j*tau/5);oval(0,-11,7,10,'#ff688f',ink,2);end()}oval(-4,-5,6,6,'#ffcf38')
 }else if(p.rig?.gloves==='overdrive'){oval(-4,-6,19,19,ink,mint,3);sparkle(-4,-6,1.2,'#ffce49')}
 else if(p.rig?.gloves==='starfall')sparkle(0,-5,1.7,'#ffce49');
 else if(p.rig?.gloves==='frostbite')path('M-5 -23H9L-1 -8H11L-12 11L-6 -3H-17Z',milk);
 else if(p.rig?.gloves==='piston')for(let j=-1;j<=1;j++)line(j*12,-16,j*12+6,0,ink,6);
 else if(p.id){rect(-17,-10,28,12,ink,3);line(-12,-4,4,-4,mint,4)}else sparkle(0,-5,1,milk);
 end()
}
function modulePack(p,t){
 const bits=p.repo.seed>>>3;
 at(-73,-169,Math.sin(3*t)*.04);
 for(let j of [-1,1]){
  at(-14,j*15+Math.sin(6*t)*3,j*.27);
  if(bits%3===0){
   path('M0 -15L-85 -28L-65 2L-86 14L-14 25Z',p.shade,ink,5);
   path('M-9 -5L-68 -16L-50 -1L-61 7L-11 13Z',p.light)
  }else if(bits%3===1){
   rect(-54,-25,55,52,p.c,14,ink,5);oval(-43,1,16,21,p.light,ink,4);
   oval(-45,1,9,14,ink);line(-45,-6,-45,8,mint,4)
  }else{
   path('M-9 17Q-31 24 -53 5Q-81 -11 -65 -36L-35 -15L-17 -31L-12 -5Z',p.light,ink,5);
   path('M-19 8L-48 -4L-58 -19L-36 -8Z',p.c)
  }end()
 }end()
 if(p.repo.second){
  at(-119,-224+Math.sin(4*t)*9,Math.sin(t)*.09);
  rect(-24,-20,48,40,p.shade,9,ink,5);rect(-18,-16,36,22,ink,7);
  for(let j of [-1,1])oval(j*8,-5,3,5,p.light);
  rect(-15,10,30,5,mint,2);line(-10,24,10,24,p.light,3);end()
 }
}
function fighter(p,x,y,side,t,scale=1){
 if(p.rig)p={...p,id:bodies.indexOf(p.rig.body)};
 let B=[1,3,7,11,12,15].includes(p.id),k=p.pose,q=p.anim/(p.life||1),wave=Math.sin(t*(B?5:7)+B),walk=k==='walk'?Math.sin(p.steps):0;
 let down=k==='down',hit=k==='ouch'||down,win=k==='win',wind=k==='wind'?1-q:0;
 let kick=k==='kick'?Math.min(1,q*1.9):0;
 let punch=k==='punch'?Math.min(1,q*1.8):0,block=k==='guard'?1:0;
 let bob=wave*(B?3:5)+Math.abs(walk)*9+(win?Math.abs(wave)*21:0);
 let lean=punch*.25+kick*.15+(k==='dash'?.32:0)-wind*.22-(hit?.32*q:0),fall=down?clamp((1-q)*2.6,0,1):0;
 const pose=win&&p.rig?.pose;
 if(pose==='bow')lean+=.45;
 if(pose==='spin'&&opt.motion)side*=Math.cos(t*6);
 at(x,y,0,side*scale,scale);
 if(p.rig?.version&&hexDistance(p.c,ink)<140){
  c.shadowColor='#FFF8ED';c.shadowBlur=5*scale
 }
 oval(0,1,112,17,'#19113573');oval(0,2,78,9,'#191135aa');
 at(0,-(p.y||0),0,1,1);
 if(p.id===6){
  at(-25,-75,.13*Math.sin(t*6));
  path('M0 10Q-96 43 -147 -68L-125 -60L-138 -107Q-75 -120 -32 -63Z',p.c,ink,6);
  path('M-103 -101L-131 -103L-117 -51L-137 -60L-116 -34L-94 -34L-105 -51L-83 -57Z',milk);end()
 }
 if(p.id===7){
  at(-44,-119,-.35);
  rect(-71,-57,83,118,p.shade,14,ink,6);
  for(let j of [-1,1]){oval(-38,26*j,23,23,ink);oval(-38,26*j,15,15,p.c);oval(-38,26*j,9,9,ink)}end()
 }
 if(p.rig)rigBack(p);else if(p.repo)modulePack(p,t);
 if(p.rank>=2){
  const gold=p.rank>=5?'#ffce49':p.light;
  for(let j=0;j<(p.rank>=3?3:1);j++){
   const a=t*2.5+j*tau/3;
   arc(0,-140,146+5*Math.sin(4*t),a,a+.58,gold,3);
   sparkle(146*Math.cos(a),-140+146*Math.sin(a),1.2,gold)
  }
 }
 if(p.repo&&!p.rig?.version&&p.repo.level>=2)for(let j=0;j<8;j++)sparkle(111*Math.cos(j*.79+t),-142+116*Math.sin(j*.79+t),.8,p.light);
 at(-fall*44,-fall*39-Math.sin(fall*Math.PI)*95,-fall*1.51);
 if(p.id===2){
  at(-24,-154,.16*Math.sin(9*t));
  for(let j of [-1,1]){
   at(-23,0,j*.58);oval(-65,0,80,40,p.c,ink,6);oval(-94,0,32,24,p.light,ink,4);
   oval(-98,0,13,12,p.shade);line(-56,0,-10,0,ink,5);end()
  }end()
 }
 if(p.id===4){
  at(-45,-80,.12*Math.sin(6*t));path('M0 0Q-111 73 -106 -2Q-105 -57 -66 -34Q-47 -17 -70 -9',null,ink,32);
  path('M0 0Q-111 73 -106 -2Q-105 -57 -66 -34Q-47 -17 -70 -9',null,p.c,20);end()
 }
 for(let i of [-1,1]){
  let fx=i*(B?57:45)+walk*29*i,fy=-Math.max(0,walk*i)*24;
  if(i===1){fx+=kick*150;fy-=kick*106+(p.y>0?24:0)}
  else if(p.y>0)fy-=42;
  line(5,-80-bob,fx,fy-20,ink,35);line(5,-80-bob,fx,fy-20,'#454277',18);
  if(p.id===11&&!kick){
   rect(-111,-48,222,51,ink,24,p.light,4);
   for(let j=-2;j<=2;j++)oval(j*41,-22,15,15,p.shade,p.c,5)
  }else if(p.id===12){
   at(fx,fy);path('M-26 -33L57 -26L44 -16L78 -5L-29 1Z','#ffbd4a',ink,6);end()
  }else boot(p,fx,fy,walk*i*.2-(i===1?kick*.6:0))
 }
 at(lean*117,-101-bob+wind*12,lean);
 let front=82+punch*82-block*21-wind*35,up=-18-block*45-(win?(pose==='salute'?141:pose==='bow'?0:99):0);
 line(16,-9,front,up,ink,33);line(16,-9,front,up,'#585581',20);
 mitt(p,front,up,-.27-punch*-.25-win*.79,B?1.13:.91);
 if(p.id<8){at(-27,-19,.09*Math.sin(t*8));
 path('M7 -12Q-57 -28 -88 -8L-137 -14L-114 2L-137 19Q-69 24 -39 11L1 20Z',p.id===5?'#f0333d':B?'#ef4c44':mint,ink,5);
 path('M-114 12L-79 3L-45 6L-74 13Z',p.id===5?'#ffad37':B?'#ffba52':'#2fadc6');end()}
 at(0,0,0,B?1.22:1,1);
 rect(-50,-37,99,89,ink,29,ink,5);
 path('M-48 -24L-39 18L-18 37H32L50 8L43 -29Z',B?p.c:milk,ink,5);
 rect(-23,36,61,12,p.shade,4,ink,4);if(p.rig)bodyTrim(p);else branchMark(14,8,.76,B?milk:p.c);
 if(p.stripe){line(-46,27,41,-34,ink,17);line(-46,27,41,-34,milk,8)}end();
 at(3,-93+(B?5:0)+wave*2,-lean*.55+wave*.025+(hit?-.19:0));
 const headId=p.rig?heads.indexOf(p.rig.head):p.id;
 if(headId>=8)projectHead(p,t,hit,win);else head({...p,id:headId},t,hit,win,wind);
 if(p.repo&&!p.rig?.version){
  at(-58,33,-.1);rect(-21,-14,42,28,ink,6,p.light,2);if(side<0)c.scale(-1,1);text(p.repo.main,0,0,14,milk,'center',0,37);end();
 }
 {
  if(p.rank>=5)for(let i=-1;i<=1;i++)sparkle(i*34,-119+Math.sin(t*5+i)*6,1.2,milk);
  if(p.rank>=5)path('M-31 -72L-42 -108L-13 -93L1 -119L19 -92L42 -107L33 -72Z','#ffcf3c',ink,5)
 }end();
 let mx=-52+block*80-wind*28+punch*46,my=9-block*58-(win&&pose!=='salute'&&pose!=='bow'?109:0)+wave*5;
 line(-29,3,mx,my,ink,41);line(-29,3,mx,my,'#67527f',26);
 mitt(p,mx,my,-.64+wind*.5-win*.75,B?1.18:1);
 end();end();end();end()
}
