import crypto from 'node:crypto'
import {readGameCredentials} from './gameCredentials.js'
import {getBalanceConfig} from './balanceConfig.js'
import {validMailClaimResult,mailClaimText} from './mailValidation.mjs'
import {isGameOperationOwner} from './gameOperationQueue.js'
import {resolveGenshinClientChannel} from './gameChannel.js'
const fail=(uid,message,unknown=false)=>({uid:Number(uid),mode:'mail_claim',completed:false,status:unknown?'unknown':'not_sent',claimed:0,mutationRequests:0,message})
export async function runMailClaim(o){
 const {uid,owner,userId,loginUserId,ck,device,source,biliCredential,eventKey,actionToken,checkOnly=false,freshCycle=false,beforeDispatch,canContinue,sessionTransport}=o
 if(!actionToken||!isGameOperationOwner('gs:'+owner+':'+uid,actionToken)||typeof sessionTransport!=='function')return fail(uid,'邮件领取仅在原神一条龙内执行。',checkOnly)
 const channel=resolveGenshinClientChannel(source,ck,biliCredential)
 if(channel===null)return fail(uid,'游戏渠道与登录凭据不匹配，请重新绑定账号后重试。')
 const biliPc=channel==='bilibili_pc'
 const credentials=biliPc?{biliPc:true,biliCredential}:{ck}
 const beforeConnect=async()=>{try{
  if(await canContinue?.()===false)return false
  if(biliPc)return !!biliCredential?.account_uid&&!!biliCredential?.account_token
  credentials.entry=await readGameCredentials({uid,owner,userId,loginUserId,ck})
  return String(credentials.entry?.stuid)===String(owner)&&!!credentials.entry?.stoken&&!!credentials.entry?.mid
 }catch{return false}}
 const requestId=crypto.createHash('sha256').update(String(userId)+':'+owner+':'+uid+':'+String(eventKey)).digest('hex')
 try{
  if(!await beforeConnect())return fail(uid,'本人登录凭据已变更，本步未开始邮件领取。',checkOnly)
  if(!checkOnly&&await beforeDispatch?.()===false)return fail(uid,'本次已停止，本步未开始邮件领取。')
  const r=await sessionTransport({apiUrl:getBalanceConfig().apiUrl,uid,owner,device,credentials,channel:biliPc?'bilibili_pc':'',biliCredential:biliPc?biliCredential:null,beforeConnect,mode:'mail_claim'+(checkOnly?'_status':''),freshCycle,requestId})
  if(r?.startSent===false||r?.workerClosed===true&&r.routineFinalRequestId!==requestId)return fail(uid,'前一条龙连接已结束，本步确认未发送；已完成进度保留。')
  if(!validMailClaimResult(r,uid))return fail(uid,'邮件领取回执尚未完整核实，保留待核查记录，不重复领取。',true)
  return {...r,message:mailClaimText(r)}
 }catch{return fail(uid,'邮件领取结果待核实，不重复发送原请求。',true)}
}