'use strict';
const el=id=>document.getElementById(id);
const arcadeBase=roster.slice(0,8).map((p,id)=>({...p,id}));
const moveNames=arcadeBase.map(f=>f.super).concat(signatures.map(s=>s[0]));
const partList={
 head:heads,body:bodies,gloves:['petal','piston','amp','frostbite','starfall','overdrive'],
 finish:finishes,armour:['bare','bracers','plates'],wear:['clean','rubbed','patina'],
 voice:['chirp','bass','buzz','silent'],pose:['salute','bow','flex','spin'],
 special:moveNames.map(s=>s.toLowerCase().replace(/ /g,'-'))
};
const moveHint=p=>skillOf(p)<8?kits[skillOf(p)]:signatures[skillOf(p)-8][1];
const callId=p=>p.rig?.voice?({chirp:6,bass:7,buzz:3,silent:-1})[p.rig.voice]:p.id;
const ownerKey=p=>p.repo?.identity??'arcade-'+p.id;
const hexDistance=(a,b)=>Math.hypot(...[1,3,5].map(j=>parseInt(a.slice(j,j+2),16)-parseInt(b.slice(j,j+2),16)));
const goodName=s=>typeof s==='string'&&s===s.normalize('NFC')&&Array.from(s).length<=16&&/^[\p{L}\p{Nd}]+(?:[ '-][\p{L}\p{Nd}]+)*$/u.test(s)&&!/[\r\n]/.test(s);
const copySuit=s=>({...s,colours:[...s.colours]});
function baseSuit(f){
 const i=f.id,r=f.repo?projectRig(f.repo):{head:heads[i],body:bodies[i],finish:'enamel',armour:'bare',wear:'clean'};
 return {version:1,name:f.name,...r,gloves:i===6?'petal':i===7?'amp':'piston',
  colours:[f.c,f.light,f.shade].map(x=>x.toUpperCase()),voice:i===7?'bass':'chirp',
  special:partList.special[skillOf(f)],pose:'salute'}
}
function dress(f,s){
 if(!s)return f;
 const skill=partList.special.indexOf(s.special),[main,accent,trim]=s.colours;
 return {...f,name:s.name,c:main,light:hexDistance(accent,ink)<135?milk:accent,shade:trim,skill,super:moveNames[skill],rig:s}
}
function bestRank(){return Math.max(1,...Object.values(opt.careers).map(c=>rankOf(c.xp)))}
function available(k,v){
 if(k==='gloves')return !['frostbite','starfall','overdrive'].includes(v)||bestRank()>=({frostbite:4,starfall:8,overdrive:Infinity})[v]||opt.parts?.includes(v);
 return k!=='pose'||v!=='spin'||opt.parts?.includes(v)
}
let edit;
function startStudio(){go('starters');focusIndex=opt.pick<8?opt.pick:Math.max(8,8+profileIndex(roster[opt.pick].repo))}
function starterGrid(){
 stage(sec);rect(0,0,1280,720,'#110d29ed');
 slant('CHOOSE A STARTER',640,60,54,milk);text('16 FIGHTERS    /    PICK ONE TO CUSTOMIZE',640,112,20,mint,'center',0,900,true);
 for(let j=0;j<16;j++){
  const f=j<8?roster[j]:buildFighter(featured[j-8]),x=115+j%8*150,y=j<8?245:480;
  const on=hot(x,y,138,218,()=>openEditor(f));
  at(x,y);rect(-69,-109,138,218,grad(-109,107,f.shade,ink),12,on?'#ffdb58':'#544978',on?5:2);
  oval(0,-23,58,58,'#16133099',f.c,2);
  const t=opt.motion?(sec%2):0;
  fighter({...f,pose:on&&t<.45?'punch':'idle',anim:7,life:10},-4,40,1,sec,.36);
  rect(-66,43,132,62,on?'#ffdb58':ink,9);
  text(f.repo?repoAlias(f.repo):f.name,0,63,18,on?ink:milk,'center',0,121);
  text('LV '+f.rank,0,88,15,on?ink:mint,'center',0,112,true);end();
  if(on)text(f.name+'   /   '+f.super+'   /   '+moveHint(f),640,618,19,milk,'center',0,1150)
 }
 btn(240,674,310,49,'BACK',menu,ink,21);
 btn(640,674,365,49,'CURRENT FIGHTER',()=>openEditor(roster[opt.pick]),mint,21);
 btn(1040,674,310,49,'IMPORT PROJECT',()=>{lobby();openRepo(0)},ink,19)
}
function openEditor(f){
 const base=f.repo?{...forge(f.repo),rank:f.rank}:arcadeBase[f.id];
 const original=base.repo?.suit||baseSuit(base),current=opt.outfits[ownerKey(f)]||original;
 edit={base,original,s:copySuit(current),initial:JSON.stringify(current),undo:[],when:-10,extra:false,field:'gloves',exit:false};
 el('starter').textContent=(f.repo?repoAlias(f.repo):base.name)+'  /  LV '+rankOf(career({identity:ownerKey(f)}).xp);
 el('jab').textContent=key(0,6)+' · Try punch';
 el('studio').showModal();fields();describe('Choose parts and try a punch');held.clear();press.clear()
}
function describe(msg){el('why').textContent=msg}
function remember(){
 edit.undo.push(copySuit(edit.s));if(edit.undo.length>20)edit.undo.shift();edit.exit=false
}
function changePart(k,v){
 if(edit.s[k]===v)return;
 remember();edit.s[k]=v;edit.field=k;
 if(k==='voice')voice(callId({rig:edit.s}),true);
 if(k==='pose'){edit.when=sec;edit.previewPose='win'}
 fields();describe(k==='special'?moveHint(dress(edit.base,edit.s)):'Previewing '+v)
}
function stepPart(k,d){
 const choices=partList[k].filter(v=>available(k,v)||v===edit.original[k]);
 changePart(k,choices[(choices.indexOf(edit.s[k])+d+choices.length)%choices.length])
}
function fields(){
 const host=el('fields');host.replaceChildren();
 const keys=edit.extra?['finish','armour','wear']:['name','head','body','gloves','colours','voice','special','pose'];
 const make=(tag,parent)=>{const item=document.createElement(tag);parent.append(item);return item};
 for(let k of keys){
  const row=make('div',host);row.className='row';
  const title=make('span',row);title.textContent=k==='pose'?'Win pose':k[0].toUpperCase()+k.slice(1);
  row.addEventListener('focusin',()=>{edit.field=k});
  if(k==='name'){
   const input=make('input',row);input.value=edit.s.name;input.className='value';input.maxLength=32;input.setAttribute('aria-label','Name');
   let changed=false;input.oninput=()=>{
    if(!changed)remember();changed=true;edit.exit=false;edit.s.name=input.value.normalize('NFC');describe(goodName(edit.s.name)?'Name updated':'Use 1–16 letters or digits with spaces, apostrophes or hyphens.')
   }
  }else if(k==='colours'){
   edit.s.colours.forEach((colour,j)=>{
    const input=make('input',row);input.type='color';input.value=colour;
    input.setAttribute('aria-label',['Shell','Accent','Trim'][j]);
    let changed=false;input.oninput=()=>{if(!changed)remember();changed=true;edit.s.colours[j]=input.value.toUpperCase()};
    input.onchange=()=>changed=false
   })
  }else{
   for(let d of [-1,0,1]){
    const b=make('button',row);
    b.textContent=d?(d<0?'◀':'▶'):edit.s[k].replaceAll('-',' ');
    b.setAttribute('aria-label',(d<0?'Previous ':d?'Next ':'Change ')+k);
    if(!d)b.className='value';else b.tabIndex=-1;
    b.onclick=()=>stepPart(k,d||1)
   }
  }
  if(k===edit.field)row.querySelector('.value,input')?.focus()
 }
 el('trim').textContent=edit.extra?'Back to parts':'Finish & armour'
}
function studioPreview(){
 const prev=c,age=sec-edit.when,t=opt.motion?sec:0;
 c=el('mannequin').getContext('2d');
 try{
  c.lineCap=c.lineJoin='round';at(-512,-78);stage(t);rect(0,0,1280,720,'#17113094');end();
  oval(366,269,209,209,'#2c205678','#9b91ff',2);
  for(let j=0;j<36;j++){at(366,269,tau*j/36);line(0,-205,0,-194,j%9?milk:mint,j%9?1.2:5);end()}
  oval(365,444,246,29,ink,mint,3);oval(365,440,203,20,'#45346d');
  const f=dress(edit.base,edit.s),pose=age<.72?(edit.previewPose||'punch'):'idle';
  fighter({...f,pose,anim:opt.motion?Math.max(1,11-age*14):9,life:11},355,435,1,t,1.12);
  if(pose==='punch'&&opt.flash)sparkle(625,299,1.8,'#ffda51');
  text(edit.s.name,365,471,23,milk,'center',5,500)
 }finally{c=prev}
}
function leaveStudio(){
 if(JSON.stringify(edit.s)!==edit.initial&&!edit.exit){edit.exit=true;describe('Back again to discard changes, or save to keep them.');return}
 el('studio').close();canvas.focus();edit=null;menu()
}
function saveStudio(){
 const {base,s}=edit;
 if(!goodName(s.name)){describe('Check the name. Use 1–16 letters or digits with simple separators.');return}
 opt.outfits[ownerKey(base)]=copySuit(s);
 if(base.repo){opt.pair[0]=base.repo;syncProfile(base.repo);opt.pick=8}else opt.pick=base.id;
 if(opt.foe===opt.pick)opt.foe=opt.pick===7?6:7;
 save();el('studio').close();canvas.focus();edit=null;challenge=null;show=false;stageNum=0;play()
}
function whyPart(){
 const {s,original,base,field:k}=edit;
 describe(JSON.stringify(s[k])!==JSON.stringify(original[k])?'Chosen by you  /  '+k:base.repo?.suit?'From gitfighter.json':base.repo?explainRig(base.repo):'Starter part  /  '+base.name)
}
function focusEdit(d){
 const buttons=[...el('studio').querySelectorAll('input,button:not([hidden])')].filter(b=>b.tabIndex>=0);
 buttons[(buttons.indexOf(document.activeElement)+d+buttons.length)%buttons.length]?.focus()
}
function editKey(e){
 const b=document.activeElement,k=e.code;
 if(k==='Escape'){e.preventDefault();leaveStudio();return}
 if(b.type==='text'&&!['ArrowDown','ArrowUp','Enter'].includes(k))return;
 if(b.type==='color'&&!['ArrowDown','ArrowUp'].includes(k))return;
 if(k==='ArrowUp'||k==='ArrowDown'){e.preventDefault();focusEdit(k==='ArrowUp'?-1:1);return}
 if((k==='ArrowLeft'||k==='ArrowRight')&&b.closest('#fields')&&partList[edit.field]){
  e.preventDefault();stepPart(edit.field,k==='ArrowRight'?1:-1);return
 }
 if(e.repeat)return;
 const id=k===opt.keys[6]?'jab':({KeyI:'detail',KeyX:'reset',KeyR:'random',KeyZ:'undo',KeyF:'download'})[k];
 if(id){e.preventDefault();el(id).click()}
}
function editPad(j){
 const b=document.activeElement;
 if(j===2&&b.type==='color'){editPad(1);return}
 if(j===2&&b.type==='text'){edit.letter=edit.letter==null?0:(edit.letter+1)%16;describe('Name • left/right changes letter, A advances, Y erases');return}
 if(j===3&&b.type==='text'){b.value=b.value.slice(0,-1);edit.letter=b.value.length;b.dispatchEvent(new Event('input'));return}
 if(j<=1&&b.type==='text'){
  const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',i=Math.min(edit.letter||0,b.value.length);
  b.value=b.value.slice(0,i)+letters[(letters.indexOf(b.value[i]?.toUpperCase())+(j?1:-1)+letters.length)%letters.length]+b.value.slice(i+1);
  b.dispatchEvent(new Event('input'));return
 }
 if(j<=1&&b.type==='color'){
  const colours=['#FF477D','#5BFFE1','#FFDB58','#FFF8ED','#845DFF','#261D51','#FF8548'];
  b.value=colours[(colours.indexOf(b.value.toUpperCase())+(j?1:-1)+colours.length)%colours.length];b.dispatchEvent(new Event('input'));b.dispatchEvent(new Event('change'));return
 }
 if(j===5||j===10)focusEdit(j===5?-1:1);
 else if(j<=1&&partList[edit.field]&&b.closest('#fields'))stepPart(edit.field,j?1:-1);
 else if(j===2)b.click();
 else if(j===7)leaveStudio();
 else {const id=({3:'random',4:'reset',6:'jab',8:'undo',9:'saveFight',11:'detail'})[j];if(id)el(id).click()}
}
el('studio').oncancel=e=>{e.preventDefault();leaveStudio()};
el('leave').onclick=leaveStudio;el('saveFight').onclick=saveStudio;
el('jab').onclick=()=>{edit.previewPose='punch';edit.when=sec;audioCue('wind');describe('Punch preview  /  Same reach and power')};
el('detail').onclick=whyPart;
el('trim').onclick=()=>{edit.extra=!edit.extra;edit.field=edit.extra?'finish':'body';fields()};
el('reset').onclick=()=>{remember();edit.s=copySuit(edit.original);fields();describe('Starter restored. Undo to go back.')};
el('undo').onclick=()=>{if(edit.undo.length){edit.s=edit.undo.pop();fields();describe('Change undone')}else describe('No changes to undo')};
el('random').onclick=()=>{
 remember();
 for(let k of Object.keys(partList))if(k!=='special'){
  const allowed=partList[k].filter(v=>available(k,v));edit.s[k]=allowed[Math.floor(Math.random()*allowed.length)]
 }
 const hue=Math.random()*360;edit.s.colours=[0,145,32].map((n,i)=>pigment(hue+n,.86,[.62,.8,.33][i]).toUpperCase());
 fields();describe('New look. Same special.')
};

function downloadText(name,source){
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob([source],{type:'application/json'}));
 link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
el('download').onclick=()=>{
 const data=JSON.stringify(edit.s,null,2)+'\n';
 try{decodeOutfit(new TextEncoder().encode(data))}catch(e){describe(e.message);return}
 downloadText(outfitName,data);
 describe('Put gitfighter.json in your project root beside README.md. You add it. The game never writes to your repo.')
};
