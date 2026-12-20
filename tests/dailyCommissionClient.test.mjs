import { readGameCredentials, isLoginUserId } from '../model/gameCredentials.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import YAML from 'yaml'
import {validDailyResult} from '../model/dailyCommission.js'
import {createGameOperationQueue} from '../model/gameOperationQueue.js'
import {resolveGenshinClientChannel} from '../model/gameChannel.js'
const raw=await fs.readFile(new URL('../model/dailyCommissionClient.js',import.meta.url),'utf8'),source=raw.replace(/^import .*$/gm,'').replace('export async function runDailyCommission','async function runDailyCommission')
const args={uid:'102515702',owner:'7',userId:'42',ck:'ltuid=7;',eventKey:'message-1'}
function result(o,status='completed'){return {uid:Number(o.uid),requestId:o.requestId,status,completed:status==='completed',crafted:0,stages:4,bonus:status==='completed',day:'2026-12-04',queried_at:new Date().toISOString(),message:'已领取阶段奖励，额外奖励尚未确认'}}
async function harness(fn,entry={stoken:'local-token',mid:'local-mid',stuid:'7'}){
 const cwd=process.cwd(),tmp=await fs.mkdtemp(path.join(os.tmpdir(),'expedition-client-'));process.chdir(tmp);delete globalThis[Symbol.for('genshin.balance.api.runtime.v1')]
 await fs.mkdir('plugins/xiaoyao-cvs-plugin/data/yaml',{recursive:true});await fs.writeFile('plugins/xiaoyao-cvs-plugin/data/yaml/42.yaml',YAML.stringify({'102515702':entry}))
 const calls=[];let reply=o=>result(o)
 const queue=createGameOperationQueue({maxWaitMs:1000})
 const run=new Function('isLoginUserId','readGameCredentials','fs','path','crypto','YAML','getBalanceConfig','runBalanceSession','validDailyResult','runGameOperation','isGameOperationOwner','resolveGenshinClientChannel',source+';return runDailyCommission')(isLoginUserId,readGameCredentials,fs,path,crypto,YAML,()=>({apiUrl:'https://example.invalid'}),async o=>{calls.push(o);return reply(o)},validDailyResult,queue.run,queue.isOwner,resolveGenshinClientChannel)
 try{await fn({run,calls,queue,setReply:f=>reply=f,tmp})}finally{process.chdir(cwd);delete globalThis[Symbol.for('genshin.balance.api.runtime.v1')];await fs.rm(tmp,{recursive:true,force:true})}
}
test('missing same-UID stoken prevents start and network',()=>harness(async({run,calls})=>{let starts=0;const r=await run({...args,onStart:()=>starts++});assert.match(r.message,/#扫码登录/);assert.equal(starts,0);assert.equal(calls.length,0)},{}))
test('binding changed during queue wait prevents daily dispatch',()=>harness(async({run,calls})=>{let starts=0;const r=await run({...args,canContinue:()=>false,onStart:()=>starts++});assert.match(r.message,/排队期间/);assert.equal(starts,0);assert.equal(calls.length,0)}))
test('failed warning reply prevents dispatch',()=>harness(async({run,calls})=>{await run({...args,onStart:()=>false});assert.equal(calls.length,0)}))
test('same message ID reuses persisted result',()=>harness(async({run,calls})=>{await run(args);await run(args);assert.equal(calls.length,1)}))
test('lost reply automatically looks up status without repeating resource operations',()=>harness(async({run,calls,setReply})=>{setReply(o=>o.mode==='daily_claim'?{completed:false}:result(o));const r=await run(args);assert.equal(r.completed,true);assert.equal(calls.length,2);assert.equal(calls[1].mode,'daily_claim_status');assert.equal(calls[1].requestId,calls[0].requestId)}))
test('stages claimed but unconfirmed bonus keeps pending; next command only checks',()=>harness(async({run,calls,setReply})=>{setReply(o=>result(o,'partial'));await run(args);await run({...args,eventKey:'message-2'});assert.deepEqual(calls.map(x=>x.mode),['daily_claim','daily_claim_status']);assert.equal(calls[0].requestId,calls[1].requestId)}))
test('same-account daily operation joins the queue and waits for its turn',()=>harness(async({run,calls,queue})=>{let release,queued=0;const held=queue.run({identity:'gs:7:102515702',kind:'hold'},()=>new Promise(r=>{release=r}));while(!release)await new Promise(r=>setImmediate(r));const waiting=run({...args,onQueued:()=>queued++});await new Promise(r=>setImmediate(r));await new Promise(r=>setTimeout(r,25));assert.equal(calls.length,0);assert.equal(queued,1);release();await held;await waiting;assert.equal(calls.length,1)}))
test('claiming rewards preserves the manually refreshed balance cache even when partial',()=>harness(async({run,setReply})=>{await fs.mkdir('data/genshin-balance/cache',{recursive:true});await fs.writeFile('data/genshin-balance/cache/102515702.json','{}');setReply(o=>result(o,'partial'));await run(args);assert.equal(await fs.readFile('data/genshin-balance/cache/102515702.json','utf8'),'{}')}))

test('transport rejection still recovers the original operation by status only',()=>harness(async({run,calls,setReply})=>{setReply(o=>{if(o.mode==='daily_claim')throw Error('connection reset');return result(o)});const r=await run(args);assert.equal(r.completed,true);assert.deepEqual(calls.map(x=>x.mode),['daily_claim','daily_claim_status']);assert.equal(calls[0].requestId,calls[1].requestId)}))
test('lost status replies retain pending and never repeat the mutating mode',()=>harness(async({run,calls,setReply})=>{setReply(()=>{throw Error('offline')});const a=await run(args);assert.equal(a.status,'unknown');const b=await run({...args,eventKey:'message-2'});assert.equal(b.status,'unknown');assert.equal(calls.filter(x=>x.mode==='daily_claim').length,1);assert.ok(calls.slice(1).every(x=>x.mode==='daily_claim_status'&&x.requestId===calls[0].requestId))}))
test('known success survives local result-file failure and is looked up later',()=>harness(async({run,calls,setReply})=>{let blocked
 setReply(async o=>{if(o.mode==='daily_claim'){const identity=crypto.createHash('sha256').update('7:102515702').digest('hex');blocked=path.join('data/genshin-daily-claims',identity,o.requestId+'.json');await fs.mkdir(blocked)}return result(o)})
 const a=await run(args);assert.equal(a.completed,true);await fs.rmdir(blocked);const b=await run({...args,eventKey:'message-2'});assert.equal(b.completed,true);assert.deepEqual(calls.map(x=>x.mode),['daily_claim','daily_claim_status'])
}))

test('routine claim-only uses separate mode and never accepts extra crafts',()=>harness(async({run,calls,setReply})=>{
 setReply(o=>({...result(o),crafted:0}));const a=await run({...args,claimOnly:true});assert.equal(a.completed,true);assert.equal(calls[0].mode,'daily_claim')
 setReply(o=>({...result(o),crafted:2}));const b=await run({...args,claimOnly:true,eventKey:'bad-extra'});assert.equal(b.status,'unknown')
}))
test('recovery with no local pending marker only queries original status',()=>harness(async({run,calls,setReply})=>{
 setReply(o=>({...result(o),crafted:0}));await run({...args,checkOnly:true,claimOnly:true});assert.deepEqual(calls.map(o=>o.mode),['daily_claim_status'])
}))
test('matching routine lease can run a nested daily claim without taking another slot',()=>harness(async({run,calls,setReply,queue})=>{
 setReply(o=>({...result(o),crafted:0}));const token=Symbol();
 await queue.run({identity:'gs:7:102515702',kind:'routine',token},async()=>{await run({...args,claimOnly:true,actionToken:token});assert.equal(calls.length,1);assert.equal(queue.state.active.size,1)})
 assert.equal(queue.state.active.size,0)
}))

test('recovery cancellation cannot declare the original request unsent',()=>harness(async({run,calls})=>{
 const r=await run({...args,checkOnly:true,canContinue:()=>false});assert.equal(r.status,'unknown');assert.equal(calls.length,0)
}))
test('recovery with missing credentials preserves uncertainty',()=>harness(async({run,calls})=>{
 const r=await run({...args,checkOnly:true});assert.equal(r.status,'unknown');assert.equal(calls.length,0)
},{}))
test('failed recovery notification cannot declare the original request unsent',()=>harness(async({run,calls})=>{
 const r=await run({...args,checkOnly:true,onCheck:()=>false});assert.equal(r.status,'unknown');assert.equal(calls.length,0)
}))

test('fresh routine bypasses only its old pending journal, while preserving the original evidence',()=>harness(async({run,calls,queue})=>{
 const token=Symbol('routine'),identity='gs:'+args.owner+':'+args.uid
 const oldId='a'.repeat(64),dir=path.resolve('data/genshin-daily-claims',crypto.createHash('sha256').update(args.owner+':'+args.uid).digest('hex'))
 await fs.mkdir(dir,{recursive:true});const old={requestId:oldId,count:3,at:new Date().toISOString()}
 await fs.writeFile(path.join(dir,'pending.json'),JSON.stringify(old))
 await queue.run({identity,kind:'routine',token},()=>run({...args,actionToken:token,freshCycle:true,eventKey:'fresh',onStart:()=>false}))
 assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir,oldId+'.superseded-pending.json'),'utf8')),old)
 await assert.rejects(fs.access(path.join(dir,'pending.json')))
 assert.equal(calls.length,0)
 await queue.run({identity,kind:'routine',token},()=>run({...args,actionToken:token,freshCycle:true,eventKey:'fresh'}))
 assert.equal(calls[0].mode,'daily_claim');assert.equal(calls[0].freshCycle,true);assert.notEqual(calls[0].requestId,oldId)
}))
