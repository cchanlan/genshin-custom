import { craftIdentity } from './resinCraft.js'
export const expeditionHelp = '派遣仅随 #原神一条龙 执行：领取已完成的探索派遣奖励，再按原角色、原地点、原时长重新派遣。\n需绑定当前本人原神UID、CK及登录凭据；未完成的派遣不会召回。'
export function expeditionIdentity(user,e) {
 const identity=craftIdentity(user,e)
 return identity.message ? {message:identity.message.replaceAll('合成体力','探索派遣').replaceAll('不能替他人合成','不能替他人操作派遣')} : identity
}
export function validExpeditionResult(r,uid,requestId) {
 if(!r||String(r.uid)!==String(uid)||r.requestId!==requestId||!['completed','no_completed','not_sent','partial','unknown'].includes(r.status))return false
 if(!Number.isSafeInteger(r.claimed)||r.claimed<0||r.claimed>64||!Number.isSafeInteger(r.redispatched)||r.redispatched<0||r.redispatched>r.claimed)return false
 if(r.status==='completed')return r.completed===true&&r.claimed>0&&r.claimed===r.redispatched&&Number.isFinite(Date.parse(r.queried_at))
 if(r.status==='no_completed')return r.completed===true&&r.claimed===0&&r.redispatched===0
 if(r.status==='partial')return r.completed===false&&r.claimed>0
 return r.completed===false
}
export function expeditionResultText(r) {
 if(r.status==='completed')return (r.replayed?'上次探索派遣已确认：':'探索派遣完成：')+'\n已领取 '+r.claimed+' 处派遣奖励。\n已按原角色、原地点、原时长重新派遣 '+r.redispatched+' 人。'
 return r.message||'派遣结果暂未确认，请先在游戏内核对。再次发送指令只核查原请求，不会重复领取或重新派遣。'
}
