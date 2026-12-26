import {displayTime,stepNames,stepComplete,routineStepEntries} from './genshinRoutine.js'
export function routineReport(record,now=Date.now()) {
 const balance=record.steps?.balance
 const hasBalance=balance?.state==='done' && stepComplete('balance',balance.result) && String(balance.result.uid)===String(record.uid)
 const format=value=>value.toLocaleString('en-US')
 const craft=record.steps?.craft
 const crafted=craft?.state==='done'?(craft.result?.status==='routine_ready'?craft.result.crafted:3):craft?.state==='failed'&&['not_sent','server_rejected'].includes(craft.result?.status)?0:null
 const duration=Number.isFinite(record.startedAt)&&Number.isFinite(record.updatedAt)?Math.max(0,(record.completedAt||record.updatedAt)-record.startedAt):Object.values(record.steps||{}).reduce((n,s)=>n+(Number.isFinite(s.startedAt)?Math.max(0,(s.finishedAt||s.startedAt)-s.startedAt):0),0)
 return {
  uid:record.uid,day:record.day,success:record.status==='completed',title:record.status==='completed'?'本轮旅程，已完成':'旅程暂歇，进度已保存',
  subtitle:record.status==='completed'?'树脂已收好，冒险的收获已整理。':'本轮结果独立保存，未知操作先核实。',
  finished:displayTime(record.completedAt||record.updatedAt||now),duration:duration<60000?Math.ceil(duration/1000)+'秒':Math.floor(duration/60000)+'分'+Math.ceil(duration%60000/1000)+'秒',
  hasBalance,primogems:hasBalance?format(balance.result.balances.primogems):'—',mora:hasBalance?format(balance.result.balances.mora):'—',
  balanceTime:hasBalance?displayTime(Date.parse(balance.result.queried_at)):'尚未更新',
  balanceNote:hasBalance?'任务结束后的当前持有量':'余额尚未更新，已确认的日常进度仍会保留',
  condensed:crafted===null?'—':String(crafted),resin:crafted===null?'—':String(crafted*60),
  note:record.message||'愿此行，终抵群星。',
  rows:routineStepEntries(record).map(([key,name],i)=>{const s=record.steps?.[key];return {number:String(i+1).padStart(2,'0'),name,state:s?.state==='done'?'已确认':s&&record.status==='running'&&s.attempt<3?(s.finishedAt?'待补做':'处理中'):s?.state==='pending'?'待确认':s?.state==='failed'?'未完成':'未执行',className:s?.state==='done'?'done':s?.state==='pending'?'pending':'waiting',message:s?.message||(record.status==='running'?'等待前序步骤完成':'本轮已停止，未发起此步骤'),time:s?.finishedAt?displayTime(s.finishedAt).split(' ').pop():'—'}})
 }
}
