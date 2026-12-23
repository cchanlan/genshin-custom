import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { WebSocketServer } from 'ws'
import { craftRule, craftHelp, parseCraftCount, craftIdentity, validCraftResult } from '../model/resinCraft.js'
import { runBalanceSession } from '../model/balanceTransport.js'
const uid='102515702',id='a'.repeat(64)
const user={qq:'42',getUid:()=>uid,getUidData:()=>({type:'ck',ltuid:'7'}),mysUsers:{7:{ltuid:7,ck:'ltuid=7;',getUids:()=>[uid]}}}
test('all requested spellings and strict integer amounts',()=>{
  for(const msg of ['#合成体力1','#合成体力+1','#合成体力 1','#合成体力 + 1'])assert.equal(parseCraftCount(msg),1)
  for(const msg of ['#合成体力','#合成体力0','#合成体力-1','#合成体力1.5','#合成体力6','#合成体力1abc','#合成体力01']){assert.match(msg,new RegExp(craftRule));assert.equal(parseCraftCount(msg),null)}
  assert.equal(parseCraftCount('#合成体力5'),5);assert.ok(craftHelp.includes('#合成体力+1'))
})
test('no UID prompts bind or scan; UID without CK prompts scan',()=>{
 assert.match(craftIdentity({...user,getUid:()=>''},{user_id:42}).message,/#绑定uid.*#扫码登录/)
 assert.match(craftIdentity({...user,getUidData:()=>({type:'reg'})},{user_id:42}).message,/CK.*#扫码登录/)
})
test('current UID never falls back to a different CK account',()=>{
 assert.match(craftIdentity({...user,getUid:()=> '100000001'},{user_id:42}).message,/#扫码登录/)
 assert.match(craftIdentity(user,{user_id:42,at:43}).message,/不能替他人/)
 assert.equal(craftIdentity(user,{user_id:42}).uid,uid)
})
test('stored UID resolves its own binding after current UID switches',()=>{
 const current='100000002'
 const multi={qq:'42',getUid:()=>current,getUidData:id=>String(id)===uid?{type:'ck',ltuid:'7'}:{type:'ck',ltuid:'8'},mysUsers:{7:{ltuid:7,ck:'ltuid=7;',getUids:()=>[uid]},8:{ltuid:8,ck:'ltuid=8;',getUids:()=>[current]}}}
 assert.equal(craftIdentity(multi,{user_id:42},uid).uid,uid)
 assert.equal(craftIdentity(multi,{user_id:42},uid).owner,'7')
 assert.equal(craftIdentity(multi,{user_id:42}).uid,current)
})
test('success requires matching operation and full count delta',()=>{
 const r={uid,count:3,requestId:id,status:'verified_success',completed:true,queried_at:new Date().toISOString(),before:{original_resin:200,crystal_core:4,mora:1000,condensed_resin:1},after:{original_resin:20,crystal_core:1,mora:700,condensed_resin:4}}
 assert.ok(validCraftResult(r,uid,3,id));assert.equal(validCraftResult(r,uid,1,id),false);assert.equal(validCraftResult({...r,after:{...r.after,condensed_resin:2}},uid,3,id),false)
})
for(const mode of ['craft','craft_status'])test('transport forwards count and operation id without long term credentials: '+mode,async()=>{
 const server=new WebSocketServer({host:'127.0.0.1',port:0});await new Promise(r=>server.once('listening',r));let start
 server.on('connection',ws=>ws.once('message',b=>{start=JSON.parse(b);ws.send(JSON.stringify({type:'ready',transport:mode==='craft'?'udp-brotli-v1':'json'}));ws.send(JSON.stringify({type:'result',result:{completed:false,status:'not_sent'}}))}))
 try{await runBalanceSession({apiUrl:'http://127.0.0.1:'+server.address().port,uid,owner:'7',mode,craftCount:3,requestId:id,credentials:{ck:'private-cookie',entry:{stoken:'private-stoken',mid:'private-mid'}}});assert.equal(start.count,3);assert.equal(start.requestId,id);assert.equal(start.mode,mode);assert.equal(JSON.stringify(start).includes('private-'),false)}finally{await new Promise(r=>server.close(r))}
})
const app=await fs.readFile(new URL('../apps/resinCraft.js',import.meta.url),'utf8')
const method=app.slice(app.indexOf('  async craft() {'),app.lastIndexOf('\n}'))
for(const kind of ['no_uid','no_ck','bad_count','success'])test('command handler '+kind+' uses the expected gate',async()=>{
 let invoked=0,replies=[];const selected=kind==='no_uid'?{...user,getUid:()=>''}:kind==='no_ck'?{...user,getUidData:()=>({type:'reg'})}:user
 const H=new Function('NoteUser','craftIdentity','parseCraftCount','craftHelp','craftResin','craftResultText','return class {'+method+'}')({create:async()=>selected},craftIdentity,parseCraftCount,craftHelp,async o=>{invoked++;assert.equal(o.count,2);return {status:'verified_success'}},()=> 'done')
 const h=new H();h.e={msg:kind==='bad_count'?'#合成体力6':'#合成体力+2',user_id:42,message_id:'msg'};h.reply=async x=>{replies.push(x);return true};await h.craft();assert.equal(invoked,kind==='success'?1:0);assert.ok(replies.length)
})

test('server success validates request identity without requiring inventory notifications',()=>{
 const r={uid,count:3,requestId:id,status:'server_confirmed',completed:true,queried_at:new Date().toISOString(),confirmation:{retcode:0,combineId:22007,count:3,productId:220007,unitCount:1}}
 assert.equal(validCraftResult(r,uid,3,id),true);assert.equal(validCraftResult({...r,confirmation:{...r.confirmation,count:1}},uid,3,id),false);assert.equal(validCraftResult(r,'100000001',3,id),false)
})
test('reconciliation requires explicit owner proof and matching inventory quantities',()=>{
 const r={uid,count:3,requestId:id,status:'reconciled_success',completed:true,queried_at:new Date().toISOString(),confirmation:{source:'owner_confirmation_and_inventory',uidVerified:true,count:3},before:{crystal_core:19,condensed_resin:2},after:{crystal_core:16,condensed_resin:5}}
 assert.equal(validCraftResult(r,uid,3,id),true);assert.equal(validCraftResult({...r,confirmation:{...r.confirmation,uidVerified:false}},uid,3,id),false);assert.equal(validCraftResult({...r,after:{crystal_core:19,condensed_resin:5}},uid,3,id),false)
})
