import {eventBot,isQQBot,qqDelivered,sendReportImage} from '../model/qqBotDelivery.js'
import test from 'node:test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {parseRoutineCommand,routineRule,routineEstimate,gameDay,nextRun,stepComplete,routineIdentity} from '../model/genshinRoutine.js'
import {createRoutineRunner} from '../model/genshinRoutineClient.js'
import {createRoutineScheduler} from '../model/genshinRoutineSchedule.js'
import {routineReport} from '../model/genshinRoutineReport.js'
import {createGameOperationQueue} from '../model/gameOperationQueue.js'
import {eventUserId} from '../model/queryIdentity.js'
import {domainData,domainText,parseDomainReply,domainPickPrompt,domainPickTimeoutText,domainPickCancelText} from '../model/genshinDomain.js'
const identity={uid:'100000001',owner:'7',userId:'42',ck:'PRIVATE',device:'DEVICE'}
const start=Date.parse('2026-12-04T08:00:00+08:00')
const ok={craft:{completed:true,status:'server_confirmed',count:3},expedition:{completed:true,status:'completed',claimed:2,redispatched:2},daily:{completed:true,status:'completed',crafted:0,stages:4,bonus:true,day:'2026-12-04'},battlepass:{uid:identity.uid,mode:'battlepass',completed:true,status:'empty',claimed:0,mutationRequests:0,proof:'current_snapshot',day:'2026-12-04'},mail:{uid:identity.uid,mode:'mail_claim',completed:true,status:'empty',claimed:0,mutationRequests:0,proof:'current_snapshot'},realmCoin:{uid:identity.uid,mode:'realm_coin',completed:true,status:'empty',claimed:0,purchased:0,mutationRequests:0},realmFetter:{uid:identity.uid,mode:'realm_fetter',completed:true,status:'empty',claimed:0,purchased:0,mutationRequests:0},realmResin:{uid:identity.uid,mode:'realm_resin',completed:true,status:'skipped',reason:'weekly_limit',claimed:0,purchased:0,mutationRequests:0},balance:{uid:identity.uid,completed:true,status:'completed',primary_store_snapshot_seen:true,queried_at:new Date().toISOString(),balances:{primogems:8401,mora:10246613,intertwined_fate:10,acquaint_fate:2}}}
const domainOk={uid:identity.uid,owner:identity.owner,mode:'domain',domainOrder:8,dungeonId:4690,completed:true,status:'completed',runs:3,clears:3,claims:3,condensed_resin_used:3,five_star_total:5,five_star_by_set:{'影中沉凝的幻灭':3,'天之美赐':2},domain:{name:'山风的荆冕'}}
const clone=x=>x==null?x:structuredClone(x)
function fixture(options={}) {
 let now=options.now??start,record=clone(options.record),saved=0,subs=[]
 const calls=[],waits=[],queue=createGameOperationQueue({maxWaitMs:1000}),store={load:async()=>clone(record),save:async(id,r)=>{saved++;if(options.failSave===saved)throw Error('disk full');record=clone(r)},archive:async()=>{},subscriptions:async()=>clone(subs),saveSubscriptions:async r=>{subs=clone(r)}}
 const actions=Object.fromEntries([...Object.keys(ok),'domain'].map(name=>[name,async opts=>{calls.push({name,options:opts,at:now});if(options.hook)await options.hook(name,opts);if(!opts.checkOnly && await opts.beforeDispatch?.()===false)return {status:'not_sent',message:'stopped'};const pick=options.results?.[name],value=typeof pick==='function'?await pick(opts):pick;return clone(value??{...(name==='domain'?domainOk:ok[name]),...(['daily','battlepass'].includes(name)?{day:gameDay(now)}:{})})}]))
 const run=createRoutineRunner({store,clock:()=>now,sleep:async ms=>{waits.push(ms);now+=ms},queue:queue.run,actions,...(options.sessionFactory?{sessionFactory:options.sessionFactory}:{}),checkCredentials:async()=>options.credentials||'',supports:async()=>options.supports!==false})
 return {run,store,calls,waits,queue,get record(){return record},get now(){return now},set now(n){now=n},get subscriptions(){return subs}}
}
test('optional domain parser and estimates',()=>{
 const c=parseRoutineCommand('#原神一条龙秘境+8');assert.equal(c.action,'run');assert.equal(c.domain.order,8);assert.equal(c.domain.dungeonId,4690)
 assert.equal(parseRoutineCommand('#原神一条龙秘境+4690').domain.order,8)
 assert.equal(parseRoutineCommand('#原神一条龙秘境+99').action,'invalid');assert.equal(parseRoutineCommand('#原神一条龙秘境').action,'pick')
 assert.equal(new RegExp(routineRule).test('#原神一条龙秘境+8'),true);assert.match(routineEstimate(null),/2～3分钟/);assert.match(routineEstimate(c.domain),/5～8分钟/)
})
test('routine runner gives the session the registered bot token',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'genshin-routine-token-'))
 const old=process.env.GENSHIN_TOKEN_STORE_FILE
 const token='gsb_'+'A'.repeat(43)
 process.env.GENSHIN_TOKEN_STORE_FILE=path.join(dir,'token.json')
 try{
  await fs.writeFile(process.env.GENSHIN_TOKEN_STORE_FILE,JSON.stringify({version:1,bots:{'bot-9':{token,registeredAt:1}}}))
  let sessionOptions
  const f=fixture({sessionFactory:o=>{sessionOptions=o;return {canContinue:()=>true,close:async()=>{}}}})
  await f.run({...identity,selfId:'bot-9'})
  assert.equal(sessionOptions.botId,'bot-9')
  assert.equal(sessionOptions.apiToken,token)
 }finally{
  if(old===undefined)delete process.env.GENSHIN_TOKEN_STORE_FILE
  else process.env.GENSHIN_TOKEN_STORE_FILE=old
  await fs.rm(dir,{recursive:true,force:true})
 }
})
test('optional domain step is inserted before realm and only when requested',async()=>{
 const f=fixture();const r=await f.run(identity,{domain:{order:8,dungeonId:4690,name:'山风的荆冕'}})
 assert.equal(r.status,'completed');assert.deepEqual(f.calls.map(x=>x.name),['craft','expedition','daily','battlepass','mail','domain','realmCoin','realmFetter','realmResin','balance']);assert.equal(f.calls[5].options.domain.order,8);assert.equal(r.steps.domain.state,'done');assert.equal(routineReport(r).rows.length,10)
})
for(const ending of ['原神一条龙','原神自动一条龙'])for(const sep of ['','+',' + '])test('enable alias '+ending+' '+sep,()=>{
 const c=parseRoutineCommand('#开启自动'+sep+'8:05'+sep+ending);assert.deepEqual(c,{action:'enable',time:'08:05'})
 assert.equal(parseRoutineCommand('#关闭自动'+sep+'8:05'+sep+ending).action,'disable')
 assert.equal(parseRoutineCommand('#关闭自动'+ending).action,'disable')
})
for(const value of ['24:00','08:60','-1:20','8:5','','03:48','03:59','tomorrow','08:00+09:00'])test('invalid schedule '+value,()=>assert.equal(parseRoutineCommand('#开启自动+'+value+'+原神一条龙').action,'invalid'))
test('Beijing 04:00 reset and strict next daily time',()=>{
 assert.equal(gameDay(Date.parse('2026-12-04T03:59:59+08:00')),'2026-12-03');assert.equal(gameDay(Date.parse('2026-12-04T04:00:00+08:00')),'2026-12-04')
 assert.equal(nextRun('08:00',start),start+86400000);assert.equal(nextRun('08:01',start),start+60000)
})
test('missing own binding cannot start routine',()=>{
 const user={getUid:()=>''};assert.match(routineIdentity(user,{user_id:'42'}).message,/#绑定uid.*#扫码登录/)
 assert.match(routineIdentity(user,{user_id:'42',at:'43'}).message,/不能替他人/)
})
test('scheduled identity uses stored UID when current selection is another UID',()=>{
 const current='100000002',multi={qq:'42',getUid:()=>current,getUidData:id=>String(id)===identity.uid?{type:'ck',ltuid:'7'}:{type:'ck',ltuid:'8'},mysUsers:{7:{ltuid:7,ck:'ltuid=7;',getUids:()=>[identity.uid]},8:{ltuid:8,ck:'ltuid=8;',getUids:()=>[current]}}}
 const resolved=routineIdentity(multi,{user_id:'42'},identity.uid);assert.equal(resolved.uid,identity.uid);assert.equal(resolved.owner,'7')
 assert.equal(routineIdentity(multi,{user_id:'42'}).uid,current)
})
test('nine steps ordered, same lock, five second gaps, no credential persistence',async()=>{
 const f=fixture();const r=await f.run(identity);assert.equal(r.status,'completed');assert.deepEqual(f.calls.map(x=>x.name),['craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance']);assert.deepEqual(f.waits,[5000,5000,5000,5000,5000,5000,5000,5000]);assert.ok(f.calls.every(x=>x.options.actionToken===f.calls[0].options.actionToken));assert.equal(f.calls[0].options.count,3);assert.equal(f.calls[2].options.claimOnly,true);assert.equal(f.queue.state.active.size,0);assert.ok(!JSON.stringify(f.record).includes('PRIVATE'));assert.ok(!JSON.stringify(f.record).includes('DEVICE'))
})
test('routine logs each step with safe diagnostic fields only',async()=>{
 const previous=globalThis.logger,lines=[]
 globalThis.logger={info:value=>lines.push(String(value)),warn:value=>lines.push(String(value))}
 try{
  const f=fixture();const r=await f.run({...identity,biliCredential:{account_uid:'123456789',account_token:'PRIVATE_COMBO_TOKEN',device:'PRIVATE_DEVICE'}},{invocation:'log-test'})
  assert.equal(r.status,'completed')
 }finally{if(previous===undefined)delete globalThis.logger;else globalThis.logger=previous}
 const entries=lines.filter(x=>x.startsWith('[原神一条龙] ')).map(x=>JSON.parse(x.slice('[原神一条龙] '.length)))
 const starts=entries.filter(x=>x.event==='step_start'),ends=entries.filter(x=>x.event==='step_result')
 assert.deepEqual(starts.map(x=>x.step),Object.keys(ok));assert.deepEqual(ends.map(x=>x.step),Object.keys(ok))
 assert.ok(ends.every(x=>typeof x.elapsedMs==='number'&&typeof x.status==='string'&&typeof x.account==='string'))
 assert.ok(!lines.join(' ').includes('PRIVATE_COMBO_TOKEN'));assert.ok(!lines.join(' ').includes('PRIVATE_DEVICE'));assert.ok(!lines.join(' ').includes('PRIVATE'))
})
test('same UID manual and automatic each start a new complete cycle',async()=>{
 const f=fixture();await f.run(identity);await f.run({...identity,userId:'43'});assert.equal(f.calls.length,18)
})
test('routine waits for its account queue slot',async()=>{const f=fixture();let release,queued=false;const held=f.queue.run({identity:'gs:'+identity.owner+':'+identity.uid,kind:'craft'},()=>new Promise(r=>{release=r}));while(!release)await new Promise(r=>setImmediate(r));const waiting=f.run(identity,{onQueued:()=>{queued=true}});await new Promise(r=>setImmediate(r));assert.equal(queued,true);assert.equal(f.calls.length,0);release();await held;const result=await waiting;assert.equal(result.status,'completed');assert.equal(f.calls.length,9)})
for(const kind of ['credentials','supports'])test(kind+' failure stops before craft',async()=>{const f=fixture(kind==='credentials'?{credentials:'请扫码登录'}:{supports:false});const r=await f.run(identity);assert.equal(r.status,'not_sent');assert.equal(f.calls.length,0)})
test('failed start message never spends resources',async()=>{const f=fixture();await f.run(identity,{onStart:async()=>false});assert.equal(f.calls.length,0)})
test('rejected craft without live continuation stops, next manual run may retry',async()=>{
 const f=fixture({results:{craft:{status:'server_rejected',completed:false,message:'树脂不足'}}});await f.run(identity);assert.equal(f.calls.length,1);assert.equal(f.record.steps.craft.state,'failed');f.now+=1000;await f.run(identity);assert.equal(f.calls.length,2);assert.ok(f.waits.some(x=>x>=64000));assert.notEqual(f.calls[0].options.eventKey,f.calls[1].options.eventKey)
})
test('unknown old craft is archived and next-day trigger checks the current snapshot',async()=>{
 const f=fixture({results:{craft:{status:'unknown',completed:false}}});await f.run(identity)
 const g=fixture({record:f.record,now:start+86400000});const r=await g.run(identity)
 assert.equal(r.status,'completed');assert.equal(g.calls.length,9);assert.ok(g.calls.every(c=>!c.options.checkOnly&&c.options.freshCycle));assert.equal(r.day,'2026-12-05')
})

test('recovered successful craft never starts another consuming action in recovery invocation',async()=>{
 const f=fixture({results:{craft:{status:'unknown',completed:false}}});await f.run(identity);const g=fixture({record:f.record});await g.run(identity,{recoveryOnly:true});assert.equal(g.calls.length,1);assert.equal(g.calls[0].options.checkOnly,true);assert.equal(g.record.steps.craft.state,'done');await g.run(identity);assert.deepEqual(g.calls.map(x=>x.name),['craft','craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance'])
})
test('wrong craft count or a daily extra craft is never accepted',async()=>{
 assert.equal(stepComplete('craft',{...ok.craft,count:1}),false);assert.equal(stepComplete('daily',{...ok.daily,crafted:1}),false)
 const f=fixture({results:{craft:{...ok.craft,count:2}}});await f.run(identity);assert.equal(f.calls.length,1);assert.equal(f.record.status,'pending')
})
test('partial dispatch freezes further daily action',async()=>{const f=fixture({results:{expedition:{status:'partial',claimed:2,redispatched:1,completed:false}}});await f.run(identity);assert.equal(f.calls.length,2);assert.equal(f.record.steps.expedition.state,'pending')})
test('empty expeditions and already claimed daily are valid',async()=>{const f=fixture({results:{expedition:{completed:true,status:'no_completed',claimed:0,redispatched:0},daily:{completed:true,status:'already_done',crafted:0,stages:0,bonus:false,day:'2026-12-04'}}});assert.equal((await f.run(identity)).status,'completed')})
test('near reset refuses starting and day change stops next steps',async()=>{const f=fixture({now:Date.parse('2026-12-05T03:50:00+08:00')});await f.run(identity);assert.equal(f.calls.length,0);const g=fixture({hook:async name=>{if(name==='craft')g.now+=86400000}});await g.run(identity);assert.equal(g.calls.length,1)})
test('disable during step stops subsequent dispatch',async()=>{let active=true;const f=fixture({hook:async name=>{if(name==='craft')active=false}});await f.run(identity,{canContinue:async()=>active});assert.equal(f.calls.length,1)})
test('journal write failure before send prevents mutation',async()=>{const f=fixture({failSave:1});await f.run(identity);assert.equal(f.calls.length,0);assert.equal(f.queue.state.active.size,0)})
test('a new trigger after a journal failure still starts a fresh current-state cycle',async()=>{const f=fixture({failSave:3});await f.run(identity);assert.equal(f.calls.length,1);assert.equal(f.record.steps.craft.state,'pending');const g=fixture({record:f.record});await g.run(identity);assert.equal(g.calls[0].options.checkOnly,false);assert.equal(g.calls[0].options.freshCycle,true)})
test('report uses confirmed quantities and never invents primogems',async()=>{const f=fixture();const r=await f.run(identity);const view=routineReport(r);assert.equal(view.condensed,'3');assert.equal(view.rows.length,9);assert.ok(!JSON.stringify(view).includes('60原石'));const incomplete=routineReport({...r,steps:{craft:{state:'pending',message:'未确认'}}});assert.equal(incomplete.condensed,'—')})
function schedulerFixture(){const f=fixture();let runs=[],sent=[],ident={...identity};const target={selfId:'9',senderId:'42',groupId:'123'};const shared={queue:Promise.resolve(),running:false};const s=createRoutineScheduler({store:f.store,clock:()=>f.now,shared,resolveIdentity:async()=>ident,run:async(i,o)=>{runs.push(o);return {status:'completed',message:'ok'}},sendReport:async(s,r)=>{sent.push(r);return true}});return {f,s,target,runs,sent,setIdentity:i=>ident=i}}
test('scheduled domain selection persists and reaches run',async()=>{const x=schedulerFixture();await x.s.enable(x.target,identity,'08:01',{order:8,dungeonId:4690,name:'山风的荆冕'});x.f.now+=60000;await x.s.tick();assert.equal(x.runs[0].domain.order,8)})
test('enable persists next time, tick once per slot, disable',async()=>{const x=schedulerFixture();await x.s.enable(x.target,identity,'08:01');assert.equal(x.f.subscriptions[0].nextAt,start+60000);await x.s.tick();assert.equal(x.runs.length,0);x.f.now+=60000;await x.s.tick();await x.s.tick();assert.equal(x.runs.length,1);assert.equal(x.sent.length,1);await x.s.disable(x.target);x.f.now+=86400000;await x.s.tick();assert.equal(x.runs.length,1)})
test('automatic routine retries the same scheduled slot after queue saturation',async()=>{
 const f=fixture();let calls=0
 const s=createRoutineScheduler({store:f.store,clock:()=>f.now,shared:{queue:Promise.resolve(),running:false},resolveIdentity:async()=>identity,run:async()=>++calls===1?{busy:true,status:'not_sent',message:'queue full'}:{status:'completed'},sendReport:async()=>true})
 await s.enable({selfId:'9',senderId:'42'},identity,'08:01');f.now+=60000;await s.tick();assert.equal(calls,1);assert.equal(f.subscriptions[0].job,null);assert.equal(f.subscriptions[0].nextAt,f.now)
 await s.tick();assert.equal(calls,2);assert.equal(f.subscriptions[0].job.state,'done')
})
test('changed binding does not use new UID automatically',async()=>{const x=schedulerFixture();await x.s.enable(x.target,identity,'08:01');x.setIdentity({...identity,uid:'100000002'});x.f.now+=60000;await x.s.tick();assert.equal(x.runs.length,0);assert.match(x.sent[0].message,/账号已变更/)})
test('restart running job does status-only recovery',async()=>{const x=schedulerFixture();await x.s.enable(x.target,identity,'08:01');const items=await x.f.store.subscriptions();items[0].job={state:'running',slot:start,startedAt:start};await x.f.store.saveSubscriptions(items);await x.s.tick();assert.equal(x.runs.length,1);assert.equal(x.runs[0].recoveryOnly,true)})
test('missed over one hour skips instead of unexpected catch up',async()=>{const x=schedulerFixture();await x.s.enable(x.target,identity,'08:01');x.f.now+=7200000;await x.s.tick();assert.equal(x.runs.length,0);assert.ok(x.f.subscriptions[0].nextAt>x.f.now)})
test('report retry never repeats game routine',async()=>{const f=fixture();let runs=0,sends=0;const s=createRoutineScheduler({store:f.store,clock:()=>f.now,shared:{queue:Promise.resolve(),running:false},resolveIdentity:async()=>identity,run:async()=>{runs++;return {status:'completed'}},sendReport:async()=>++sends>1});await s.enable({selfId:'9',senderId:'42'},identity,'08:01');f.now+=60000;await s.tick();f.now+=300000;await s.tick();assert.equal(runs,1);assert.equal(sends,2);assert.equal(f.subscriptions[0].job.state,'done')})

// The scheduled report path has no message event; exercise the actual plugin class with isolated adapters.
const {default:nodeFs}=await import('node:fs/promises')
const appText=await nodeFs.readFile(new URL('../apps/genshinRoutine.js',import.meta.url),'utf8')
const {routineHelp,routineText,displayTime}=await import('../model/genshinRoutine.js')
function appFixture({noIdentity=false}={}) {
 const replies=[],calls=[],sent=[],identityEvents=[],contexts=[],finished=[];let rendered=0,scheduled=[],schedulerOptions
 const scheduler={tick:async()=>{},get:async()=>undefined,disable:async()=>{calls.push('disable');return {enabled:false}},enable:async(target,ident,time,domain)=>{scheduled.push({target,ident,time,domain});return {nextAt:start+60000,domain}}}
 class Plugin {constructor(options){Object.assign(this,options)}setContext(...args){contexts.push(args)}finish(...args){finished.push(args)}async reply(x){replies.push(x);return true}}
 const user={getUid:()=>noIdentity?'':identity.uid,getUidData:()=>({type:'ck',ltuid:'7'}),mysUsers:{7:{ck:'ltuid=7;',ltuid:'7',device:'',getUids:()=>[identity.uid]}},qq:'42'}
 const code=appText.slice(appText.indexOf('export class')).replace('export class','return class').replaceAll('import.meta.url',"'file:///plugins/genshin/apps/genshinRoutine.js'")
 const Handler=new Function('eventBot','isQQBot','qqDelivered','sendReportImage','plugin','puppeteer','fileURLToPath','NoteUser','routineRule','parseRoutineCommand','routineHelp','routineIdentity','routineText','routineEstimate','displayTime','domainData','domainText','parseDomainReply','domainPickTimeoutSeconds','domainPickPrompt','domainPickTimeoutText','domainPickCancelText','runGenshinRoutine','checkRoutineCredentials','createRoutineScheduler','routineStore','routineReport','eventUserId',code)(eventBot,isQQBot,qqDelivered,sendReportImage,Plugin,{screenshot:async(name,data)=>{rendered++;assert.match(data.tplFile,name==='genshin-domain'?/genshinDomain[\\/]index\.html$/:/routine\/report\.html/);return {type:'image',file:'fixture'}}},u=>u.pathname,{create:async e=>{identityEvents.push(e);return user}},routineRule,parseRoutineCommand,routineHelp,routineIdentity,routineText,routineEstimate,displayTime,domainData,domainText,parseDomainReply,60,domainPickPrompt,domainPickTimeoutText,domainPickCancelText,async()=>{calls.push('run');return {status:'not_sent',message:'fixture'}},async()=>'',options=>{schedulerOptions=options;return scheduler},()=>({load:async()=>null}),routineReport,eventUserId)
 const h=new Handler();h.e={self_id:'9',user_id:'42',isGroup:true,group_id:'123',msg:'#原神一条龙'}
 return {h,replies,calls,scheduled,identityEvents,contexts,finished,get rendered(){return rendered},get schedulerOptions(){return schedulerOptions}}
}
test('chat without binding shows prompt and never calls a game action',async()=>{const x=appFixture({noIdentity:true});await x.h.routine();assert.equal(x.calls.length,0);assert.match(x.replies[0],/#绑定uid.*#扫码登录/)})
test('routine domain pick waits 60 seconds and cancels unrelated text immediately',async()=>{const x=appFixture();x.h.e.msg='#原神一条龙秘境';await x.h.routine();assert.deepEqual(x.contexts[0],['routineDomainPick',false,60,domainPickTimeoutText]);assert.equal(x.replies.at(-1),domainPickPrompt);x.h.e.msg='不是编号';assert.equal(await x.h.routineDomainPick(),true);assert.deepEqual(x.finished[0],['routineDomainPick']);assert.equal(x.replies.at(-1),domainPickCancelText);assert.equal(x.calls.length,0)})
test('disable still works after UID or CK removed',async()=>{const x=appFixture({noIdentity:true});x.h.e.msg='#关闭自动原神一条龙';await x.h.routine();assert.deepEqual(x.calls,['disable'])})
test('enable alias stores original bot sender and destination',async()=>{const x=appFixture();x.h.e.msg='#开启自动+08:01+原神自动一条龙';await x.h.routine();assert.equal(x.scheduled[0].time,'08:01');assert.equal(x.scheduled[0].target.groupId,'123');assert.equal(x.scheduled[0].ident.uid,identity.uid)})
test('scheduled identity preserves bot self id for B credential lookup',async()=>{const x=appFixture();await x.schedulerOptions.resolveIdentity({selfId:'9',senderId:'42'});assert.equal(x.identityEvents.at(-1).self_id,'9');assert.equal(x.identityEvents.at(-1).user_id,'42')})
test('cron report renders without any event object',async()=>{const x=appFixture();delete x.h.e;const messages=[];await x.h.report({uid:identity.uid,day:'2026-12-04',status:'completed',updatedAt:start,steps:{}},async m=>{messages.push(m);return true});assert.equal(x.rendered,1);assert.equal(messages[0].type,'image')})
test('standalone expedition and commission entries have been removed',async()=>{const files=await nodeFs.readdir(new URL('../apps/',import.meta.url));assert.ok(!files.includes('expedition.js'));assert.ok(!files.includes('dailyCommission.js'))})

test('three failed report deliveries do not freeze tomorrow schedule',async()=>{
 const f=fixture();let runs=0,sends=0;const s=createRoutineScheduler({store:f.store,clock:()=>f.now,shared:{queue:Promise.resolve(),running:false},resolveIdentity:async()=>identity,run:async()=>{runs++;return {status:'completed'}},sendReport:async()=>{sends++;return false}})
 await s.enable({selfId:'9',senderId:'42'},identity,'08:01');f.now+=60000;await s.tick();f.now+=300000;await s.tick();f.now+=300000;await s.tick();assert.equal(f.subscriptions[0].job.state,'delivery_failed');assert.equal(sends,3);f.now=start+86400000+60000;await s.tick();assert.equal(runs,2)
})
test('automatic step guard rechecks UID after the initial lookup',async()=>{
 const f=fixture();let fresh={...identity},guard
 const s=createRoutineScheduler({store:f.store,clock:()=>f.now,shared:{queue:Promise.resolve(),running:false},resolveIdentity:async()=>fresh,run:async(i,opts)=>{fresh={...identity,uid:'100000002'};guard=await opts.canContinue();return {status:'stopped'}},sendReport:async()=>true})
 await s.enable({selfId:'9',senderId:'42'},identity,'08:01');f.now+=60000;await s.tick();assert.equal(guard,false)
})

test('disabled schedule can still reconcile pending work without dispatching more',async()=>{
 const f=fixture({results:{craft:{status:'unknown',completed:false}}});await f.run(identity)
 const g=fixture({record:f.record});const r=await g.run(identity,{recoveryOnly:true,canContinue:async()=>false})
 assert.equal(g.calls.length,1);assert.equal(g.calls[0].options.checkOnly,true);assert.equal(r.steps.craft.state,'done');assert.equal(r.steps.expedition,undefined)
})
test('fresh trigger with missing credentials cannot operate and leaves the old journal intact',async()=>{
 const f=fixture({results:{craft:{status:'unknown',completed:false}}});await f.run(identity)
 const g=fixture({record:f.record,credentials:'凭据缺失'});const r=await g.run(identity)
 assert.equal(r.status,'not_sent');assert.equal(r.message,'凭据缺失');assert.equal(g.record.steps.craft.state,'pending');assert.equal(g.calls.length,0)
})

test('daily completion from a different game day cannot finish routine',async()=>{
 const f=fixture({results:{daily:{...ok.daily,day:'2026-12-03'}}});const r=await f.run(identity)
 assert.equal(r.status,'pending');assert.equal(r.steps.daily.state,'pending');assert.match(r.steps.daily.message,/日期/)
})
test('fresh trigger does not trust an old completed flag without evidence',async()=>{
 const f=fixture({record:{uid:identity.uid,owner:identity.owner,day:'2026-12-04',status:'completed',steps:{}}});const r=await f.run(identity)
 assert.equal(r.status,'completed');assert.equal(f.calls.length,9);assert.ok(f.calls.every(c=>!c.options.checkOnly))
})

test('old unproven done steps never substitute for fresh live checks',async()=>{
 const f=fixture({record:{uid:identity.uid,owner:identity.owner,day:'2026-12-04',status:'stopped',steps:{craft:{state:'done',result:{status:'unknown',completed:false}}}}});const r=await f.run(identity)
 assert.equal(r.status,'completed');assert.equal(f.calls.length,9);assert.equal(f.calls[0].name,'craft');assert.equal(f.calls[0].options.freshCycle,true)
})

const progressResult=(crafted=0,reason='points_ready')=>({completed:true,status:'routine_ready',count:3,crafted,reason,priorCount:0,stock:0,day:'2026-12-04'})
test('independent progress can skip craft without claiming a new 180 resin consumption',async()=>{
 const f=fixture({results:{craft:progressResult()}});const r=await f.run(identity);assert.equal(r.status,'completed');assert.equal(r.steps.craft.result.crafted,0);const image=routineReport(r);assert.equal(image.condensed,'0');assert.equal(image.resin,'0');assert.match(image.rows[0].message,/不再合成/)
})
test('supplemented craft reports its actual quantity and cost',async()=>{
 const f=fixture({results:{craft:{...progressResult(1,'supplement'),priorCount:2,stock:1}}});const r=await f.run(identity);assert.equal(r.status,'completed');const image=routineReport(r);assert.equal(image.condensed,'1');assert.equal(image.resin,'60');assert.match(image.rows[0].message,/补合 1 个/)
})
test('all daily actions finish before the two bounded retries',async()=>{
 const f=fixture({sessionFactory:()=>({canContinue:()=>true,close:async()=>{}}),results:{craft:{status:'not_sent',completed:false,message:'树脂不足'}}});const r=await f.run(identity);assert.equal(r.status,'stopped');assert.deepEqual(f.calls.map(x=>x.name),['craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance','craft','craft']);assert.equal(r.steps.craft.state,'failed');assert.equal(r.steps.craft.attempt,3);assert.equal(r.steps.expedition.state,'done');assert.equal(r.steps.daily.state,'done')
 const resumed=fixture({record:r,results:{craft:progressResult(0,'daily_done')}});const done=await resumed.run(identity);assert.equal(done.status,'completed');assert.deepEqual(resumed.calls.map(x=>x.name),['craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance'])
})
test('uncertain craft returns to the live worker after balance instead of status polling',async()=>{
 const f=fixture({sessionFactory:()=>({canContinue:()=>true,close:async()=>{}}),results:{craft:{status:'unknown',completed:false}}});const r=await f.run(identity);assert.equal(r.status,'pending');assert.deepEqual(f.calls.map(x=>x.name),['craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance','craft','craft']);assert.equal(f.calls[9].options.checkOnly,false);assert.equal(r.steps.craft.state,'pending');assert.equal(r.steps.craft.attempt,3);assert.equal(r.steps.balance.state,'done');assert.match(r.message,/浓缩树脂/)
})
test('uncertain mission XP is skipped, later steps continue, and one backfill completes it',async()=>{
 let passes=0
 const f=fixture({sessionFactory:()=>({canContinue:()=>true,close:async()=>{}}),results:{battlepass:()=>++passes===1?{uid:identity.uid,mode:'battlepass',completed:false,status:'unknown',claimed:0,mutationRequests:1,proof:'request_journaled'}:{...ok.battlepass,day:gameDay(f.now)}}})
 const r=await f.run(identity);assert.equal(r.status,'completed');assert.deepEqual(f.calls.map(x=>x.name),['craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance','battlepass']);assert.equal(r.steps.battlepass.state,'done');assert.equal(r.steps.battlepass.attempt,2);assert.equal(r.steps.realmCoin.state,'done');assert.equal(r.steps.balance.state,'done')
 const backfill=f.calls.filter(x=>x.name==='battlepass');assert.equal(backfill.length,2);assert.notEqual(backfill[0].options.eventKey,backfill[1].options.eventKey);assert.equal(backfill[1].options.checkOnly,false);assert.equal(backfill[1].options.freshCycle,true)
})
test('manual rerun starts at craft instead of resuming any old step',async()=>{
 const f=fixture({results:{craft:{status:'unknown',completed:false}}});await f.run(identity)
 const g=fixture({record:f.record});const r=await g.run(identity)
 assert.equal(r.status,'completed');assert.deepEqual(g.calls.map(c=>c.name),Object.keys(ok));assert.ok(g.calls.every(c=>!c.options.checkOnly));assert.notEqual(r.runId,f.record.runId)
})

test('unknown in the new cycle stops it without retrying a fresh operation in a loop',async()=>{
 const f=fixture({results:{craft:{status:'unknown',completed:false}}});await f.run(identity)
 const g=fixture({record:f.record,results:{craft:{status:'unknown',completed:false}}});const r=await g.run(identity)
 assert.equal(g.calls.length,1);assert.equal(g.calls[0].options.checkOnly,false);assert.notEqual(r.steps.craft.eventKey,f.record.steps.craft.eventKey);assert.equal(r.status,'pending')
})

test('adaptive craft from a different day cannot complete the task',async()=>{
 const f=fixture({results:{craft:{...progressResult(),day:'2026-12-03'}}});const r=await f.run(identity);assert.equal(r.status,'pending');assert.equal(f.calls.length,1)
})

const failedThenPending=()=>({version:1,uid:identity.uid,owner:identity.owner,day:'2026-12-04',runId:'offline-audit',status:'pending',steps:{craft:{state:'failed',attempt:1,eventKey:'old-craft',result:{status:'not_sent',completed:false}},expedition:{state:'pending',attempt:1,eventKey:'old-expedition',userId:identity.userId,result:{status:'unknown',completed:false}}}})
test('a pending old later step does not precede the current-state craft check',async()=>{
 const f=fixture({record:failedThenPending()});const r=await f.run(identity)
 assert.equal(r.status,'completed');assert.deepEqual(f.calls.map(c=>c.name),Object.keys(ok));assert.ok(f.calls.every(c=>!c.options.checkOnly))
})

test('a newly unknown later step stops this cycle after its own fresh craft',async()=>{
 const f=fixture({record:failedThenPending(),results:{expedition:{status:'unknown',completed:false}}});const r=await f.run(identity)
 assert.deepEqual(f.calls.map(c=>[c.name,c.options.checkOnly]),[['craft',false],['expedition',false]]);assert.equal(r.status,'pending')
})

test('recovery-only still checks pending later step behind a failed earlier step',async()=>{
 const f=fixture({record:failedThenPending()});const r=await f.run(identity,{recoveryOnly:true})
 assert.deepEqual(f.calls.map(x=>[x.name,x.options.checkOnly]),[['expedition',true]])
 assert.equal(r.steps.expedition.state,'done');assert.equal(r.steps.craft.state,'failed')
})
test('new command starts current-day checks without resolving old-day uncertainty',async()=>{
 const f=fixture({record:failedThenPending(),now:start+86400000});const r=await f.run(identity)
 assert.equal(r.status,'completed');assert.equal(r.day,'2026-12-05');assert.deepEqual(f.calls.map(c=>c.name),Object.keys(ok));assert.ok(f.calls.every(c=>!c.options.checkOnly))
})

test('all 64 saved step combinations start nine fresh checks on a new trigger',async()=>{
 const names=['craft','expedition','daily'],states=['absent','done','failed','pending']
 for(const a of states)for(const b of states)for(const c of states){
  const chosen={craft:a,expedition:b,daily:c},steps={}
  for(const name of names){const state=chosen[name];if(state!=='absent')steps[name]={state,attempt:1,eventKey:'old-'+name,userId:identity.userId,result:state==='done'?clone(ok[name]):{status:state==='failed'?'not_sent':'unknown',completed:false}}}
  const record={uid:identity.uid,owner:identity.owner,day:'2026-12-04',runId:'old',status:'pending',steps}
  const f=fixture({record}),r=await f.run(identity,{invocation:'new'})
  assert.equal(r.status,'completed',JSON.stringify(chosen));assert.deepEqual(f.calls.map(c=>[c.name,c.options.checkOnly]),Object.keys(ok).map(n=>[n,false]));assert.ok(f.calls.every(c=>c.options.freshCycle))
 }
})

test('old completed record starts a full current snapshot cycle on a new trigger',async()=>{
 const f=fixture();const first=await f.run(identity);delete first.steps.balance
 const resumed=fixture({record:first});const result=await resumed.run(identity)
 assert.equal(result.status,'completed');assert.deepEqual(resumed.calls.map(x=>x.name),['craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance'])
 assert.notEqual(result.steps.craft.eventKey,first.steps.craft.eventKey)
})
test('a separate new command checks all steps even after a failed balance read',async()=>{
 const f=fixture({results:{balance:{completed:false,status:'not_sent',message:'余额暂不可用'}}});const first=await f.run(identity)
 assert.equal(first.status,'stopped');assert.equal(first.steps.daily.state,'done');assert.equal(first.steps.balance.state,'failed')
 const resumed=fixture({record:first});const result=await resumed.run(identity)
 assert.equal(result.status,'completed');assert.deepEqual(resumed.calls.map(x=>x.name),['craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance'])
})
test('report shows owned balances and update time; missing or wrong UID never becomes zero',async()=>{
 const f=fixture();const record=await f.run(identity);const report=routineReport(record)
 assert.equal(report.rows.length,9);assert.equal(report.rows[8].name,'更新原石');assert.equal(report.primogems,'8,401');assert.equal(report.mora,'10,246,613');assert.equal(report.hasBalance,true)
 record.steps.balance.result.uid='199999999';assert.equal(routineReport(record).hasBalance,false);assert.equal(routineReport(record).primogems,'—')
 delete record.steps.balance;assert.equal(routineReport(record).mora,'—')
})

 test('live routine continuation removes all three artificial gaps after durable checkpoints',async()=>{
  let continued=false
  const f=fixture({sessionFactory:()=>({canContinue:()=>continued,close:async()=>{}}),hook:async()=>{continued=true}})
  const result=await f.run(identity)
  assert.equal(result.status,'completed');assert.deepEqual(f.waits,[])
  assert.deepEqual(f.calls.map(x=>x.name),['craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance'])
  assert.equal(f.now,start);assert.ok(Object.values(f.record.steps).every(x=>x.state==='done'))
 })
 test('a dropped routine continuation retains the fresh connection spacing',async()=>{
  let continued=false
  const f=fixture({sessionFactory:()=>({canContinue:()=>continued,close:async()=>{}}),hook:async name=>{continued=name==='craft'||name==='expedition'}})
  const result=await f.run(identity)
  assert.equal(result.status,'completed');assert.deepEqual(f.waits,[5000,5000,5000,5000,5000,5000,5000])
 })

test('two-item fallback claims commissions, skips unfinished expeditions and replays without spending',async()=>{
 const f=fixture({results:{craft:{...progressResult(2,'resin_fallback'),resinBefore:120},expedition:{completed:true,status:'no_completed',claimed:0,redispatched:0}}})
 const r=await f.run(identity),image=routineReport(r)
 assert.equal(r.status,'completed');assert.equal(image.condensed,'2');assert.equal(image.resin,'120')
 assert.match(image.rows[0].message,/合成 2 个/);assert.match(image.rows[1].message,/暂无/)
 assert.equal(r.steps.daily.result.bonus,true);assert.equal(f.calls[2].options.claimOnly,true)
 const again=fixture({record:r});assert.ok((await again.run(identity,{invocation:r.invocations[0]})).replayed);assert.equal(again.calls.length,0)
})
test('under 120 still collects available expeditions when daily points are insufficient',async()=>{
 const f=fixture({sessionFactory:()=>({canContinue:()=>true,close:async()=>{}}),results:{craft:{status:'not_sent',completed:false,message:'不足120'},daily:{status:'blocked',completed:false,crafted:0,stages:0,bonus:false}}})
 const r=await f.run(identity)
 assert.equal(r.status,'stopped');assert.equal(r.steps.expedition.result.claimed,2);assert.equal(r.steps.balance.state,'done')
 assert.equal(routineReport(r).resin,'0');assert.equal(r.steps.daily.state,'failed')
})

for(const [stock,crafted] of [[3,0],[2,1]])test(`legacy stock cap at ${stock}: only a new command can resume blocked commissions`,async()=>{
 const blocked={status:'blocked',completed:false,crafted:0,stages:0,bonus:false,day:gameDay(start)}
 const old=fixture({results:{craft:{...progressResult(crafted,crafted?'supplement':'stock_ready'),stock},daily:blocked}})
 const record=await old.run(identity,{invocation:'old'})
 assert.equal(record.status,'stopped')
 const topUp={...progressResult(2,'supplement'),stock:3,priorCount:crafted,craftPlanVersion:2,resinBefore:120}
 const f=fixture({record,results:{craft:topUp}})
 assert.equal((await f.run(identity,{invocation:'old'})).replayed,true)
 await f.run(identity,{invocation:'restore',recoveryOnly:true})
 assert.equal(f.calls.length,0)
 const result=await f.run(identity,{invocation:'fresh'})
 assert.equal(result.status,'completed')
 assert.deepEqual(f.calls.map(x=>x.name),['craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance'])
 assert.notEqual(f.calls[0].options.eventKey,record.steps.craft.eventKey)
 assert.equal(f.calls[2].options.claimOnly,true)
 assert.equal(result.steps.craft.result.craftPlanVersion,2)
 assert.equal(routineReport(result).resin,'120')
 assert.notEqual(result.steps.expedition.eventKey,record.steps.expedition.eventKey)
 assert.equal((await f.run(identity,{invocation:'fresh'})).replayed,true)
 await f.run(identity,{invocation:'next'})
 assert.deepEqual(f.calls.map(x=>x.name),['craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance','craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance'])
})

test('unconfirmed old commission does not block a new live craft and dispatch check',async()=>{
 const first=fixture({results:{daily:{status:'unknown',completed:false}}});const record=await first.run(identity,{invocation:'old'})
 const f=fixture({record});assert.equal((await f.run(identity,{invocation:'new'})).status,'completed');assert.deepEqual(f.calls.map(c=>[c.name,c.options.checkOnly]),Object.keys(ok).map(n=>[n,false]))
})

test('new trigger repeats all nine steps but duplicate delivery never does',async()=>{
 const f=fixture();await f.run(identity,{invocation:'first'});const old=structuredClone(f.record.steps)
 await f.run(identity,{invocation:'first'});assert.equal(f.calls.length,9)
 await f.run(identity,{invocation:'second'});assert.deepEqual(f.calls.slice(9).map(x=>x.name),['craft','expedition','daily','battlepass','mail','realmCoin','realmFetter','realmResin','balance'])
 for(const k of ['craft','expedition','daily'])assert.notEqual(f.record.steps[k].eventKey,old[k].eventKey)
 for(const k of ['realmCoin','realmFetter','realmResin'])assert.notEqual(f.record.steps[k].eventKey,old[k].eventKey)
 await f.run(identity,{invocation:'second'});assert.equal(f.calls.length,18)
})
test('unknown coin stops this round, not the next independent nine-step round',async()=>{
 const f=fixture({results:{realmCoin:{mode:'realm_coin',uid:identity.uid,status:'unknown',completed:false,claimed:0,purchased:0,mutationRequests:1}}})
 await f.run(identity,{invocation:'one'});assert.deepEqual(f.calls.map(c=>c.name),['craft','expedition','daily','battlepass','mail','realmCoin'])
 const g=fixture({record:f.record});assert.equal((await g.run(identity,{invocation:'two'})).status,'completed');assert.deepEqual(g.calls.map(c=>[c.name,c.options.checkOnly]),Object.keys(ok).map(n=>[n,false]))
})

test('uncertain mission XP stops before realm without replaying',async()=>{
 const f=fixture({results:{battlepass:{uid:identity.uid,mode:'battlepass',completed:false,status:'unknown',claimed:0,mutationRequests:1}}});const r=await f.run(identity)
 assert.equal(r.status,'pending');assert.deepEqual(f.calls.map(x=>x.name),['craft','expedition','daily','battlepass']);assert.equal(r.steps.battlepass.state,'pending')
})
test('stale mission game day stops instead of declaring success',async()=>{
 const f=fixture({results:{battlepass:{...ok.battlepass,day:'2026-12-03'}}});const r=await f.run(identity);assert.equal(r.status,'pending');assert.equal(r.steps.battlepass.result.completed,false)
})

test('historical completed seven-step journals remain readable, not silently rerun',async()=>{
 const f=fixture();await f.run(identity,{invocation:'old'});const record=structuredClone(f.record);record.version=2;delete record.steps.battlepass;delete record.steps.mail
 const g=fixture({record});const r=await g.run(identity,{recoveryOnly:true});assert.equal(r.status,'completed');assert.equal(g.calls.length,0)
})

test('multiple uncertain outcomes run only in bounded follow-up rounds',async()=>{
 const unknown={completed:false,status:'unknown'}
 const f=fixture({sessionFactory:()=>({canContinue:()=>true,close:async()=>{}}),results:{expedition:{...unknown,claimed:1,redispatched:0},battlepass:{...unknown,uid:identity.uid,mode:'battlepass',claimed:0,mutationRequests:1}}})
 const r=await f.run(identity)
 for(const name of ['expedition','battlepass']){
  const calls=f.calls.filter(x=>x.name===name);assert.equal(calls.length,3);assert.ok(calls.every(x=>!x.options.checkOnly));assert.equal(new Set(calls.map(x=>x.options.eventKey)).size,3);assert.equal(r.steps[name].state,'pending')
 }
 assert.equal(r.steps.balance.state,'done');assert.equal(r.status,'pending')
})
test('a failed balance read gets one bounded retry',async()=>{
 let reads=0
 const f=fixture({sessionFactory:()=>({canContinue:()=>true,close:async()=>{}}),results:{balance:()=>++reads===1?{uid:identity.uid,completed:false,status:'not_sent'}:ok.balance}})
 assert.equal((await f.run(identity)).status,'completed');assert.equal(reads,2)
})


test('pending mail, coin and weekly resin run in two further passes after balance',async()=>{
 const unknown={status:'unknown',completed:false,mutationRequests:1}
 const f=fixture({sessionFactory:()=>({canContinue:()=>true,close:async()=>{}}),results:{mail:unknown,realmCoin:unknown,realmResin:unknown}})
 const result=await f.run(identity)
 assert.deepEqual(f.calls.map(x=>x.name+(x.options.checkOnly?'?':'')),[...Object.keys(ok),'mail','realmCoin','realmResin','mail','realmCoin','realmResin'])
 for(const step of ['mail','realmCoin','realmResin']){
  const attempts=f.calls.filter(x=>x.name===step);assert.equal(new Set(attempts.map(x=>x.options.eventKey)).size,3);assert.ok(attempts.every(x=>x.options.freshCycle&&!x.options.checkOnly));assert.equal(result.steps[step].attempt,3)
 }
 assert.equal(result.status,'pending');assert.equal(result.steps.balance.state,'done');assert.match(result.steps.mail.message,/3 次/)
})

test('scheduled QQBot report uses only the subscription bot and preserves opaque target',async()=>{
 const x=appFixture(),old=globalThis.Bot,seen=[]
 try{
  const sub={selfId:'own',senderId:'own:opaque',groupId:'own:group-openid'}
  const record={uid:identity.uid,day:'2026-12-04',status:'completed',updatedAt:start,steps:{}}
  globalThis.Bot={own:{uin:'own',adapter:{id:'QQBot'},sdk:{sendGroupMessage(){}},pickGroup:id=>({sendMsg:async msg=>{seen.push([id,msg]);return {message_id:['ok'],error:[]}}})}}
  assert.equal(await x.schedulerOptions.sendReport(sub,record),true)
  assert.equal(seen.length,1);assert.equal(seen[0][0],sub.groupId);assert.equal(seen[0][1].type,'raw')
  globalThis.Bot.own.pickGroup=()=>({sendMsg:async()=>({message_id:[],error:[{code:1}]})})
  assert.equal(await x.schedulerOptions.sendReport(sub,record),false)
 }finally{globalThis.Bot=old}
})
