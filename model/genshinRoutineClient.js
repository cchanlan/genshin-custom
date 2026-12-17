import {runBattlePass} from './battlepassRoutineClient.js'
import {runRealmCoin,runRealmFetter,runRealmResin} from './realmRoutineClient.js'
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
const dailyKeys=['craft','expedition','daily','battlepass']
const realmKeys=['realmCoin','realmFetter','realmResin']
const keys=[...dailyKeys,...realmKeys,'balance']
export async function checkRoutineCredentials(identity) {
 if(!isLoginUserId(identity.userId)) return '当前聊天账号标识不受支持，请联系管理员更新原神插件；这不代表未绑定UID。'
 if(!/^[1-3]\d{8}$/.test(String(identity.uid)) || !/^\d{1,20}$/.test(String(identity.owner)) || !identity.ck) return '请先绑定本人原神UID，并私聊 #扫码登录。'
 let entry
 try { entry=await readGameCredentials({ ...identity, game: 'gs' }) } catch {}
 if(!entry?.stoken || !entry.mid || String(entry.stuid)!==String(identity.owner)) return '缺少当前UID的本人登录凭据，请私聊机器人发送 #扫码登录。'
 if(!getBalanceConfig().apiUrl) return '当前机器人未配置游戏服务，请联系管理员。'
 return ''
}
async function capability(identity) {
 const {apiUrl}=getBalanceConfig()
 try { const r=await runBalanceSession({apiUrl,uid:identity.uid,owner:identity.owner,mode:'routine_info'}); return r?.routineVersion>=1 && r.claimOnly===true && r.singleSession===true && r.progressAware===true && r.balanceStep===true && r.resinFallback===true && r.craftPlanVersion===3 && r.perInvocation===true && r.freshCycleVersion>=1 && r.realmVersion===1 && r.fetterClaim===true && r.battlePassVersion===1 } catch { return false }
}
export function createRoutineRunner({store=routineStore(),clock=Date.now,sleep=delay,queue=runGameOperation,checkCredentials=checkRoutineCredentials,supports=capability,sessionFactory=createRoutineSession,actions={craft:craftResin,expedition:runExpedition,daily:runDailyCommission,battlepass:runBattlePass,realmCoin:runRealmCoin,realmFetter:runRealmFetter,realmResin:runRealmResin,balance:refreshRoutineBalance}}={}) {
 return async function run(identity,{onStart,onQueued,canContinue=async()=>true,recoveryOnly=false,invocation=''}={}) {
  if(!invocation&&!recoveryOnly)invocation='internal:'+crypto.randomBytes(16).toString('hex')
  const id=String(identity.owner)+':'+String(identity.uid)
  const token=Symbol('routine')
  return queue({identity:'gs:'+id,kind:'routine',token,onQueued},async()=>{
  let record,session
  try {
   record=await store.load(id)
   const previousConnectionAt=record?.connectionStartedAt||record?.startedAt||0
   const owns=r=>r&&String(r.uid)===String(identity.uid)&&String(r.owner)===String(identity.owner)
   if(invocation&&store.loadInvocation){
    const previous=await store.loadInvocation(id,invocation)
    if(previous&&(!owns(previous)||!Array.isArray(previous.invocations)||!previous.invocations.includes(invocation)))throw Error('invalid invocation record')
    if(previous&&(!recoveryOnly||previous.runId!==record?.runId||!keys.some(k=>previous.steps?.[k]?.state==='pending')))return {...previous,replayed:true}
   }
   if(record && (String(record.uid)!==String(identity.uid) || String(record.owner)!==String(identity.owner) || !/^\d{4}-\d{2}-\d{2}$/.test(record.day) || !record.steps)) throw Error('invalid routine record')
   // A distinct trigger always starts from current game state. Preserve the old
   // journal without converting unknown outcomes into success or failure.
   if(record&&!recoveryOnly){
    if(record.invocations?.includes(invocation))return {...record,replayed:true}
    await store.archive(id,record);record=null
   }
   if(record && keys.some(k=>record.steps[k]?.state==='done'&&!stepComplete(k,record.steps[k].result)))throw Error('invalid confirmed step')
   const requiredDaily=record?.version>=3||record?.steps?.battlepass?dailyKeys:dailyKeys.filter(k=>k!=='battlepass')
   if(record?.status==='completed'&&!requiredDaily.every(k=>record.steps[k]?.state==='done'&&stepComplete(k,record.steps[k].result)))throw Error('incomplete completed journal')
   // A balance read has no resource mutation; an interrupted read can be retried.
   if(record?.steps?.balance?.state==='pending')record.steps.balance.state='failed'
   const today=gameDay(clock())
   const unresolved=record && keys.some(k=>record.steps[k]?.state==='pending')
   if(record&&invocation&&record.invocations?.includes(invocation)&&!unresolved)return {...record,replayed:true}
   if(record?.day!==today && !unresolved) {
    if(record) await store.archive(id,record)
    record=null
   }
   const seenInvocations=Array.isArray(record?.invocations)?record.invocations:[]
   const isNewInvocation=!!invocation && !seenInvocations.includes(invocation)
   if(record && invocation && !isNewInvocation && !unresolved)return {...record,replayed:true}
   if(record?.status==='completed'&&!isNewInvocation&&!unresolved)return {...record,replayed:true}
   if(recoveryOnly && !unresolved) return record || {status:'not_sent',message:'没有需要核查的一条龙任务。'}
   const stopped=message=>record?{...record,status:unresolved?'pending':'stopped',message}:{status:'not_sent',message}
   const credentials=await checkCredentials(identity)
   if(credentials) return stopped(credentials)
   if((!record||isNewInvocation)&&untilReset(clock())<=12*60000) return {status:'not_sent',message:'临近每日04:00重置，请04:00后再执行一条龙。'}
   if(!await supports(identity)) return stopped('游戏服务能力暂未确认，请稍后再试；本次未开始新步骤，已有进度保留。')
   if(!unresolved && await canContinue()===false) return stopped('账号或自动设置已变更，本次未开始新步骤。')
   if(await onStart?.(!!unresolved)===false) return stopped('操作提示发送失败，本次未开始新步骤。')
   const freshRecord=()=>({version:3,uid:String(identity.uid),owner:String(identity.owner),day:gameDay(clock()),runId:crypto.randomBytes(16).toString('hex'),startedAt:clock(),updatedAt:clock(),status:'running',steps:{},previousConnectionAt,invocations:invocation?[invocation]:[]})
   if(record&&isNewInvocation&&!unresolved){await store.archive(id,record);record=freshRecord()}
   if(!record)record=freshRecord()
   record.message=''
   session=sessionFactory()
   // Only explicit read-only recovery inspects old pending requests. Fresh
   // triggers have already archived their predecessor and start with no steps.
   const pendingKeys=keys.filter(name=>record.steps[name]?.state==='pending')
   const executionOrder=[...pendingKeys,...(isNewInvocation&&unresolved?['__fresh__']:[]),...keys]
   for(const name of executionOrder) {
    if(name==='__fresh__'){
     if(recoveryOnly||keys.some(k=>record.steps[k]?.state==='pending'))break
     if(untilReset(clock())<=12*60000||await canContinue()===false){record.status='stopped';record.message='上次结果已核实，本轮新任务尚未开始。';break}
     await store.archive(id,record);record=freshRecord();await store.save(id,record);continue
    }
    let step=record.steps[name]
    if(step?.state==='done')continue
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
     response=await actions[name]({...identity,count:3,claimOnly:true,freshCycle:!recovering&&!recoveryOnly,eventKey:step.eventKey,actionToken:token,checkOnly:recovering,sessionTransport:options=>session.request(options),canContinue,
      onStart:async()=>true,onCheck:async()=>true,
      beforeDispatch:async()=>{
       // A confirmed continuation stays inside the existing login and is not
       // a new API request. Fresh connections still honor both cooldowns.
       const wait=session.canContinue?.()===true?0:Math.max(0,(record.lastFinishedAt||0)+5000-clock(),(step.previousSentAt||0)+65000-clock(),(record.previousConnectionAt||0)+65000-clock())
       if(wait) await sleep(wait)
       if(record.day!==gameDay(clock()) || untilReset(clock())<=4*60000 || await canContinue()===false) return false
       step.sentAt=clock();record.updatedAt=clock();if(!record.connectionStartedAt)record.connectionStartedAt=clock();await store.save(id,record);return true
      }})
    } catch {response={status:'unknown',message:'请求结果暂未确认，本轮已停止；新的独立指令会从当前游戏状态重新开始。'}}
    // Keep only report fields: never persist CK, stoken, device IDs, or transport payloads.
    const result=Object.fromEntries(['status','completed','count','crafted','claimed','redispatched','stages','bonus','day','queried_at','message','replayed','priorCount','stock','craftPlanVersion','reason','resinBefore','uid','balances','primary_store_snapshot_seen','mode','purchased','mutationRequests','week','walletAfter','proof','retcode','resourcesBefore','recipeUnlocked'].filter(k=>response?.[k]!==undefined).map(k=>[k,response[k]]))
    if(name==='balance' && (!stepComplete(name,result) || String(result.uid)!==String(identity.uid))) {
     result.completed=false;result.status='not_sent';delete result.balances;delete result.primary_store_snapshot_seen
     result.message ||= '原石余额更新未完成，已完成的日常步骤保留。'
    }
    if(!recovering&&!recoveryOnly&&['unknown','partial'].includes(result.status))result.message=(name==='expedition'&&result.claimed>0?'本轮已领取 '+result.claimed+' 处，已确认重派 '+(result.redispatched||0)+' 人；其余结果未确认。':'本轮此步骤结果暂未确认。')+'本轮已停止；新的独立指令会从当前游戏状态重新检查，不等待旧请求。'
    const wrongDay=(name==='daily'||name==='battlepass'||name==='craft'&&result.status==='routine_ready')&&result.completed&&result.day!==record.day
    if(wrongDay){result.completed=false;result.status='unknown';result.message='返回的委托日期与本次任务不一致，已停止并保留待核查记录。'}
    const done=stepComplete(name,result)
    const safeFailure=['not_sent','blocked','server_rejected'].includes(result.status) && !result.completed && !result.claimed && !result.redispatched && !result.crafted && !result.stages && !result.bonus && !result.purchased
    step.state=done?'done':safeFailure?'failed':'pending';step.result=result;step.message=stepText(name,result);step.finishedAt=clock()
    record.lastFinishedAt=clock();record.updatedAt=clock();record.status=done?'running':step.state==='pending'?'pending':'stopped'
    await store.save(id,record)
    if(recovering){
     if(!done&&!safeFailure)break
     if(recoveryOnly||record.day!==gameDay(clock())&&!isNewInvocation){record.status=done?'stopped':record.status;record.message='上次结果已核实，本次仅核查进度；再次发送一条龙可继续未完成步骤。';break}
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
   return record ? {...record,status:'pending',message:'执行记录尚未完整确认，已停止后续步骤；新的独立指令会重新检查当前状态。'} : {status:'not_sent',message:'一条龙记录读取失败，请联系管理员检查；本次未消耗资源。'}
  } finally { await session?.close() }
  })
 }
}
export const runGenshinRoutine=createRoutineRunner()
