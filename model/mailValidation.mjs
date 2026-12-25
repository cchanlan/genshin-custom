const n=v=>Number.isSafeInteger(v)&&v>=0
export function validMailClaimResult(r,uid){
 if(!r||String(r.uid)!==String(uid)||r.mode!=='mail_claim'||typeof r.completed!=='boolean'||!n(r.claimed)||r.claimed>1000||![0,1].includes(r.mutationRequests))return false
 if(r.completed){
  if(r.status==='completed')return r.claimed>0&&r.mutationRequests===1&&(r.proof==='server_response'&&r.retcode===0||r.proof==='same_session_mail_state'&&(r.retcode===undefined||r.retcode===0))
  return r.status==='empty'&&r.claimed===0&&r.mutationRequests===0&&r.proof==='current_snapshot'
 }
 if(['not_sent','blocked'].includes(r.status))return r.claimed===0&&r.mutationRequests===0
 if(r.status==='server_rejected')return r.claimed===0&&r.mutationRequests===1&&Number.isSafeInteger(r.retcode)&&r.retcode!==0
 return r.status==='unknown'&&(r.mutationRequests===0?r.claimed===0:r.claimed<=1000)
}
export function mailClaimText(r){
 if(!validMailClaimResult(r,r?.uid))return '邮件领取回执尚未完整核实，保留待核查记录。'
 if(r.completed)return r.status==='completed'?'已领取 '+r.claimed+' 封邮件附件':'暂无可领取的邮件附件'
 if(r.status==='server_rejected')return '游戏未接受邮件领取请求，本步未领取。'
 if(r.status==='not_sent')return r.message||'邮件状态暂未完整获取，本步未发送领取请求。'
 if(r.status==='blocked')return r.message||'邮件步骤已停止，未发送领取请求。'
 if(r.claimed>0)return '已确认领取 '+r.claimed+' 封邮件，其余结果待核实，不会自动重发。'
 return r.message||'邮件领取结果待核实，不重复发送原请求。'
}