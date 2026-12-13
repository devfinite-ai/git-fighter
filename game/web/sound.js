'use strict';
// Original 16-bar fight score. All voices and percussion are synthesized in the client.
let ac,out,hiss,beat=0,next=0,musicBus,fxBus,scoreTimer=null;
const sources=new Set();
let unlocked=false,arrangement='title';
function audible(){
 return unlocked&&!document.hidden&&!opt.muted&&(opt.music>0||opt.fx>0)
}
function wake(){
 if(!audible()||!window.AudioContext)return;
 if(ac){if(ac.state==='suspended')ac.resume().catch(()=>{});return}
 try{ac=new window.AudioContext()}catch{return}
 out=ac.createDynamicsCompressor();out.threshold.value=-18;out.ratio.value=8;
 const master=ac.createGain();master.gain.value=.95;out.connect(master);master.connect(ac.destination);
 musicBus=ac.createGain();fxBus=ac.createGain();musicBus.connect(out);fxBus.connect(out);
 musicBus.gain.value=fxBus.gain.value=0;
 hiss=ac.createBuffer(1,ac.sampleRate,ac.sampleRate);let d=hiss.getChannelData(0);
 for(let j=0;j<d.length;j++)d[j]=Math.random()*2-1;
}
function volumes(){
 const on=audible();
 if(on)wake();
 if(!ac)return;
 const now=ac.currentTime;
 for(const [bus,level] of [[musicBus,opt.music*.07],[fxBus,opt.fx*.12]]){
  const gain=bus.gain;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(gain.value,now);
  gain.linearRampToValueAtTime(on?level:0,now+(on?.085:.018))
 }
 if(!on||!opt.music){
  if(scoreTimer!==null)clearInterval(scoreTimer);
  scoreTimer=null
 }else if(scoreTimer===null){
  next=now+.025;scoreTimer=setInterval(score,40);score()
 }
 if(!on||!opt.music){
  // Cut queued notes as well, so a quick resume can't play the old beat twice.
  for(const source of sources)if(!on||source.music){source.stop(now+.02);sources.delete(source)}
 }
}
function tone(f,to,len,v,type='sine',delay=0,bus=fxBus){
 if(!ac||!audible()||!(bus===musicBus?opt.music:opt.fx))return;
 let t=ac.currentTime+delay,g=ac.createGain(),o;
 if(type==='noise'){
  o=ac.createBufferSource();o.buffer=hiss;
  let filter=ac.createBiquadFilter();filter.type='bandpass';filter.frequency.value=f;filter.Q.value=.65;
  o.connect(filter);filter.connect(g)
 }else{
  o=ac.createOscillator();o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(to,t+len);o.connect(g)
 }
 const music=bus===musicBus,pitched=music&&type!=='noise'&&f===to;
 // Let chords and bass breathe. The short FX envelope made the notes fade
 // before the next syncopation. The bus faders still control both layers.
 const peak=v*(music?1.68:1),attack=pitched&&len>1?.065:.005;
 g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(peak,t+attack);
 if(pitched)g.gain.exponentialRampToValueAtTime(peak*(len>1?.58:.32),t+len*.51);
 else if(music)g.gain.exponentialRampToValueAtTime(peak*.16,t+len*.52);
 g.gain.exponentialRampToValueAtTime(.0001,t+len);
 if(pitched&&f>240&&ac.createStereoPanner){
  const pan=ac.createStereoPanner();
  pan.pan.value=len>1?Math.sin(f)*.62:Math.sin(f)*.18;
  g.connect(pan);pan.connect(bus)
 }else g.connect(bus);
 o.start(t);o.stop(t+len+.02);
 o.music=bus===musicBus;sources.add(o);o.onended=()=>sources.delete(o)
}
// Melody entries are [sixteenth-note position, MIDI pitch, length in sixteenths].
const scoreBars=[
 // Main hook over A minor, F, C and G.
 {bass:45,chord:[60,64,67],melody:[[0,76,2.1],[3,79,1.5],[6,81,1.5],[8,76,2],[11,72,1.5],[14,74,1.5]]},
 {bass:41,chord:[57,60,64],melody:[[0,76,2],[3,81,1.5],[6,84,1.5],[8,81,2],[11,79,1.5],[14,76,1.5]]},
 {bass:48,chord:[59,64,67],melody:[[0,79,2],[3,76,1.5],[6,79,1.5],[8,83,1.5],[10,81,1.5],[12,79,2.3]]},
 {bass:43,chord:[59,62,64],melody:[[0,74,2],[3,79,1.5],[6,83,1.5],[8,81,2],[11,79,2],[14,74,1.5]]},
 {bass:45,chord:[60,64,67],melody:[[0,76,2.1],[3,79,1.5],[6,81,1.5],[8,76,2],[11,72,1.5],[14,74,1.5]]},
 {bass:41,chord:[57,60,64],melody:[[0,76,2],[3,81,1.5],[6,84,2.5],[10,81,1.5],[12,77,2.7]]},
 {bass:48,chord:[59,64,67],melody:[[0,79,2],[3,83,1.5],[6,84,1.5],[8,86,2],[11,84,1.5],[14,79,1.5]]},
 {bass:40,chord:[56,62,64],melody:[[0,80,2],[3,83,1.5],[6,76,2.6],[12,71,2],[15,68,.8]]},
 // Lower, sparser answer before the hook returns.
 {bass:38,chord:[57,60,65],melody:[[0,69,2.7],[4,72,1.8],[7,74,2],[11,77,1.7],[14,76,1.5]]},
 {bass:41,chord:[57,60,64],melody:[[0,72,3],[5,69,1.8],[8,72,2],[11,76,1.6],[14,77,1.5]]},
 {bass:45,chord:[60,64,67],melody:[[0,76,2.7],[4,72,1.8],[7,69,2.2],[11,72,1.7],[14,76,1.5]]},
 {bass:40,chord:[59,62,67],melody:[[0,74,2.7],[4,71,1.7],[8,67,2],[11,71,1.6],[14,74,1.3]]},
 {bass:45,chord:[60,64,67],melody:[[0,76,2.1],[3,79,1.5],[6,81,1.5],[8,76,2],[11,72,1.5],[14,74,1.5]]},
 {bass:41,chord:[57,60,64],melody:[[0,76,2],[3,81,1.5],[6,84,1.5],[8,81,2],[11,79,1.5],[14,76,1.5]]},
 {bass:38,chord:[57,60,65],melody:[[0,77,2],[3,81,1.5],[6,84,1.5],[8,86,2],[11,84,1.5],[14,81,1.5]]},
 {bass:40,chord:[56,62,64],melody:[[0,83,2],[3,80,1.5],[6,76,2],[9,74,1.6],[12,71,1.6],[14,80,1.2]]}
];
const scoreStep=60/128/4;
const scoreBass=[[0,0,1.55],[3,0,.85],[6,7,1.0],[8,0,1.45],[10,12,1.0],[14,7,1.15]];
const scoreArp=[2,7,10,15];
function scorePart(){
 if(screenName==='fight')return show&&series[0]===1&&series[1]===1?'final':'fight';
 return screenName==='title'||beat<32?'title':'menu'
}
function score(){
 if(!audible()||!opt.music||ac.state!=='running')return;
 if(next<ac.currentTime)next=ac.currentTime+.02;
 const horizon=ac.currentTime+.14;
 while(next<horizon){
  const step=beat%16,barIndex=Math.floor(beat/16)%scoreBars.length,dt=next-ac.currentTime;
  const {bass,chord,melody}=scoreBars[barIndex];
  const bridge=barIndex>=8&&barIndex<12;
  const play=(f,to,len,v,type)=>tone(f,to,len,v,type,dt,musicBus);
  const note=(pitch,length,gain,type='triangle')=>{
   const frequency=440*2**((pitch-69)/12);
   play(frequency,frequency,length*scoreStep,gain,type)
  };
  if(step%4===0)arrangement=scorePart();
  const quiet=arrangement==='menu',finale=arrangement==='final',intro=arrangement==='title';
  if((quiet?[0,10]:finale?[0,4,8,12,14]:intro?[0,8,11]:[0,6,8,11]).includes(step))play(126,43,.19,quiet?.18:.35,'sine');
  if(quiet?step===8:step%8===4){play(1950,1,.15,quiet?.075:.16,'noise');play(188,107,.1,.1,'sine')}
  if(finale||step%(quiet?4:2)===0)play(6800,1,step%4===2?.12:.045,step%4===2?.06:.032,'noise');
  if(step===0)for(let n of chord)note(n,19,.059,'sine');
  const low=(quiet?[[0,0,5],[7,7,1.5],[10,0,4]]:scoreBass).find(b=>b[0]===step);
  if(low){
   note(bass+low[1]-12,low[2]*1.85,.235);
   note(bass+low[1],low[2]*1.55,.13);
   if(!intro&&!quiet)for(let n of [0,7])note(bass+n,low[2]*2.2,.048,'sawtooth')
  }
  const arp=scoreArp.indexOf(step);
  if(arp>=0&&(!bridge||arp%2===0))note(chord[arp%3]+(quiet?0:12),1.7,.055);
  const leadNote=melody.find(([position])=>position===step);
  if(leadNote&&!(quiet&&[3,11,15].includes(step))){
   const [,pitch,length]=leadNote;
   note(pitch-(quiet?12:0),length*1.62,quiet?.145:intro?.18:.115,quiet?'sine':'triangle');
   if(!quiet&&step%8===0)note(pitch+12,length*.86,.035,'triangle');
   if(intro&&step%8===0)note(pitch+12,length*2,.045,'sine');
   if(finale||intro&&barIndex%8>=4)note(pitch-12,length*2,.056,'sawtooth')
  }
  if(finale&&step%4===2)note(chord[(step>>2)%3]+12,2.5,.072,'triangle');
  // Lengthen alternating sixteenths while keeping each pair on tempo.
  beat++;next+=scoreStep*(step%2===0?1.12:.88)
 }
}
function voice(id,up){
 if(id===-1)return;
 if(id===6||id===7){
  let a=id===6?[554,830,1108]:[110,165,220];
  a.forEach((n,i)=>tone(n,up?n*1.05:n*.6,id===6?.16:.27,.16,id===6?'sine':'triangle',i*.044));return
 }
 if(id===5){[124,182,245].forEach((n,i)=>tone(up?n:300-n,up?1.5*n:81,.18,.31,'triangle',i*.067));return}
 let base=[535,151,780,202,359][id];
 if(id>1){
  let notes=[[1,1.55,1.3,2],[1,1.25,1,.75],[2,1,.62]][id-2];
  notes.forEach((n,i)=>tone(base*n,base*n*(up?1.1:.65),.16,.16,['triangle','square','sawtooth'][id-2],i*(id===3?.1:.065)));return
 }
 for(let i=0;i<(id?3:2);i++){
  let f=base*(i===1?1.28:1);
  tone(f,f*(up?1.56:.62),id?.16:.12,.18,id?'sawtooth':'square',i*.087);
  tone(f*2,f*(up?3.12:1.24),.12,.1,'sine',i*.087)
 }
}
function audioCue(k,id,r=1){
 let n=390*2**(Math.min(13,r)/12);
 if(k==='jump'||k==='dodge')tone(210,470,.18,.16,'triangle');
 if(k==='land'||k==='dash'||k==='splat')tone(k==='dash'?2700:360,1,.16,.20,'noise');
 if(k==='splat')tone(120,32,.22,.32);
 if(k==='open'){tone(n,n,.21,.34,'triangle');tone(n*1.5,n*1.5,.2,.24,'sine',.048)}
 if(k==='wind')tone(900,1,.07,.10,'noise');
 if(k==='send'||k==='special'){tone(900,1,.12,.15,'noise');tone(173,447,.14,.105,'triangle')}
 if(k==='block'){tone(330,240,.10,.18,'triangle');tone(660,490,.09,.08)}
 if(k==='counter'){tone(580,880,.10,.16,'triangle');tone(1175,990,.15,.13,'sine',.038)}
 if(k==='hit'&&r<=8){tone(245,82,.105,.40);tone(1850,1,.075,.24,'noise');return}
 if(k==='hit'||k==='merge'||k==='ko'){
  tone(169,40,.23,.65);tone(1400,1,.14,.42,'noise');tone(220,53,.16,.21,'triangle');
  if(k==='hit')voice(id,false)
 }
 if(k==='early'||k==='whiff'||k==='feint')tone(212,98,.16,.15,'triangle');
 if(k==='spend'&&id===7)for(let n of [82,123,165])tone(n,n*.92,.59,.18,'sawtooth');
 if(k==='spend'){voice(id,true);tone(280,1100,.45,.17,'sawtooth')}
 if(k==='ko'){[330,392,523].forEach((n,i)=>tone(n,n,.31,.21,'triangle',.18+.095*i))}
}
