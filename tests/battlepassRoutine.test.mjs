import test from 'node:test'
import assert from 'node:assert/strict'
import {validBattlePassResult,battlePassText} from '../model/battlepassValidation.mjs'
import {stepComplete,stepNames} from '../model/genshinRoutine.js'
import {createRoutineSession} from '../model/routineSession.js'
const uid='100000001',base={uid,mode:'battlepass',claimed:0,mutationRequests:0,proof:'current_snapshot',completed:true,status:'empty'}
test('mission step follows commissions and precedes realm, with no new command aliases',()=>{
 const keys=Object.keys(stepNames);assert.equal(keys.length,10);assert.equal(keys.indexOf('battlepass'),keys.indexOf('daily')+1);assert.equal(keys.indexOf('mail'),keys.indexOf('battlepass')+1);assert.equal(keys.indexOf('domain'),keys.indexOf('mail')+1);assert.equal(keys.indexOf('realmCoin'),keys.indexOf('domain')+1)
})
test('empty and inactive require current snapshot and no mutation',()=>{
 assert.ok(validBattlePassResult(base,uid));assert.ok(stepComplete('battlepass',base));assert.match(battlePassText(base),/暂无/)
 assert.ok(validBattlePassResult({...base,status:'skipped',reason:'inactive'},uid))
 for(const change of [{uid:'100000002'},{proof:'invented'},{claimed:1},{mutationRequests:1},{status:'skipped',reason:'invented'}])assert.equal(validBattlePassResult({...base,...change},uid),false)
})
test('successful mission XP needs server receipt and actual claimed count',()=>{
 const r={...base,status:'completed',claimed:3,mutationRequests:1,proof:'server_response',retcode:0};assert.ok(validBattlePassResult(r,uid));assert.match(battlePassText(r),/3 项纪行任务经验/)
 for(const change of [{claimed:0},{claimed:-1},{claimed:1001},{claimed:1.1},{retcode:5},{retcode:undefined},{mutationRequests:0},{proof:'request_journaled'}])assert.equal(validBattlePassResult({...r,...change},uid),false)
})
test('unknown and rejected results cannot be classified as completed',()=>{
 for(const status of ['unknown','not_sent','server_rejected'])assert.equal(stepComplete('battlepass',{...base,status}),false)
 assert.ok(validBattlePassResult({...base,completed:false,status:'unknown',mutationRequests:1},uid))
 assert.ok(!validBattlePassResult({...base,completed:false,status:'not_sent',mutationRequests:1},uid))
})
test('commission -> mission XP -> realm continue in the very same transport',async()=>{
 let calls=0,steps=[]
 const s=createRoutineSession({transport:async o=>{calls++;let step=o.routineStep;while(step){steps.push(step.mode);step=await o.onRoutineStep({step,result:{completed:true}})}return {completed:true}}})
 for(const [i,mode]of ['daily_claim','battlepass','mail_claim','realm_coin'].entries())assert.equal((await s.request({mode,uid,owner:'7',requestId:String(i+1).repeat(64)})).completed,true)
 await s.close();assert.equal(calls,1);assert.deepEqual(steps,['daily_claim','battlepass','mail_claim','realm_coin'])
})
