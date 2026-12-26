import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {createRoutineRunner} from '../model/genshinRoutineClient.js'
import {routineStore} from '../model/genshinRoutineStore.js'
import {gameDay} from '../model/genshinRoutine.js'
const id={uid:'100000001',owner:'7',userId:'42',ck:'PRIVATE',device:'PRIVATE-DEVICE'}
const order=['craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance']
function fixture(options={}){
 let current=options.record,now=Date.parse('2026-12-15T09:00:00+08:00'),waits=[]
 const calls=[],archives=[],invocations=new Map()
 const store=options.store||{load:async()=>structuredClone(current),save:async(_,r)=>{current=structuredClone(r);for(const key of r.invocations||[])invocations.set(key,structuredClone(r))},archive:async(_,r)=>{archives.push(structuredClone(r));for(const key of r.invocations||[])invocations.set(key,structuredClone(r))},loadInvocation:async(_,key)=>structuredClone(invocations.get(key))}
 function result(name){
  if(name==='craft')return {uid:id.uid,count:3,crafted:2,priorCount:0,stock:3,craftPlanVersion:3,status:'routine_ready',completed:true,day:gameDay(now)}
  if(name==='expedition')return {uid:id.uid,claimed:2,redispatched:2,status:'completed',completed:true}
  if(name==='daily')return {uid:id.uid,status:'already_done',completed:true,crafted:0,stages:0,bonus:false,day:gameDay(now)}
  if(name==='battlepass')return {uid:id.uid,mode:'battlepass',status:'empty',completed:true,claimed:0,mutationRequests:0,proof:'current_snapshot',day:gameDay(now)}
  if(name==='mail')return {uid:id.uid,mode:'mail_claim',status:'empty',completed:true,claimed:0,mutationRequests:0,proof:'current_snapshot'}
  if(name==='balance')return {uid:id.uid,status:'completed',completed:true,queried_at:new Date().toISOString(),primary_store_snapshot_seen:true,balances:{primogems:0,mora:1000,intertwined_fate:0,acquaint_fate:0}}
  return {uid:id.uid,mode:{realmCoin:'realm_coin',realmFetter:'realm_fetter',realmResin:'realm_resin'}[name],claimed:0,purchased:0,mutationRequests:0,completed:true,status:name==='realmResin'?'skipped':'empty',...(name==='realmResin'?{reason:'weekly_limit'}:{})}
 }
 const actions=Object.fromEntries(order.map(name=>[name,async args=>{
  calls.push({name,check:args.checkOnly,key:args.eventKey})
  if(options.action){const custom=await options.action(name,args,result(name));if(custom)return custom}
  if(!args.checkOnly)assert.notEqual(await args.beforeDispatch(),false)
  return result(name)
 }]))
 const runner=createRoutineRunner({store,clock:()=>now,sleep:async ms=>{now+=ms;waits.push(ms)},queue:async(_,fn)=>fn(),actions,checkCredentials:async()=>'',supports:async()=>true,sessionFactory:()=>({canContinue:()=>true,close:async()=>{}})})
 return {run:runner,store,calls,archives,waits,get record(){return current},advance:ms=>now+=ms}
}
test('every independent invocation repeats all nine checks and creates fresh transaction keys',async()=>{
 const f=fixture();const first=await f.run(id,{invocation:'manual-1'}),second=await f.run(id,{invocation:'manual-2'})
 assert.equal(second.status,'completed');assert.notEqual(first.runId,second.runId);assert.deepEqual(f.calls.map(c=>c.name),[...order,...order]);assert.equal(f.archives.length,1)
 for(const name of order)assert.notEqual(first.steps[name].eventKey,second.steps[name].eventKey)
})
test('anonymous internal runs are fresh rather than a daily replay',async()=>{
 const f=fixture();await f.run(id);await f.run(id);assert.equal(f.calls.length,18)
})
test('duplicate current and older messages reuse their own report, never a new login',async()=>{
 const f=fixture(),a=await f.run(id,{invocation:'a'});await f.run(id,{invocation:'b'});const before=f.calls.length
 assert.equal((await f.run(id,{invocation:'a'})).runId,a.runId);assert.equal((await f.run(id,{invocation:'b'})).replayed,true);assert.equal(f.calls.length,before)
})
test('dedupe survives more than eight triggers and game-day changes',async()=>{
 const f=fixture();const first=await f.run(id,{invocation:'original'})
 for(let i=0;i<10;i++)await f.run(id,{invocation:'new-'+i})
 f.advance(86400000);const before=f.calls.length,result=await f.run(id,{invocation:'original'});assert.equal(result.runId,first.runId);assert.equal(f.calls.length,before)
})
test('unknown craft is skipped without replay and a new trigger starts a fresh request',async()=>{
 const f=fixture({action:async name=>name==='craft'?{status:'unknown',completed:false}:null})
 const a=await f.run(id,{invocation:'a'}),b=await f.run(id,{invocation:'b'})
 assert.equal(a.status,'pending');assert.equal(b.status,'pending');assert.deepEqual(f.calls.map(c=>c.name),[...order,'craft','craft',...order,'craft','craft']);assert.equal(a.steps.craft.attempt,3);assert.equal(b.steps.craft.attempt,3);assert.notEqual(a.steps.craft.eventKey,b.steps.craft.eventKey)
})
test('a new command executes a full new cycle without first querying the old craft',async()=>{
 let first=true;const f=fixture({action:async(name,args)=>{if(first&&name==='craft'&&!args.checkOnly){first=false;return {status:'unknown',completed:false}}}})
 const a=await f.run(id,{invocation:'a'}),b=await f.run(id,{invocation:'b'})
 assert.equal(a.status,'completed');assert.equal(b.status,'completed');assert.deepEqual(f.calls.map(c=>[c.name,c.check]),[...order.map(n=>[n,false]),['craft',false],...order.map(n=>[n,false])]);assert.notEqual(a.runId,b.runId)
})
test('partial expeditions do not block a new cycle from checking current state',async()=>{
 const f=fixture({action:async name=>name==='expedition'?{status:'partial',completed:false,claimed:1,redispatched:0}:null})
 await f.run(id,{invocation:'a'});await f.run(id,{invocation:'b'});const cycle=[...order,'expedition','expedition'];assert.deepEqual(f.calls.map(c=>[c.name,c.check]),[...cycle.map((n,i)=>[n,false]),...cycle.map((n,i)=>[n,false])])
})
test('recovery-only never opens a fresh cycle after reconciliation',async()=>{
 let unknown=true;const f=fixture({action:async name=>{if(name==='craft'&&unknown)return {status:'unknown',completed:false}}})
 await f.run(id,{invocation:'a'});unknown=false;const r=await f.run(id,{invocation:'b',recoveryOnly:true})
 assert.equal(f.calls.length,12);assert.equal(f.calls[11].check,true);assert.equal(r.status,'completed')
})
test('a saved no-completed expedition does not suppress future completed expeditions',async()=>{
 let fresh=false;const f=fixture({action:async name=>name==='expedition'&&!fresh?{uid:id.uid,status:'no_completed',completed:true,claimed:0,redispatched:0}:null})
 const a=await f.run(id,{invocation:'a'});fresh=true;const b=await f.run(id,{invocation:'b'})
 assert.equal(a.steps.expedition.result.claimed,0);assert.equal(b.steps.expedition.result.claimed,2);assert.equal(f.calls.filter(c=>c.name==='expedition'&&!c.check).length,2)
})
test('weekly resin remains limited even though every new cycle checks it again',async()=>{
 const f=fixture();await f.run(id,{invocation:'manual'});const r=await f.run(id,{invocation:'scheduled:slot'})
 assert.equal(f.calls.filter(c=>c.name==='realmResin').length,2);assert.equal(r.steps.realmResin.result.purchased,0);assert.equal(r.steps.realmResin.result.reason,'weekly_limit')
})
test('persistent invocation reports and per-run history survive process recreation',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'routine-invocation-store-'))
 try{
  const f=fixture({store:routineStore(dir)}),a=await f.run(id,{invocation:'a'});await f.run(id,{invocation:'b'})
  const g=fixture({store:routineStore(dir)});const r=await g.run(id,{invocation:'a'});assert.equal(r.runId,a.runId);assert.equal(g.calls.length,0)
  const saved=JSON.stringify(await fs.readFile(path.join(dir,'accounts',(await import('../model/genshinRoutineStore.js')).digest('7:100000001')+'.json'),'utf8'));assert.ok(!saved.includes('PRIVATE'))
  const history=await fs.readdir(path.join(dir,'history',(await import('../model/genshinRoutineStore.js')).digest('7:100000001')));assert.equal(history.length,1)
 }finally{await fs.rm(dir,{recursive:true})}
})

test('duplicate pending message replays its report, while every new trigger opts into freshCycle',async()=>{
 const f=fixture({action:async name=>name==='craft'?{status:'unknown',completed:false}:null})
 const a=await f.run(id,{invocation:'a'}),again=await f.run(id,{invocation:'a'})
 assert.equal(again.replayed,true);assert.equal(again.runId,a.runId);assert.equal(f.calls.length,11)
 await f.run(id,{invocation:'b'});assert.equal(f.calls.length,22);assert.equal(f.archives.length,1)
 assert.equal(f.archives[0].steps.craft.state,'pending')
})


for(const name of order)test('real third attempt after the entire first pass: '+name,async()=>{
 let visits=0
 const f=fixture({action:async(step,args)=>step===name&&++visits<3?{completed:false,status:'unknown'}:null})
 const result=await f.run(id,{invocation:'pending-'+name})
 assert.deepEqual(f.calls.map(x=>x.name),[...order,name,name]);assert.ok(f.calls.every(x=>!x.check))
 assert.equal(new Set(f.calls.filter(x=>x.name===name).map(x=>x.key)).size,3)
 assert.equal(result.steps[name].attempt,3);assert.equal(result.steps.balance.state,'done');assert.equal(result.status,'completed')
})
test('three full passes fit, confirmed work is not repeated, failed results are only final at the end',async()=>{
 const f=fixture({action:async()=>({status:'unknown',completed:false})})
 const r=await f.run(id,{invocation:'three'})
 assert.deepEqual(f.calls.map(x=>x.name),[...order,...order,...order]);assert.equal(r.status,'pending')
 assert.ok(Object.values(r.steps).every(step=>step.attempt===3&&step.state==='pending'&&step.message.includes('3 次')))
 await f.run(id,{invocation:'three'});assert.equal(f.calls.length,27)
})
