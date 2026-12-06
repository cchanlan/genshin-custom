import plugin from '../../../lib/plugins/plugin.js'
import NoteUser from '../model/mys/NoteUser.js'
import {dailyCommissionHelp,dailyIdentity,dailyResultText} from '../model/dailyCommission.js'
import {runDailyCommission} from '../model/dailyCommissionClient.js'
export class dailyCommission extends plugin {
 constructor(){super({name:'原神一键委托',dsc:'#一键委托',event:'message',priority:299,rule:[{reg:'^#一键委托$',fnc:'daily'}]})}
 async daily(){
  const e=this.e
  let identity;try{identity=dailyIdentity(await NoteUser.create(e),e)}catch{identity={message:'账号读取失败，请稍后重试。'}}
  if(identity.message){await this.reply(identity.message);return true}
  const mid=e.message_id??e.msg_id??e.seq,eventKey=mid==null?'':[e.self_id||'',e.group_id||'private',e.user_id,mid].join(':')
  const r=await runDailyCommission({...identity,eventKey,onStart:()=>this.reply('注意：一键委托需要登录游戏，可能使同账号在线游戏下线。\n正在检查今日进度；按需合成至多2个浓缩（最多120树脂、2晶核、200摩拉），领取历练点奖励和每日委托额外奖励…'),onCheck:()=>this.reply('正在核查上次委托结果，本次不会重复消耗体力或领取。'),onQueued:position=>this.reply('已加入游戏操作队列，当前排第 '+position+' 位。'),canContinue:async()=>{try{const current=dailyIdentity(await NoteUser.create(e),e);return !current.message&&current.uid===identity.uid&&current.owner===identity.owner&&current.userId===identity.userId&&current.ck===identity.ck}catch{return false}}})
  await this.reply(dailyResultText(r));return true
 }
}
