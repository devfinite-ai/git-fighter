'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'out','GitFighter.html'),'utf8');
const parts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
assert.equal(parts.length,12);
const featured=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'web','snapshots.js'),'utf8')+'\nfeatured');
const pair=[featured[4],featured[2]],id=pair[0].identity;
const prev={pair,records:{'GF6-531L-0':1220},careers:{[id]:{xp:423,wins:6,best:3,sets:3,streak:1,merged:324}},keys:['KeyQ','KeyD','Space','KeyE','ShiftLeft','KeyW','KeyJ','KeyK','KeyS','ArrowLeft','ArrowRight','Enter','ShiftRight','Slash','ArrowUp','Comma','Period','ArrowDown'],wins:6,pick:8,foe:7,music:0,muted:true,fx:2,level:1,flash:false,motion:false,wide:true};
let store={'git-fighter-06':JSON.stringify(prev)},calls=0;
const ctx=new Proxy({},{get:(o,k)=>o[k]??(()=>ctx)});
const element=()=>({getContext(){return ctx},append(){},querySelectorAll(){return []}});
const env=vm.createContext({console,Path2D:function(){},window:{},requestAnimationFrame(){},onkeydown:null,onkeyup:null,onblur:null,
 document:{querySelector:element,getElementById:element,createElement:element},
 localStorage:{getItem:k=>store[k],setItem:(k,v)=>store[k]=v},fetch(){calls++}});
for(const unit of parts)vm.runInContext(unit,env);
assert.equal(calls,0);assert.equal(store['git-fighter-07'],undefined);
vm.runInContext('unlock()',env);
assert.equal(store['git-fighter-06'],JSON.stringify(prev));assert.equal(calls,0);
const now=JSON.parse(store['git-fighter-07']);
for(const k of Object.keys(prev))if(k!=='careers')assert.equal(JSON.stringify(now[k]),JSON.stringify(prev[k]),k);
assert.deepEqual(now.careers[id],prev.careers[id]);
assert.ok(vm.runInContext("launchCode('GF6-531L-0')&&g.classic&&g.p[0].rank===5",env));
console.log('Original 0.6 save intact, corners, XP, watermark, records, preferences, keys, classic challenge preserved')
