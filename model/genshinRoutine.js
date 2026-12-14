import { validResourceBalances } from './balanceValidation.js'
import { craftIdentity, routineCraftText } from './resinCraft.js'
export const routineRule = '^#(?:原神一条龙(?:状态)?|(?:开启|关闭)自动.*原神(?:自动)?一条龙)$'
export const routineHelp = '原神一条龙：核对已有进度，按需补合浓缩树脂 → 领取到期派遣并按原配置重派，无可领则跳过 → 领取历练点和委托额外奖励 → 更新原石余额。\n全程一次登录，在同一游戏连接内完成四步后退出，结果图显示更新后的原石和摩拉，并同步原石查询缓存；中断后保留进度，已完成步骤不重做。\n一条龙每次只合2个或3个，背包最多放5个。体力满180优先合3个，满120且只能合2个时就合2个，凑不够2个就跳过。当天已确认的合成计入3个上限。今日奖励已领或领奖进度足够时不再合成；委托步骤不会额外合成。\n完整流程预计约2～3分钟，网络或游戏响应较慢时可能更久，请耐心等待结果。\n手动：#原神一条龙\n每日定时：#开启自动+08:00+原神一条龙\n关闭：#关闭自动原神一条龙\n查看：#原神一条龙状态\n也支持“原神自动一条龙”和不写加号。时间使用北京时间24小时制；每日04:00换日。03:48至03:59不开始新任务。\n同一UID同一游戏日共用进度，已成功步骤不重做；结果未确认时先核查原请求，确认后继续；材料不足不阻断可安全处理的后续步骤。登录游戏可能使同账号在线游戏下线。'
export function parseRoutineCommand(message) {
 const msg = String(message || '').trim().replaceAll('：', ':')
 if (msg === '#原神一条龙') return { action: 'run' }
 if (msg === '#原神一条龙状态') return { action: 'status' }
 const match = msg.match(/^#(开启|关闭)自动\s*\+?\s*(.*?)\s*\+?\s*原神(?:自动)?一条龙$/)
 if (!match) return { action: 'invalid' }
 const raw = match[2].replace(/\+\s*$/, '').trim()
 if (match[1] === '关闭' && !raw) return { action: 'disable' }
 const time = raw.match(/^(\d{1,2}):(\d{2})$/)
 if (!time || Number(time[1]) > 23 || Number(time[2]) > 59) return { action: 'invalid', message: '时间请使用24小时制，例如 #开启自动+08:00+原神一条龙。' }
 const minutes = Number(time[1])*60+Number(time[2])
 if (match[1] === '开启' && minutes >= 228 && minutes < 240) return { action: 'invalid', message: '03:48至03:59临近每日04:00重置，请选择其他时间。' }
 return { action: match[1] === '开启' ? 'enable' : 'disable', time: String(time[1]).padStart(2,'0')+':'+time[2] }
}
export function routineIdentity(user,e) {
 const identity=craftIdentity(user,e)
 return identity.message ? {message:identity.message.replaceAll('合成体力','原神一条龙').replaceAll('不能替他人合成','不能替他人执行一条龙')} : identity
}
export function gameDay(now=Date.now()) { return new Date(now+4*3600000).toISOString().slice(0,10) }
export function beijingDate(now=Date.now()) { return new Date(now+8*3600000).toISOString().slice(0,10) }
export function untilReset(now=Date.now()) { return 86400000-((now+4*3600000)%86400000) }
export function nextRun(time,now=Date.now()) {
 const stamp=Date.parse(beijingDate(now)+'T'+time+':00+08:00')
 return stamp>now ? stamp : stamp+86400000
}
export function displayTime(now) { return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(now)) }
export const stepNames = { craft:'浓缩树脂', expedition:'探索派遣', daily:'每日委托', balance:'更新原石' }
export function stepComplete(name,result) {
 if(!result?.completed) return false
 if(name==='balance') return result.primary_store_snapshot_seen===true && validResourceBalances(result,result.uid,['primogems','mora','intertwined_fate','acquaint_fate'])
 if(name==='craft') return !(result.craftPlanVersion===2 && result.crafted===1) && result.count===3 && (['verified_success','server_confirmed','reconciled_success'].includes(result.status)||(result.status==='routine_ready'&&Number.isInteger(result.crafted)&&result.crafted>=0&&result.crafted<=3))
 if(name==='expedition') return (result.status==='no_completed' && result.claimed===0 && result.redispatched===0) || (result.status==='completed' && result.claimed>0 && result.claimed===result.redispatched)
 return ['completed','already_done'].includes(result.status) && result.crafted===0
}
export function stepText(name,result) {
 if(name==='balance' && stepComplete(name,result)) return '原石与摩拉余额已更新，原石查询缓存已同步'
 if(name==='craft'&&result.status==='routine_ready'&&stepComplete(name,result))return routineCraftText(result)
 if(name==='craft' && stepComplete(name,result)) return '已合成 3 个 · 消耗 180 树脂 / 3 晶核 / 300 摩拉'
 if(name==='expedition' && stepComplete(name,result)) return result.claimed ? '已领取 '+result.claimed+' 处，按原配置重派 '+result.redispatched+' 人' : '暂无已完成派遣，保留进行中的任务'
 if(name==='daily' && stepComplete(name,result)) return result.status==='already_done' ? '今日委托此前已领完' : '历练点奖励 '+result.stages+' 档 · 额外奖励'+(result.bonus?'已领取':'此前已领取')
 return result?.message || '结果尚未确认，只核查原请求，不重复操作。'
}
export function routineText(record) {
 if(record.message && !record.steps) return record.message
 return '原神一条龙 · '+(record.status==='completed'?'已完成':'尚未全部完成')+'\nUID '+record.uid+' · '+record.day+'\n'+Object.entries(stepNames).map(([key,name])=>name+'：'+(record.steps?.[key]?.message || '未执行')).join('\n')+(record.message?'\n'+record.message:'')
}
