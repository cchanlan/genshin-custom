import {displayTime,stepNames} from './genshinRoutine.js'
export function routineReport(record,now=Date.now()) {
 const craft=record.steps?.craft
 const crafted=craft?.state==='done'?(craft.result?.status==='routine_ready'?craft.result.crafted:3):craft?.state==='failed'&&['not_sent','server_rejected'].includes(craft.result?.status)?0:null
 const duration=Object.values(record.steps||{}).reduce((n,s)=>n+(Number.isFinite(s.startedAt)?Math.max(0,(s.finishedAt||s.startedAt)-s.startedAt):0),0)
 return {
  uid:record.uid,day:record.day,success:record.status==='completed',title:record.status==='completed'?'今日旅程，已完成':'旅程暂歇，进度已保存',
  subtitle:record.status==='completed'?'树脂已收好，冒险的收获已整理。':'已确认的步骤不会重做，剩余结果如实记录。',
  finished:displayTime(record.completedAt||record.updatedAt||now),duration:duration<60000?Math.ceil(duration/1000)+'秒':Math.floor(duration/60000)+'分'+Math.ceil(duration%60000/1000)+'秒',
  condensed:crafted===null?'—':String(crafted),resin:crafted===null?'—':String(crafted*60),
  note:record.message||'愿此行，终抵群星。',
  rows:Object.entries(stepNames).map(([key,name],i)=>{const s=record.steps?.[key];return {number:'0'+(i+1),name,state:s?.state==='done'?'已确认':s?.state==='pending'?'待核实':s?.state==='failed'?'未完成':'未执行',className:s?.state==='done'?'done':s?.state==='pending'?'pending':'waiting',message:s?.message||'等待前序步骤完成',time:s?.finishedAt?displayTime(s.finishedAt).split(' ').pop():'—'}})
 }
}
