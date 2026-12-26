import { readGameCredentials, isLoginUserId } from '../model/gameCredentials.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import YAML from 'yaml'
import { validCraftResult, craftRule, craftHelp, parseCraftCount, craftIdentity, craftResultText } from '../model/resinCraft.js'
import {createGameOperationQueue} from '../model/gameOperationQueue.js'
import {resolveGenshinClientChannel} from '../model/gameChannel.js'
const raw=await fs.readFile(new URL('../model/resinCraftClient.js',import.meta.url),'utf8')
const source=raw.replace(/^import .*$/gm,'').replace('export async function craftResin','async function craftResin')
const appRaw=await fs.readFile(new URL('../apps/resinCraft.js',import.meta.url),'utf8')
const appSource=appRaw.slice(appRaw.indexOf('export class')).replace('export class','return class')
const args={uid:'102515702',owner:'7',userId:'42',ck:'ltuid=7;',count:1,eventKey:'message-1'}
function result(options,status='not_sent'){return {uid:Number(options.uid),count:options.craftCount,requestId:options.requestId,completed:false,status,message:'checked'}}
async function harness(fn,entry={stoken:'local-token',mid:'local-mid',stuid:'7'}){
 const cwd=process.cwd(),tmp=await fs.mkdtemp(path.join(os.tmpdir(),'resin-client-'));process.chdir(tmp);delete globalThis[Symbol.for('genshin.balance.api.runtime.v1')]
 await fs.mkdir('plugins/xiaoyao-cvs-plugin/data/yaml',{recursive:true});await fs.writeFile('plugins/xiaoyao-cvs-plugin/data/yaml/42.yaml',YAML.stringify({'102515702':entry}))
 const calls=[];let reply=options=>result(options)
 const queue=createGameOperationQueue({maxWaitMs:1000})
 const run=new Function('isLoginUserId','readGameCredentials','fs','path','crypto','YAML','getBalanceConfig','runBalanceSession','validCraftResult','runGameOperation','isGameOperationOwner','resolveGenshinClientChannel',source+';return craftResin')(isLoginUserId,readGameCredentials,fs,path,crypto,YAML,()=>({apiUrl:'https://example.invalid'}),async options=>{calls.push(options);return reply(options)},validCraftResult,queue.run,queue.isOwner,resolveGenshinClientChannel)
 try{await fn({run,calls,queue,setReply:f=>reply=f,tmp})}finally{process.chdir(cwd);delete globalThis[Symbol.for('genshin.balance.api.runtime.v1')];await fs.rm(tmp,{recursive:true,force:true})}
}
test('missing same-UID login ticket never calls network or start reply',()=>harness(async({run,calls})=>{let starts=0;const r=await run({...args,onStart:()=>starts++});assert.match(r.message,/#扫码登录/);assert.equal(starts,0);assert.equal(calls.length,0)},{}))
test('binding changed during queue wait prevents craft dispatch',()=>harness(async({run,calls})=>{let starts=0;const r=await run({...args,canContinue:()=>false,onStart:()=>starts++});assert.match(r.message,/排队期间/);assert.equal(starts,0);assert.equal(calls.length,0)}))
test('failed warning reply prevents dispatch',()=>harness(async({run,calls})=>{await run({...args,onStart:()=>false});assert.equal(calls.length,0)}))
test('duplicate message id and module reload reuse persisted outcome',()=>harness(async({run,calls})=>{await run(args);await run(args);assert.equal(calls.length,1)}))
test('uncertain result checks original request without sending requested new count',()=>harness(async({run,calls,setReply})=>{setReply(o=>result(o,'unknown'));await run(args);setReply(o=>result(o));const r=await run({...args,count:3,eventKey:'message-2'});assert.equal(calls.length,5);assert.equal(calls.filter(x=>x.mode==='craft').length,1);assert.ok(calls.slice(1).every(x=>x.mode==='craft_status'&&x.requestId===calls[0].requestId&&x.craftCount===1));assert.match(r.message,/仅核查/)}))
test('same-account craft joins the queue and waits for its turn',()=>harness(async({run,calls,queue})=>{let release,queued=0;const held=queue.run({identity:'gs:7:102515702',kind:'hold'},()=>new Promise(r=>{release=r}));while(!release)await new Promise(r=>setImmediate(r));const waiting=run({...args,onQueued:()=>queued++});await new Promise(r=>setImmediate(r));await new Promise(r=>setTimeout(r,25));assert.equal(calls.length,0);assert.equal(queued,1);release();await held;await waiting;assert.equal(calls.length,1)}))
test('verified success preserves the manually refreshed balance cache',()=>harness(async({run,setReply})=>{await fs.mkdir('data/genshin-balance/cache',{recursive:true});await fs.writeFile('data/genshin-balance/cache/102515702.json','{}');setReply(o=>({...result(o),status:'verified_success',completed:true,queried_at:new Date().toISOString(),before:{original_resin:66,crystal_core:2,mora:1000,condensed_resin:0},after:{original_resin:6,crystal_core:1,mora:900,condensed_resin:1}}));const r=await run(args);assert.equal(r.completed,true);assert.equal(await fs.readFile('data/genshin-balance/cache/102515702.json','utf8'),'{}')}))

function confirmed(o){return {...result(o),status:'server_confirmed',completed:true,queried_at:new Date().toISOString(),confirmation:{retcode:0,combineId:22007,count:o.craftCount,productId:220007,unitCount:1}}}
test('lost reply is recovered automatically using status-only request',()=>harness(async({run,calls,setReply})=>{
 setReply(o=>o.mode==='craft'?{completed:false}:confirmed(o));const r=await run(args);assert.equal(r.status,'server_confirmed');assert.equal(calls.length,2);assert.equal(calls[1].mode,'craft_status');assert.equal(calls[1].requestId,calls[0].requestId);assert.equal(calls.filter(x=>x.mode==='craft').length,1)
}))
test('server-confirmed success without synced inventory is reported as success',()=>harness(async({run,calls,setReply})=>{setReply(confirmed);const r=await run(args);assert.equal(r.completed,true);assert.equal(r.after,undefined);assert.equal(calls.length,1)}))
test('an unusable old balance cache cannot downgrade confirmed consumption',()=>harness(async({run,setReply})=>{await fs.mkdir('data/genshin-balance/cache/102515702.json',{recursive:true});setReply(confirmed);const r=await run(args);assert.equal(r.completed,true);assert.equal(r.status,'server_confirmed')}))

test('status-only recovery never crafts even if local pending file is missing',()=>harness(async({run,calls})=>{await run({...args,checkOnly:true});assert.deepEqual(calls.map(o=>o.mode),['craft_status'])}))

test('thrown connection error queries original result instead of resending',()=>harness(async({run,calls,setReply})=>{
 setReply(o=>{if(o.mode==='craft')throw Error('connection reset');return confirmed(o)})
 const r=await run(args);assert.equal(r.completed,true);assert.deepEqual(calls.map(o=>o.mode),['craft','craft_status']);assert.equal(calls[0].requestId,calls[1].requestId)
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

for (const prefix of ['测试官机.1', '测试官机(一)', '测试 官机+1']) for (const sep of ['!', process.platform==='win32'?'\uf03a':':']) {
 const actor=prefix+sep+'OPENID123'
 test('官机自定义前缀不误报未绑定：' + actor, () => harness(async ({run,calls}) => {
  const entry={uid:args.uid,userId:actor,stuid:args.owner,stoken:'fake-ticket',mid:'fake-mid'}
  await fs.writeFile('plugins/xiaoyao-cvs-plugin/data/yaml/'+actor+'.yaml',YAML.stringify({[args.uid]:entry}))
  let starts=0
  await run({...args,userId:actor,onStart:()=>{starts++;return false}})
  assert.equal(starts,1);assert.equal(calls.length,0)
 }))
}

test('身份错误按原因提示而不是一律声称未绑定UID，不触发网络或开始通知',()=>harness(async({run,calls})=>{
 let starts=0
 for(const [change,pattern] of [[{userId:'bad/path'},/聊天账号标识不受支持/],[{owner:'unknown'},/账号绑定异常/],[{ck:null},/Cookie/],[{ck:''},/Cookie/]]) {
  const r=await run({...args,...change,onStart:()=>starts++})
  assert.equal(r.status,'not_sent');assert.match(r.message,pattern)
 }
 assert.equal(starts,0);assert.equal(calls.length,0)
}))

test('fresh routine bypasses only its old pending journal, while preserving the original evidence',()=>harness(async({run,calls,queue})=>{
 const token=Symbol('routine'),identity='gs:'+args.owner+':'+args.uid
 const oldId='a'.repeat(64),dir=path.resolve('data/genshin-resin-craft',crypto.createHash('sha256').update(args.owner+':'+args.uid).digest('hex'))
 await fs.mkdir(dir,{recursive:true});const old={requestId:oldId,count:3,at:new Date().toISOString()}
 await fs.writeFile(path.join(dir,'pending.json'),JSON.stringify(old))
 await queue.run({identity,kind:'routine',token},()=>run({...args,actionToken:token,freshCycle:true,eventKey:'fresh',onStart:()=>false}))
 assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir,oldId+'.superseded-pending.json'),'utf8')),old)
 await assert.rejects(fs.access(path.join(dir,'pending.json')))
 assert.equal(calls.length,0)
 await queue.run({identity,kind:'routine',token},()=>run({...args,actionToken:token,freshCycle:true,eventKey:'fresh'}))
 assert.equal(calls[0].mode,'craft');assert.equal(calls[0].freshCycle,true);assert.notEqual(calls[0].requestId,oldId)
}))

test('B服独立合成入口加载当前UID授权后再进入统一游戏队列',async()=>{
 const replies=[],loaded=[],calls=[]
 class Plugin{constructor(options){Object.assign(this,options)}async reply(value){replies.push(value);return true}}
 const binding={type:'bili_pc',source:'bili_pc',uid:'501616623',bindingKey:'bili_pc:501616623'}
 const user={qq:'42',getUid:()=> '501616623',getUidData:()=>binding,mysUsers:{}}
 const Handler=new Function('plugin','NoteUser','craftRule','craftHelp','parseCraftCount','craftIdentity','craftResultText','craftResin','loadBiliPcGameCredential',appSource)(Plugin,{create:async()=>user},craftRule,craftHelp,parseCraftCount,craftIdentity,craftResultText,async identity=>{calls.push(identity);return {status:'not_sent',message:'ok'}},async identity=>{loaded.push(identity);return {account_uid:'123456789',account_token:'x'.repeat(40),account_type:14,device:'a'.repeat(32)}})
 const h=new Handler();h.e={self_id:'9',user_id:'42',msg:'#合成体力+1',message_id:'m1',isGroup:false}
 await h.craft()
 assert.equal(loaded.length,1);assert.equal(loaded[0].uid,'501616623');assert.equal(loaded[0].selfId,'9')
 assert.equal(calls.length,1);assert.equal(calls[0].biliCredential.account_uid,'123456789');assert.equal(replies.length,1)
})
