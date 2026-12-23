import plugin from '../../../lib/plugins/plugin.js'
import puppeteer from '../../../lib/puppeteer/puppeteer.js'
import {fileURLToPath} from 'node:url'
import NoteUser from '../model/mys/NoteUser.js'
import {domainRule,domainData,domainText,parseDomainCommand,domainRunHelp,domainRunText} from '../model/genshinDomain.js'
import {buildDomainDropReport} from '../model/genshinDomainReport.js'
import {craftIdentity} from '../model/resinCraft.js'
import {runDomain} from '../model/domainRunClient.js'

const guideTpl = fileURLToPath(new URL('../resources/html/genshinDomain/index.html',import.meta.url))
const reportTpl = fileURLToPath(new URL('../resources/html/genshinDomain/report.html',import.meta.url))
const resPath = new URL('../resources/',import.meta.url).href

export class genshinDomain extends plugin {
 constructor(){super({name:'原神秘境',dsc:'#原神秘境 白名单圣遗物副本与刷取',event:'message',priority:299,rule:[{reg:domainRule,fnc:'domain'}]})}
 async domain(){
  const command=parseDomainCommand(this.e?.msg||'')
  if(command.action==='guide')return this.guide()
  if(command.action==='invalid'){await this.reply(command.message||domainRunHelp);return true}
  return this.run(command)
 }
 async guide(){
  try{
   const image=await puppeteer.screenshot('genshin-domain',{...domainData(),saveId:'genshin-domain',imgType:'png',tplFile:guideTpl,_res_path:resPath})
   if(image && await this.reply(image)!==false)return true
  }catch{logger.warn('[原神秘境] 图片生成失败，改为文字列表')}
  await this.reply(domainText())
  return true
 }
 async run(command){
  let identity
  try{identity=craftIdentity(await NoteUser.create(this.e),this.e)}catch{identity={message:'账号信息读取失败，请稍后再试。'}}
  if(identity.message){await this.reply(identity.message);return true}
  if(identity.source==='bili_pc'){await this.reply('原神秘境协议刷取目前仅支持原神国服官服账号。');return true}
  const e=this.e||{},messageId=e.message_id??e.msg_id??e.seq
  const eventKey=messageId==null?'':[e.self_id||'',e.group_id||'private',e.user_id,messageId].join(':')
  const result=await runDomain({...identity,domain:command.domain,count:command.count,eventKey,
   onStart:()=>this.reply('注意：原神秘境会登录游戏，可能使同账号正在游玩的《原神》下线。\n将刷取「'+command.domain.name+'」（秘境 '+command.domain.dungeonId+'）'+command.count+' 次，共需浓缩树脂 '+command.count+' 个。\n开始前会先检查背包中的浓缩树脂，不足时不会进入秘境。'),
   onQueued:position=>this.reply('已加入游戏操作队列，当前排第 '+position+' 位。'),
   canContinue:async()=>{try{const current=craftIdentity(await NoteUser.create(e),e);return !current.message&&current.uid===identity.uid&&current.owner===identity.owner&&current.userId===identity.userId&&String(current.source||'official')===String(identity.source||'official')&&String(current.selfId||'')===String(identity.selfId||'')&&current.ck===identity.ck}catch{return false}},
  })
  if(result?.completed===true && Array.isArray(result.artifacts)){
   try{
    const image=await puppeteer.screenshot('genshin-domain-run',{...buildDomainDropReport(result),saveId:'genshin-domain-run-'+result.uid+'-'+command.domain.dungeonId+'-'+command.count+'-'+Date.now(),imgType:'png',tplFile:reportTpl,_res_path:resPath})
    if(image && await this.reply(image)!==false)return true
   }catch{logger.warn('[原神秘境] 刷取结果图生成失败，改为文字结果')}
  }
  await this.reply(domainRunText(result))
  return true
 }
}
