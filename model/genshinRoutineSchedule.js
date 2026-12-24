import crypto from 'node:crypto'
import {routineStore} from './genshinRoutineStore.js'
import {nextRun} from './genshinRoutine.js'
const runtime=globalThis[Symbol.for('genshin.routine.schedule.v1')] ||= {queue:Promise.resolve(),running:false}
export function createRoutineScheduler({store=routineStore(),clock=Date.now,resolveIdentity,run,sendReport,shared=runtime}={}) {
 function edit(fn) {
  const task=shared.queue.catch(()=>{}).then(async()=>{const items=await store.subscriptions();const result=await fn(items);await store.saveSubscriptions(items);return result})
  shared.queue=task.catch(()=>{});return task
 }
 const same=(a,b)=>String(a.selfId)===String(b.selfId)&&String(a.senderId)===String(b.senderId)
 return {
  async get(target){return (await store.subscriptions()).find(x=>same(x,target))},
  async enable(target,identity,time,domain=null){return edit(items=>{
   const old=items.find(x=>same(x,target)),value={...target,uid:String(identity.uid),owner:String(identity.owner),userId:String(identity.userId),enabled:true,time,domain:domain||null,nextAt:nextRun(time,clock()),revision:crypto.randomBytes(8).toString('hex'),updatedAt:clock()}
   if(old?.job && ['running','delivery'].includes(old.job.state)) throw Error('task_running')
   if(old) items.splice(items.indexOf(old),1,value);else items.push(value)
   return value
  })},
  async disable(target){return edit(items=>{const value=items.find(x=>same(x,target));if(value){value.enabled=false;value.updatedAt=clock()}return value})},
  async tick(){
   if(shared.running) return
   shared.running=true
   try {
    const items=await store.subscriptions()
    for(const snapshot of items) {
     if(!snapshot.enabled && !['running','delivery'].includes(snapshot.job?.state)) continue
     let sub=await this.get(snapshot)
     if(!sub) continue
     if(sub.job?.state==='delivery') {
      if((sub.job.retryAt||0)>clock() || (sub.job.deliveries||0)>=3)continue
      const ok=await sendReport(sub,sub.job.result).catch(()=>false)
      await edit(all=>{const live=all.find(x=>same(x,sub));if(live?.revision===sub.revision){live.job.deliveries=(live.job.deliveries||0)+1;live.job.state=ok===false?(live.job.deliveries>=3?'delivery_failed':'delivery'):'done';live.job.retryAt=clock()+300000}})
      continue
     }
     const recovery=sub.job?.state==='running'
     if(recovery && (sub.job.retryAt||0)>clock())continue
     if(!recovery && (!sub.enabled || !Number.isFinite(sub.nextAt) || sub.nextAt>clock()))continue
     if(!recovery && clock()-sub.nextAt>3600000) {
      await edit(all=>{const live=all.find(x=>same(x,sub));if(live?.revision===sub.revision){live.lastMessage='离线错过执行时间，已跳过，等待下次定时。';live.nextAt=nextRun(live.time,clock())}})
      continue
     }
     const slot=recovery?sub.job.slot:sub.nextAt
     const claimed=await edit(all=>{const live=all.find(x=>same(x,sub));if(!live || live.revision!==sub.revision || (!recovery&&!live.enabled))return false
      live.job={state:'running',slot,startedAt:recovery?live.job.startedAt:clock()};live.nextAt=nextRun(live.time,Math.max(clock(),slot));return true})
     if(!claimed) continue
     let result
     try {
      const identity=await resolveIdentity(sub)
      if(identity.message) result={status:'not_sent',message:identity.message}
      else if(String(identity.uid)!==sub.uid || String(identity.owner)!==sub.owner || String(identity.userId)!==sub.userId) result={status:'not_sent',message:'当前绑定账号已变更，自动一条龙未执行。请用新账号重新开启。'}
      else result=await run(identity,{recoveryOnly:recovery,subscription:sub,domain:sub.domain||null,invocation:sub.revision+':'+slot,canContinue:async()=>{const live=await this.get(sub);if(!live?.enabled || live.revision!==sub.revision)return false;const fresh=await resolveIdentity(sub);return !fresh.message&&String(fresh.uid)===sub.uid&&String(fresh.owner)===sub.owner&&String(fresh.userId)===sub.userId}})
     } catch {result={status:'not_sent',message:'自动一条龙准备失败，本次未继续，请查看账号绑定与登录状态。'}}
     if(result.busy){await edit(all=>{const live=all.find(x=>same(x,sub));if(live?.revision===sub.revision){if(recovery){live.job={...live.job,state:'running',retryAt:clock()+30000};live.lastMessage=result.message||'游戏操作仍在排队'}else{live.job=null;live.nextAt=slot}}});continue}
     await edit(all=>{const live=all.find(x=>same(x,sub));if(live?.revision===sub.revision){live.job={...live.job,state:'delivery',result,deliveries:0,retryAt:clock()};live.lastMessage=result.message||result.status}})
     const ok=await sendReport(sub,result).catch(()=>false)
     await edit(all=>{const live=all.find(x=>same(x,sub));if(live?.revision===sub.revision){live.job.state=ok===false?'delivery':'done';live.job.deliveries=1;live.job.retryAt=clock()+300000}})
    }
   } catch {globalThis.logger?.warn?.('[原神一条龙] 自动任务记录读取失败，已停止本轮调度')} finally {shared.running=false}
  }
 }
}
