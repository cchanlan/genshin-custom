import {helpGroups} from './gsHelpCatalog.js'

const moduleMeta = {
 daily: {key:'日常',description:'余额、合成与一条龙（可选秘境）',icon:'树脂',tips:[1,2]},
 account: {key:'账号',description:'UID绑定、Cookie与主子账号',icon:'绑定账号',tips:[1,3]},
 roles: {key:'角色',description:'角色武器、地图探索、挑战与圣牌交换',icon:'role',tips:[0]},
 growth: {key:'养成',commandKey:'养成指南',description:'材料计算、攻略、秘境与角色别名',icon:'weapon',tips:[0]},
 gacha: {key:'记录',description:'祈愿跃迁记录、统计与导入导出',icon:'纠缠之缘',tips:[3]},
 news: {key:'资讯',commandKey:'资讯指南',description:'公告推送、资源盘点与兑换码',icon:'米游社',tips:[4]},
 extra: {key:'玩法',description:'模拟抽卡、七圣召唤与生日留影',icon:'paimon',tips:[0]},
 billing: {key:'账单',description:'充值消费记录与账单更新',icon:'ledger',tips:[3]},
 admin: {key:'管理',description:'用户维护、公共查询与手动任务',icon:'打卡',tips:[]},
}
export const helpModules = helpGroups.map((group,index)=>({
 id:group.id,number:String(index+1).padStart(2,'0'),...moduleMeta[group.id],
 title:group.title,subtitle:group.subtitle,tone:group.tone,command:'#原神'+(moduleMeta[group.id].commandKey||moduleMeta[group.id].key),
}))
const commands=helpModules.map(m=>m.command.slice(3)).join('|')
export const gsHelpRule='^#原神(?:帮助|'+commands+')$'
export function parseGsHelpTopic(message='') {
 const text=String(message).trim()
 if(text==='#原神帮助')return 'main'
 return helpModules.find(m=>m.command===text)?.id || null
}
export const helpTips = [
 '把示例中的角色、UID、序号、数量和时间换成自己的值。“/”分隔的是可选写法，不必一起发送。',
 '本人功能需对应UID和同渠道登录凭据：官服需要Cookie及同UID登录凭据，缺少时按提示绑定或私聊 #扫码登录（逍遥插件提供）；B服先在当前会话发送 #B服扫码登录。首次获取余额、#更新原石、*更新星琼及游戏操作会登录游戏，可能使同账号在线游戏下线。一条龙和一条龙秘境需要当前机器人已注册 API Token；没有时请加群 972915804 找群主领取，再私聊机器人发送 #原神令牌注册+Token。裸 #圣遗物秘境、#天赋秘境、#武器秘境 图鉴不消耗 Token，回复编号开始刷取时再校验。',
 '官服与B服扫码账号都可执行一条龙；B服先用 #B服扫码登录，米游社札记/月历不可用。自动一条龙按北京时间每日执行，04:00换日；03:48至03:59不开始新任务。每次独立触发重新检查基础九步，某步未完成先跳过，更新余额前核查并补做确认未执行的项目；重复消息只回放，新指令不等待上轮，报告发回开启位置。带秘境可先发 #原神一条龙秘境，1分钟内回复编号，超时或其他文字会立即取消；也可用 #原神一条龙秘境+8，在合成后自动检查浓缩树脂，有几个刷几个、0个跳过（仅官服）；普通约2～3分钟，带秘境约5～8分钟。',
 'Cookie、抽卡记录和账单查询链接请私聊发送。导入JSON记录时，先发送 #导入记录，再上传文件或文件链接；查询链接需属于当前本人账号。',
 '资讯游戏前缀：原神、星铁、崩坏三/崩三、绝区零、崩坏二/崩二/崩坏学园二、未定/未定事件簿。“官方”前缀仅用于公告列表查询。',
]
export function gsHelpData(topic='main') {
 if(topic==='main')return {mode:'main',modules:helpModules,groups:[],tips:[],title:'冒险指南',subtitle:'选一个模块，开启今天的旅程。'}
 const selected=helpModules.find(m=>m.id===topic),group=helpGroups.find(g=>g.id===topic)
 if(!selected||!group)return null
 return {mode:'module',modules:[],groups:[group],selected,tips:selected.tips.map(i=>helpTips[i]),title:group.title,subtitle:group.subtitle}
}
export function gsHelpText(topic='main') {
 const data=gsHelpData(topic)
 if(!data)return '发送 #原神帮助 查看模块目录。'
 if(topic==='main')return 'Genshin 模块目录\n\n'+helpModules.map(m=>m.command+'\n'+m.description).join('\n\n')
 const group=data.groups[0]
 return group.title+'\n\n'+group.entries.map(e=>e.command+(e.tag?'（'+e.tag+'）':'')+'\n'+e.description+(e.aliases?'；'+e.aliases:'')).join('\n\n')+'\n\n'+data.tips.join('\n')+'\n\n返回目录：#原神帮助'
}
