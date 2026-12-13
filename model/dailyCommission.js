export function validDailyResult(r,uid,id){
 if(!r||String(r.uid)!==String(uid)||r.requestId!==id||!['completed','already_done','blocked','not_sent','partial','unknown'].includes(r.status))return false
 if(r.crafted!==0||!Number.isInteger(r.stages)||r.stages<0||r.stages>4||typeof r.bonus!=='boolean')return false
 if(['completed','already_done'].includes(r.status))return r.completed===true&&/^\d{4}-\d{2}-\d{2}$/.test(r.day||'')&&Number.isFinite(Date.parse(r.queried_at))&&(r.status!=='already_done'||(r.crafted===0&&r.stages===0&&!r.bonus))
 if(['blocked','not_sent'].includes(r.status)&&(r.crafted||r.stages||r.bonus))return false
 return r.completed===false
}
