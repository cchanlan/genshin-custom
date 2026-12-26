import crypto from 'node:crypto'
import {readGameCredentials} from './gameCredentials.js'
import {getBalanceConfig} from './balanceConfig.js'
import {isGameOperationOwner} from './gameOperationQueue.js'
import {resolveGenshinClientChannel} from './gameChannel.js'
import {validDomainRoutineResult,domainRoutineText} from './domainRoutineValidation.js'

const fail=(message,unknown=false)=>({mode:'domain',completed:false,status:unknown?'unknown':'not_sent',runs:0,clears:0,claims:0,condensed_resin_used:0,five_star_total:0,message})

export async function runDomainRoutine(o) {
 const {uid,owner,userId,loginUserId,ck,device,source,biliCredential,domain,eventKey,actionToken,checkOnly=false,freshCycle=false,beforeDispatch,canContinue,sessionTransport}=o
 if(!actionToken||!isGameOperationOwner('gs:'+owner+':'+uid,actionToken)||typeof sessionTransport!=='function')return fail('原神秘境步骤仅在原神一条龙内执行。',checkOnly)
 const order=Number(domain?.order??domain?.index),dungeonId=Number(domain?.dungeonId??domain?.dungeon_id)
 if(!Number.isInteger(order)||order<1||order>10||!Number.isInteger(dungeonId)||dungeonId<=0)return fail('未找到指定的白名单秘境。')
 const channel=resolveGenshinClientChannel(source,ck,biliCredential)
 if(channel===null)return fail('游戏渠道与登录凭据不匹配，请重新绑定账号后重试。')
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
  if(!await beforeConnect())return fail('本人登录凭据已变更，本次未开始原神秘境。',checkOnly)
  if(!checkOnly&&await beforeDispatch?.()===false)return fail('本次已停止，未开始原神秘境。')
  const value=await sessionTransport({apiUrl:getBalanceConfig().apiUrl,uid,owner,device,credentials,channel:biliPc?'bilibili_pc':'',biliCredential:biliPc?biliCredential:null,beforeConnect,mode:checkOnly?'domain_status':'domain',freshCycle,requestId,domainOrder:order,dungeonId})
  if(value?.startSent===false||value?.workerClosed===true&&value.routineFinalRequestId!==requestId)return fail('前一条龙连接已结束，本步确认未发送；已完成进度保留。')
  if(!validDomainRoutineResult(value,uid)){
   if(value?.status==='not_sent'||value?.status==='blocked'||value?.status==='server_rejected')return fail(value.message||'原神秘境本次未开始，已完成的日常步骤保留。')
   return fail(value?.message||'原神秘境结果尚未确认，保留原任务，不会重复进入或领取。',true)
  }
  return {...value,message:domainRoutineText(value)}
 }catch{return fail('原神秘境结果暂未确认，只核查原请求，不重复进入或领取。',true)}
}