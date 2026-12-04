import plugin from '../../../lib/plugins/plugin.js'
import puppeteer from '../../../lib/puppeteer/puppeteer.js'
import {fileURLToPath} from 'node:url'
import {gsHelpRule,gsHelpData,gsHelpText,parseGsHelpTopic} from '../model/gsHelp.js'
export class gsHelp extends plugin {
 constructor(){super({name:'Genshin模块帮助',dsc:'#原神帮助',event:'message',priority:40,rule:[{reg:gsHelpRule,fnc:'help'}]})}
 async help(){
  const topic=parseGsHelpTopic(this.e?.msg)
  if(!topic)return false
  try{
   const image=await puppeteer.screenshot('genshin-help',{...gsHelpData(topic),saveId:'genshin-help-'+topic,imgType:'webp',quality:92,
    tplFile:fileURLToPath(new URL('../resources/html/gsHelp/index.html',import.meta.url)),_res_path:new URL('../resources/',import.meta.url).href})
   if(image && await this.reply(image)!==false)return true
  }catch{logger.warn('[Genshin帮助] 图片生成失败，改为当前模块文字帮助')}
  const lines=gsHelpText(topic).split('\n'),parts=[]
  let part=''
  for(const line of lines){if(part.length+line.length+1>1500){parts.push(part);part=''}part+=(part?'\n':'')+line}
  if(part)parts.push(part)
  for(const text of parts)await this.reply(text)
  return true
 }
}
