import { runBalanceSession } from './balanceTransport.js'
const order=['craft','expedition','daily_claim','battlepass','mail_claim','domain','realm_coin','realm_fetter','realm_resin','balance']
const unknown=()=>({completed:false,status:'unknown',message:'一条龙连接已中断，本轮已停止；新的独立指令将重新检查当前游戏状态。'})
// One transport for fresh steps. Original status requests remain read-only.
export function createRoutineSession({transport=runBalanceSession,apiToken='',botId=''}={}) {
 let current,offerNext,job,closed=false,ended=false,firstIdentity,balanceAfter
 // A server can return the previous receipt alongside the next checkpoint.
 // Index by both the original operation and full request ID, never by UID alone.
 const receipts=new Map(),submitted=new Map(),latest=new Map()
 const seen=new Set(),visits=new Map(),outcomes=new Map()
 const canRetry=r=>r?.completed===false&&['not_sent','blocked','server_rejected'].includes(r.status)&&!['claimed','redispatched','crafted','stages','bonus','purchased','runs','clears','claims','condensed_resin_used'].some(k=>r[k])
 const descriptor=o=>({mode:o.mode,requestId:o.requestId,...(!job?{retryVersion:1}:{}),...(o.retry&&latest.has(o.mode)?{retryOf:latest.get(o.mode)}:{}),...(o.freshCycle===true?{freshCycle:true}:{}),...(o.mode==='craft'?{count:o.craftCount,resinFallback:true,craftPlanVersion:3}:{}),...(o.mode==='domain'?{domainOrder:Number(o.domainOrder),dungeonId:Number(o.dungeonId)}:{})})
 const resolveCurrent=value=>{const waiting=current;current=null;waiting?.resolve(value)}
 return {
  async request(options) {
   if(options.mode.endsWith('_status')){
    if(firstIdentity&&firstIdentity!==String(options.owner)+':'+String(options.uid))return unknown()
    const mode=options.mode.slice(0,-7),rid=options.requestId
    if(receipts.has(rid)&&submitted.get(rid)===mode){
     const result=receipts.get(rid);receipts.delete(rid);return result
    }
    // Older servers have no standalone read-only domain endpoint.
    if(mode==='domain')return {completed:false,status:'unknown',message:'秘境回执尚未确认，不重复进入或领取。'}
    return transport(options)
   }
   if(closed||ended)return {...unknown(),startSent:false}
   if(current||!order.includes(options.mode))return unknown()
   if(firstIdentity&&firstIdentity!==String(options.owner)+':'+String(options.uid))return unknown()
   const authBotId=String(options.selfId||options.botId||botId||'')
   const authToken=String(options.apiToken||apiToken||'')
   // A later pass may revisit a skipped step, but never the same request id.
   const prior=outcomes.get(options.mode)
   const guarded=options.retry===true&&options.freshCycle===true&&options.mode!=='domain'&&prior?.completed===false&&['partial','unknown','pending'].includes(prior.status)
   if(seen.has(options.requestId)||(visits.get(options.mode)||0)>=3||visits.has(options.mode)&&!canRetry(prior)&&!guarded)return {...unknown(),startSent:false}
   try {if(await options.beforeConnect?.()===false)return {completed:false,status:'not_sent',message:'账号或登录状态已变更，本次未开始后续步骤。'}}catch{return {completed:false,status:'not_sent',message:'登录状态检查未完成，本次未开始后续步骤。'}}
   const result=new Promise(resolve=>{current={...descriptor(options),resolve}})
   const next=descriptor(options);seen.add(options.requestId);submitted.set(options.requestId,options.mode);latest.set(options.mode,options.requestId);visits.set(options.mode,(visits.get(options.mode)||0)+1)
   if(!job){
    firstIdentity=String(options.owner)+':'+String(options.uid)
    job=Promise.resolve().then(()=>transport({...options,mode:'routine',routineStep:next,progressAware:true,botId:authBotId,...(authToken?{apiToken:authToken}:{}),onRoutineStep:async payload=>{
     if(!current||payload.step?.requestId!==current.requestId||payload.step?.mode!==current.mode)throw Error('routine response mismatch')
     // Install continuation before resolving; the runner journals this result before offering the next step.
     const continuation=new Promise(resolve=>{offerNext=resolve})
     const review=payload.recheck
     if(review && review.requestId!==current.requestId && submitted.get(review.requestId)===review.mode &&
        String(review.uid)===String(options.uid) && review.result &&
        (review.result.uid===undefined||String(review.result.uid)===String(options.uid)) &&
        (review.result.requestId===undefined||review.result.requestId===review.requestId)){
      receipts.set(review.requestId,review.result)
     }
     if(current.retryOf && payload.balanceAfter?.completed===true && String(payload.balanceAfter.uid)===String(options.uid))balanceAfter=payload.balanceAfter
     outcomes.set(current.mode,payload.result)
     resolveCurrent(payload.result)
     if(closed){offerNext=null;return null}
     return continuation
    }})).then(result=>{ended=true;resolveCurrent(result||unknown())},()=>{ended=true;resolveCurrent(unknown())})
   }else if(offerNext){const offer=offerNext;offerNext=null;offer(next)}else{resolveCurrent(unknown())}
   return result
  },
  takeBalance(){const last=balanceAfter;balanceAfter=null;return last},
  canContinue(){return !closed&&!ended&&typeof offerNext==='function'},
  async close(){
   closed=true
   if(offerNext){const offer=offerNext;offerNext=null;offer(null)}
   if(job)await job
  }
 }
}