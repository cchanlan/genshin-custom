import test from 'node:test'
import assert from 'node:assert/strict'
import {runDomain} from '../model/domainRunClient.js'
import {runDomainRoutine} from '../model/domainRoutineClient.js'
import {runGameOperation} from '../model/gameOperationQueue.js'

const biliCredential={account_uid:'123456789',account_token:'x'.repeat(40),account_type:14,device:'a'.repeat(32)}
const domain={order:8,dungeonId:4690,dungeon_id:4690,name:'山风的荆冕'}
const uid='534293677'
const done=requestId=>({uid:Number(uid),owner:'42',mode:'domain',domainOrder:8,dungeonId:4690,requestId,completed:true,status:'completed',runs:1,clears:1,claims:1,condensed_resin_used:1,five_star_total:0,five_star_by_set:{},artifacts:[]})

test('B服原神秘境使用 bilibili_pc 渠道与扫码凭据',async()=>{
 let seen=null
 const result=await runDomain({uid,owner:'42',userId:'42',loginUserId:'42',selfId:'9',source:'bili_pc',biliCredential,domain,count:1,eventKey:'m1',
  sessionTransport:async options=>{seen=options;return done(options.requestId)}})
 assert.equal(result.completed,true)
 assert.equal(seen.channel,'bilibili_pc')
 assert.equal(seen.biliCredential.account_type,14)
 assert.equal(seen.mode,'domain');assert.equal(seen.domainOrder,8);assert.equal(seen.dungeonId,4690);assert.equal(seen.domainCount,1)
})

test('B服原神秘境缺少扫码凭据时不发起请求',async()=>{
 let called=false
 const result=await runDomain({uid,owner:'42',userId:'42',loginUserId:'42',selfId:'9',source:'bili_pc',biliCredential:null,domain,count:1,eventKey:'m2',sessionTransport:async()=>{called=true;return {}}})
 assert.equal(called,false);assert.equal(result.status,'not_sent');assert.match(result.message,/B服扫码登录/)
})

test('B服一条龙秘境步骤使用 bilibili_pc 渠道并带目标字段',async()=>{
 let seen=null
 const token=Symbol('routine')
 const value=await runGameOperation({identity:'gs:42:'+uid,kind:'routine',token},()=>runDomainRoutine({uid,owner:'42',userId:'42',loginUserId:'42',device:'',source:'bili_pc',biliCredential,domain,eventKey:'m3',actionToken:token,
  sessionTransport:async options=>{seen=options;return done(options.requestId)}}))
 assert.equal(value.completed,true)
 assert.equal(seen.channel,'bilibili_pc');assert.equal(seen.biliCredential.account_type,14)
 assert.equal(seen.mode,'domain');assert.equal(seen.domainOrder,8);assert.equal(seen.dungeonId,4690)
})