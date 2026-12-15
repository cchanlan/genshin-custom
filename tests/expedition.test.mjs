import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {WebSocketServer} from 'ws'
import {expeditionIdentity,expeditionHelp,validExpeditionResult,expeditionResultText} from '../model/expedition.js'
import {runBalanceSession} from '../model/balanceTransport.js'
const uid='102515702',id='a'.repeat(64),user={qq:'42',getUid:()=>uid,getUidData:()=>({type:'ck',ltuid:'7'}),mysUsers:{7:{ltuid:7,ck:'ltuid=7;',getUids:()=>[uid]}}}
test('UID and CK gates never select another account',()=>{
 assert.match(expeditionIdentity({...user,getUid:()=>''},{user_id:42}).message,/#绑定uid.*#扫码登录/)
 assert.match(expeditionIdentity({...user,getUidData:()=>({type:'reg'})},{user_id:42}).message,/CK.*#扫码登录/)
 assert.match(expeditionIdentity(user,{user_id:42,at:43}).message,/不能替他人/)
 assert.equal(expeditionIdentity(user,{user_id:42}).uid,uid)
})
test('result validates same request and distinguishes partial stages',()=>{
 const r={uid,requestId:id,status:'completed',completed:true,claimed:3,redispatched:3,queried_at:new Date().toISOString()}
 assert.ok(validExpeditionResult(r,uid,id));assert.equal(validExpeditionResult({...r,redispatched:2},uid,id),false);assert.equal(validExpeditionResult(r,uid,'b'.repeat(64)),false)
 assert.ok(validExpeditionResult({...r,status:'partial',completed:false,redispatched:1},uid,id));assert.match(expeditionResultText(r),/原角色、原地点、原时长/)
})
for(const mode of ['expedition','expedition_status'])test('transport '+mode+' sends no long-term credentials',async()=>{
 const server=new WebSocketServer({host:'127.0.0.1',port:0});await new Promise(r=>server.once('listening',r));let start
 server.on('connection',ws=>ws.once('message',b=>{start=JSON.parse(b);ws.send(JSON.stringify({type:'ready',transport:mode==='expedition'?'udp-brotli-v1':'json'}));ws.send(JSON.stringify({type:'result',result:{completed:false,status:'not_sent'}}))}))
 try{await runBalanceSession({apiUrl:'http://127.0.0.1:'+server.address().port,uid,owner:'7',mode,requestId:id,credentials:{ck:'never-send-this',entry:{stoken:'never-send-this',mid:'never-send-this'}}});assert.equal(start.requestId,id);assert.equal(start.mode,mode);assert.equal(JSON.stringify(start).includes('never-send-this'),false)}finally{await new Promise(r=>server.close(r))}
})
test('no standalone expedition or commission app remains registered',async()=>{
 const files=await fs.readdir(new URL('../apps/',import.meta.url));assert.equal(files.includes('expedition.js'),false);assert.equal(files.includes('dailyCommission.js'),false)
 const {helpGroups}=await import('../model/gsHelpCatalog.js');const entries=helpGroups.flatMap(g=>g.entries)
 for(const command of ['#探索派遣','#一键探索派遣','#一键委托'])assert.equal(entries.some(e=>e.samples.includes(command)),false)
 assert.match(expeditionHelp,/#原神一条龙/)
})
