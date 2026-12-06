import { craftIdentity } from './resinCraft.js'
export const dailyCommissionHelp='发送 #一键委托：先查今日进度，按需合成至多2个浓缩树脂，用长效历练点领取剩余阶段奖励，再领取每日委托额外奖励。\n最多消耗120点原粹树脂、2个晶核、200摩拉；需足够长效历练点和背包空位。已完成的部分自动跳过。'
export function dailyIdentity(user,e){const value=craftIdentity(user,e);return value.message?{message:value.message.replaceAll('合成体力','一键委托').replaceAll('不能替他人合成','不能替他人领取')}:value}
export function validDailyResult(r,uid,id){
 if(!r||String(r.uid)!==String(uid)||r.requestId!==id||!['completed','already_done','blocked','not_sent','partial','unknown'].includes(r.status))return false
 if(!Number.isInteger(r.crafted)||r.crafted<0||r.crafted>2||!Number.isInteger(r.stages)||r.stages<0||r.stages>4||typeof r.bonus!=='boolean')return false
 if(['completed','already_done'].includes(r.status))return r.completed===true&&/^\d{4}-\d{2}-\d{2}$/.test(r.day||'')&&Number.isFinite(Date.parse(r.queried_at))&&(r.status!=='already_done'||(r.crafted===0&&r.stages===0&&!r.bonus))
 if(['blocked','not_sent'].includes(r.status)&&(r.crafted||r.stages||r.bonus))return false
 return r.completed===false
}
export function dailyResultText(r){
 if(r.status==='completed')return (r.replayed?'上次一键委托已确认（'+r.day+'）：':'今日委托完成：')+'\n合成浓缩树脂 '+r.crafted+' 个\n领取历练点阶段奖励 '+r.stages+' 档\n每日委托额外奖励：'+(r.bonus?'已领取':'此前已领取')
 return r.message||'委托结果尚未确认，请先在游戏内核对；再次发指令只查原请求，不会重复消耗。'
}
