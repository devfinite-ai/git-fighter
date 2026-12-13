'use strict';
// Selected files are treated as data. Store only the resulting numeric profile.
const languages={
 js:'JS',jsx:'JS',mjs:'JS',cjs:'JS',ts:'TS',tsx:'TS',py:'Python',rs:'Rust',cpp:'C++',cc:'C++',h:'C',c:'C',cs:'C#',java:'Java',rb:'Ruby',php:'PHP',go:'Go',kt:'Kotlin',swift:'Swift',lua:'Lua',gd:'GDScript',html:'HTML',css:'CSS',vue:'Vue',svelte:'Svelte',sql:'SQL',sh:'Shell',ps1:'PowerShell',dart:'Dart',scala:'Scala',ex:'Elixir',r:'R',zig:'Zig',clj:'Clojure',sol:'Solidity',ipynb:'Notebook',fs:'F#',exs:'Elixir',jl:'Julia',pl:'Perl',hs:'Haskell',pas:'Pascal',vb:'VB',tex:'TeX',m:'Objective-C',asm:'Assembly',cob:'COBOL',hpp:'C++',mm:'Obj-C++',cljs:'Clojure',xml:'XML',md:'Markdown',rst:'Docs',txt:'Text',yaml:'YAML',yml:'YAML'
};
const categories=[
 ['Games',/\b(canvas|sprite|physics|gameobject|rigidbody|collider|unityengine|godot|gamepad|phaser|gameloop|scene2d)\b/gi,5],
 ['Systems',/\b(unsafe|mutex|thread|atomic|allocator|malloc|kernel|struct|pthread|semaphore|lock_guard)\b/gi,3],
 ['Data',/\b(dataframe|pandas|numpy|select|tensor|sql|model|schema|database|sqlite|postgresql)\b/gi,2],
 ['Web',/\b(component|react|css|html|document|useState|vue|svelte|nextjs|stylesheet)\b/gi,0],
 ['Services',/\b(server|router|endpoint|controller|api|request|response|routes|middleware|http|grpc)\b/gi,1],
 ['Tools',/\b(cli|build|scripts|bin|argv|process|command|flags|deploy|pipeline|shell)\b/gi,4]
];
function hasher(str,n=2166136261){for(let ch of str)n=Math.imul(n^ch.charCodeAt(0),16777619);return n>>>0}
function countStats(values){
 const stats=Array.from({length:4},(_,i)=>Number.isSafeInteger(values[i])&&values[i]>=0?Math.min(values[i],1e8):null);
 const xp=stats.reduce((n,v,i)=>n+(v||0)*[2,5,20,15][i],0);
 return {stats,xp,level:1+Math.floor(Math.sqrt(xp/100))}
}
function profile(rows,values,extra=''){
 const primary=rows.filter(row=>!/\.(md|txt|rst|xml|yml|yaml)$/i.test(row.path));
 if(primary.length)rows=primary;
 const scores=categories.map(()=>0),weights=new Map();
 let tests=0,hooks=0,reactive=0,deps=0;
 let n=0,files=0;
 for(let {path,size,code=''} of rows){
  const ext=path.toLowerCase().split('.').pop(),lang=languages[ext];
  if(!Object.hasOwn(languages,ext))continue;
  files++;weights.set(lang,(weights.get(lang)||0)+Math.min(size||1,1e6));
  const tokens=path.replace(/[_./-]/g,' ')+' '+code.slice(0,24000);
  if(/(^|[\/._-])(__tests__|tests?|specs?)([\/._-]|$)/i.test(path))tests++;
  hooks+=Math.min(5,(tokens.match(/\b(useState|useMemo|useEffect|hooks?|useCallback|useReducer|jsx)\b/gi)||[]).length);
  reactive+=Math.min(5,(tokens.match(/\b(reactive|reactivity|computed|vnode|watchEffect|defineComponent|vue|ref)\b/gi)||[]).length);
  deps+=Math.min(12,(code.match(/\b(import|require|include|using|extern)\b/g)||[]).length);
  n=(n+hasher(ext+'|'+size+'|'+code.slice(0,12000)))>>>0;
  categories.forEach(([,re],i)=>scores[i]+=Math.min(15,(tokens.match(re)||[]).length))
 }
 if(!files)throw Error('No source or docs found. Pick a checkout with code or a README.');
 // Live project descriptions and topics must never enter the revision fingerprint.
 const sorted=[...weights].sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:a[0]>b[0]?1:0));
 const main=sorted[0][0],second=sorted[1]?.[0],max=Math.max(...scores);
 let group=max?scores.indexOf(max):['Rust','C','C++','Zig'].includes(main)?1:['JS','TS','Vue','HTML','CSS'].includes(main)?3:5;
 const paths=rows.map(r=>r.path.normalize('NFC')).sort();
 const typesByCount=new Map();
 for(const path of paths){
  const lang=languages[path.toLowerCase().split('.').pop()];
  if(lang)typesByCount.set(lang,(typesByCount.get(lang)||0)+1)
 }
 const [materialLang,secondaryLang]=Array.from(typesByCount.keys()).sort((a,b)=>typesByCount.get(b)-typesByCount.get(a)||(a<b?-1:1));
 const shapeScores=categories.map(([,re])=>paths.reduce((n,path)=>n+Math.min(15,(path.replace(/[_./-]/g,' ').match(re)||[]).length),0));
 const signalMax=Math.max(...shapeScores);
 const treeGroup=signalMax?shapeScores.indexOf(signalMax):['Rust','C','C++','Zig'].includes(materialLang)?1:['JS','TS','Vue','HTML','CSS'].includes(materialLang)?3:5;
 return {treeGroup,shape:hasher(paths.join('\n')),materialLang,secondaryLang,seed:n,files,main,second:second||'',group,signal:max,tests,hooks,reactive,deps,langs:sorted.length,...countStats(values)}
}
function identify(p,key,slug='',extra={}){
 return {...p,...extra,identity:hasher(key),slug}
}
async function activity(meta,read,lab){
 const routes=lab?['/repository/commits?per_page=20','/releases?per_page=20','/repository/contributors?per_page=30']:['/commits?per_page=20','/releases?per_page=20','/contributors?per_page=30'];
 const lists=await Promise.all(routes.map(r=>read(r).catch(()=>null)));
 const [commits,releases,contributors]=lists.map(x=>Array.isArray(x)?x:[]);
 const dates=commits.map(c=>Date.parse(c.committed_date||c.commit?.committer?.date)).filter(Number.isFinite),birth=Date.parse(meta.created_at);
 return {years:Number.isFinite(birth)&&Number.isFinite(Date.parse(meta.revisionDate))?Math.max(0,Math.floor((Date.parse(meta.revisionDate)-birth)/31557600000)):null,
  pace:dates.length<2?0:Math.min(99,Math.round((dates.length-1)*604800000/Math.max(86400000,Math.max(...dates)-Math.min(...dates)))),
  releases:releases.length,crew:contributors.length,limited:lists.some(x=>!Array.isArray(x))}
}
const signatures=[
 ['Air Loop','Leap forward into a rising strike'],
 ['Deadlock','Pin a rival with a lock bolt'],
 ['Shard Split','Launch a high and a low shard'],
 ['Hot Reload','Blink forward and break guard'],
 ['Backpressure','Send a heavy wave along the floor'],
 ['Deploy Train','Fire a delayed three-shot burst'],
 ['Hook Shift','Cross through and shoot back'],
 ['Live Proxy','Shield up and cast a piercing pulse']
];
function traits(p,exhibition=false){
 if(p.treeGroup!=null)p={...p,main:p.materialLang,group:p.treeGroup,hooks:0,reactive:0,deps:p.shape%3};
 const id=p.identity??p.seed,lang=p.main;
 const hues={JS:201,TS:148,Python:47,Rust:16,Go:183,Vue:123,'C++':276,C:340};
 const body=({JS:0,TS:2,Vue:2,Python:4,'C++':1,'C#':7,C:3,Rust:3,Go:1,Java:7,Ruby:6,HTML:6,CSS:6,Lua:4})[lang]??(hasher(lang)%8);
 // Generic identifiers like 'ref' in C++ and Rust aren't evidence of a UI framework.
 const web=['JS','TS','Vue','Svelte'].includes(lang);
 const gate=Math.max(3,Math.ceil(p.files*.02));
 const move=web&&p.hooks>p.reactive&&p.hooks>=gate?6:web&&p.reactive>p.hooks&&p.reactive>=gate?7:p.group;
 const aspect=(p.deps+Math.min(p.langs,8)+p.group+(p.hooks>p.reactive?2:0))%3;
 const style=['Swift','Impact','Surge'][aspect];
 const pace=Math.min(4,Math.floor((p.pace||0)/5)),guard=Math.min(4,Math.floor(14*p.tests/Math.max(1,p.files)));
 const recovery=Math.min(4,Math.floor(Math.log10(1+(p.stats[3]||0)))),link=Math.min(4,Math.floor(Math.log10(1+(p.stats[2]||0))));
 const charge=Math.min(4,Math.ceil((p.releases||0)/5)),crew=Math.min(4,Math.floor((p.crew||0)/6));
 const signals=[pace,guard,recovery,link,charge,crew],bonus=exhibition?signals:signals.map(()=>0);
 return {body,move,style,aspect,speed:[7,5.5,6.25][aspect]+bonus[0]*.18,power:[14,18,16][aspect],reach:[266,264,255][aspect],bonus,signals,hue:hues[lang]===undefined?(id+hasher(lang))%360:hues[lang]+(id%27)-13+(move===0?105:move===3?32:0)}
}
function pigment(h,s,l){
 const a=s*Math.min(l,1-l);
 return '#'+[0,8,4].map(n=>{
  const k=(n+(h+360)/30)%12;
  return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0')
 }).join('')
}
function fighterName(prefix,suffix){
 const first=['Byte','Patch','Bit','Turbo','Flux','Mega','Neon','Nano','Echo','Pixel','Kernel','Glitch'];
 const last=['Fry','Sprout','Volt','Crash','Gear','Blink','Loop','Dash','Spark','Drift','Claw','Bash'];
 return first[prefix]+last[suffix]
}
function forge(p,exhibition=false){
 const dna=traits(p,exhibition),id=p.identity??p.seed,h=dna.hue;
 return {id:dna.body,name:fighterName((id>>>9)%12,(id>>>17)%12),tag:categories[p.treeGroup??p.group][0].toUpperCase(),repo:p,dna,
  speed:dna.speed,reach:dna.reach,power:dna.power,super:signatures[dna.move][0],
  c:pigment(h,.92,.62),shade:pigment(h+26,.74,.33),light:pigment(h-20,.98,.82)}
}
const sourceOK=path=>!/(^|\/)(\.|vendor\/|node_modules\/|target\/|dist\/|build\/|coverage\/|bin\/|obj\/|__pycache__\/)|\.min\.|(^|\/)(credentials|secrets?|passwords?|private[-_]key|tokens?)\./i.test(path)&&Object.hasOwn(languages,path.toLowerCase().split('.').pop());
const outfitName='gitfighter.json',outfitLimit=2048;
function decodeOutfit(bytes){
 if(bytes.byteLength>outfitLimit)throw Error('File exceeds 2 KB.');
 let value,raw;
 try{
  raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);value=JSON.parse(raw)
 }catch{throw Error('Broken UTF-8 or JSON.')}
 if(!value||Array.isArray(value)||typeof value!=='object')throw Error('Expected an outfit object.');
 if(value.version!==1)throw Error('Unsupported outfit version. Version 1 is required.');
 // The only allowed nested value is an array of three strings. Count property tokens
 // before accepting JSON.parse output, which alone would hide duplicate fields.
 const keys=['version','name','colours',...Object.keys(partList)];
 const tokens=raw.match(/"(?:[^"\\]|\\.)*"\s*:/g)||[];
 if(tokens.length!==keys.length||Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)))throw Error('Unexpected, missing or repeated fields.');
 if(!goodName(value.name))throw Error('Use a short plain-text name.');
 if(!Array.isArray(value.colours)||value.colours.length!==3||value.colours.some(c=>typeof c!=='string'||c.length!==7||!/^#[A-F0-9]{6}$/.test(c)))throw Error('Use three uppercase hex colours.');
 for(let [key,choices] of Object.entries(partList))if(!choices.includes(value[key]))throw Error('Unknown '+key+'.');
 return value
}
async function outfitData(entry,reader){
 if(!entry)return {fileMessage:'No gitfighter.json at the root. Using the generated fighter.'};
 try{
  if(entry.size>outfitLimit)throw Error('File exceeds 2 KB.');
  if(entry.mode&&!['100644','100755'].includes(entry.mode))throw Error('Expected a regular file.');
  const suit=decodeOutfit(await reader(entry));
  return {suit,fileMessage:'Outfit loaded from gitfighter.json.'}
 }catch(e){
  const reason=e instanceof TypeError?'Could not read the file.':e.message;
  return {fileMessage:reason+' Using the generated fighter.'}
 }
}
async function readRemoteOutfit(url,signal,raw=false){
 const res=await fetch(url,{signal,headers:raw?{Accept:'application/vnd.github.raw+json'}:{},credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
 if(!res.ok)throw Error('Outfit unavailable.');
 const r=res.body.getReader(),out=new Uint8Array(outfitLimit);let n=0;
 try{
  for(;;){
   const {done,value}=await r.read();if(done)return out.subarray(0,n);
   if(n+value.length>outfitLimit)throw Error('File exceeds 2 KB.');
   out.set(value,n);n+=value.length
  }
 }finally{await r.cancel()}
}
function profileOrOutfit(rows,counts,info){
 const files=rows.length||!info.suit&&info.fileMessage.startsWith('No gitfighter')?rows:[{path:'README.md',size:1}];
 const data=profile(files,counts);
 if(!rows.length)data.files=0;
 return {...data,...info}
}
async function localProfile(files,values){
 let rows=Array.from(files).map(file=>({path:(file.webkitRelativePath||file.name).split('/').slice(1).join('/')||file.name,size:file.size,file})).filter(row=>sourceOK(row.path)).sort((a,b)=>(a.path<b.path?-1:a.path>b.path?1:0)).slice(0,10000);
 let limit=Math.min(rows.length,128);
 for(let j=0;j<limit;j++){
  let row=rows[Math.floor(rows.length*j/limit)];row.code=await row.file.slice(0,24000).text()
 }
 const folder=files[0]?.webkitRelativePath?.split('/')[0];
 const file=Array.from(files).find(x=>x.webkitRelativePath?x.webkitRelativePath.split('/').slice(1).join('/')===outfitName:x.name===outfitName);
 const info=await outfitData(file,x=>x.arrayBuffer());
 const p=profileOrOutfit(rows,values,info);
 return identify(p,'folder:'+(folder||p.seed))
}
function parseRemote(input){
 let value=input.trim().replace(/^(github\.com|gitlab\.com)\//i,'https://$1/').replace(/^git@(github\.com|gitlab\.com):/i,'https://$1/')
  .replace(/^ssh:\/\/git@(github\.com|gitlab\.com)\//i,'https://$1/').replace(/\/$/,'').replace(/\.git$/i,'');
 let match=value.match(/^(?:https:\/\/(github\.com|gitlab\.com)\/)?([a-z0-9_.-]+(?:\/[a-z0-9_.-]+)+)$/i);
 if(!match||value.length>300||match[2].split('/').some(s=>s.startsWith('.')||s==='-'))throw Error('Use a public GitHub or GitLab project URL, or choose a local checkout.');
 let gitlab=match[1]?.toLowerCase()==='gitlab.com',slug=match[2];
 if(!gitlab&&slug.split('/').length!==2)throw Error('Use the repository root URL.');
 return {slug,gitlab:!!gitlab}
}
async function labProfile(slug,signal){
 let root='https://gitlab.com/api/v4/projects/'+encodeURIComponent(slug);
 async function get(path){
  let res=await fetch(root+path,{signal,referrerPolicy:'no-referrer',credentials:'omit',redirect:'error'});
  if(!res.ok)throw Error('GitLab returned '+res.status+'. Try a local checkout.');
  return res
 }
 async function count(path){
  let r=await get(path+'&per_page=1'),v=r.headers.get('x-total');
  return v!==null?Number(v):null
 }
 let meta=await (await get('')).json();
 const head=await (await get('/repository/commits/'+encodeURIComponent(meta.default_branch))).json();
 if(!/^[a-f0-9]{40,64}$/i.test(head.id))throw Error('Missing project revision.');
 meta.revisionDate=head.committed_date;
 const treePath='/repository/tree?ref='+head.id+'&';
 let rows=[],partial=false;
 const top=await (await get(treePath+'per_page=100')).json();
 let rootFile=top.find(x=>x.path===outfitName&&x.type==='blob');
 const add=list=>{for(let x of list)if(x.type==='blob'&&sourceOK(x.path)&&!rows.some(y=>y.path===x.path))rows.push({path:x.path,size:1,id:x.id})};
 add(top);
 for(let page=1;page<=5;page++){
  let list=await (await get(treePath+'recursive=true&per_page=100&page='+page)).json();
  rootFile??=list.find(x=>x.path===outfitName&&x.type==='blob');add(list);
  if(list.length<100)break;
  if(page===5)partial=true
 }
 const hasCode=()=>rows.some(r=>!/(?:md|txt|xml|rst|ya?ml)$/i.test(r.path));
 if(!hasCode()){
  let dirs=top.filter(x=>x.type==='tree'&&['src','lib','cmd','internal','app','packages'].includes(x.name));
  const readDir=async path=>(await get(treePath+'per_page=100&path='+encodeURIComponent(path))).json();
  for(let d of dirs.slice(0,3)){
   let items=await readDir(d.path);add(items);
   if(!hasCode()){
    let children=items.filter(x=>x.type==='tree'&&!x.name.startsWith('.')).slice(0,2);
    for(let sub of children)add(await readDir(sub.path))
   }
   if(hasCode())break
  }
 }
 rows.sort((x,y)=>Number(/\.(md|txt|xml|rst|ya?ml)$/i.test(x.path))-Number(/\.(md|txt|xml|rst|ya?ml)$/i.test(y.path)));
 let [pr,issues]=await Promise.all(['/merge_requests?state=merged','/issues?state=closed'].map(path=>count(path).catch(()=>null)));
 let n=Math.min(rows.length,4);
 await Promise.all(Array.from({length:n},async(_,j)=>{
  let row=rows[Math.floor(rows.length*j/n)];
  if(!/^[0-9a-f]{40,64}$/.test(row.id))return;
  try{
   let res=await get('/repository/blobs/'+row.id+'/raw'),reader=res.body.getReader(),len=0;
   let decoder=new TextDecoder(),code='';
   try{while(len<24000){let {done,value}=await reader.read();if(done)break;code+=decoder.decode(value.subarray(0,24000-len),{stream:true});len+=value.length}}
   finally{await reader.cancel()}
   row.code=code
  }catch{}
 }));
 if(signal.aborted)throw Error('Import stopped.');
 const info=await outfitData(rootFile,x=>{
  if(!/^[0-9a-f]{40,64}$/i.test(x.id))throw Error('Invalid blob ID.');
  return readRemoteOutfit(root+'/repository/blobs/'+x.id+'/raw',signal)
 });
 const extra=await activity(meta,async path=>(await get(path)).json(),true);
 return identify({...profileOrOutfit(rows,[meta.star_count,meta.forks_count,pr,issues],info),partial,treeOnly:!rows.some(r=>r.code),lab:true},'gitlab:'+slug,slug,{...extra,revision:head.id})
}
async function publicProfile(input,signal){
 let {slug,gitlab}=parseRemote(input);
 if(gitlab)return labProfile(slug,signal);
 let base='/repos/'+slug;
 async function api(path){
  let res=await fetch('https://api.github.com'+path,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
  if(new URL(res.url).origin!=='https://api.github.com')throw Error('Unexpected repository host.');
  if(!res.ok)throw Error(res.status===404?'Public repository not found. Try a local folder.':res.status===403||res.status===429?'GitHub limit reached. Try a local folder.':'GitHub returned '+res.status);
  return res.json()
 }
 let meta=await api(base);
 if(meta.full_name){slug=parseRemote(meta.full_name).slug;base='/repos/'+slug}
 let search=async q=>{let a=await api('/search/issues?per_page=1&q='+encodeURIComponent('repo:'+slug+' '+q));return a.incomplete_results?null:a.total_count};
 const head=await api(base+'/commits/'+encodeURIComponent(meta.default_branch));
 if(!/^[a-f0-9]{40,64}$/i.test(head.sha))throw Error('Missing project revision.');
 meta.revisionDate=head.commit?.committer?.date;
 let [tree,pulls,solved]=await Promise.all([api(base+'/git/trees/'+head.sha+'?recursive=1'),search('is:pr is:merged').catch(()=>null),search('is:issue is:closed reason:completed').catch(()=>null)]);
 let rows=tree.tree.filter(x=>x.type==='blob'&&sourceOK(x.path)).slice(0,10000);
 // Only the public slug, numeric traits and language labels are kept.
 let small=rows.filter(r=>r.size>0&&r.size<=60000).sort((a,b)=>b.size-a.size);
 let count=Math.min(small.length,4);
 await Promise.all(Array.from({length:count},async(_,i)=>{
  let row=small[Math.floor(i*small.length/count)];
  if(!/^[a-f0-9]{40,64}$/i.test(row.sha))return;
  try{let blob=await api(base+'/git/blobs/'+row.sha);if(blob.encoding==='base64')row.code=atob(blob.content).slice(0,24000)}catch{}
 }));
 if(signal.aborted)throw Error('Import stopped.');
 const info=await outfitData(tree.tree.find(x=>x.type==='blob'&&x.path===outfitName),x=>{
  if(!/^[0-9a-f]{40,64}$/i.test(x.sha))throw Error('Invalid blob ID.');
  return readRemoteOutfit('https://api.github.com'+base+'/git/blobs/'+x.sha,signal,true)
 });
 const extra=await activity(meta,path=>api(base+path),false);
 return identify({...profileOrOutfit(rows,[meta.stargazers_count,meta.forks_count,pulls,solved],info),treeOnly:!rows.some(x=>x.code),partial:!!tree.truncated||rows.length===10000},'github:'+slug.toLowerCase(),slug,{...extra,revision:head.sha})
}
if(typeof module!=='undefined')module.exports={activity,traits,forge,signatures,identify,parseRemote,profile,localProfile,publicProfile,countStats,sourceOK};
