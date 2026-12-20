const n=v=>Number.isSafeInteger(v)&&v>=0
export function validBattlePassResult(r,uid){
 if(!r||String(r.uid)!==String(uid)||r.mode!=='battlepass'||typeof r.completed!=='boolean'||!n(r.claimed)||r.claimed>1000||![0,1].includes(r.mutationRequests))return false
 if(r.completed){
  if(r.status==='completed')return r.claimed>0&&r.mutationRequests===1&&(r.proof==='server_response'&&r.retcode===0||r.proof==='same_session_missions'&&(r.retcode===undefined||r.retcode===0))
  return ['empty','skipped'].includes(r.status)&&r.claimed===0&&r.mutationRequests===0&&r.proof==='current_snapshot'&&(r.status!=='skipped'||r.reason==='inactive')
 }
 if(['not_sent','blocked'].includes(r.status))return r.claimed===0&&r.mutationRequests===0
 if(r.status==='server_rejected')return r.claimed===0&&r.mutationRequests===1&&Number.isSafeInteger(r.retcode)&&r.retcode!==0
 return r.status==='unknown'
}
export function battlePassText(r){
 if(!validBattlePassResult(r,r?.uid))return '纪行任务领奖回执尚未完整核实，保留待核查记录。'
 if(r.completed)return r.status==='completed'?'已一键领取 '+r.claimed+' 项纪行任务经验':r.status==='skipped'?'当前无进行中的纪行，已跳过':'暂无可领取的纪行任务经验'
 return r.message||(r.status==='not_sent'?'纪行任务状态暂未完整获取，本步未发送领奖请求。':r.status==='server_rejected'?'游戏未接受纪行领奖请求，本步未领取。':'纪行任务领奖结果待核实，不重复发送原请求。')
}
