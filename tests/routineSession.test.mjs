import test from 'node:test'
import assert from 'node:assert/strict'
import {createRoutineSession} from '../model/routineSession.js'
const uid='100000001',owner='7'
const req=(mode,id)=>({uid,owner,mode,requestId:id.repeat(64),craftCount:3,beforeConnect:async()=>true})
function fake({failAt,dieAfter}={}){
 const calls=[],steps=[]
 const transport=async o=>{
  calls.push(o.mode)
  if(o.mode.endsWith('_status'))return {status:'not_sent',completed:false}
  let step=o.routineStep
  while(step){
   steps.push(step.mode)
   if(failAt===step.mode)throw Error('link lost')
   step=await o.onRoutineStep({step,result:{completed:true,status:'completed',requestId:step.requestId}})
   if(dieAfter===steps.length)throw Error('link lost after checkpoint')
  }
  return {completed:true}
 }
 return {transport,calls,steps}
}
test('three step requests share exactly one transport and await the next durable checkpoint',async()=>{
 const f=fake(),s=createRoutineSession(f)
 for(const [mode,id]of [['craft','a'],['expedition','b'],['daily_claim','c']]){const r=await s.request(req(mode,id));assert.equal(r.completed,true);assert.equal(f.steps.length,['craft','expedition','daily_claim'].indexOf(mode)+1)}
 await s.close();assert.deepEqual(f.calls,['routine']);assert.deepEqual(f.steps,['craft','expedition','daily_claim'])
})
test('protected routine transport receives bot id and token, status reads do not',async()=>{
 const calls=[],token='gsb_'+'A'.repeat(43)
 const s=createRoutineSession({botId:'bot-9',apiToken:token,transport:async o=>{
  calls.push(o)
  if(o.mode.endsWith('_status'))return {status:'not_sent',completed:false}
  let step=o.routineStep
  while(step)step=await o.onRoutineStep({step,result:{completed:true,status:'completed',requestId:step.requestId}})
  return {completed:true}
 }})
 await s.request(req('craft','a'))
 await s.request({...req('craft','a'),mode:'craft_status'})
 await s.close()
 assert.equal(calls[0].mode,'routine')
 assert.equal(calls[0].botId,'bot-9')
 assert.equal(calls[0].apiToken,token)
 assert.equal(calls[1].mode,'craft_status')
 assert.equal('apiToken' in calls[1],false)
})
test('resumption starts at unfinished expedition with no craft',async()=>{
 const f=fake(),s=createRoutineSession(f);await s.request(req('expedition','a'));await s.request(req('daily_claim','b'));await s.close();assert.deepEqual(f.steps,['expedition','daily_claim']);assert.deepEqual(f.calls,['routine'])
})
test('status recovery never opens a game session',async()=>{
 const f=fake(),s=createRoutineSession(f);await s.request(req('craft_status','a'));await s.close();assert.deepEqual(f.calls,['craft_status']);assert.deepEqual(f.steps,[])
})
test('later binding change stops without another step',async()=>{
 const f=fake(),s=createRoutineSession(f);await s.request(req('craft','a'));const result=await s.request({...req('expedition','b'),beforeConnect:async()=>false});assert.equal(result.status,'not_sent');await s.close();assert.deepEqual(f.steps,['craft'])
})
test('disconnect cannot silently start another login',async()=>{
 const f=fake({failAt:'expedition'}),s=createRoutineSession(f);await s.request(req('craft','a'));assert.equal((await s.request(req('expedition','b'))).status,'unknown');assert.equal((await s.request(req('craft','c'))).status,'unknown');await s.close();assert.deepEqual(f.calls,['routine'])
})
test('failure before the first result remains unknown and read-only recovery is available',async()=>{
 const f=fake({failAt:'craft'}),s=createRoutineSession(f);assert.equal((await s.request(req('craft','a'))).status,'unknown');assert.equal((await s.request(req('craft_status','a'))).status,'not_sent');await s.close();assert.deepEqual(f.calls,['routine','craft_status'])
})
test('other accounts, repeated request ids and already completed steps are refused',async()=>{
 const f=fake(),s=createRoutineSession(f);await s.request(req('craft','a'));assert.equal((await s.request({...req('expedition','b'),owner:'8'})).status,'unknown');assert.equal((await s.request(req('craft','a'))).status,'unknown');assert.equal((await s.request(req('craft','c'))).startSent,false);await s.close();assert.deepEqual(f.steps,['craft'])
})
test('mismatched progress cannot confirm a local pending request',async()=>{
 const s=createRoutineSession({transport:async o=>o.onRoutineStep({step:{...o.routineStep,requestId:'b'.repeat(64)},result:{completed:true}})});assert.equal((await s.request(req('craft','a'))).status,'unknown');await s.close()
})

test('a saved completed expedition can be skipped between unfinished craft and daily',async()=>{
 const f=fake(),s=createRoutineSession(f);await s.request(req('craft','a'));assert.equal(s.canContinue(),true);await s.request(req('daily_claim','b'));await s.close();assert.equal(s.canContinue(),false);assert.deepEqual(f.steps,['craft','daily_claim'])
})

test('final balance shares the existing login and can also be the only resumed step',async()=>{
 const f=fake(),s=createRoutineSession(f)
 for(const [mode,id]of [['craft','a'],['expedition','b'],['daily_claim','c'],['balance','d']])assert.equal((await s.request(req(mode,id))).completed,true)
 await s.close();assert.deepEqual(f.calls,['routine']);assert.deepEqual(f.steps,['craft','expedition','daily_claim','balance'])
 const g=fake(),resumed=createRoutineSession(g);await resumed.request(req('balance','e'));await resumed.close();assert.deepEqual(g.calls,['routine']);assert.deepEqual(g.steps,['balance'])
})
test('domain step shares the same transport and carries target fields',async()=>{
 const descriptors=[],s=createRoutineSession({transport:async o=>{let step=o.routineStep;while(step){descriptors.push(step);step=await o.onRoutineStep({step,result:{completed:true}})}}});await s.request({...req('domain','d'),domainOrder:8,dungeonId:4690});await s.close();assert.equal(descriptors[0].domainOrder,8);assert.equal(descriptors[0].dungeonId,4690)})
test('nine fresh steps share one transport, including independent realm receipts',async()=>{
 const f=fake(),s=createRoutineSession(f),modes=['craft','expedition','daily_claim','battlepass','mail_claim','realm_coin','realm_fetter','realm_resin','balance']
 for(const [i,mode]of modes.entries())assert.equal((await s.request(req(mode,String(i+1)))).completed,true)
 await s.close();assert.deepEqual(f.calls,['routine']);assert.deepEqual(f.steps,modes)
})

test('fresh-cycle policy reaches every routine step but not old status reads',async()=>{
 const descriptors=[],s=createRoutineSession({transport:async o=>{
  if(o.mode.endsWith('_status'))return {status:'unknown',completed:false}
  let step=o.routineStep
  while(step){descriptors.push(step);step=await o.onRoutineStep({step,result:{completed:true}})}
  return {completed:true}
 }})
 await s.request({...req('craft','a'),freshCycle:true});await s.request({...req('expedition','b'),freshCycle:true});await s.close()
 assert.ok(descriptors.every(step=>step.freshCycle===true))
})

test('third safe attempt is allowed, fourth is rejected',async()=>{
 const steps=[],s=createRoutineSession({transport:async o=>{let step=o.routineStep;while(step){steps.push(step.mode);step=await o.onRoutineStep({step,result:{completed:false,status:'not_sent'}})}return {completed:false}}})
 await s.request(req('craft','a'));await s.request(req('expedition','b'));await s.request(req('craft','c'))
 await s.request(req('craft','d'));assert.equal((await s.request(req('craft','e'))).startSent,false);await s.close();assert.deepEqual(steps,['craft','expedition','craft','craft'])
})


test('a cached recheck must match both the original UID and request; domain checks never launch another run',async()=>{
 for(const bad of ['uid','requestId','mode','none']){
  const calls=[]
  const s=createRoutineSession({transport:async o=>{
   calls.push(o.mode)
   const first=o.routineStep, next=await o.onRoutineStep({step:first,result:{completed:false,status:'unknown'}})
   const recheck={uid,mode:'domain',requestId:first.requestId,result:{uid,completed:true,requestId:first.requestId}}
   if(bad!=='none')recheck[bad]='other'
   await o.onRoutineStep({step:next,result:{completed:true},recheck})
  }})
  await s.request({...req('domain','a'),domainOrder:2,dungeonId:4483});await s.request(req('realm_coin','b'))
  const result=await s.request(req('domain_status','a'));assert.equal(result.completed,bad==='none');await s.close();assert.deepEqual(calls,['routine'])
 }
})
