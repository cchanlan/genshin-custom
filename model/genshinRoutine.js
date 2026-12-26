import {validBattlePassResult,battlePassText} from './battlepassValidation.mjs'
import {validMailClaimResult,mailClaimText} from './mailValidation.mjs'
import {validRealmResult,realmText} from './realmValidation.mjs'
import {findDomainByRef} from './genshinDomain.js'
import {validDomainRoutineResult,domainRoutineText} from './domainRoutineValidation.js'
const realmMode={realmCoin:'realm_coin',realmFetter:'realm_fetter',realmResin:'realm_resin'}
import { validResourceBalances } from './balanceValidation.js'
import { craftIdentity, routineCraftText } from './resinCraft.js'
export const routineRule = '^#(?:原神一条龙(?:状态|秘境(?:\\s*\\+\\s*\\d{1,4})?)?|(?:开启|关闭)自动.*原神(?:自动)?一条龙(?:秘境(?:\\s*\\+\\s*\\d{1,4})?)?)$'
export const routineHelp = '原神一条龙：重新读取当前背包和树脂，按空位合成浓缩树脂 → 领取到期派遣并按原配置重派，无可领则跳过 → 领取历练点和委托额外奖励 → 一键领取已完成的纪行任务经验 → 领取邮件附件 → 领取洞天宝钱 → 领取洞天角色好感 → 每周兑换须臾树脂 → 更新原石余额。\n基础流程固定九步；可选附加原神秘境：带秘境时在邮件后、洞天前执行，先检查当前浓缩树脂，有几个刷几个（最多5个），0个自动跳过，每次领取消耗1个浓缩树脂。全程一次登录，在同一游戏连接内完成并退出，结果图显示更新后的原石和摩拉，并同步原石查询缓存；中断时停止本轮；每条独立新指令重新检查本轮步骤，不等待上一轮结果。\n一条龙每次只合2个或3个，背包最多放5个。体力满180优先合3个，满120且只能合2个时就合2个，凑不够2个就跳过。每轮最多合3个，不累计限制当天合成次数；当前已有3个可再合2个、已有2个可再合3个。委托已领完也不影响本轮按需合成；委托步骤自身不额外合成。邮件只领取当前未领取附件的邮件，已领过或无附件会跳过，不删除邮件。\n普通一条龙预计约2～3分钟；带原神秘境预计约5～8分钟（按当前浓缩树脂数量浮动，0个跳过时接近普通流程），网络或游戏响应较慢时可能更久，请耐心等待结果。\n手动：#原神一条龙\n带秘境：#原神一条龙秘境+8（秘境编号填图鉴 01～10 或 dungeonId）\n每日定时：#开启自动+08:00+原神一条龙\n带秘境定时：#开启自动+08:00+原神一条龙秘境+8\n关闭：#关闭自动原神一条龙\n查看：#原神一条龙状态\n也支持“原神自动一条龙”和不写加号。时间使用北京时间24小时制；每日04:00换日。03:48至03:59不开始新任务。\n同一UID串行执行；每次独立触发都新建本轮进度，上一轮完成不阻止本轮执行。新一轮不等待上次未确认请求，直接读取当前状态；材料不足不阻断可安全处理的后续步骤。每条新的手动指令或定时触发都会重新检查全部步骤：派遣只领当前已到期的，并按原角色、地点、时长重新派遣；进行中的不动。纪行只领取今日、本周和本期已完成任务的经验，不领取等级档位奖励，不购买等级或解锁付费纪行。邮件只领取当前未领取附件且未过期的邮件，不删除邮件；已领过或无附件会跳过。带秘境时若当前浓缩树脂为0则跳过且不进入；有树脂时按当前数量逐次通关并领取，结果不明的原请求不会自动重试。每周任意一天均可兑换须臾树脂，同一角色每周最多1份，使用当次货架及余额核对；不足时下次再检查，已兑不重买，道具留在背包不自动使用。同一消息重复投递只回放原结果。先跑完本轮所有步骤，再按顺序补做未完成的日常，每项最多尝试 3 次（含首次）。已完成的不重做；补做前核对游戏状态，不重复消耗，仍无法确认的标为待核实。登录游戏可能使同账号在线游戏下线。\n一条龙和一条龙秘境需要当前机器人已注册原神 API Token；没有时请加群 972915804 找群主领取，然后私聊机器人发送 #原神令牌注册+Token。'
function parseDomainRef(raw) {
 const domain=findDomainByRef(raw)
 return domain?{order:domain.order,dungeonId:domain.dungeon_id,name:domain.name}:null
}
export function routineEstimate(domain) {
 return domain?'带原神秘境预计约5～8分钟（按当前浓缩树脂数量浮动，0个跳过时约2～3分钟）':'普通一条龙预计约2～3分钟'
}
export function parseRoutineCommand(message) {
 const msg = String(message || '').trim().replaceAll('：', ':')
 if (msg === '#原神一条龙') return { action: 'run' }
 if (msg === '#原神一条龙状态') return { action: 'status' }
 const manual = msg.match(/^#原神一条龙秘境(?:\s*\+\s*(\d{1,4}))?$/)
 if (manual) {
  if(manual[1] === undefined) return { action:'pick' }
  const domain=parseDomainRef(manual[1])
  if(!domain)return { action:'invalid', message:'秘境编号不在白名单中，请填图鉴 01～10 或 dungeonId。' }
  return { action:'run', domain }
 }
 const pickReply = parseRoutineDomainReply(msg)
 if (pickReply) return pickReply
 const match = msg.match(/^#(开启|关闭)自动\s*\+?\s*(.*?)\s*\+?\s*原神(?:自动)?一条龙(?:\s*秘境(?:\s*\+\s*(\d{1,4}))?)?$/)
 if (!match) return { action: 'invalid' }
 const raw = match[2].replace(/\+\s*$/, '').trim()
 if (match[1] === '关闭' && !raw) return { action: 'disable' }
 const time = raw.match(/^(\d{1,2}):(\d{2})$/)
 if (!time || Number(time[1]) > 23 || Number(time[2]) > 59) return { action: 'invalid', message: '时间请使用24小时制，例如 #开启自动+08:00+原神一条龙。' }
 const minutes = Number(time[1])*60+Number(time[2])
 if (match[1] === '开启' && minutes >= 228 && minutes < 240) return { action: 'invalid', message: '03:48至03:59临近每日04:00重置，请选择其他时间。' }
 let domain=null
 if(match[1]==='开启'&&match[3]){
  domain=parseDomainRef(match[3])
  if(!domain)return { action:'invalid', message:'秘境编号不在白名单中，请填图鉴 01～10 或 dungeonId。' }
 }
 return { action: match[1] === '开启' ? 'enable' : 'disable', time: String(time[1]).padStart(2,'0')+':'+time[2], ...(domain?{domain}:{}) }
}
export function routineIdentity(user,e,selectedUid='') {
 const identity=craftIdentity(user,e,selectedUid)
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
export const stepNames = { craft:'浓缩树脂', expedition:'探索派遣', daily:'每日委托', battlepass:'纪行任务', mail:'领取邮件', domain:'原神秘境', realmCoin:'洞天宝钱', realmFetter:'角色好感', realmResin:'每周树脂', balance:'更新原石' }
export function routineStepEntries(record={}) { return Object.entries(stepNames).filter(([key])=>key!=='domain'||record.domain||record.steps?.[key]) }
export function stepComplete(name,result) {
 if(!result?.completed) return false
 if(name==='battlepass')return validBattlePassResult(result,result.uid)&&result.completed
 if(name==='mail')return validMailClaimResult(result,result.uid)&&result.completed
 if(name==='domain')return validDomainRoutineResult(result,result.uid)
 if(realmMode[name])return validRealmResult(result,realmMode[name],result.uid)&&result.completed
 if(name==='balance') return result.primary_store_snapshot_seen===true && validResourceBalances(result,result.uid,['primogems','mora','intertwined_fate','acquaint_fate'])
 if(name==='craft') return !([2,3].includes(result.craftPlanVersion) && result.crafted===1) && result.count===3 && (['verified_success','server_confirmed','reconciled_success'].includes(result.status)||(result.status==='routine_ready'&&Number.isInteger(result.crafted)&&result.crafted>=0&&result.crafted<=3))
 if(name==='expedition') return (result.status==='no_completed' && result.claimed===0 && result.redispatched===0) || (result.status==='completed' && result.claimed>0 && result.claimed===result.redispatched)
 return ['completed','already_done'].includes(result.status) && result.crafted===0
}
export function stepText(name,result) {
 if(name==='battlepass')return battlePassText(result)
 if(name==='mail')return mailClaimText(result)
 if(name==='domain')return domainRoutineText(result)
 if(realmMode[name])return realmText(result)
 if(name==='balance' && stepComplete(name,result)) return '原石与摩拉余额已更新，原石查询缓存已同步'
 if(name==='craft'&&result.status==='routine_ready'&&stepComplete(name,result))return routineCraftText(result)
 if(name==='craft' && stepComplete(name,result)) return '已合成 3 个 · 消耗 180 树脂 / 3 晶核 / 300 摩拉'
 if(name==='expedition' && stepComplete(name,result)) return result.claimed ? '已领取 '+result.claimed+' 处，按原配置重派 '+result.redispatched+' 人' : '暂无已完成派遣，保留进行中的任务'
 if(name==='daily' && stepComplete(name,result)) return result.status==='already_done' ? '今日委托此前已领完' : '历练点奖励 '+result.stages+' 档 · 额外奖励'+(result.bonus?'已领取':'此前已领取')
 return result?.message || '结果尚未确认，只核查原请求，不重复操作。'
}
export function parseRoutineDomainReply(message) {
 const text=String(message||'').trim()
 const m=/^(\d{1,4})(?:\s*\+?\s*\d{1,2})?$/.exec(text)
 if(!m)return null
 const domain=parseDomainRef(m[1])
 if(!domain)return { action:'invalid', message:'秘境编号不在白名单中，请填图鉴 01～10 或 dungeonId。' }
 return { action:'run', domain }
}
export function routineText(record) {
 if(record.message && !record.steps) return record.message
 return '原神一条龙 · '+(record.status==='completed'?'已完成':'尚未全部完成')+'\nUID '+record.uid+' · '+record.day+'\n'+routineStepEntries(record).map(([key,name])=>name+'：'+(record.steps?.[key]?.message || '未执行')).join('\n')+(record.message?'\n'+record.message:'')
}