'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const script=file=>fs.readFileSync(path.join(__dirname,'web',file+'.js'),'utf8');
const el=()=>({}),opt={careers:{source:{xp:0,merged:8},hero:{xp:260}},ledger:{},parts:[]};
let calls=0,response;
const env=vm.createContext({document:{getElementById:el},el,opt,AbortController,setTimeout,clearTimeout,sec:8,
 save(){},screenName:'fight',fetch:async(url,init)=>{calls++;assert.equal(init.credentials,'omit');return response()}});
vm.runInContext(['forge','league','club'].map(script).join('\n'),env);
(async()=>{
 await env.checkLinked();assert.equal(calls,0);
 opt.link={slug:'example/club',id:'source',owner:'hero'};
 const run=async fn=>{response=fn;await env.checkLinked()};
 await run(()=>{throw Error('Offline')});assert.equal(opt.careers.hero.xp,260);
 await env.checkLinked();assert.equal(calls,1);
 const book=opt.ledger.source;book.attempt=0;
 await run(()=>new Response('',{status:429,headers:{'Retry-After':'200000'}}));
 book.attempt=0;await env.checkLinked();assert.equal(calls,2);
 book.retry=0;await run(()=>Response.json({incomplete_results:true,total_count:500}));
 assert.equal(book.count,8);book.attempt=0;
 await run(()=>Response.json({total_count:100}));assert.equal(opt.careers.hero.xp,320);
 assert.equal(opt.reveal.merges,92);assert.equal(opt.reveal.gain,60);assert.equal(book.count,100);
 env.unlink();assert.equal(env.syncProfile({identity:'source',stats:[0,0,104]}),0);
 console.log('Checks off by default, offline, 429, incomplete counts, linked XP cap and deduplication passed')
})().catch(e=>{console.error(e);process.exitCode=1});
