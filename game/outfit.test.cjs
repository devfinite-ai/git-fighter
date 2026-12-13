'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),path=require('path');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const load=names=>names.map(name=>read('web/'+name+'.js')).join('\n');
const sample=JSON.parse(read('GITFIGHTER-JSON.md').split('```json')[1].split('```')[0]);
const env=vm.createContext({URL,TextDecoder,TextEncoder,document:{getElementById:()=>({})}});
vm.runInContext(load(['arena','forge','outfit','editor']),env);
const parse=str=>env.decodeOutfit(Buffer.from(str)),json=JSON.stringify(sample);
assert.equal(JSON.stringify(parse(json)),json);
const bad=['{',json+' '.repeat(2049),json.replace('{','{"name":"X",'),json.replace('{','{"__proto__":{},'),json.replace('"name"','"url"')];
for(const patch of [{head:'missing'},{version:2},{name:'<h1>'},{name:'https://site'},{name:'A\n'},{special:'stronger'},{gloves:{}},{colours:['#079']},{image:'link'}])bad.push(JSON.stringify({...sample,...patch}));
for(const v of bad)assert.throws(()=>parse(v));
assert.throws(()=>env.decodeOutfit(new Uint8Array([255,255])));
(async()=>{
 for(const lab of [true,false]){
  const id='a'.repeat(40),file={mode:'100644',type:'blob',path:'gitfighter.json',sha:id,id};
  const urls=[];
  env.fetch=async(url,opts)=>{
   urls.push(url);
   if(url.includes('/blobs/'))return new Response(json);
   const data=url.includes('/commits/main')?{id,sha:id,commit:{}}:url.includes('/tree')?lab?[file]:{tree:[file]}:url.includes('?')?[]:{default_branch:'main'};
   return {ok:true,url,headers:new Headers(),json:async()=>data}
  };
  const profile=await env.publicProfile((lab?'gitlab':'github')+'.com/test/project',new AbortController().signal);
  assert.equal(JSON.stringify(profile.suit),json);
  assert.ok(urls.some(url=>url.includes('/tree')&&url.includes(id)))
 }
 console.log('Outfit validation passed, including',bad.length+1,'invalid inputs and both pinned host fixtures')
})().catch(e=>{console.error(e);process.exitCode=1});
