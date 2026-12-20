import crypto from 'node:crypto'
import {readGameCredentials} from './gameCredentials.js'
import {getBalanceConfig} from './balanceConfig.js'
import {validRealmResult,realmText,safeRealmProof} from './realmValidation.mjs'
import {isGameOperationOwner} from './gameOperationQueue.js'
import { resolveGenshinClientChannel } from './gameChannel.js'
const fail=(mode,message,unknown=false)=>({mode,completed:false,status:unknown?'unknown':'not_sent',claimed:0,purchased:0,mutationRequests:0,message})
async function runRealm(mode,o){
 const {uid,owner,userId,loginUserId,ck,device,source,biliCredential,eventKey,actionToken,checkOnly=false,freshCycle=false,beforeDispatch,canContinue,sessionTransport}=o
 if(!actionToken||!isGameOperationOwner('gs:'+owner+':'+uid,actionToken)||typeof sessionTransport!=='function')return fail(mode,'尘歌壶步骤仅在原神一条龙内执行。',checkOnly)
 const channel=resolveGenshinClientChannel(source,ck,biliCredential)
 if(channel===null)return fail(mode,'游戏渠道与登录凭据不匹配，请重新绑定账号后重试。')
 const biliPc=channel==='bilibili_pc'
 const credentials=biliPc?{biliPc:true,biliCredential}:{ck}
 const beforeConnect=async()=>{
  try{
   if(await canContinue?.()===false)return false
   if(biliPc)return !!biliCredential?.account_uid&&!!biliCredential?.account_token
   credentials.entry=await readGameCredentials({uid,owner,userId,loginUserId,ck})
   return credentials.entry?.stuid===String(owner)&&!!credentials.entry?.stoken&&!!credentials.entry?.mid
  }catch{return false}
 }
 const requestId=crypto.createHash('sha256').update(String(userId)+':'+owner+':'+uid+':'+String(eventKey)).digest('hex')
 try{
  if(!await beforeConnect())return fail(mode,'本人登录凭据已变更，本次未开始尘歌壶操作。',checkOnly)
  if(!checkOnly&&await beforeDispatch?.()===false)return fail(mode,'本次已停止，未开始尘歌壶操作。')
  const value=await sessionTransport({apiUrl:getBalanceConfig().apiUrl,uid,owner,device,credentials,channel:biliPc?'bilibili_pc':'',biliCredential:biliPc?biliCredential:null,beforeConnect,mode:mode+(checkOnly?'_status':''),freshCycle,requestId})
  if(value?.startSent===false||value?.workerClosed===true&&value.routineFinalRequestId!==requestId)return fail(mode,'前一条龙连接已结束，本步确认未发送；已完成进度保留。')
  if(!validRealmResult(value,mode,uid))return fail(mode,'尘歌壶回执尚未完整核实，保留原任务，不会重复扣币。',true)
  return {...value,...(value.proof?{proof:safeRealmProof(value.proof)}:{}),message:realmText(value)}
 }catch{return fail(mode,'尘歌壶结果暂未确认，只核查原请求，不重复领取或兑换。',true)}
}
export const runRealmCoin=o=>runRealm('realm_coin',o)
export const runRealmFetter=o=>runRealm('realm_fetter',o)
export const runRealmResin=o=>runRealm('realm_resin',o)
