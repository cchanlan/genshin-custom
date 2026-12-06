import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {WebSocketServer} from 'ws'
import {expeditionIdentity,expeditionHelp,validExpeditionResult,expeditionResultText} from '../model/expedition.js'
import {runBalanceSession} from '../model/balanceTransport.js'
const uid='102515702',id='a'.repeat(64),user={qq:'42',getUid:()=>uid,getUidData:()=>({type:'ck',ltuid:'7'}),mysUsers:{7:{ltuid:7,ck:'ltuid=7;',getUids:()=>[uid]}}}
test('UID and CK gates never select another account',()=>{
 assert.match(expeditionIdentity({...user,getUid:()=>''},{user_id:42}).message,/#绑定uid.*#扫码登录/)
 assert.match(expeditionIdentity({...user,getUidData:()=>({type:'reg'})},{user_id:42}).message,/CK.*#扫码登录/)
 assert.match(expeditionIdentity(user,{user_id:42,at:43}).message,/不能替他人/)
 assert.equal(expeditionIdentity(user,{user_id:42}).uid,uid)
})
test('result validates same request and distinguishes partial stages',()=>{
 const r={uid,requestId:id,status:'completed',completed:true,claimed:3,redispatched:3,queried_at:new Date().toISOString()}
 assert.ok(validExpeditionResult(r,uid,id));assert.equal(validExpeditionResult({...r,redispatched:2},uid,id),false);assert.equal(validExpeditionResult(r,uid,'b'.repeat(64)),false)
 assert.ok(validExpeditionResult({...r,status:'partial',completed:false,redispatched:1},uid,id));assert.match(expeditionResultText(r),/原角色、原地点、原时长/)
})
for(const mode of ['expedition','expedition_status'])test('transport '+mode+' sends no long-term credentials',async()=>{
 const server=new WebSocketServer({host:'127.0.0.1',port:0});await new Promise(r=>server.once('listening',r));let start
 server.on('connection',ws=>ws.once('message',b=>{start=JSON.parse(b);ws.send(JSON.stringify({type:'ready',transport:mode==='expedition'?'udp-brotli-v1':'json'}));ws.send(JSON.stringify({type:'result',result:{completed:false,status:'not_sent'}}))}))
 try{await runBalanceSession({apiUrl:'http://127.0.0.1:'+server.address().port,uid,owner:'7',mode,requestId:id,credentials:{ck:'never-send-this',entry:{stoken:'never-send-this',mid:'never-send-this'}}});assert.equal(start.requestId,id);assert.equal(start.mode,mode);assert.equal(JSON.stringify(start).includes('never-send-this'),false)}finally{await new Promise(r=>server.close(r))}
})
const app=await fs.readFile(new URL('../apps/expedition.js',import.meta.url),'utf8');const method=app.slice(app.indexOf(' async expedition(){'),app.lastIndexOf('\n}'))
for(const kind of ['no_uid','no_ck','success'])test('handler '+kind,async()=>{
 let calls=0,replies=[];const selected=kind==='no_uid'?{...user,getUid:()=>''}:kind==='no_ck'?{...user,getUidData:()=>({type:'reg'})}:user
 const H=new Function('NoteUser','expeditionIdentity','expeditionHelp','runExpedition','expeditionResultText','return class {'+method+'}')({create:async()=>selected},expeditionIdentity,expeditionHelp,async o=>{calls++;assert.equal(o.uid,uid);return {message:'ok'}},r=>r.message)
 const h=new H();h.e={msg:kind==='help'?'#探索派遣帮助':'#探索派遣',user_id:42,message_id:'msg'};h.reply=async x=>{replies.push(x);return true};await h.expedition();assert.equal(calls,kind==='success'?1:0);assert.equal(replies.length,1)
})

test('only the action matches; help moved to gs help',()=>{const match=app.match(/reg:'([^']+)'/);assert.ok(match);const reg=new RegExp(match[1]);assert.ok(reg.test('#探索派遣'));assert.equal(reg.test('#探索派遣帮助'),false);assert.equal(reg.test('#探索派遣3'),false);assert.equal(reg.test('#探索派遣 @123'),false)})
