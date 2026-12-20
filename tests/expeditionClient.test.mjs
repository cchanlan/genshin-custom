import { readGameCredentials, isLoginUserId } from '../model/gameCredentials.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import YAML from 'yaml'
import {validExpeditionResult} from '../model/expedition.js'
import {createGameOperationQueue} from '../model/gameOperationQueue.js'
import {resolveGenshinClientChannel} from '../model/gameChannel.js'
const raw=await fs.readFile(new URL('../model/expeditionClient.js',import.meta.url),'utf8'),source=raw.replace(/^import .*$/gm,'').replace('export async function runExpedition','async function runExpedition')
const args={uid:'102515702',owner:'7',userId:'42',ck:'ltuid=7;',eventKey:'message-1'}
function result(o,status='completed'){return {uid:Number(o.uid),requestId:o.requestId,status,completed:status==='completed',claimed:3,redispatched:status==='completed'?3:0,queried_at:new Date().toISOString(),message:'已领取3处，重新派遣尚未确认'}}
async function harness(fn,entry={stoken:'local-token',mid:'local-mid',stuid:'7'}){
 const cwd=process.cwd(),tmp=await fs.mkdtemp(path.join(os.tmpdir(),'expedition-client-'));process.chdir(tmp);delete globalThis[Symbol.for('genshin.balance.api.runtime.v1')]
 await fs.mkdir('plugins/xiaoyao-cvs-plugin/data/yaml',{recursive:true});await fs.writeFile('plugins/xiaoyao-cvs-plugin/data/yaml/42.yaml',YAML.stringify({'102515702':entry}))
 const calls=[];let reply=o=>result(o)
 const queue=createGameOperationQueue({maxWaitMs:1000})
 const run=new Function('isLoginUserId','readGameCredentials','fs','path','crypto','YAML','getBalanceConfig','runBalanceSession','validExpeditionResult','runGameOperation','isGameOperationOwner','resolveGenshinClientChannel',source+';return runExpedition')(isLoginUserId,readGameCredentials,fs,path,crypto,YAML,()=>({apiUrl:'https://example.invalid'}),async o=>{calls.push(o);return reply(o)},validExpeditionResult,queue.run,queue.isOwner,resolveGenshinClientChannel)
 try{await fn({run,calls,queue,setReply:f=>reply=f,tmp})}finally{process.chdir(cwd);delete globalThis[Symbol.for('genshin.balance.api.runtime.v1')];await fs.rm(tmp,{recursive:true,force:true})}
}
test('missing same-UID stoken prevents start and network',()=>harness(async({run,calls})=>{let starts=0;const r=await run({...args,onStart:()=>starts++});assert.match(r.message,/#扫码登录/);assert.equal(starts,0);assert.equal(calls.length,0)},{}))
test('binding changed during queue wait prevents expedition dispatch',()=>harness(async({run,calls})=>{let starts=0;const r=await run({...args,canContinue:()=>false,onStart:()=>starts++});assert.match(r.message,/排队期间/);assert.equal(starts,0);assert.equal(calls.length,0)}))
test('failed warning reply prevents dispatch',()=>harness(async({run,calls})=>{await run({...args,onStart:()=>false});assert.equal(calls.length,0)}))
test('same message ID reuses persisted result',()=>harness(async({run,calls})=>{await run(args);await run(args);assert.equal(calls.length,1)}))
test('lost reply automatically looks up status without repeating expedition',()=>harness(async({run,calls,setReply})=>{setReply(o=>o.mode==='expedition'?{completed:false}:result(o));const r=await run(args);assert.equal(r.completed,true);assert.equal(calls.length,2);assert.equal(calls[1].mode,'expedition_status');assert.equal(calls[1].requestId,calls[0].requestId)}))
test('claimed but unconfirmed dispatch keeps pending; next command only checks',()=>harness(async({run,calls,setReply})=>{setReply(o=>result(o,'partial'));await run(args);await run({...args,eventKey:'message-2'});assert.deepEqual(calls.map(x=>x.mode),['expedition','expedition_status']);assert.equal(calls[0].requestId,calls[1].requestId)}))
test('same-account expedition joins the queue and waits for its turn',()=>harness(async({run,calls,queue})=>{let release,queued=0;const held=queue.run({identity:'gs:7:102515702',kind:'hold'},()=>new Promise(r=>{release=r}));while(!release)await new Promise(r=>setImmediate(r));const waiting=run({...args,onQueued:()=>queued++});await new Promise(r=>setImmediate(r));await new Promise(r=>setTimeout(r,25));assert.equal(calls.length,0);assert.equal(queued,1);release();await held;await waiting;assert.equal(calls.length,1)}))
test('claiming rewards preserves the manually refreshed balance cache even when partial',()=>harness(async({run,setReply})=>{await fs.mkdir('data/genshin-balance/cache',{recursive:true});await fs.writeFile('data/genshin-balance/cache/102515702.json','{}');setReply(o=>result(o,'partial'));await run(args);assert.equal(await fs.readFile('data/genshin-balance/cache/102515702.json','utf8'),'{}')}))

test('status-only recovery never claims even if local pending file is missing',()=>harness(async({run,calls})=>{await run({...args,checkOnly:true});assert.deepEqual(calls.map(o=>o.mode),['expedition_status'])}))

test('thrown connection error queries original result instead of resending',()=>harness(async({run,calls,setReply})=>{
 setReply(o=>{if(o.mode==='expedition')throw Error('connection reset');return result(o)})
 const r=await run(args);assert.equal(r.completed,true);assert.deepEqual(calls.map(o=>o.mode),['expedition','expedition_status']);assert.equal(calls[0].requestId,calls[1].requestId)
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
 const oldId='a'.repeat(64),dir=path.resolve('data/genshin-expedition',crypto.createHash('sha256').update(args.owner+':'+args.uid).digest('hex'))
 await fs.mkdir(dir,{recursive:true});const old={requestId:oldId,count:3,at:new Date().toISOString()}
 await fs.writeFile(path.join(dir,'pending.json'),JSON.stringify(old))
 await queue.run({identity,kind:'routine',token},()=>run({...args,actionToken:token,freshCycle:true,eventKey:'fresh',onStart:()=>false}))
 assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir,oldId+'.superseded-pending.json'),'utf8')),old)
 await assert.rejects(fs.access(path.join(dir,'pending.json')))
 assert.equal(calls.length,0)
 await queue.run({identity,kind:'routine',token},()=>run({...args,actionToken:token,freshCycle:true,eventKey:'fresh'}))
 assert.equal(calls[0].mode,'expedition');assert.equal(calls[0].freshCycle,true);assert.notEqual(calls[0].requestId,oldId)
}))
