'use strict';
const canvas=document.querySelector('canvas'),pen=canvas.getContext('2d',{alpha:false});
let c=pen;
const ink='#161330',milk='#fff6d8',mint='#71ffe0',tau=Math.PI*2;
function paint(fill,s,w){if(fill){c.fillStyle=fill;c.fill()}if(s){c.lineWidth=w;c.strokeStyle=s;c.stroke()}}
function rect(x,y,w,h,f,r=0,s=null,b=3){c.beginPath();c.roundRect(x,y,w,h,r);paint(f,s,b)}
function oval(x,y,w,h,f,s,b=4,a=0){c.beginPath();c.ellipse(x,y,w,h,a,0,tau);paint(f,s,b)}
function path(d,f,s,w=4){let p=new Path2D(d);if(f){c.fillStyle=f;c.fill(p)}if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke(p)}}
function line(x,y,u,v,f,w=3){c.beginPath();c.moveTo(x,y);c.lineTo(u,v);paint(null,f,w)}
function arc(x,y,r,a,b,s,w){c.beginPath();c.arc(x,y,r,a,b);paint(null,s,w)}
function grad(y,h,...colors){let g=c.createLinearGradient(0,y,0,h);colors.forEach((f,i)=>g.addColorStop(i/(colors.length-1),f));return g}
function at(x,y,a=0,s=1,v=s){c.save();c.translate(x,y);c.rotate(a);c.scale(s,v)}
function end(){c.restore()}
function text(t,x,y,size,f=milk,align='center',edge=0,max=1200,mono=false){
 c.font=mono?'bold '+size+'px Consolas,monospace':'1000 '+size+'px "Arial Black",Arial,sans-serif';
 c.textAlign=align;c.textBaseline='middle';if(edge){c.lineWidth=edge;c.strokeStyle=ink;c.strokeText(t,x,y,max)}c.fillStyle=f;c.fillText(t,x,y,max)
}
function slant(t,x,y,n,f=milk,b=0,max=1200){at(x,y);c.transform(1,0,-.15,1,0,0);text(t,0,0,n,f,'center',b,max);end()}
function spud(x,y,s=1,hot=false,a=0){
 at(x,y,a,s);
 if(hot){
  path('M-21 13Q-43 1 -27 -29L-19 -14Q-18 -42 -5 -50Q-4 -31 7 -30L17 -60Q44 -22 28 5L22 19Z','#ff4e22',ink,4);
  path('M-22 0Q-25 -15 -15 -23L-11 -14L-3 -34L6 -20L18 -38Q33 -5 13 10Z','#ffdf44')
 }
 path('M-26 5C-30 -12 -17 -23 -3 -20C13 -25 26 -13 28 2C33 17 9 22 -4 22Q-26 24 -26 5Z','#c26a27',ink,4);
 path('M-24 3Q-25 -17 -5 -18Q13 -23 23 -6Q31 12 7 16Q-22 20 -24 3Z','#ffbb48');
 path('M-18 -6Q-14 -15 -3 -14',null,'#fff2ac',4);
 for(let i of [-1,1]){oval(i*10,-1,2.7,4.6,ink);oval(i*17,5,3,2,'#f17c2a')}
 path('M-5 6Q0 11 5 6',null,ink,2.3);
 oval(10,-13,3,2,'#cf7827');oval(-15,11,2,1.5,'#cf7827');end()
}
function branchMark(x,y,s,f){
 at(x,y,0,s);line(-12,-13,-12,15,ink,6);path('M-12 8Q14 8 14 -12',null,ink,6);
 for(let [a,b] of [[-12,-14],[-12,15],[14,-14]])oval(a,b,6,6,f,ink,4);
 end()
}
function sparkle(x,y,s,f){at(x,y,0,s);path('M0 -12Q1 -1 9 0Q1 1 0 12Q-1 1 -9 0Q-1 -1 0 -12',f);end()}
function cache(draw){
 let a=document.createElement('canvas');a.width=1280;a.height=720;c=a.getContext('2d');c.lineJoin=c.lineCap='round';draw();c=pen;return a
}
let seed=723;function rand(){seed=seed*16807%2147483647;return seed/2147483647}
const city=cache(()=>{
 rect(0,0,1280,720,grad(0,475,'#422c87','#c2549d','#ff9270','#ffd281'));
 for(let i=0;i<100;i++)oval(rand()*1280,rand()*226,1.2,1.2,'#fff9dd8a');
 let glow=c.createRadialGradient(640,329,95,640,329,440);glow.addColorStop(0,'#ffb95ca1');glow.addColorStop(1,'#ff945100');rect(0,0,1280,560,glow);
 oval(640,322,149,149,grad(173,432,'#fffbd1','#ffdf80','#ff9a70'));
 for(let i=0;i<9;i++)rect(470,294+i*17,336,1+i*.85,'#ff9879');
 for(let i=0;i<26;i++){
  let x=rand()*1500-100,y=107+rand()*222,w=45+rand()*230;
  at(x,y,0,w/160,.4+rand()*.7);
  path('M-100 0L-25 -4Q-12 -17 12 -13Q42 -40 73 -17Q93 -21 112 -6L193 0Z',i%2?'#ffc59676':'#ffe3ad66');
  rect(-5,5,rand()*180,2,'#ffedaf9c');end()
 }
 for(let j=0;j<3;j++){
  let f=['#cf6080','#994a83','#5a397a'][j];
  for(let x=-25;x<1300;){
   let w=29+rand()*67,y=282+j*47+rand()*69-125*Math.pow(Math.abs(x-640)/640,2);
   rect(x,y,w,510-y,f);rect(x,y,w,4,'#f3818d');rect(x+w*.78,y+3,w*.22,501-y,'#2a1e6033');
   if(rand()<.62){rect(x+w*.25,y-14,w*.47,14,f);line(x+w*.4,y-14,x+w*.4,y-41,f,3);oval(x+w*.4,y-42,3,3,'#ffeb99')}
   for(let v=y+11;v<486;v+=11)for(let u=x+5;u<x+w*.71;u+=10)if(rand()>.42)rect(u,v,6,3,rand()>.32?'#ffba85a8':'#ffedaa');
   x+=w+rand()*11
  }
 }
 for(let k of [0,1]){
  at(k?1280:0,0,0,k?-1:1,1);
  let f='#37285f';
  path('M-20 102 Q120 279 326 191 M0 130 Q128 283 327 191M-40 189 Q116 350 325 210',null,f,3);
  for(let x of [30,142,325]){
   let y=x===325?172:113;rect(x,y,8,430-y,f);rect(x-14,y+15,39,6,f);rect(x+2,y,2,230,'#f59085');oval(x+4,y,3,3,'#ffed92')
  }
  rect(235,267,77,216,f);rect(225,265,97,8,ink);rect(246,243,55,22,f);
  for(let j=0;j<10;j++)rect(242,277+14*j,59,5,j%3?'#824783':'#ff986f');
  rect(0,280,203,220,ink);rect(0,280,203,6,'#fa798b');rect(0,300,190,100,'#3a2866');
  for(let j=0;j<7;j++)rect(3+j*27,306,19,72,grad(300,385,'#f77587','#883d85'));
  rect(52,147,130,121,ink,13,'#382361',7);rect(60,155,114,105,'#47205b',9,'#fd6a85',3);
  at(117,193,-.1,k?-1:1,1);branchMark(0,-3,1.57,mint);end();
  for(let j=0;j<3;j++)path('M'+(86+23*j)+' 226l10 8 -10 8',null,'#ff7093',6);
  rect(0,409,594,24,'#312058');rect(0,408,609,4,'#ff9274');for(let j=0;j<8;j++)rect(j*85,430,13,67,'#392461');
  end()
 }
 rect(0,442,1280,65,grad(442,507,'#8b478c','#422864'));
});
const deck=cache(()=>{
 for(let x=0;x<1340;x+=80){rect(x,421,7,59,ink);rect(x,423,2,44,'#e87987')}
 for(let y of [420,443,467]){rect(0,y,1280,7,ink);rect(0,y,1280,2,'#ffae86')}
 rect(0,476,1280,244,grad(476,700,'#b35788','#613d88','#332254','#1a1736'));
 rect(0,476,1280,7,'#ffbf82');rect(0,483,1280,5,ink);
 for(let x=-600;x<2000;x+=116){
  let u=(x-640)*2.7+640;line(x,488,u,740,'#302047',4);line(x+6,488,u+6,740,'#ff96a15a',2);
  rect(x+10,493,79,4,'#ffce9e')
 }
 for(let y of [509,552,626]){rect(0,y,1280,4,'#28193e');rect(0,y+4,1280,2,'#f5859d')}
 for(let i=0;i<180;i++)rect(rand()*1280,497+rand()*131,2+rand()*30,1,'#ffd6a544');
 for(let j=0;j<2;j++){
  at(j?1280:0,0,0,j?-1:1,1);
  rect(-20,376,98,140,'#2e2355',9,ink,5);rect(-5,387,72,38,'#151336',3);
  for(let x=0;x<59;x+=15)rect(x,395,9,22,mint,2);
  for(let y=441;y<501;y+=14)rect(-5,y,64,7,ink);
  for(let x=0;x<150;x+=38)path('M'+x+' 520l-26 24h20l26 -24Z','#ffbe57');
  end()
 }
 at(640,576,0,1,.35);arc(0,0,144,0,tau,'#fdaeb27d',6);arc(0,0,127,0,tau,'#fdaeb27d',2);c.globalAlpha=.36;branchMark(0,0,3,milk);end()
});
function stage(t,heat=0){
 c.drawImage(city,0,0);
 at((t*49)%1550-140,369);rect(-100,0,200,36,'#ffc48d',17,ink,3);
 for(let j=-85;j<85;j+=23)rect(j,6,17,14,'#543576',4);rect(-99,24,198,5,'#f05672');end();
 for(let j=0;j<3;j++){
  let x=(t*(12+j*6)+j*472)%1470-90,y=132+26*j+8*Math.sin(t*2+j);
  at(x,y,0,.55);line(-53,0,-16,0,milk);line(-78,9,-26,9,'#ffd7a7');sparkle(0,0,1.4,milk);end()
 }
 c.drawImage(deck,0,0);
 for(let j=0;j<12;j++){
  let x=586-j*46;for(let u of [x,1250-x])rect(u,459,30,8,j<heat?(heat>=5?'#ff4361':mint):'#524170',3,ink,2)
 }
 for(let j=0;j<22;j++){
  let x=(j*249+12*t)%1280,y=475-(j*79+t*19)%350;
  sparkle(x,y,.2+.24*Math.sin(t*3+j),'#fff8c1')
 }
}
