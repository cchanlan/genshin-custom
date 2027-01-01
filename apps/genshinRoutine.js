import {eventBot,isQQBot,qqDelivered,sendReportImage} from '../model/qqBotDelivery.js'
import crypto from 'node:crypto'
import plugin from '../../../lib/plugins/plugin.js'
import puppeteer from '../../../lib/puppeteer/puppeteer.js'
import {fileURLToPath} from 'node:url'
import NoteUser from '../model/mys/NoteUser.js'
import {routineRule,parseRoutineCommand,routineHelp,routineIdentity,routineText,routineEstimate,displayTime} from '../model/genshinRoutine.js'
import {domainData,galleryData,domainText,parseDomainReply,domainPickTimeoutSeconds,domainPickPrompt,domainPickTimeoutText,domainPickCancelText} from '../model/genshinDomain.js'
import {runGenshinRoutine,checkRoutineCredentials} from '../model/genshinRoutineClient.js'
import {createRoutineScheduler} from '../model/genshinRoutineSchedule.js'
import {routineStore} from '../model/genshinRoutineStore.js'
import {eventUserId} from '../model/queryIdentity.js'
import {routineReport} from '../model/genshinRoutineReport.js'

export class genshinRoutine extends plugin {
 constructor(){
  super({name:'原神一条龙',dsc:'原神日常与自动一条龙',event:'message',priority:299,rule:[{reg:routineRule,fnc:'routine'}]})
  this.scheduler=createRoutineScheduler({resolveIdentity:sub=>this.identity({user_id:sub.senderId,self_id:sub.selfId},sub.uid),
   run:(identity,options)=>runGenshinRoutine(identity,{...options,onStart:recovering=>this.sendTo(options.subscription,this.warning(recovering,options.domain)),onQueued:position=>this.sendTo(options.subscription,'自动一条龙已加入游戏操作队列，当前排第 '+position+' 位。')}),
   sendReport:(sub,record)=>this.report(record,msg=>this.sendTo(sub,msg),{self_id:sub.selfId,user_id:sub.senderId,group_id:sub.groupId||undefined,isPrivate:!sub.groupId})})
  this.task={name:'原神自动一条龙',cron:'23 * * * * *',fnc:()=>this.scheduler.tick(),log:false}
 }
 warning(recovering,domain){return recovering?'正在核查上次一条龙的未确认请求；核实前不重复操作。新的独立指令不等待本次核查，会重新检查当前状态。':'原神一条龙开始。\n操作会登录游戏，可能使同账号在线游戏下线。\n'+routineEstimate(domain)+'，网络或游戏响应较慢时可能更久，请耐心等待结果。'}
 async identity(e,uid){try{return routineIdentity(await NoteUser.create(e),e,uid)}catch{return {message:'账号读取失败，请稍后重试。'}}}
 async sendTo(sub,message){
  const bot=eventBot({self_id:sub.selfId})
  if(!bot)return false
  const target=sub.groupId?bot.pickGroup?.(sub.groupId):bot.pickFriend?.(sub.senderId)
  if(!target?.sendMsg)return false
  const result=await target.sendMsg(message)
  return isQQBot(null,bot)?qqDelivered(result):result!==false && result!=null
 }
 async report(record,send,event=this.e){
  if(!record.steps)return send(routineText(record))
  try{
   const image=await puppeteer.screenshot('genshin-routine',{...routineReport(record),imgType:'png',saveId:record.uid+'-'+Date.now(),tplFile:fileURLToPath(new URL('../resources/html/routine/report.html',import.meta.url)),_res_path:new URL('../resources/',import.meta.url).href})
   const delivered=await sendReportImage(event,image,send)
   if(delivered!==false)return delivered===true
  }catch{logger.warn('[原神一条龙] 报告图片生成失败，改用文字结果')}
  return send(routineText(record))
 }
 async routine(){
  const e=this.e,command=parseRoutineCommand(e.msg)
  if(command.action==='pick'){
   const identity=await this.identity(e)
   if(identity.message){await this.reply(identity.message);return true}
   const error=await checkRoutineCredentials(identity,true)
   if(error){await this.reply(error);return true}
   await this.pickDomain();return true
  }
  if(command.action==='invalid'){await this.reply(command.message||'指令格式不正确，请发送 #原神日常 查看用法。');return true}
  const target={selfId:String(e.self_id||e.bot?.uin||''),senderId:String(eventUserId(e)),groupId:e.isGroup?String(e.group_id):''}
  if(command.action==='disable'){
   const previous=await this.scheduler.disable(target)
   await this.reply(previous?'已关闭原神自动一条龙。正在执行的步骤会先核实结果，再停止后续步骤。':'当前没有开启原神自动一条龙。');return true
  }
  if(command.action==='status'){
   const sub=await this.scheduler.get(target)
   const identity=await this.identity(e)
   const record=identity.message?null:await routineStore().load(identity.owner+':'+identity.uid)
   await this.reply(sub?.enabled?'原神自动一条龙：已开启\nUID '+sub.uid+'\n每天 '+sub.time+'（北京时间）\n下次 '+displayTime(sub.nextAt)+(sub.domain?'\n带秘境：'+sub.domain.name+'（图鉴 '+String(sub.domain.order).padStart(2,'0')+'）':'\n普通一条龙')+'\n'+routineEstimate(sub.domain)+(sub.lastMessage?'\n最近状态：'+sub.lastMessage:''):'原神自动一条龙：未开启')
   if(record)await this.report(record,msg=>this.reply(msg));return true
  }
  const identity=await this.identity(e)
  if(identity.message){await this.reply(identity.message);return true}
  if(command.action==='enable'){
   if(!target.selfId){await this.reply('暂时无法识别当前机器人，未开启自动任务。');return true}
   const error=await checkRoutineCredentials(identity,!!command.domain)
   if(error){await this.reply(error);return true}
   try{
    const sub=await this.scheduler.enable(target,identity,command.time,command.domain)
    await this.reply('已开启原神自动一条龙。\nUID '+identity.uid+' · 每天 '+sub.time+'（北京时间）\n首次执行：'+displayTime(sub.nextAt)+'\n'+(sub.domain?'带秘境：'+sub.domain.name+'（图鉴 '+String(sub.domain.order).padStart(2,'0')+'）\n':'普通一条龙\n')+routineEstimate(sub.domain)+'，网络或游戏响应较慢时可能更久，请耐心等待结果。\n任务报告发到'+(sub.groupId?'本群':'当前私聊')+'；登录可能使同账号在线游戏下线。\n关闭：#关闭自动原神一条龙')
   }catch{await this.reply('自动任务暂未保存；若一条龙正在执行，请等待结束后再修改时间。')}
   return true
  }
  const error=await checkRoutineCredentials(identity,!!command.domain)
  if(error){await this.reply(error);return true}
  const messageId=e.message_id??e.msg_id??e.seq
  const invocation=messageId==null?'manual:'+crypto.randomBytes(16).toString('hex'):[e.self_id||'',e.group_id||'private',eventUserId(e),messageId].join(':')
  const record=await runGenshinRoutine(identity,{invocation,domain:command.domain,onStart:recovering=>this.reply(this.warning(recovering,command.domain)),onQueued:position=>this.reply('一条龙已加入游戏操作队列，当前排第 '+position+' 位。'),canContinue:async()=>{const current=await this.identity(e);return !current.message&&current.uid===identity.uid&&current.owner===identity.owner&&current.userId===identity.userId}})
  await this.report(record,msg=>this.reply(msg));return true
 }

 async pickDomain(){
  let sent=false
  try{
   const image=await puppeteer.screenshot('genshin-domain',{...galleryData('artifact'),saveId:'genshin-domain',imgType:'png',tplFile:fileURLToPath(new URL('../resources/html/genshinDomain/index.html',import.meta.url)),_res_path:new URL('../resources/',import.meta.url).href})
   sent=await sendReportImage(this.e,image,msg=>this.reply(msg))
   if(sent===null)return true
  }catch{logger.warn('[原神一条龙] 秘境图生成失败，改用文字列表')}
  if(!sent)await this.reply(domainText())
  this.setContext('routineDomainPick',false,domainPickTimeoutSeconds,domainPickTimeoutText)
  await this.reply(domainPickPrompt)
 }
 async routineDomainPick(){
  const command=parseDomainReply(this.e?.msg||'')
  if(!command){
   this.finish('routineDomainPick')
   await this.reply(domainPickCancelText)
   return true
  }
  this.finish('routineDomainPick')
  if(command.action==='invalid'){await this.reply(command.message||'秘境编号不在白名单中。');return true}
  return this.routineWithDomain(command.domain)
 }
 async routineWithDomain(domain){
  const e=this.e
  const identity=await this.identity(e)
  if(identity.message){await this.reply(identity.message);return true}
  const error=await checkRoutineCredentials(identity,true)
  if(error){await this.reply(error);return true}
  const messageId=e.message_id??e.msg_id??e.seq
  const invocation=messageId==null?'manual:'+crypto.randomBytes(16).toString('hex'):[e.self_id||'',e.group_id||'private',eventUserId(e),messageId].join(':')
  const record=await runGenshinRoutine(identity,{invocation,domain,onStart:recovering=>this.reply(this.warning(recovering,domain)),onQueued:position=>this.reply('一条龙已加入游戏操作队列，当前排第 '+position+' 位。'),canContinue:async()=>{const current=await this.identity(e);return !current.message&&current.uid===identity.uid&&current.owner===identity.owner&&current.userId===identity.userId}})
  await this.report(record,msg=>this.reply(msg));return true
 }
}
