import { refreshRoutineBalance } from './routineBalanceClient.js'
import { createRoutineSession } from './routineSession.js'
import crypto from 'node:crypto'
import { readGameCredentials, isLoginUserId } from './gameCredentials.js'
import { craftResin } from './resinCraftClient.js'
import { runExpedition } from './expeditionClient.js'
import { runDailyCommission } from './dailyCommissionClient.js'
import { getBalanceConfig } from './balanceConfig.js'
import { runBalanceSession } from './balanceTransport.js'
import { gameDay, untilReset, stepComplete, stepText } from './genshinRoutine.js'
import { routineStore } from './genshinRoutineStore.js'
import { runGameOperation } from './gameOperationQueue.js'
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const keys=['craft','expedition','daily','balance']
export async function checkRoutineCredentials(identity) {
 if(!/^[1-3]\d{8}$/.test(String(identity.uid)) || !isLoginUserId(identity.userId) || !/^\d{1,20}$/.test(String(identity.owner)) || !identity.ck) return '请先绑定本人原神UID，并私聊 #扫码登录。'
 let entry
 try { entry=await readGameCredentials({ ...identity, game: 'gs' }) } catch {}
 if(!entry?.stoken || !entry.mid || String(entry.stuid)!==String(identity.owner)) return '缺少当前UID的本人登录凭据，请私聊机器人发送 #扫码登录。'
 if(!getBalanceConfig().apiUrl) return '当前机器人未配置游戏服务，请联系管理员。'
 return ''
}
async function capability(identity) {
 const {apiUrl}=getBalanceConfig()
 try { const r=await runBalanceSession({apiUrl,uid:identity.uid,owner:identity.owner,mode:'routine_info'}); return r?.routineVersion>=1 && r.claimOnly===true && r.singleSession===true && r.progressAware===true && r.balanceStep===true && r.resinFallback===true && r.craftPlanVersion===2 } catch { return false }
}
// Reassess a skipped batch on a fresh command, e.g. after making room in
// the bag. A v1 one-item top-up may also have left commissions blocked.
function needsCapacityRecheck(record) {
 const craft=record.steps.craft?.result, daily=record.steps.daily
 if(craft?.status!=='routine_ready'||craft.day!==record.day)return false
 if(daily){
  const r=daily.result
  if(daily.state!=='failed'||r?.status!=='blocked'||r.completed!==false||r.crafted!==0||r.stages!==0||r.bonus!==false)return false
 }
 if(craft.reason==='stock_ready')return craft.crafted===0 && craft.stock>=3 && craft.stock<=5 && craft.priorCount<2
 return (craft.craftPlanVersion??1)===1 && craft.reason==='supplement' && craft.stock===2 && craft.crafted===1 && craft.priorCount===0
}
export function createRoutineRunner({store=routineStore(),clock=Date.now,sleep=delay,queue=runGameOperation,checkCredentials=checkRoutineCredentials,supports=capability,sessionFactory=createRoutineSession,actions={craft:craftResin,expedition:runExpedition,daily:runDailyCommission,balance:refreshRoutineBalance}}={}) {
 return async function run(identity,{onStart,onQueued,canContinue=async()=>true,recoveryOnly=false,invocation=''}={}) {
  const id=String(identity.owner)+':'+String(identity.uid)
  const token=Symbol('routine')
  return queue({identity:'gs:'+id,kind:'routine',token,onQueued},async()=>{
  let record,session
  try {
   record=await store.load(id)
   if(record && (String(record.uid)!==String(identity.uid) || String(record.owner)!==String(identity.owner) || !/^\d{4}-\d{2}-\d{2}$/.test(record.day) || !record.steps)) throw Error('invalid routine record')
   if(record && keys.some(k=>record.steps[k]?.state==='done'&&!stepComplete(k,record.steps[k].result)))throw Error('invalid confirmed step')
   // A balance read has no resource mutation; an interrupted read can be retried.
   if(record?.steps?.balance?.state==='pending')record.steps.balance.state='failed'
   const today=gameDay(clock())
   const unresolved=record && keys.some(k=>record.steps[k]?.state==='pending')
   if(record?.day!==today && !unresolved) {
    if(record) await store.archive(id,record)
    record=null
   }
   const seenInvocations=Array.isArray(record?.invocations)?record.invocations:[]
   const isNewInvocation=!!invocation && !seenInvocations.includes(invocation)
   if(record && isNewInvocation) record.invocations=[...seenInvocations,invocation].slice(-8)
   if(record && invocation && !isNewInvocation && !unresolved && record.status==='stopped' && needsCapacityRecheck(record))return {...record,replayed:true}
   if(record?.status==='completed' && !keys.filter(k=>k!=='balance').every(k=>record.steps[k]?.state==='done' && stepComplete(k,record.steps[k].result)))throw Error('incomplete legacy completion record')
   if(record?.status==='completed' && record.steps.balance?.state==='done') {
    if(!keys.every(k=>record.steps[k]?.state==='done'&&stepComplete(k,record.steps[k].result)))throw Error('incomplete completion record')
    // A repeated delivery of the same message replays the saved report. A new
    // invocation re-checks the later steps (realm coin and weekly exchange once
    // available, balance here); confirmed daily steps stay done.
    if(!isNewInvocation) return {...record,replayed:true}
    delete record.steps.balance
    record.status='running';record.message=''
   }
   if(recoveryOnly && !unresolved) return record || {status:'not_sent',message:'没有需要核查的一条龙任务。'}
   const stopped=message=>record?{...record,status:unresolved?'pending':'stopped',message}:{status:'not_sent',message}
   const credentials=await checkCredentials(identity)
   if(credentials) return stopped(credentials)
   if(!record && untilReset(clock())<=12*60000) return {status:'not_sent',message:'临近每日04:00重置，请04:00后再执行一条龙。'}
   if(!await supports(identity)) return stopped('游戏服务能力暂未确认，请稍后再试；本次未开始新步骤，已有进度保留。')
   if(!unresolved && await canContinue()===false) return stopped('账号或自动设置已变更，本次未开始新步骤。')
   if(await onStart?.(!!unresolved)===false) return stopped('操作提示发送失败，本次未开始新步骤。')
   if(!record) record={version:1,uid:String(identity.uid),owner:String(identity.owner),day:today,runId:crypto.randomBytes(16).toString('hex'),startedAt:clock(),updatedAt:clock(),status:'running',steps:{},invocations:invocation?[invocation]:[]}
   record.message=''
   session=sessionFactory()
   // Resolve every uncertain request before creating any new operation, even
   // when an earlier step safely failed and later steps were allowed to run.
   const pendingKeys=keys.filter(name=>record.steps[name]?.state==='pending')
   const executionOrder=[...pendingKeys,...keys]
   for(const name of executionOrder) {
    let step=record.steps[name]
    if(step?.state==='done') {
     // A new attempt gets its own event key. The server checks today's
     // confirmed crafts again, including any successful earlier supplement.
     if(name!=='craft'||!isNewInvocation||recoveryOnly||!needsCapacityRecheck(record))continue
    }
    const recovering=step?.state==='pending'
    if(recovering && step.userId && step.userId!==String(identity.userId)) {record.status='pending';record.message='上次请求由其他已绑定用户发起，请用原发起账号核查结果。';break}
    if(!recovering && (recoveryOnly || record.day!==gameDay(clock()))) {
     record.status='stopped';record.message='本次仅核查已有结果，未开始后续步骤。跨游戏日请重新执行。';break
    }
    if(!recovering && (untilReset(clock())<=4*60000 || await canContinue()===false)) {
     record.status='stopped';record.message='临近每日重置，或账号/自动设置已变更，已停止后续步骤。';break
    }
    if(!recovering) {
     if(name!=='balance' && record.steps.balance?.state==='done')delete record.steps.balance
     const attempt=(step?.attempt||0)+1
     step={state:'pending',userId:String(identity.userId),attempt,eventKey:'routine:'+record.runId+':'+name+':'+attempt,startedAt:clock(),message:'正在处理',previousSentAt:step?.sentAt||0}
     record.steps[name]=step;record.status='running';record.updatedAt=clock()
     await store.save(id,record)
    }
    let response
    try {
     response=await actions[name]({...identity,count:3,claimOnly:true,eventKey:step.eventKey,actionToken:token,checkOnly:recovering,sessionTransport:options=>session.request(options),canContinue,
      onStart:async()=>true,onCheck:async()=>true,
      beforeDispatch:async()=>{
       // A confirmed continuation stays inside the existing login and is not
       // a new API request. Fresh connections still honor both cooldowns.
       const wait=session.canContinue?.()===true?0:Math.max(0,(record.lastFinishedAt||0)+5000-clock(),(step.previousSentAt||0)+65000-clock())
       if(wait) await sleep(wait)
       if(record.day!==gameDay(clock()) || untilReset(clock())<=4*60000 || await canContinue()===false) return false
       step.sentAt=clock();record.updatedAt=clock();await store.save(id,record);return true
      }})
    } catch {response={status:'unknown',message:'请求结果暂未确认，再次发送 #原神一条龙 只核查原请求。'}}
    // Keep only report fields: never persist CK, stoken, device IDs, or transport payloads.
    const result=Object.fromEntries(['status','completed','count','crafted','claimed','redispatched','stages','bonus','day','queried_at','message','replayed','priorCount','stock','craftPlanVersion','reason','resinBefore','uid','balances','primary_store_snapshot_seen'].filter(k=>response?.[k]!==undefined).map(k=>[k,response[k]]))
    if(name==='balance' && (!stepComplete(name,result) || String(result.uid)!==String(identity.uid))) {
     result.completed=false;result.status='not_sent';delete result.balances;delete result.primary_store_snapshot_seen
     result.message ||= '原石余额更新未完成，已完成的日常步骤保留。'
    }
    const wrongDay=(name==='daily'||name==='craft'&&result.status==='routine_ready')&&result.completed&&result.day!==record.day
    if(wrongDay){result.completed=false;result.status='unknown';result.message='返回的委托日期与本次任务不一致，已停止并保留待核查记录。'}
    const done=stepComplete(name,result)
    const safeFailure=['not_sent','blocked','server_rejected'].includes(result.status) && !result.completed && !result.claimed && !result.redispatched && !result.crafted && !result.stages && !result.bonus
    step.state=done?'done':safeFailure?'failed':'pending';step.result=result;step.message=stepText(name,result);step.finishedAt=clock()
    record.lastFinishedAt=clock();record.updatedAt=clock();record.status=done?'running':step.state==='pending'?'pending':'stopped'
    await store.save(id,record)
    if(recovering){
     if(!done&&!safeFailure)break
     if(recoveryOnly||record.day!==gameDay(clock())){record.status=done?'stopped':record.status;record.message='上次结果已核实，本次仅核查进度；再次发送一条龙可继续未完成步骤。';break}
     // Only a definitive no-mutation/rejection may get a new request id.
     if(safeFailure)continue
    }else if(!done&&!(safeFailure&&session.canContinue?.()))break
   }
   if(keys.every(k=>record.steps[k]?.state==='done')) {record.status='completed';record.completedAt=clock();record.message=''}
   if(record.status==='running')record.status=keys.some(k=>record.steps[k]?.state==='pending')?'pending':'stopped'
   record.updatedAt=clock();await store.save(id,record)
   return record
  } catch {
   globalThis.logger?.warn?.('[原神一条龙] 记录或操作未完成，已停止后续步骤')
   // A failed journal write must never authorize a second craft.
   return record ? {...record,status:'pending',message:'执行记录尚未完整确认，已停止后续步骤；再次发指令会先核查原请求。'} : {status:'not_sent',message:'一条龙记录读取失败，请联系管理员检查；本次未消耗资源。'}
  } finally { await session?.close() }
  })
 }
}
export const runGenshinRoutine=createRoutineRunner()
