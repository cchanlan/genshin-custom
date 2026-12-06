import plugin from '../../../lib/plugins/plugin.js'
import NoteUser from '../model/mys/NoteUser.js'
import { expeditionHelp, expeditionIdentity, expeditionResultText } from '../model/expedition.js'
import { runExpedition } from '../model/expeditionClient.js'
export class expedition extends plugin {
 constructor(){super({name:'原神探索派遣',dsc:'#探索派遣',event:'message',priority:299,rule:[{reg:'^#探索派遣$',fnc:'expedition'}]})}
 async expedition(){
  const e=this.e
  let identity
  try{identity=expeditionIdentity(await NoteUser.create(e),e)}catch{identity={message:'账号信息读取失败，请稍后再试。'}}
  if(identity.message){await this.reply(identity.message);return true}
  const messageId=e.message_id??e.msg_id??e.seq
  const eventKey=messageId==null?'':[e.self_id||'',e.group_id||'private',e.user_id,messageId].join(':')
  const result=await runExpedition({...identity,eventKey,
   onStart:()=>this.reply('注意：探索派遣操作需要登录游戏，可能使同账号正在游玩的《原神》下线。\n正在检查已完成的派遣，领取后按原角色、原地点、原时长重新派遣…'),
   onCheck:()=>this.reply('正在核查上次探索派遣结果，本次不会重复领取或重新派遣。'),
   onQueued:position=>this.reply('已加入游戏操作队列，当前排第 '+position+' 位。'),
   canContinue:async()=>{try{const current=expeditionIdentity(await NoteUser.create(e),e);return !current.message&&current.uid===identity.uid&&current.owner===identity.owner&&current.userId===identity.userId&&current.ck===identity.ck}catch{return false}}})
  await this.reply(expeditionResultText(result));return true
 }
}
