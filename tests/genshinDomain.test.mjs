import {sendReportImage} from '../model/qqBotDelivery.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {domainRule,domainWhitelist,domainInventory,domainData,galleryData,beijingWeekday,materialDomains,sundayText,domainText,artifactSlots,artifactIconPath,parseDomainCommand,parseDomainReply,findDomainByRef,domainRunHelp,domainRunText,domainPickPrompt,domainPickTimeoutText,domainPickCancelText} from '../model/genshinDomain.js'
import {buildDomainDropReport,domainSubstatTone} from '../model/genshinDomainReport.js'
import {eventUserId} from '../model/queryIdentity.js'

globalThis.logger={warn(){}}
const root=new URL('../',import.meta.url)

test('三条秘境指令支持图鉴与编号并按浓缩树脂自动刷取',()=>{
 assert.match('#圣遗物秘境',new RegExp(domainRule))
 assert.match('#圣遗物秘境2',new RegExp(domainRule))
 assert.match('#圣遗物秘境8',new RegExp(domainRule))
 assert.match('#圣遗物秘境+8',new RegExp(domainRule))
 assert.match('#圣遗物秘境+8+3',new RegExp(domainRule))
 assert.match('#圣遗物秘境2+10',new RegExp(domainRule))
 assert.match('#天赋秘境+14',new RegExp(domainRule))
 assert.match('#天赋秘境14+3',new RegExp(domainRule))
 assert.match('#武器秘境19',new RegExp(domainRule))
 assert.match('#天赋秘境昏识塔+3',new RegExp(domainRule))
 assert.doesNotMatch('#原神秘境',new RegExp(domainRule))
 assert.doesNotMatch('#原神秘境+8',new RegExp(domainRule))
 assert.doesNotMatch('#圣遗物秘境帮助',new RegExp(domainRule))
 assert.deepEqual(parseDomainCommand('#圣遗物秘境'),{action:'gallery',gallery:'artifact'})
 assert.deepEqual(parseDomainCommand('#天赋秘境'),{action:'gallery',gallery:'talent'})
 assert.deepEqual(parseDomainCommand('#武器秘境'),{action:'gallery',gallery:'weapon'})
 const a=parseDomainCommand('#圣遗物秘境+8');assert.equal(a.action,'run');assert.equal(a.domain.name,'山风的荆冕');assert.equal(a.domain.dungeonId,4690);assert.equal(a.count,null)
 const b=parseDomainCommand('#圣遗物秘境2');assert.equal(b.action,'run');assert.equal(b.domain.order,2);assert.equal(b.count,null)
 const c=parseDomainCommand('#圣遗物秘境2+10');assert.equal(c.action,'run');assert.equal(c.domain.order,2);assert.equal(c.count,10)
 const d=parseDomainCommand('#圣遗物秘境+8+3');assert.equal(d.action,'run');assert.equal(d.domain.order,8);assert.equal(d.count,3)
 for(const value of ['#圣遗物秘境+0','#圣遗物秘境+99','#圣遗物秘境2+0','#圣遗物秘境2+21','#圣遗物秘境+8+x'])assert.equal(parseDomainCommand(value).action,'invalid',value)
 assert.equal(parseDomainCommand('#圣遗物秘境4690').domain.order,8)
 assert.equal(findDomainByRef('10').name,'月童的库藏')
 assert.equal(findDomainByRef('5203').order,1)
 assert.match(domainRunHelp,/检查是否够次数（浓缩数\+脆弱数）/)
 assert.match(domainRunHelp,/圣遗物秘境 01～10，天赋秘境 11～18，武器秘境 19～26/)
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
 assert.match(guide,/sections/)
 assert.match(style,/artifact-domains\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
 assert.doesNotMatch(guide,/overview-strip|card-badge|character-caption|<footer|domain\.dungeonId|生之花|ARTIFACT DOMAINS|10 SELECTED|WHITELIST ARCHIVE/)
 assert.match(report,/秘境领取/)
 assert.match(report,/<p>本次刷取结果<\/p>/)
 assert.doesNotMatch(report,/通关并领取|通关并领奖|星超导套|秘境 \{\{domain\.dungeon_id\}\}|<footer|character-caption|统计口径|DOMAIN DROP REPORT|仅统计五星遗物|<p>浓缩树脂/)
})

test('文字兜底包含全部副本且可直接发送',()=>{
 const text=domainText()
 assert.ok(text.length<1500)
 for(const domain of domainWhitelist)assert.ok(text.includes(domain.name))
 assert.match(text,/查看按当天轮换渲染的图鉴/)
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
 const galleryTpl=fileURLToPath(new URL('../resources/html/genshinDomain/gallery.html',import.meta.url))
 const reportTpl=fileURLToPath(new URL('../resources/html/genshinDomain/report.html',import.meta.url))
 const resPath=new URL('../resources/',import.meta.url).href
 async function make({msg,identity={uid:'102515702',owner:'42',ck:'ltuid=42;',device:'d',userId:'42',source:'official'},runResult,renderFails=false}){
  const calls=[],replies=[],runCalls=[]
  const puppeteer={screenshot:async(name,data)=>{calls.push({name,data});if(renderFails)throw Error('browser down');return {type:'image',name,tpl:data.tplFile}}}
  const NoteUser={create:async()=>({})}
  const craftIdentity=()=>identity
  const runDomain=async options=>{runCalls.push(options);return runResult}
  const loadBiliPcGameCredential=async()=>({account_uid:'123456789',account_token:'x'.repeat(40),account_type:14,device:'a'.repeat(32)})
  const H=new Function('sendReportImage','plugin','puppeteer','fileURLToPath','domainRule','galleryData','sundayText','domainText','parseDomainCommand','parseDomainReply','domainRunHelp','domainRunText','domainPickTimeoutSeconds','domainPickPrompt','domainPickTimeoutText','domainPickCancelText','buildDomainDropReport','craftIdentity','runDomain','NoteUser','loadBiliPcGameCredential','eventUserId','guideTpl','galleryTpl','reportTpl','resPath',code)(sendReportImage,Plugin,puppeteer,fileURLToPath,domainRule,galleryData,sundayText,domainText,parseDomainCommand,parseDomainReply,domainRunHelp,domainRunText,60,domainPickPrompt,domainPickTimeoutText,domainPickCancelText,buildDomainDropReport,craftIdentity,runDomain,NoteUser,loadBiliPcGameCredential,eventUserId,guideTpl,galleryTpl,reportTpl,resPath)
  const h=new H();h.e={msg,user_id:'42',self_id:'bot',message_id:'m1'};h.reply=async value=>{replies.push(value);return true}
  await h.domain();return {h,calls,replies,runCalls,contexts,finished}
 }
 const guide=await make({msg:'#圣遗物秘境'})
 assert.equal(guide.calls.length,1);assert.match(guide.calls[0].data.tplFile,/genshinDomain[\\/]index\.html$/);assert.equal(guide.replies[0].type,'image');assert.equal(guide.replies[1],domainPickPrompt);assert.deepEqual(guide.contexts[0],['domainPick',false,60,domainPickTimeoutText])
 guide.h.e.msg='不是秘境编号';assert.equal(await guide.h.domainPick(),true);assert.deepEqual(guide.finished[0],['domainPick']);assert.equal(guide.replies.at(-1),domainPickCancelText);assert.equal(guide.runCalls.length,0)
 const invalid=await make({msg:'#圣遗物秘境+99'});assert.equal(invalid.calls.length,0);assert.match(invalid.replies[0],/不在白名单/)
 const insufficient=await make({msg:'#圣遗物秘境+8',runResult:{completed:false,status:'insufficient_condensed_resin',message:'浓缩树脂不足：需要 3 个，当前 2 个；本次未进入秘境，也未消耗树脂。'}})
 assert.equal(insufficient.runCalls.length,1);assert.equal(insufficient.runCalls[0].domain.order,8);assert.equal(insufficient.runCalls[0].count,null);assert.match(insufficient.replies[0],/浓缩树脂不足/);assert.equal(insufficient.calls.length,0)
 const record={uid:102515702,requestId:'a'.repeat(64),runs:1,clears:1,claims:1,condensed_resin_used:1,generated_at:'2026-12-23T21:55:03',domain:{name:'山风的荆冕',dungeon_id:4690},five_star_by_set:{'影中沉凝的幻灭':1},artifacts:[{run:1,set_id:15046,set:'影中沉凝的幻灭',slot:'时之沙',name:'止于宏伟梦醒的时刻',rarity:5,main:{prop:'元素精通',text:'28'},substats:[{prop:'暴击率',text:'3.5%'}]}]}
 const done=await make({msg:'#圣遗物秘境+8',runResult:{...record,completed:true,status:'completed',domainOrder:8}})
 assert.equal(done.calls.length,1);assert.match(done.calls[0].data.tplFile,/genshinDomain[\\/]report\.html$/);assert.equal(done.replies[0].type,'image')
 const doneText=await make({msg:'#圣遗物秘境+8',runResult:{...record,completed:true,status:'completed',domainOrder:8},renderFails:true})
 assert.match(doneText.replies[0],/原神秘境完成/)
 const bili=await make({msg:'#圣遗物秘境+8',identity:{uid:'534293677',owner:'42',source:'bili_pc',biliPc:true,selfId:'9',userId:'42',loginUserId:'42'},runResult:{...record,uid:534293677,completed:true,status:'completed',domainOrder:8}})
 assert.equal(bili.runCalls.length,1);assert.equal(bili.runCalls[0].biliCredential.account_type,14);assert.equal(bili.runCalls[0].uid,'534293677')
 const withCount=await make({msg:'#圣遗物秘境2+10',runResult:{...record,runs:10,claims:10,condensed_resin_used:2,fragile_resin_used:8,completed:true,status:'completed',domainOrder:2,domain:{name:'罪祸的终末',dungeon_id:4483}}})
 assert.equal(withCount.runCalls.length,1);assert.equal(withCount.runCalls[0].domain.order,2);assert.equal(withCount.runCalls[0].count,10);await withCount.runCalls[0].onStart();assert.ok(withCount.replies.some(text=>typeof text==='string'&&text.includes('先用浓缩树脂，用完再用脆弱树脂')));assert.ok(withCount.replies.some(text=>typeof text==='string'&&text.includes('脆弱树脂（月亮')))
 assert.ok(domainRunText({completed:true,domain:{name:'罪祸的终末'},claims:2,runs:2,condensed_resin_used:0,fragile_resin_used:2,five_star_total:6,five_star_by_set:{}}).includes('消耗浓缩树脂 0 个、脆弱树脂 2 个'))
 assert.equal(buildDomainDropReport({uid:253178878,claims:2,runs:2,condensed_resin_used:0,fragile_resin_used:2,artifacts:[]}).fragile,2)
 const noResin=await make({msg:'#圣遗物秘境2+10',runResult:{completed:false,status:'insufficient_resin',message:'树脂不足：需要 10 次，当前浓缩树脂 0 个、脆弱树脂 1 个，只够 3 次；本次未进入秘境，也未消耗树脂。'}})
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

test('材料秘境支持 11～26 编号、秘境名与 dungeonId，并走材料报告',()=>{
 const fri=new Date('2027-01-01T12:00:00+08:00')
 for(const value of ['#天赋秘境14','#天赋秘境昏识塔','#天赋秘境昏识塔+3','#天赋秘境+昏识塔','#天赋秘境4453','#武器秘境19','#武器秘境塞西莉亚苗圃'])assert.match(value,new RegExp(domainRule),value)
 const a=parseDomainCommand('#天赋秘境昏识塔+3',fri);assert.equal(a.action,'run');assert.equal(a.domain.order,14);assert.equal(a.domain.dungeonId,4453);assert.equal(a.domain.kind,'talent');assert.equal(a.count,3)
 const b=parseDomainCommand('#武器秘境19',fri);assert.equal(b.action,'run');assert.equal(b.domain.name,'塞西莉亚苗圃');assert.equal(b.domain.kind,'weapon')
 const c=parseDomainCommand('#武器秘境4718',fri);assert.equal(c.action,'run');assert.equal(c.domain.order,26)
 // 跨类编号报错并提示正确的指令
 assert.match(parseDomainCommand('#圣遗物秘境+14',fri).message,/天赋秘境/)
 assert.match(parseDomainCommand('#天赋秘境+19',fri).message,/武器秘境/)
 assert.match(parseDomainCommand('#武器秘境+8',fri).message,/圣遗物秘境/)
 assert.equal(parseDomainCommand('#天赋秘境帮助',fri).action,'invalid')
 assert.equal(parseDomainCommand('#天赋秘境不存在',fri).action,'invalid')
 assert.equal(domainWhitelist.length,10);assert.equal(domainData().materials.length,16)
 const report=buildDomainDropReport({uid:1,completed:true,status:'completed',runs:1,clears:1,claims:1,condensed_resin_used:1,generated_at:'2027-01-01T07:00:00',domain:{name:'昏识塔',point_id:505,dungeon_id:4453,kind:'talent'},materials:[{id:104331,name:'「诤言」的哲学',count:2}],artifacts:[]})
 assert.equal(report.isMaterial,true);assert.equal(report.kind,'角色天赋材料');assert.equal(report.total,2);assert.equal(report.summary[0].icon,'img/domainMaterial/104331.webp')
})

test('三张分图鉴：圣遗物全部开放，天赋/武器按星期渲染，周日回文案',()=>{
 const mon=new Date('2026-12-28T12:00:00+08:00')
 assert.equal(beijingWeekday(mon),1)
 const art=galleryData('artifact',mon)
 assert.equal(art.sections[0].domains.length,10)
 for(const kind of ['talent','weapon']){
  const g=galleryData(kind,mon)
  assert.equal(g.sections[0].domains.length,8)
  for(const dom of g.sections[0].domains){assert.equal(dom.materials.length,1);assert.ok(dom.materials[0].days.includes(1))}
 }
 const tue=new Date('2026-12-29T12:00:00+08:00')
 assert.equal(beijingWeekday(tue),2)
 const tueTalent=galleryData('talent',tue)
 assert.equal(tueTalent.sections[0].domains[0].materials[0].name,'「抗争」的哲学')
 // 周日：天赋/武器不发图，给文案；圣遗物照常出图；材料本刷取也回文案
 const sun=new Date('2027-01-03T12:00:00+08:00')
 assert.equal(beijingWeekday(sun),7)
 assert.deepEqual(parseDomainCommand('#天赋秘境',sun),{action:'sunday',kind:'talent'})
 assert.deepEqual(parseDomainCommand('#武器秘境',sun),{action:'sunday',kind:'weapon'})
 assert.deepEqual(parseDomainCommand('#圣遗物秘境',sun),{action:'gallery',gallery:'artifact'})
 assert.match(sundayText('talent'),/全都可以打，请自行上号刷/)
 assert.match(sundayText('weapon'),/全都可以打，请自行上号刷/)
 assert.deepEqual(parseDomainCommand('#天赋秘境14',sun),{action:'sunday',kind:'talent'})
 assert.deepEqual(parseDomainCommand('#武器秘境+19',sun),{action:'sunday',kind:'weapon'})
 assert.deepEqual(parseDomainReply('14',sun),{action:'sunday',kind:'talent'})
 const artReply=parseDomainReply('8',sun);assert.equal(artReply.action,'run');assert.equal(artReply.domain.order,8)
 // 平日：材料秘境照常可刷；每个材料都标了开放日
 const fri=new Date('2027-01-01T12:00:00+08:00')
 const a=parseDomainCommand('#天赋秘境+14',fri);assert.equal(a.action,'run');assert.equal(a.domain.order,14)
 const b=parseDomainCommand('#天赋秘境14+3',fri);assert.equal(b.action,'run');assert.equal(b.count,3)
 const c=parseDomainReply('14',fri);assert.equal(c.action,'run');assert.equal(c.domain.order,14)
 for(const dom of materialDomains)for(const m of dom.materials)assert.ok(Array.isArray(m.days)&&m.days.length>=2)
})
