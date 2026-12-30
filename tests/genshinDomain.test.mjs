import {sendReportImage} from '../model/qqBotDelivery.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {domainRule,domainWhitelist,domainInventory,domainData,domainText,artifactSlots,artifactIconPath,parseDomainCommand,parseDomainReply,findDomainByRef,domainRunHelp,domainRunText,domainPickPrompt,domainPickTimeoutText,domainPickCancelText} from '../model/genshinDomain.js'
import {buildDomainDropReport,domainSubstatTone} from '../model/genshinDomainReport.js'
import {eventUserId} from '../model/queryIdentity.js'

globalThis.logger={warn(){}}
const root=new URL('../',import.meta.url)

test('原神秘境支持图鉴与编号指令并按浓缩树脂自动刷取',()=>{
 assert.match('#原神秘境',new RegExp(domainRule))
 assert.match('#原神秘境2',new RegExp(domainRule))
 assert.match('#原神秘境8',new RegExp(domainRule))
 assert.match('#原神秘境+8',new RegExp(domainRule))
 assert.match('#原神秘境+8+3',new RegExp(domainRule))
 assert.match('#原神秘境2+10',new RegExp(domainRule))
 assert.doesNotMatch('#原神秘境帮助',new RegExp(domainRule))
 assert.deepEqual(parseDomainCommand('#原神秘境'),{action:'guide'})
 const a=parseDomainCommand('#原神秘境+8');assert.equal(a.action,'run');assert.equal(a.domain.name,'山风的荆冕');assert.equal(a.domain.dungeonId,4690);assert.equal(a.count,null)
 const b=parseDomainCommand('#原神秘境2');assert.equal(b.action,'run');assert.equal(b.domain.order,2);assert.equal(b.count,null)
 const c=parseDomainCommand('#原神秘境2+10');assert.equal(c.action,'run');assert.equal(c.domain.order,2);assert.equal(c.count,10)
 const d=parseDomainCommand('#原神秘境+8+3');assert.equal(d.action,'run');assert.equal(d.domain.order,8);assert.equal(d.count,3)
 for(const value of ['#原神秘境+0','#原神秘境+99','#原神秘境2+0','#原神秘境2+21','#原神秘境+8+x'])assert.equal(parseDomainCommand(value).action,'invalid',value)
 assert.equal(parseDomainCommand('#原神秘境4690').domain.order,8)
 assert.equal(findDomainByRef('10').name,'月童的库藏')
 assert.equal(findDomainByRef('5203').order,1)
 assert.match(domainRunHelp,/检查是否够次数（浓缩数\+脆弱数）/)
})

test('原神秘境仅包含白名单 10 副本与 20 套圣遗物',()=>{
 assert.equal(domainWhitelist.length,10)
 assert.equal(new Set(domainWhitelist.map(item=>item.name)).size,10)
 assert.equal(new Set(domainWhitelist.flatMap(item=>item.sets)).size,20)
 assert.equal(Object.keys(domainInventory).length,20)
 for(const domain of domainWhitelist){assert.equal(domain.sets.length,2);for(const id of domain.sets)assert.ok(domainInventory[id]?.name)}
})

test('五个部位使用小火花图鉴的 canonical 圣遗物图标',()=>{
 assert.deepEqual(artifactSlots.map(item=>item.label),['生之花','死之羽','时之沙','空之杯','理之冠'])
 assert.deepEqual(artifactSlots.map(item=>item.code),['4','2','5','1','3'])
 assert.equal(artifactIconPath(15046,'生之花'),'img/artifact/UI_RelicIcon_15046_4.webp')
 assert.equal(artifactIconPath(15046,'死之羽'),'img/artifact/UI_RelicIcon_15046_2.webp')
 assert.equal(artifactIconPath(15046,'时之沙'),'img/artifact/UI_RelicIcon_15046_5.webp')
 assert.equal(artifactIconPath(15046,'空之杯'),'img/artifact/UI_RelicIcon_15046_1.webp')
 assert.equal(artifactIconPath(15046,'理之冠'),'img/artifact/UI_RelicIcon_15046_3.webp')
 assert.equal(artifactIconPath(15046,'未知部位'),'')
})

test('选择秘境图每套只用花图作代表且本地 webp 全部可用',async()=>{
 const data=domainData()
 assert.equal(data.title,'选择秘境')
 const files=[]
 for(const domain of data.domains)for(const set of domain.sets){assert.equal(set.icons.length,1);assert.equal(set.icons[0].label,'生之花');files.push(set.icons[0].src)}
 assert.equal(new Set(files).size,20)
 for(const file of files){
  const bytes=await fs.readFile(new URL('resources/'+file,root))
  assert.equal(bytes.subarray(0,4).toString('ascii'),'RIFF',file)
  assert.equal(bytes.subarray(8,12).toString('ascii'),'WEBP',file)
  assert.ok(bytes.length>5000,file)
 }
})

test('秘境图与结果图移除指定装饰文案',async()=>{
 const guide=await fs.readFile(new URL('../resources/html/genshinDomain/index.html',import.meta.url),'utf8')
 const report=await fs.readFile(new URL('../resources/html/genshinDomain/report.html',import.meta.url),'utf8')
 const style=await fs.readFile(new URL('../resources/html/genshinDomain/index.css',import.meta.url),'utf8')
 assert.match(guide,/秘境副本/)
 assert.match(style,/repeat\(2,minmax\(0,1fr\)\)/)
 assert.doesNotMatch(guide,/overview-strip|card-badge|character-caption|<footer|domain\.dungeonId|生之花|ARTIFACT DOMAINS|10 SELECTED|WHITELIST ARCHIVE/)
 assert.match(report,/秘境领取/)
 assert.match(report,/<p>本次刷取结果<\/p>/)
 assert.doesNotMatch(report,/通关并领取|通关并领奖|星超导套|秘境 \{\{domain\.dungeon_id\}\}|<footer|character-caption|统计口径|DOMAIN DROP REPORT|仅统计五星遗物|<p>浓缩树脂/)
})

test('文字兜底包含全部副本且可直接发送',()=>{
 const text=domainText()
 assert.ok(text.length<1500)
 for(const domain of domainWhitelist)assert.ok(text.includes(domain.name))
 assert.match(text,/套装代表图标/)
 assert.doesNotMatch(text,/生之花|死之羽、时之沙/)
})

test('结果报告仅统计五星，并按套装和部位选择对应图标',()=>{
 const record={uid:102515702,runs:1,clears:1,claims:1,condensed_resin_used:1,generated_at:'2026-12-23T21:55:03',domain:{name:'山风的荆冕',dungeon_id:4690},five_star_by_set:{'影中沉凝的幻灭':1},artifacts:[
  {run:1,set_id:15046,set:'影中沉凝的幻灭',slot:'时之沙',name:'止于宏伟梦醒的时刻',rarity:5,main:{prop:'元素精通',text:'28'},substats:[{prop:'暴击率',text:'3.5%'},{prop:'元素充能效率',text:'5.8%'},{prop:'固定防御力',text:'21'},{prop:'攻击力百分比',text:'4.7%'}]},
  {run:1,set_id:15045,set:'天之美赐',slot:'生之花',name:'天授之馨',rarity:4,main:{prop:'生命值',text:'717'},substats:[]},
 ]}
 const page=buildDomainDropReport(record)
 assert.equal(page.total,1);assert.equal(page.byRun[0].count,1)
 assert.equal(page.byRun[0].items[0].tone,'violet')
 assert.equal(page.byRun[0].items[0].icon,'img/artifact/UI_RelicIcon_15046_5.webp')
 assert.equal(page.byRun[0].items[0].substats[0].className,'crit')
 assert.equal(page.summary[0].percentage,100)
 assert.equal(page.title,'山风的荆冕');assert.doesNotMatch(page.title,/次刷取结果|星超导套/)
 assert.match(page.closing,/1 次领取均成功/)
 assert.equal(domainSubstatTone('暴击伤害'),'cdmg');assert.equal(domainSubstatTone('元素精通'),'em');assert.equal(domainSubstatTone('防御力百分比'),'def')
})


test('原神秘境图鉴、参数校验、浓缩不足与成功结果都走对应的回复路径',async()=>{
 const raw=await fs.readFile(new URL('../apps/genshinDomain.js',import.meta.url),'utf8')
 const code=raw.slice(raw.indexOf('export class')).replace('export class','return class').replaceAll('import.meta.url',JSON.stringify(new URL('../apps/genshinDomain.js',import.meta.url).href))
 const contexts=[],finished=[]
 class Plugin{constructor(options){Object.assign(this,options)}setContext(...args){contexts.push(args)}finish(...args){finished.push(args)}}
 const guideTpl=fileURLToPath(new URL('../resources/html/genshinDomain/index.html',import.meta.url))
 const reportTpl=fileURLToPath(new URL('../resources/html/genshinDomain/report.html',import.meta.url))
 const resPath=new URL('../resources/',import.meta.url).href
 async function make({msg,identity={uid:'102515702',owner:'42',ck:'ltuid=42;',device:'d',userId:'42',source:'official'},runResult,renderFails=false}){
  const calls=[],replies=[],runCalls=[]
  const puppeteer={screenshot:async(name,data)=>{calls.push({name,data});if(renderFails)throw Error('browser down');return {type:'image',name,tpl:data.tplFile}}}
  const NoteUser={create:async()=>({})}
  const craftIdentity=()=>identity
  const runDomain=async options=>{runCalls.push(options);return runResult}
  const loadBiliPcGameCredential=async()=>({account_uid:'123456789',account_token:'x'.repeat(40),account_type:14,device:'a'.repeat(32)})
  const H=new Function('sendReportImage','plugin','puppeteer','fileURLToPath','domainRule','domainData','domainText','parseDomainCommand','parseDomainReply','domainRunHelp','domainRunText','domainPickTimeoutSeconds','domainPickPrompt','domainPickTimeoutText','domainPickCancelText','buildDomainDropReport','craftIdentity','runDomain','NoteUser','loadBiliPcGameCredential','eventUserId','guideTpl','reportTpl','resPath',code)(sendReportImage,Plugin,puppeteer,fileURLToPath,domainRule,domainData,domainText,parseDomainCommand,parseDomainReply,domainRunHelp,domainRunText,60,domainPickPrompt,domainPickTimeoutText,domainPickCancelText,buildDomainDropReport,craftIdentity,runDomain,NoteUser,loadBiliPcGameCredential,eventUserId,guideTpl,reportTpl,resPath)
  const h=new H();h.e={msg,user_id:'42',self_id:'bot',message_id:'m1'};h.reply=async value=>{replies.push(value);return true}
  await h.domain();return {h,calls,replies,runCalls,contexts,finished}
 }
 const guide=await make({msg:'#原神秘境'})
 assert.equal(guide.calls.length,1);assert.match(guide.calls[0].data.tplFile,/genshinDomain[\\/]index\.html$/);assert.equal(guide.replies[0].type,'image');assert.equal(guide.replies[1],domainPickPrompt);assert.deepEqual(guide.contexts[0],['domainPick',false,60,domainPickTimeoutText])
 guide.h.e.msg='不是秘境编号';assert.equal(await guide.h.domainPick(),true);assert.deepEqual(guide.finished[0],['domainPick']);assert.equal(guide.replies.at(-1),domainPickCancelText);assert.equal(guide.runCalls.length,0)
 const invalid=await make({msg:'#原神秘境+99'});assert.equal(invalid.calls.length,0);assert.match(invalid.replies[0],/不在白名单/)
 const insufficient=await make({msg:'#原神秘境+8',runResult:{completed:false,status:'insufficient_condensed_resin',message:'浓缩树脂不足：需要 3 个，当前 2 个；本次未进入秘境，也未消耗树脂。'}})
 assert.equal(insufficient.runCalls.length,1);assert.equal(insufficient.runCalls[0].domain.order,8);assert.equal(insufficient.runCalls[0].count,null);assert.match(insufficient.replies[0],/浓缩树脂不足/);assert.equal(insufficient.calls.length,0)
 const record={uid:102515702,requestId:'a'.repeat(64),runs:1,clears:1,claims:1,condensed_resin_used:1,generated_at:'2026-12-23T21:55:03',domain:{name:'山风的荆冕',dungeon_id:4690},five_star_by_set:{'影中沉凝的幻灭':1},artifacts:[{run:1,set_id:15046,set:'影中沉凝的幻灭',slot:'时之沙',name:'止于宏伟梦醒的时刻',rarity:5,main:{prop:'元素精通',text:'28'},substats:[{prop:'暴击率',text:'3.5%'}]}]}
 const done=await make({msg:'#原神秘境+8',runResult:{...record,completed:true,status:'completed',domainOrder:8}})
 assert.equal(done.calls.length,1);assert.match(done.calls[0].data.tplFile,/genshinDomain[\\/]report\.html$/);assert.equal(done.replies[0].type,'image')
 const doneText=await make({msg:'#原神秘境+8',runResult:{...record,completed:true,status:'completed',domainOrder:8},renderFails:true})
 assert.match(doneText.replies[0],/原神秘境完成/)
 const bili=await make({msg:'#原神秘境+8',identity:{uid:'534293677',owner:'42',source:'bili_pc',biliPc:true,selfId:'9',userId:'42',loginUserId:'42'},runResult:{...record,uid:534293677,completed:true,status:'completed',domainOrder:8}})
 assert.equal(bili.runCalls.length,1);assert.equal(bili.runCalls[0].biliCredential.account_type,14);assert.equal(bili.runCalls[0].uid,'534293677')
 const withCount=await make({msg:'#原神秘境2+10',runResult:{...record,runs:10,claims:10,condensed_resin_used:2,fragile_resin_used:8,completed:true,status:'completed',domainOrder:2,domain:{name:'罪祸的终末',dungeon_id:4483}}})
 assert.equal(withCount.runCalls.length,1);assert.equal(withCount.runCalls[0].domain.order,2);assert.equal(withCount.runCalls[0].count,10);await withCount.runCalls[0].onStart();assert.ok(withCount.replies.some(text=>typeof text==='string'&&text.includes('先用浓缩树脂，用完再用脆弱树脂')));assert.ok(withCount.replies.some(text=>typeof text==='string'&&text.includes('脆弱树脂（月亮')))
 assert.ok(domainRunText({completed:true,domain:{name:'罪祸的终末'},claims:2,runs:2,condensed_resin_used:0,fragile_resin_used:2,five_star_total:6,five_star_by_set:{}}).includes('消耗浓缩树脂 0 个、脆弱树脂 2 个'))
 assert.equal(buildDomainDropReport({uid:253178878,claims:2,runs:2,condensed_resin_used:0,fragile_resin_used:2,artifacts:[]}).fragile,2)
 const noResin=await make({msg:'#原神秘境2+10',runResult:{completed:false,status:'insufficient_resin',message:'树脂不足：需要 10 次，当前浓缩树脂 0 个、脆弱树脂 1 个，只够 3 次；本次未进入秘境，也未消耗树脂。'}})
 assert.equal(noResin.runCalls[0].count,10);assert.match(noResin.replies[0],/树脂不足/);assert.equal(noResin.calls.length,0)
 assert.match(domainRunText({completed:true,domain:{name:'罪祸的终末'},claims:3,runs:3,condensed_resin_used:1,fragile_resin_used:2,five_star_total:2,five_star_by_set:{}}),/浓缩树脂 1 个、脆弱树脂 2 个/)
})

test('双暴高亮只作用于已解锁词条，+4 按预定 ID 判定且不依赖位置',()=>{
 const make=(extra={})=>buildDomainDropReport({artifacts:[{run:1,rarity:5,set_id:15031,level:1,
  main:{prop:'暴击率',text:'4.7%'},raw_append_ids:[1,2,3],raw_definite_ids:[4],
  substats:[{id:1,prop:'暴击伤害'},{id:4,prop:'暴击率'},{id:2,prop:'元素精通'},{id:3,prop:'攻击力百分比'}],...extra}]}).byRun[0].items[0]
 assert.equal(make().main.className,'crit')
 assert.deepEqual(make().substats.map(x=>x.className),['cdmg','pending','em','atk'])
 assert.equal(make({raw_append_ids:[4,2,3],raw_definite_ids:[1]}).substats[0].className,'pending')
 for(const extra of [{set_id:'15045'},{set_id:undefined,set:'天之美赐'}]){
  const item=make(extra);assert.equal(item.main.className,'');assert.equal(item.substats[0].className,'other');assert.equal(item.substats[1].className,'pending')
 }
 for(const extra of [{level:5},{raw_definite_ids:undefined},{raw_append_ids:[1,2,3,4]},{raw_definite_ids:[1]}])assert.equal(make(extra).substats.some(x=>x.pending),false)
})
