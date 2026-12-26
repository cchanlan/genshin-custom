import {runBattlePass} from './battlepassRoutineClient.js'
import {runMailClaim} from './mailRoutineClient.js'
import {runRealmCoin,runRealmFetter,runRealmResin} from './realmRoutineClient.js'
import { refreshRoutineBalance } from './routineBalanceClient.js'
import { createRoutineSession } from './routineSession.js'
import crypto from 'node:crypto'
import { readGameCredentials, isLoginUserId } from './gameCredentials.js'
import { craftResin } from './resinCraftClient.js'
import { runExpedition } from './expeditionClient.js'
import { runDailyCommission } from './dailyCommissionClient.js'
import { runDomainRoutine } from './domainRoutineClient.js'
import { getBalanceConfig } from './balanceConfig.js'
import { runBalanceSession } from './balanceTransport.js'
import { gameDay, untilReset, stepComplete, stepText, stepNames } from './genshinRoutine.js'
import { routineStore } from './genshinRoutineStore.js'
import { runGameOperation } from './gameOperationQueue.js'
import { loadBiliPcGameCredential } from './biliPcQrLogin.js'
import { acquireBiliSession } from './biliSession.js'
import { MISSING_TOKEN_MESSAGE, loadToken } from './apiTokenStore.js'
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const dailyKeys=['craft','expedition','daily','battlepass','mail']
const realmKeys=['realmCoin','realmFetter','realmResin']
const baseKeys=[...dailyKeys,...realmKeys,'balance']
const allKeys=[...dailyKeys,'domain',...realmKeys,'balance']
function routineLog(event,identity,fields={}) {
 try {
  const account=crypto.createHash('sha256').update(String(identity?.owner||'')+':'+String(identity?.uid||'')).digest('hex').slice(0,12)
  globalThis.logger?.info?.('[原神一条龙] '+JSON.stringify({event,account,...fields}))
 } catch {}
}
function routineLogResult(result={}) {
 const out={}
 for(const key of ['status','completed','count','crafted','claimed','redispatched','stages','bonus','purchased','mutationRequests','retcode','reason','day','week','primary_store_snapshot_seen','recipeUnlocked','domainOrder','dungeonId','runs','clears','claims','condensed_resin_used','five_star_total'])if(result[key]!==undefined)out[key]=result[key]
 if(result.balances)out.balanceSnapshot=true
 if(typeof result.proof==='string')out.proof=result.proof
 if(result.message)out.message=String(result.message).slice(0,160)
 return out
}
export async function checkRoutineCredentials(identity, domain=false) {
 if(!String(identity?.selfId||'').trim() || !loadToken(identity.selfId)) return MISSING_TOKEN_MESSAGE
 if(!isLoginUserId(identity.userId)) return '当前聊天账号标识不受支持，请联系管理员更新原神插件；这不代表未绑定UID。'
 if(identity.source === 'bili_pc') {
  if(!/^\d{8,12}$/.test(String(identity.uid)) || !/^\d{1,20}$/.test(String(identity.owner)) || !identity.selfId) return '当前 B服扫码账号标识不完整，请重新发送 #B服扫码登录。'
  try { identity.biliCredential = identity.biliCredential || await loadBiliPcGameCredential({ selfId: identity.selfId, userId: identity.userId, loginUserId: identity.loginUserId, uid: identity.uid }) } catch (error) { return error?.message || 'B服扫码授权读取失败，请重新发送 #B服扫码登录。' }
  if(!getBalanceConfig().apiUrl) return '当前机器人未配置游戏服务，请联系管理员。'
  return ''
 }
 if(!/^[1-3]\d{8}$/.test(String(identity.uid)) || !/^\d{1,20}$/.test(String(identity.owner)) || !identity.ck) return '请先绑定本人原神UID，并私聊 #扫码登录。'
 let entry
 try { entry=await readGameCredentials({ ...identity, game: 'gs' }) } catch {}
 if(!entry?.stoken || !entry.mid || String(entry.stuid)!==String(identity.owner)) return '缺少当前UID的本人登录凭据，请私聊机器人发送 #扫码登录。'
 if(!getBalanceConfig().apiUrl) return '当前机器人未配置游戏服务，请联系管理员。'
 return ''
}
async function capability(identity, domain=false) {
 const {apiUrl}=getBalanceConfig()
 const biliPc=identity.source==='bili_pc'
 try {
  const r=await runBalanceSession({apiUrl,uid:identity.uid,owner:identity.owner,mode:'routine_info',botId:identity.selfId,apiToken:loadToken(identity.selfId),...(biliPc?{channel:'bilibili_pc',biliCredential:identity.biliCredential}: {})})
  if(String(r?.code||'').startsWith('auth_'))return {ok:false,message:r.message}
  const ok=r?.channel===(biliPc?'bilibili_pc':'official') && r?.routineVersion>=1 && (!domain || r.domainVersion>=1) && r.claimOnly===true && r.singleSession===true && r.progressAware===true && r.balanceStep===true && r.resinFallback===true && r.craftPlanVersion===3 && r.perInvocation===true && r.freshCycleVersion>=1 && r.realmVersion===1 && r.fetterClaim===true && r.battlePassVersion===1 && r.mailClaimVersion===1 && r.skipBackfillVersion>=1
  return ok
 } catch { return false }
}
export function createRoutineRunner({store=routineStore(),clock=Date.now,sleep=delay,queue=runGameOperation,checkCredentials=checkRoutineCredentials,supports=capability,sessionFactory=createRoutineSession,actions={craft:craftResin,expedition:runExpedition,daily:runDailyCommission,battlepass:runBattlePass,mail:runMailClaim,domain:runDomainRoutine,realmCoin:runRealmCoin,realmFetter:runRealmFetter,realmResin:runRealmResin,balance:refreshRoutineBalance}}={}) {
 return async function run(identity,{onStart,onQueued,canContinue=async()=>true,recoveryOnly=false,invocation='',domain=null}={}) {
   let runKeys=allKeys
  const runStartedAt=clock()
  const channel=identity.source==='bili_pc'?'bilibili_pc':'official'
  routineLog('preflight_start',identity,{channel,recoveryOnly:recoveryOnly===true})
  const credentialError = await checkCredentials(identity)
  if(credentialError){routineLog('preflight_failed',identity,{channel,message:String(credentialError).slice(0,160)});return { status:'not_sent', completed:false, message:credentialError }}
  routineLog('preflight_ok',identity,{channel})
  if(!invocation&&!recoveryOnly)invocation='internal:'+crypto.randomBytes(16).toString('hex')
  const id=String(identity.owner)+':'+String(identity.uid)
  const token=Symbol('routine')
  const queued=position=>{routineLog('queue_enter',identity,{position:Number(position)||0});onQueued?.(position)}
  return queue({identity:'gs:'+id,kind:'routine',token,onQueued:queued},async()=>{
  let record,session,releaseBili
  routineLog('runner_enter',identity,{recoveryOnly:recoveryOnly===true})
  try {
   if(identity.source==='bili_pc')releaseBili=await acquireBiliSession(identity)
   record=await store.load(id)
   const previousConnectionAt=record?.connectionStartedAt||record?.startedAt||0
   const owns=r=>r&&String(r.uid)===String(identity.uid)&&String(r.owner)===String(identity.owner)
   if(invocation&&store.loadInvocation){
    const previous=await store.loadInvocation(id,invocation)
    if(previous&&(!owns(previous)||!Array.isArray(previous.invocations)||!previous.invocations.includes(invocation)))throw Error('invalid invocation record')
    if(previous&&(!recoveryOnly||previous.runId!==record?.runId||!allKeys.some(k=>previous.steps?.[k]?.state==='pending')))return {...previous,replayed:true}
   }
   if(record && (String(record.uid)!==String(identity.uid) || String(record.owner)!==String(identity.owner) || !/^\d{4}-\d{2}-\d{2}$/.test(record.day) || !record.steps)) throw Error('invalid routine record')
   // A distinct trigger always starts from current game state. Preserve the old
   // journal without converting unknown outcomes into success or failure.
   if(record&&!recoveryOnly){
    if(record.invocations?.includes(invocation))return {...record,replayed:true}
    await store.archive(id,record);record=null
   }
   if(record && allKeys.some(k=>record.steps[k]?.state==='done'&&!stepComplete(k,record.steps[k].result)))throw Error('invalid confirmed step')
    if(record?.domain&&(!Number.isInteger(record.domain.order)||record.domain.order<1||record.domain.order>10||!Number.isInteger(record.domain.dungeonId)||record.domain.dungeonId<=0))throw Error('invalid routine domain')
   const requiredDaily=record?.version>=4?dailyKeys:record?.version>=3||record?.steps?.battlepass?dailyKeys.filter(k=>k!=='mail'):dailyKeys.filter(k=>!['battlepass','mail'].includes(k))
   if(record?.status==='completed'&&!requiredDaily.every(k=>record.steps[k]?.state==='done'&&stepComplete(k,record.steps[k].result)))throw Error('incomplete completed journal')
   // A balance read has no resource mutation; an interrupted read can be retried.
   if(record?.steps?.balance?.state==='pending')record.steps.balance.state='failed'
   const today=gameDay(clock())
   const unresolved=record && allKeys.some(k=>record.steps[k]?.state==='pending')
   if(record&&invocation&&record.invocations?.includes(invocation)&&!unresolved)return {...record,replayed:true}
   if(record?.day!==today && !unresolved) {
    if(record) await store.archive(id,record)
    record=null
   }
   const seenInvocations=Array.isArray(record?.invocations)?record.invocations:[]
   const isNewInvocation=!!invocation && !seenInvocations.includes(invocation)
   const effectiveDomain=(!isNewInvocation||unresolved)&&record?.domain?record.domain:(domain||null)
   const freshCycle=isNewInvocation&&!unresolved
   runKeys=effectiveDomain?allKeys:baseKeys
   if(record && invocation && !isNewInvocation && !unresolved)return {...record,replayed:true}
   if(record?.status==='completed'&&!isNewInvocation&&!unresolved)return {...record,replayed:true}
   if(recoveryOnly && !unresolved) return record || {status:'not_sent',message:'没有需要核查的一条龙任务。'}
   const stopped=message=>{routineLog('run_stop',identity,{phase:'pre_step',status:record?(unresolved?'pending':'stopped'):'not_sent',message:String(message||'').slice(0,160)});return record?{...record,status:unresolved?'pending':'stopped',message}:{status:'not_sent',message}}
   const credentials=await checkCredentials(identity,!!effectiveDomain)
   if(credentials) return stopped(credentials)
   if((!record||isNewInvocation)&&untilReset(clock())<=12*60000){routineLog('run_stop',identity,{phase:'reset_guard',minutesToReset:Math.ceil(untilReset(clock())/60000)});return {status:'not_sent',message:'临近每日04:00重置，请04:00后再执行一条龙。'}}
   routineLog('capability_check_start',identity,{channel})
   const capabilityResult=await supports(identity,!!effectiveDomain)
   const capabilityOk=capabilityResult===true||capabilityResult?.ok===true
   routineLog('capability_check_result',identity,{channel,supported:capabilityOk})
   if(!capabilityOk) return stopped(capabilityResult?.message||'游戏服务能力暂未确认，请稍后再试；本次未开始新步骤，已有进度保留。')
   if(!unresolved && await canContinue()===false) return stopped('账号或自动设置已变更，本次未开始新步骤。')
   if(await onStart?.(!!unresolved)===false) return stopped('操作提示发送失败，本次未开始新步骤。')
   const freshRecord=()=>({version:4,uid:String(identity.uid),owner:String(identity.owner),day:gameDay(clock()),runId:crypto.randomBytes(16).toString('hex'),startedAt:clock(),updatedAt:clock(),status:'running',steps:{},previousConnectionAt,domain:effectiveDomain?{order:Number(effectiveDomain.order),dungeonId:Number(effectiveDomain.dungeonId),name:String(effectiveDomain.name||'')}:null,invocations:invocation?[invocation]:[]})
   if(record&&freshCycle){await store.archive(id,record);record=freshRecord()}
   if(!record)record=freshRecord()
   record.message=''
   routineLog('cycle_start',identity,{runRef:String(record.runId||'').slice(0,8),day:record.day,recoveryOnly:recoveryOnly===true,steps:runKeys.length,domain:!!effectiveDomain})
   session=sessionFactory({botId:String(identity.selfId||''),apiToken:loadToken(identity.selfId)})
   // Only explicit read-only recovery inspects old pending requests. Fresh
   // triggers have already archived their predecessor and start with no steps.
   const pendingKeys=runKeys.filter(name=>record.steps[name]?.state==='pending')
   const executionOrder=recoveryOnly?pendingKeys:runKeys
   // Continue independent steps, then reconcile pending receipts or retry a
   // confirmed no-effect failure once. Unknown mutations keep their original id.
   const deferred=[] // Only definite no-effect failures are eligible for one later attempt.
   let pendingReview=null
   const attemptStep=async(name,{recovering=false,backfill=false}={})=>{
    let step=record.steps[name]
    if(!recovering){
     if(name!=='balance' && record.steps.balance?.state==='done')delete record.steps.balance
     const attempt=(step?.attempt||0)+1
     const history=step?[...(step.history||[]),{eventKey:step.eventKey,result:step.result,sentAt:step.sentAt,state:step.state}]:[]
      step={history,state:'pending',userId:String(identity.userId),attempt,eventKey:'routine:'+record.runId+':'+name+':'+attempt,startedAt:clock(),message:backfill?'正在补做':'正在处理',previousSentAt:step?.sentAt||0}
     record.steps[name]=step;record.status='running';record.updatedAt=clock()
     await store.save(id,record)
    }
    const stepStartedAt=clock()
    const requestRef=crypto.createHash('sha256').update(String(step.eventKey||'')).digest('hex').slice(0,12)
    routineLog('step_start',identity,{runRef:String(record.runId||'').slice(0,8),step:name,attempt:step.attempt||0,recovering,checkOnly:recovering,requestRef,...(backfill?{backfill:true}:{})})
    let response
    try {
     response=await actions[name]({...identity,count:3,claimOnly:true,freshCycle:!recovering&&!recoveryOnly,eventKey:step.eventKey,actionToken:token,checkOnly:recovering,...(name==='domain'?{domain:record.domain}:{}),sessionTransport:options=>{
       if(recovering && !options.mode?.endsWith('_status'))throw Error('recheck must be read only')
       return session.request(options)
      },canContinue,
      onStart:async()=>true,onCheck:async()=>true,
      beforeDispatch:async()=>{
       // A confirmed continuation stays inside the existing login and is not
       // a new API request. Fresh connections still honor both cooldowns.
       const wait=session.canContinue?.()===true?0:Math.max(0,(record.lastFinishedAt||0)+5000-clock(),(step.previousSentAt||0)+65000-clock(),(record.previousConnectionAt||0)+65000-clock())
       if(wait){routineLog('step_cooldown',identity,{runRef:String(record.runId||'').slice(0,8),step:name,waitMs:wait});await sleep(wait)}
       if(record.day!==gameDay(clock()) || untilReset(clock())<=4*60000 || await canContinue()===false){routineLog('step_not_sent',identity,{runRef:String(record.runId||'').slice(0,8),step:name,requestRef,reason:'day_reset_or_identity_guard'});return false}
       step.sentAt=clock();record.updatedAt=clock();if(!record.connectionStartedAt)record.connectionStartedAt=clock();await store.save(id,record)
       routineLog('step_dispatch',identity,{runRef:String(record.runId||'').slice(0,8),step:name,requestRef,sessionContinuation:session.canContinue?.()===true})
       return true
      }})
    } catch(error) {routineLog('step_exception',identity,{runRef:String(record.runId||'').slice(0,8),step:name,requestRef,errorType:String(error?.name||'Error'),elapsedMs:Math.max(0,clock()-stepStartedAt)});response={status:'unknown',message:'本步回执未确认，保留原请求，不重复操作。'}}
    // Keep only report fields: never persist CK, stoken, device IDs, or transport payloads.
    const result=Object.fromEntries(['status','completed','count','crafted','claimed','redispatched','stages','bonus','day','queried_at','message','replayed','priorCount','stock','craftPlanVersion','reason','resinBefore','uid','balances','primary_store_snapshot_seen','mode','purchased','mutationRequests','week','walletAfter','proof','retcode','resourcesBefore','recipeUnlocked','domainOrder','dungeonId','runs','clears','claims','condensed_resin_used','five_star_total','five_star_by_set','domain'].filter(k=>response?.[k]!==undefined).map(k=>[k,response[k]]))
    if(name==='balance' && (!stepComplete(name,result) || String(result.uid)!==String(identity.uid))) {
     result.completed=false;result.status='not_sent';delete result.balances;delete result.primary_store_snapshot_seen
     result.message ||= '原石余额更新未完成，已完成的日常步骤保留。'
    }
    if(recovering && !result.completed && !['server_rejected','not_sent','blocked'].includes(result.status)){
     // A missing status reply must not erase counts already confirmed by the original operation.
     const prior=step.result||{}
     for(const k of ['claimed','redispatched','crafted','stages','purchased','mutationRequests','runs','clears','claims','condensed_resin_used','five_star_total']){
      if(Number.isInteger(prior[k])&&prior[k]>(result[k]??0))result[k]=prior[k]
     }
     if(prior.bonus===true)result.bonus=true
     if(prior.status==='partial')result.status='partial'
    }
    if(['unknown','partial'].includes(result.status)){
     const progress=name==='expedition'&&result.claimed>0?'已领取 '+result.claimed+' 处，已确认重派 '+(result.redispatched||0)+' 人。':''
     result.message=progress+(recovering?'已核查原请求，结果仍待确认，不重复操作。':'回执尚未确认，已保留原请求，不重复操作。')
    }
    const wrongDay=(name==='daily'||name==='battlepass'||name==='craft'&&result.status==='routine_ready')&&result.completed&&result.day!==record.day
    const wrongIdentity=result.uid!==undefined&&String(result.uid)!==String(identity.uid)
     if(wrongDay||wrongIdentity){result.completed=false;result.status='unknown';result.message=wrongDay?'返回的任务日期与本次任务不一致，已停止并保留待核查记录。':'返回账号与当前账号不一致，已停止并保留待核查记录。'}
    const done=stepComplete(name,result)
    const safeFailure=['not_sent','blocked','server_rejected'].includes(result.status) && !result.completed && !result.claimed && !result.redispatched && !result.crafted && !result.stages && !result.bonus && !result.purchased && !result.runs && !result.clears && !result.claims && !result.condensed_resin_used
    step.state=done?'done':safeFailure?'failed':'pending';step.result=result;step.message=stepText(name,result)
    if(recovering){
     step.checkedAt=clock()
     if(step.state==='pending'&&!wrongIdentity&&!wrongDay&&result.message)step.message=result.message
    }else step.finishedAt=clock()
    record.lastFinishedAt=clock();record.updatedAt=clock();record.status=done?'running':step.state==='pending'?'pending':'stopped'
    await store.save(id,record)
    routineLog('step_result',identity,{runRef:String(record.runId||'').slice(0,8),step:name,requestRef,stepState:step.state,elapsedMs:Math.max(0,clock()-stepStartedAt),...(backfill?{backfill:true}:{}),...routineLogResult(result)})
    return {done,safeFailure,invalid:wrongDay||wrongIdentity,result,requestRef,elapsedMs:Math.max(0,clock()-stepStartedAt)}
   }
   const checkPrevious=async()=>{
    if(!pendingReview)return true
    const name=pendingReview;pendingReview=null
    const step=record.steps[name]
    if(step?.state!=='pending')return true
    if(step.userId!==String(identity.userId)||record.day!==gameDay(clock())||untilReset(clock())<=4*60000||await canContinue()===false){
     record.message='账号、自动设置或游戏日已变化，已停止并保留待核实记录。';return false
    }
    const outcome=await attemptStep(name,{recovering:true,backfill:true})
    if(outcome.invalid){record.message=outcome.result.message;return false}
    return true
   }
   const runBackfill=async()=>{
    // Leave two of the server's 16 slots for the final balance read and its one safe retry.
    const names=runKeys.filter(k=>deferred.includes(k)&&record.steps[k]?.state!=='done').slice(0,Math.max(0,16-runKeys.length-1))
    if(!names.length)return
    routineLog('backfill_start',identity,{runRef:String(record.runId||'').slice(0,8),steps:names})
    for(const name of names){
     if(record.steps[name]?.state==='done')continue
     if(session?.canContinue?.()!==true){routineLog('backfill_stop',identity,{runRef:String(record.runId||'').slice(0,8),step:name,reason:'session_unavailable'});break}
     if(record.day!==gameDay(clock())||untilReset(clock())<=4*60000||await canContinue()===false){
      record.status='stopped';record.message='临近每日重置，或账号/自动设置已变更，已停止后续补做。';break
     }
     if(record.steps[name]?.state!=='failed')continue
     const outcome=await attemptStep(name,{backfill:true})
     if(outcome.invalid){record.message=outcome.result.message;return false}
     if(!await checkPrevious())return false
     if(record.steps[name].state==='pending')pendingReview=name
     routineLog('backfill_result',identity,{runRef:String(record.runId||'').slice(0,8),step:name,state:record.steps[name]?.state,status:outcome.result.status,elapsedMs:outcome.elapsedMs})
    }
   }
   for(const name of executionOrder) {
    if(name==='__fresh__'){
     if(recoveryOnly||runKeys.some(k=>record.steps[k]?.state==='pending'))break
     if(untilReset(clock())<=12*60000||await canContinue()===false){record.status='stopped';record.message='上次结果已核实，本轮新任务尚未开始。';break}
     await store.archive(id,record);record=freshRecord();await store.save(id,record);continue
    }
    if(name==='balance' && !recoveryOnly && deferred.length&&await runBackfill()===false)break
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
    let {done,safeFailure,invalid,result,requestRef,elapsedMs}=await attemptStep(name,{recovering})
     if(invalid){record.message=result.message;break}
     if(!recovering && !await checkPrevious())break
     if(name==='balance'&&!done&&!recoveryOnly&&session.canContinue?.()===true&&await canContinue()!==false){
      const retried=await attemptStep(name,{backfill:true});done=retried.done;result=retried.result
     }
    if(recovering){
     if(!done&&!safeFailure){routineLog('step_stop_uncertain',identity,{runRef:String(record.runId||'').slice(0,8),step:name,requestRef,status:result.status,mutationRequests:result.mutationRequests});if(recoveryOnly)continue;break}
     if(recoveryOnly)continue
     if(record.day!==gameDay(clock())&&!isNewInvocation){record.status=done?'stopped':record.status;record.message='上次结果已核实，本次仅核查进度；再次发送一条龙可继续未完成步骤。';break}
     // Only a definitive no-mutation/rejection may get a new request id.
     if(safeFailure)continue
     continue
    }
    if(done)continue
    // One intervening step, then a read-only check with the original event key.
    // Never authorize a new mutation just because a receipt is missing.
    if(session?.canContinue?.()===true && record.day===gameDay(clock()) && untilReset(clock())>4*60000 && await canContinue()!==false){
     if(!safeFailure && name!=='balance')pendingReview=name
     else if(safeFailure && name!=='balance' && !deferred.includes(name))deferred.push(name)
     routineLog('step_skip',identity,{runRef:String(record.runId||'').slice(0,8),step:name,requestRef,stepState:record.steps[name].state,status:result.status,elapsedMs})
     continue
    }
    if(!record.message&&session?.canContinue?.()!==true&&name!=='balance')record.message='本轮游戏连接已结束，后续步骤未执行。已完成进度保留，未确认的操作不会重发。'
    routineLog('step_stop',identity,{runRef:String(record.runId||'').slice(0,8),step:name,requestRef,stepState:record.steps[name].state,status:result.status,elapsedMs});break
   }
   if(runKeys.every(k=>record.steps[k]?.state==='done')) {record.status='completed';record.completedAt=clock();record.message=''}
   if(record.status!=='completed')record.status=runKeys.some(k=>record.steps[k]?.state==='pending')?'pending':'stopped'
   if(record.status!=='completed'){
    const unfinished=runKeys.filter(k=>record.steps[k]?.state!=='done')
    if(unfinished.length && !record.message)record.message='本轮未全部完成：'+unfinished.map(k=>stepNames[k]).join('、')+'。已完成项目保留；待核实项目保留原请求记录。'
   }
   record.updatedAt=clock();await store.save(id,record)
   routineLog('run_end',identity,{runRef:String(record.runId||'').slice(0,8),status:record.status,elapsedMs:Math.max(0,clock()-runStartedAt),steps:Object.fromEntries(runKeys.map(k=>[k,record.steps[k]?.state||'not_started']))})
   return record
  } catch(error) {
   routineLog('run_journal_error',identity,{errorType:String(error?.name||'Error'),elapsedMs:Math.max(0,clock()-runStartedAt)})
   globalThis.logger?.warn?.('[原神一条龙] 记录或操作未完成，已停止后续步骤')
   // A failed journal write must never authorize a second craft.
   return record ? {...record,status:'pending',message:'执行记录尚未完整确认，已停止后续步骤；新的独立指令会重新检查当前状态。'} : {status:'not_sent',message:'一条龙记录读取失败，请联系管理员检查；本次未消耗资源。'}
  } finally { await session?.close();releaseBili?.() }
  })
 }
}
export const runGenshinRoutine=createRoutineRunner()
