import test from 'node:test'
import assert from 'node:assert/strict'
import {validMailClaimResult,mailClaimText} from '../model/mailValidation.mjs'
import {stepComplete,stepNames} from '../model/genshinRoutine.js'
import {createRoutineSession} from '../model/routineSession.js'
const uid='100000001'
const base={uid,mode:'mail_claim',claimed:0,mutationRequests:0,proof:'current_snapshot',completed:true,status:'empty'}
test('mail step follows battle pass and precedes optional domain',()=>{
 const keys=Object.keys(stepNames);assert.equal(keys.length,10)
 assert.equal(keys.indexOf('mail'),keys.indexOf('battlepass')+1)
 assert.equal(keys.indexOf('domain'),keys.indexOf('mail')+1)
 assert.equal(keys.indexOf('realmCoin'),keys.indexOf('domain')+1)
})
test('empty mailbox requires a current snapshot and no mutation',()=>{
 assert.ok(validMailClaimResult(base,uid));assert.ok(stepComplete('mail',base));assert.match(mailClaimText(base),/暂无可领取/)
 for(const change of [{uid:'100000002'},{mode:'battlepass'},{proof:'invented'},{claimed:1},{mutationRequests:1},{completed:false}])assert.equal(validMailClaimResult({...base,...change},uid),false)
})
test('claimed mail needs one mutation and a matching server or live-state proof',()=>{
 const value={...base,status:'completed',claimed:3,mutationRequests:1,proof:'server_response',retcode:0}
 assert.ok(validMailClaimResult(value,uid));assert.ok(stepComplete('mail',value));assert.match(mailClaimText(value),/3 封邮件附件/)
 assert.ok(validMailClaimResult({...value,proof:'same_session_mail_state',retcode:undefined},uid))
 for(const change of [{claimed:0},{claimed:1001},{claimed:1.5},{mutationRequests:0},{retcode:5},{retcode:undefined},{proof:'request_journaled'}])assert.equal(validMailClaimResult({...value,...change},uid),false)
})
test('unknown, partial and rejected mail results cannot be completed',()=>{
 for(const status of ['unknown','not_sent','server_rejected','blocked'])assert.equal(stepComplete('mail',{...base,completed:false,status}),false)
 assert.ok(validMailClaimResult({...base,completed:false,status:'unknown',mutationRequests:1,claimed:2,proof:undefined},uid))
 assert.ok(validMailClaimResult({...base,completed:false,status:'server_rejected',mutationRequests:1,claimed:0,retcode:5,proof:undefined},uid))
 assert.equal(validMailClaimResult({...base,completed:false,status:'server_rejected',mutationRequests:1,claimed:0,retcode:0,proof:undefined},uid),false)
 assert.match(mailClaimText({...base,completed:false,status:'unknown',mutationRequests:1,claimed:2,proof:undefined}),/已确认领取 2 封.*待核实/)
})
test('mail claim stays in the same routine transport after battle pass',async()=>{
 let calls=0,steps=[]
 const s=createRoutineSession({transport:async o=>{calls++;let step=o.routineStep;while(step){steps.push(step.mode);step=await o.onRoutineStep({step,result:{completed:true}})}return {completed:true}}})
 for(const [i,mode]of ['daily_claim','battlepass','mail_claim','realm_coin'].entries())assert.equal((await s.request({mode,uid,owner:'7',requestId:String(i+1).repeat(64)})).completed,true)
 await s.close();assert.equal(calls,1);assert.deepEqual(steps,['daily_claim','battlepass','mail_claim','realm_coin'])
})