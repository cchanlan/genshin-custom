import {sendReportImage} from '../model/qqBotDelivery.js'
import plugin from '../../../lib/plugins/plugin.js'
import puppeteer from '../../../lib/puppeteer/puppeteer.js'
import {fileURLToPath} from 'node:url'
import NoteUser from '../model/mys/NoteUser.js'
import {domainRule,galleryData,sundayText,domainText,parseDomainCommand,parseDomainReply,domainRunHelp,domainRunText,domainPickTimeoutSeconds,domainPickPrompt,domainPickTimeoutText,domainPickCancelText} from '../model/genshinDomain.js'
import {buildDomainDropReport} from '../model/genshinDomainReport.js'
import {craftIdentity} from '../model/resinCraft.js'
import {runDomain} from '../model/domainRunClient.js'
import {loadBiliPcGameCredential} from '../model/biliPcQrLogin.js'
import {eventUserId} from '../model/queryIdentity.js'

const guideTpl = fileURLToPath(new URL('../resources/html/genshinDomain/index.html',import.meta.url))
const galleryTpl = fileURLToPath(new URL('../resources/html/genshinDomain/gallery.html',import.meta.url))
const reportTpl = fileURLToPath(new URL('../resources/html/genshinDomain/report.html',import.meta.url))
const resPath = new URL('../resources/',import.meta.url).href

export class genshinDomain extends plugin {
 constructor(){super({name:'原神秘境',dsc:'#圣遗物秘境 / #天赋秘境 / #武器秘境 图鉴与刷取',event:'message',priority:299,rule:[{reg:domainRule,fnc:'domain'}]})}
 async domain(){
  const command=parseDomainCommand(this.e?.msg||'')
  if(command.action==='gallery')return this.gallery(command.gallery)
  if(command.action==='sunday'){await this.reply(sundayText(command.kind));return true}
  if(command.action==='invalid'){await this.reply(command.message||domainRunHelp);return true}
  return this.run(command)
 }
 async gallery(kind){
  let sent=false
  try{
   const tpl=kind==='artifact'?guideTpl:galleryTpl
   const image=await puppeteer.screenshot('genshin-domain',{...galleryData(kind),saveId:'genshin-domain-'+kind,imgType:'png',tplFile:tpl,_res_path:resPath})
   sent=await sendReportImage(this.e,image,msg=>this.reply(msg))
   if(sent===null)return true
  }catch{logger.warn('[原神秘境] 图片生成失败，改为文字列表')}
  if(!sent)await this.reply(domainText())
  this.setContext('domainPick',false,domainPickTimeoutSeconds,domainPickTimeoutText)
  await this.reply(domainPickPrompt)
  return true
 }
 async domainPick(){
  const command=parseDomainReply(this.e?.msg||'')
  if(!command){
   this.finish('domainPick')
   await this.reply(domainPickCancelText)
   return true
  }
  this.finish('domainPick')
  if(command.action==='invalid'){await this.reply(command.message||domainRunHelp);return true}
  if(command.action==='sunday'){await this.reply(sundayText(command.kind));return true}
  return this.run(command)
 }
 async run(command){
  const requestedCount=command.count??null
  let identity
  try{identity=craftIdentity(await NoteUser.create(this.e),this.e)}catch{identity={message:'账号信息读取失败，请稍后再试。'}}
  if(identity.message){await this.reply(identity.message);return true}
  if(identity.source==='bili_pc'){
   try{identity.biliCredential=await loadBiliPcGameCredential({selfId:identity.selfId,userId:identity.userId,loginUserId:identity.loginUserId,uid:identity.uid})}
   catch(error){await this.reply(error?.message||'B服扫码授权读取失败，请重新发送 #B服扫码登录。');return true}
  }
  const e=this.e||{},messageId=e.message_id??e.msg_id??e.seq
  const eventKey=messageId==null?'':[e.self_id||'',e.group_id||'private',eventUserId(e),messageId].join(':')
  const result=await runDomain({...identity,domain:command.domain,count:requestedCount,eventKey,
   onStart:()=>this.reply('注意：原神秘境会登录游戏，可能使同账号正在游玩的《原神》下线。\n将刷取「'+command.domain.name+'」（秘境 '+command.domain.dungeonId+'）'+(requestedCount===null?'，先检查背包浓缩树脂，有几个刷几个（最多5次）。':' '+requestedCount+' 次，先用浓缩树脂，用完再用脆弱树脂（月亮，每次领奖1个、给3倍奖励）。')+'\n开始前会先检查背包中的'+(requestedCount===null?'浓缩树脂':'浓缩树脂和脆弱树脂')+'，不足时不会进入秘境。'),
   onQueued:position=>this.reply('已加入游戏操作队列，当前排第 '+position+' 位。'),
   canContinue:async()=>{try{const current=craftIdentity(await NoteUser.create(e),e);return !current.message&&current.uid===identity.uid&&current.owner===identity.owner&&current.userId===identity.userId&&String(current.source||'official')===String(identity.source||'official')&&String(current.selfId||'')===String(identity.selfId||'')&&current.ck===identity.ck}catch{return false}},
  })
  if(result?.completed===true && (Array.isArray(result.artifacts) || Array.isArray(result.materials))){
   try{
    const image=await puppeteer.screenshot('genshin-domain-run',{...buildDomainDropReport(result),saveId:'genshin-domain-run-'+result.uid+'-'+command.domain.dungeonId+'-'+(requestedCount??result.runs??'auto')+'-'+Date.now(),imgType:'png',tplFile:reportTpl,_res_path:resPath})
    if(await sendReportImage(this.e,image,msg=>this.reply(msg))!==false)return true
   }catch{logger.warn('[原神秘境] 刷取结果图生成失败，改为文字结果')}
  }
  await this.reply(domainRunText(result))
  return true
 }
}
