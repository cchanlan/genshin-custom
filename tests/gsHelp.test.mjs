import {localLegendRule} from '../model/localLegend.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {helpGroups,helpCoverage} from '../model/gsHelpCatalog.js'
import {gsHelpRule,gsHelpData,gsHelpText,helpModules,parseGsHelpTopic} from '../model/gsHelp.js'
import {craftRule} from '../model/resinCraft.js'
import {routineRule} from '../model/genshinRoutine.js'
import {domainRule,domainData,galleryData,sundayText,domainText} from '../model/genshinDomain.js'
const root=new URL('../',import.meta.url),classes=new Map(),rules=[]
const segment={button:()=>({type:'button'})}
globalThis.segment=segment
globalThis.logger={warn(){}}
class Plugin{constructor(options){Object.assign(this,options)}}
const scope={localLegendRule,User:class{},plugin:Plugin,craftRule,routineRule,domainRule,domainData,galleryData,sundayText,domainText,gsHelpRule,gsCfg:{cpCfg(){},getConfig(){return {}},getRole(){return null}},path,segment,createRoutineScheduler:()=>({tick(){}}),process,fileURLToPath,gsHelpData,gsHelpText,parseGsHelpTopic}
for(const file of (await fs.readdir(new URL('apps/',root))).filter(f=>f.endsWith('.js'))){
 const text=await fs.readFile(new URL('apps/'+file,root),'utf8'),start=text.search(/export class /)
 assert.ok(start>=0,file+' class export required for route inventory')
 const source=text.slice(start).replace('export class','return class').replaceAll('import.meta.url',JSON.stringify(new URL('apps/'+file,root).href))
 const Handler=new Function(...Object.keys(scope),source)(...Object.values(scope)),instance=new Handler()
 classes.set(file.slice(0,-3),{Handler,instance,text})
 for(const rule of instance.rule||[])rules.push({...rule,priority:instance.priority,id:file.slice(0,-3)+'.'+rule.fnc,regex:typeof rule.reg==='string'?new RegExp(rule.reg):rule.reg})
}
const entries=helpGroups.flatMap(g=>g.entries),allSamples=entries.flatMap(e=>e.samples)
for(const group of helpGroups)for(const entry of group.entries)test('catalog '+group.id+' '+entry.command,()=>{
 assert.ok(entry.samples.length>0)
 for(const id of entry.rules)assert.ok(rules.some(r=>r.id===id),'missing rule '+id)
 for(const sample of entry.samples)assert.ok(rules.some(r=>entry.rules.includes(r.id)&&r.regex.test(sample)),'unmatched '+sample)
})
test('every active rule has a documented example or an explicit passive explanation',()=>{
 for(const rule of rules){
  if(rule.id==='gsHelp.help')continue
  const sample=entries.filter(e=>e.rules.includes(rule.id)).flatMap(e=>e.samples).find(s=>rule.regex.test(s))
  const passive=helpCoverage.passive.find(p=>p.rule===rule.id&&p.reason&&p.samples.some(s=>rule.regex.test(s)))
  assert.ok(sample||passive,'uncovered rule '+rule.id+' '+rule.regex)
 }
})
test('all old standalone help handlers are removed',()=>{
 for(const id of helpCoverage.removedHelp){assert.equal(rules.some(r=>r.id===id),false);const [file,fn]=id.split('.');assert.equal(typeof classes.get(file)?.instance[fn],'undefined')}
 for(const command of ['#探索派遣','#一键探索派遣','#合成体力帮助','#合成体力 帮助','#探索派遣帮助','#一键委托','#一键委托帮助','#原神一条龙帮助','#记录帮助','#抽卡帮助','#安卓帮助','#苹果帮助','#电脑帮助','#pc帮助','#ios帮助','#体力帮助','#Cookie帮助','#攻略帮助','#攻略说明','#充值记录帮助','#消费统计帮助'])assert.equal(rules.some(r=>r.regex.test(command)),false,command+' still registered')
})
test('main and module commands exclusively match the help route',()=>{
 assert.deepEqual(rules.filter(r=>r.regex.test('#原神帮助')).map(r=>r.id),['gsHelp.help'])
 assert.equal(parseGsHelpTopic('#原神帮助'),'main')
 for(const m of helpModules){
  assert.deepEqual(rules.filter(r=>r.regex.test(m.command)).map(r=>r.id),['gsHelp.help'],m.command)
  assert.equal(parseGsHelpTopic(m.command),m.id)
  assert.ok(!m.command.endsWith('帮助'))
 }
 for(const value of ['#gs帮助','#genshin帮助','#GENSHIN帮助','#genshin日常帮助','#原神日常帮助','#原神帮助 日常','#原神帮助全部','#帮助','#原神养成','#原神资讯']){
  assert.equal(new RegExp(gsHelpRule).test(value),false,value);assert.equal(parseGsHelpTopic(value),null,value)
 }
 assert.ok(rules.some(r=>r.id==='calculator.Calculator'&&r.regex.test('#原神养成')))
 assert.ok(rules.some(r=>r.id==='mysNews.news'&&r.regex.test('#原神资讯')))
})
test('main contains navigation only; each module owns exactly its catalog entries',()=>{
 const main=gsHelpData();assert.equal(main.mode,'main');assert.equal(main.modules.length,9);assert.deepEqual(main.groups,[]);assert.deepEqual(main.tips,[])
 const merged=[]
 for(const m of helpModules){const page=gsHelpData(m.id);assert.equal(page.mode,'module');assert.equal(page.groups.length,1);assert.equal(page.groups[0].id,m.id);assert.deepEqual(page.modules,[]);merged.push(...page.groups[0].entries);assert.ok(page.tips.length<=2)}
 assert.deepEqual(merged,entries);assert.equal(gsHelpData('unknown'),null)
 assert.ok(!gsHelpText().includes('#合成体力+3'));assert.ok(gsHelpText('daily').includes('#合成体力+3'));assert.ok(!gsHelpText('daily').includes('#配置ck'))
})
test('daily help names B服 routine, optional domain and all steps',()=>{
 const daily=gsHelpData('daily'),main=gsHelpData()
 const routine=daily.groups[0].entries.find(entry=>entry.command==='#原神一条龙')
 assert.match(routine.description,/官服 \/ B服均可/)
 assert.match(routine.description,/纪行任务经验/);assert.match(routine.description,/邮件附件/)
 assert.match(routine.aliases,/#B服扫码登录/)
 assert.match(daily.tips.join('\n'),/B服扫码账号都可执行一条龙/)
 assert.match(daily.tips.join('\n'),/九步/);assert.match(daily.tips.join('\n'),/#原神一条龙秘境\+8/);assert.match(daily.tips.join('\n'),/5～8分钟/)
 assert.equal(main.modules.find(module=>module.id==='daily').description,'余额、合成与一条龙（可选秘境）')
})
test('interactive bind UID entry points retained outside registered rules',async()=>{
 const {Handler}=classes.get('user')
 for(const msg of ['#绑定uid','#原神绑定uid','#星铁绑定uid','#绝区零绑定uid']){
  const h=new Handler(),contexts=[],replies=[];h.e={msg};h.setContext=name=>contexts.push(name);h.reply=value=>replies.push(value)
  await h.accept();assert.equal(contexts.length,1,msg);assert.equal(replies.length,1,msg)
 }
})
test('UID deletion requires an index; no misleading current-UID default',async()=>{
 const {Handler}=classes.get('user');const h=new Handler(),replies=[];h.e={msg:'#删除uid'};h.reply=value=>replies.push(value);await h.delUid();assert.match(replies[0],/序号/)
})
test('compatibility help covers the catalog and README lists module entry points',async()=>{
 const readme=await fs.readFile(new URL('README.md',root),'utf8'),legacy=JSON.parse((await fs.readFile(new URL('defSet/bot/help.yaml',root),'utf8')).replace(/^#.*\n/,''))
 const usage=await fs.readFile(new URL('docs/usage.md',root),'utf8')
 for(const text of [gsHelpText('daily'),JSON.stringify(legacy),readme,usage]){
  assert.doesNotMatch(text,/一键委托/);assert.match(text,/180/);assert.match(text,/120/)
 }
 for(const entry of entries)assert.ok(legacy.some(g=>g.list.some(e=>e.title===entry.command)),entry.command)
 for(const m of helpModules){assert.ok(readme.includes(m.command));assert.ok(legacy.some(g=>g.list.some(e=>e.title===m.command)));const text=gsHelpText(m.id);for(const entry of helpGroups.find(g=>g.id===m.id).entries)assert.ok(text.includes(entry.command))}
})
test('cookie check and record mode accept documented whitespace',()=>{
 const ck=rules.find(r=>r.id==='user.checkCkStatus').regex,logs=rules.find(r=>r.id==='gcLog.setFetchFullLog').regex
 assert.ok(ck.test('#检查ck状态'));assert.ok(ck.test('# 检查Cookie状态'));assert.ok(logs.test('#设置全量获取祈愿记录 on'));assert.ok(logs.test('#设置全量更新抽卡记录关'))
})
function makeHelpHandler(capture){
 const {text}=classes.get('gsHelp'),code=text.slice(text.indexOf('export class')).replace('export class','return class').replaceAll('import.meta.url',JSON.stringify(new URL('apps/gsHelp.js',root).href))
 return new Function('plugin','puppeteer','fileURLToPath','gsHelpRule','gsHelpData','gsHelpText','parseGsHelpTopic',code)(Plugin,{screenshot:capture},fileURLToPath,gsHelpRule,gsHelpData,gsHelpText,parseGsHelpTopic)
}
for(const topic of ['main',...helpModules.map(m=>m.id)])test('one rendered picture for '+topic+' without user or game access',async()=>{
 const calls=[],H=makeHelpHandler(async(name,data)=>{calls.push(data);assert.match(data.tplFile,/gsHelp[\\/]index.html$/);return {type:'image',file:'fixture'}})
 const h=new H(),replies=[];h.e={msg:topic==='main'?'#原神帮助':helpModules.find(m=>m.id===topic).command};h.reply=async value=>{replies.push(value);return true}
 await h.help();assert.equal(calls.length,1);assert.equal(replies.length,1);assert.equal(replies[0].type,'image');assert.equal(calls[0].saveId,'genshin-help-'+topic)
 assert.equal(calls[0].groups.length,topic==='main'?0:1);if(topic!=='main')assert.equal(calls[0].groups[0].id,topic)
})
for(const topic of ['main','daily','account'])test('renderer failure falls back only to '+topic+' text',async()=>{
 const H=makeHelpHandler(async()=>{throw Error('no browser')}),h=new H(),replies=[];h.e={msg:topic==='main'?'#原神帮助':helpModules.find(m=>m.id===topic).command};h.reply=async value=>{replies.push(value);return true}
 await h.help();assert.equal(replies.join('\n'),gsHelpText(topic));assert.ok(replies.every(x=>x.length<=1500))
})
test('retired or unknown command cannot render anything',async()=>{
 const H=makeHelpHandler(async()=>assert.fail('unexpected rendering'))
 for(const msg of ['#gs帮助','#genshin其他帮助']){const h=new H();h.e={msg};h.reply=async()=>assert.fail('unexpected reply');assert.equal(await h.help(),false)}
})
test('different module render jobs have separate output paths',async()=>{
 const data=[],H=makeHelpHandler(async(name,page)=>{data.push(page);await Promise.resolve();return {type:'image',file:page.saveId}})
 await Promise.all(helpModules.map(async m=>{const h=new H();h.e={msg:m.command};h.reply=async()=>true;await h.help()}));assert.equal(new Set(data.map(x=>x.saveId)).size,9);assert.ok(data.every(x=>x.groups.length===1))
})
test('command badge is removed and live help hints use the renamed entry',async()=>{
 const html=await fs.readFile(new URL('resources/html/gsHelp/index.html',root),'utf8'),css=await fs.readFile(new URL('resources/html/gsHelp/index.css',root),'utf8')
 assert.ok(!html.includes('help-command'));assert.ok(!css.includes('.help-command'));assert.ok(!html.includes('#gs帮助'));assert.ok(!html.includes('#genshin'));assert.ok(!html.includes('发送模块指令，查看对应说明'))
 for(const rel of ['apps/genshinRoutine.js','apps/resinCraft.js','apps/payLog.js','apps/strategy.js','apps/takeBirthdayPhoto.js','model/mys/mysInfo.js','model/user.js','model/gachaLog.js'])assert.ok(!(await fs.readFile(new URL(rel,root),'utf8')).includes('#gs帮助'),rel)
})

test('移交小火花的查询不再注册，合成、分池完整明细与导出保留',()=>{
 const hits=s=>rules.filter(r=>r.regex.test(s)).map(r=>r.id)
 for(const s of ['#体力','#查询体力','#树脂','#原神体力','#星铁体力','*体力','#绝区零体力','#绝区体力','#星铁角色记录','#星铁抽卡记录','#星铁全部记录','#星铁导入记录','#星铁强制导入记录json'])assert.deepEqual(hits(s),[],s)
 for(const [s,rule] of [['#合成体力+1','resinCraft.craft'],['#全部记录','gcLog.getLog'],['#星铁全部光锥记录','gcLog.getLog'],['#星铁角色池统计','gcLog.logCount'],['#星铁导出记录v4','gcLog.exportLog']])assert.ok(hits(s).includes(rule),s)
})

test('已标明星铁的抽卡链接交给小火花，不访问用户或记录',async()=>{
 const {Handler}=classes.get('gcLog')
 for (const msg of ['https://public-operation-hkrpg.example.invalid/common/gacha_record/?authkey=fixture','https://example.invalid/index.html?authkey=fixture&game_biz=hkrpg_cn']) {
  const h=new Handler();h.e={msg};assert.equal(await h.logUrl(),false)
 }
})
