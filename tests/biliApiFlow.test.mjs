import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { WebSocketServer } from 'ws'
import { runBalanceSession, officialRequest } from '../model/balanceTransport.js'
import { enterBiliPcGame } from '../model/biliPcQrLogin.js'
const exec=promisify(execFile), source=new URL('../model/',import.meta.url)
const fakeCredential=device=>({account_uid:'123456789',account_token:'synthetic_combo_token',account_type:14,device})
async function copyModel(name,target,seen=new Set()) {
 if(seen.has(name))return
 seen.add(name)
 const text=await fs.readFile(new URL(name,source),'utf8')
 await fs.writeFile(path.join(target,name),text)
 for(const match of text.matchAll(/(?:from\s*|import\s*\()(['"])(\.\/[^'"]+\.js)\1/g))await copyModel(match[2].slice(2),target,seen)
}

test('public clean install: QR authorization, API exchange, UID discovery, local persistence and routine credentials',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'bili-public-install-'))
 const server=new WebSocketServer({host:'127.0.0.1',port:0});await new Promise(r=>server.once('listening',r))
 t.after(async()=>{for(const ws of server.clients)ws.terminate();await new Promise(r=>server.close(r));await fs.rm(root,{recursive:true,force:true})})
 const starts=[]
 server.on('connection',ws=>ws.once('message',raw=>{
  const m=JSON.parse(raw);starts.push(m)
  assert.equal(m.channel,'bilibili_pc')
  let result
  if(m.mode==='bili_info')result={completed:true,biliApiVersion:1,configured:true}
  else if(m.mode==='bili_auth')result={completed:true,credential:fakeCredential(m.device)}
  else if(m.mode==='bili_login')result={completed:true,uid:500000099,login_succeeded:true,balances:{primogems:6,mora:1950,intertwined_fate:0,acquaint_fate:0}}
  else if(m.mode==='routine_info')result={channel:'bilibili_pc',routineVersion:1}
  else assert.fail('unexpected mode '+m.mode)
  ws.send(JSON.stringify({type:'ready',transport:'json'}));ws.send(JSON.stringify({type:'result',result}))
 }))
 const model=path.join(root,'plugins/genshin/model'),config=path.join(root,'plugins/genshin/config')
 await fs.mkdir(model,{recursive:true});await fs.mkdir(config,{recursive:true})
 await fs.writeFile(path.join(root,'package.json'),'{"type":"module"}')
 await fs.symlink(fileURLToPath(new URL('../../../node_modules/',import.meta.url)),path.join(root,'node_modules'),'dir')
 await copyModel('biliPcQrLogin.js',model)
 await fs.mkdir(path.join(root,'plugins/genshin/defSet/bot'),{recursive:true})
 await fs.writeFile(path.join(root,'plugins/genshin/defSet/bot/balance.yaml'),'{}')
 await fs.writeFile(path.join(config,'bot.balance.yaml'),'apiUrl: http://127.0.0.1:'+server.address().port+'\nfallbackApiUrl: ""\n')
 const qrUrl=pathToFileURL(path.join(model,'biliPcQrLogin.js')).href
 const code=`import assert from 'node:assert/strict';import fs from 'node:fs';
 import * as q from ${JSON.stringify(qrUrl)};
 import {runBiliApiSession} from ${JSON.stringify(pathToFileURL(path.join(model,'biliApiClient.js')).href)};
 delete process.env.BILI_PC_APP_KEY;delete process.env.BILI_PC_STORAGE_KEY;
 assert.equal(q.checkBiliPcLoginReady(),true);await q.checkBiliPcApiReady();
 const qr=await q.createBiliPcQrImage('https://game.bilibili.com/sdk/scanH5/?ticket=pc.synthetic-test&id=105667');assert.ok(qr.length<900000);
 const game=await q.loginBiliPcGame('synthetic_access_key');
 const entered=await q.enterBiliPcGame({accountUid:game.openId,accountToken:game.comboToken,accountType:14,device:game.device,discoverUid:true});
 assert.equal(entered.uid,'500000099');
 q.saveBiliPcAccessKey({selfId:'bot:opaque',userId:'opaque-user'},'synthetic_access_key',entered.uid);
 const credential=await q.loadBiliPcGameCredential({selfId:'bot:opaque',userId:'opaque-user',uid:entered.uid});
 assert.equal(credential.account_type,14);
 const info=await runBiliApiSession({mode:'routine_info',uid:entered.uid,owner:'123456789',biliCredential:credential});
 assert.equal(info.channel,'bilibili_pc');
 assert.equal(fs.existsSync('plugins/genshin/config/bili.pc.private.json'),false);
 console.log(JSON.stringify({uid:entered.uid,stored:q.loadBiliPcAccessKey({selfId:'bot:opaque',userId:'opaque-user'},{uid:entered.uid}).gameUid}));`
 const result=await exec(process.execPath,['--input-type=module','-e',code],{cwd:root,timeout:15000})
 assert.deepEqual(JSON.parse(result.stdout.trim()),{uid:'500000099',stored:'500000099'})
 assert.deepEqual(starts.map(m=>m.mode),['bili_info','bili_auth','bili_login','bili_auth','routine_info'])
 const login=starts.find(m=>m.mode==='bili_login')
 assert.equal(login.discoverUid,true);assert.equal(login.uid,'0')
 assert.equal(login.credential.account_uid,'123456789')
 assert.equal('access_key' in login.credential,false)
 const serialized=await fs.readFile(path.join(config,'bili.pc.credentials.enc'),'utf8')
 assert.equal(serialized.includes('synthetic_access_key'),false)
 assert.equal(serialized.includes('synthetic_combo_token'),false)
})

test('pre-cancelled API calls open no connection, and active cancellation closes the socket',async t=>{
 const server=new WebSocketServer({host:'127.0.0.1',port:0});await new Promise(r=>server.once('listening',r))
 t.after(async()=>{for(const ws of server.clients)ws.terminate();await new Promise(r=>server.close(r))})
 const apiUrl='ws://127.0.0.1:'+server.address().port
 let connections=0
 const cancelled=new AbortController();cancelled.abort()
 server.on('connection',ws=>{connections++;ws.once('message',()=>cancelledActive.abort())})
 const early=await runBalanceSession({apiUrl,mode:'bili_info',signal:cancelled.signal})
 assert.equal(early.code,'cancelled');assert.equal(connections,0)
 const cancelledActive=new AbortController()
 const active=await runBalanceSession({apiUrl,mode:'bili_info',channel:'bilibili_pc',signal:cancelledActive.signal})
 assert.equal(active.code,'cancelled');assert.equal(connections,1)
})

test('binding requires an explicit successful login and the exact requested game UID',async()=>{
 const options={accountUid:'123456789',accountToken:'synthetic_combo_token',accountType:14,device:'a'.repeat(32),uid:'500000099'}
 await assert.rejects(()=>enterBiliPcGame({...options,session:async()=>({completed:true,uid:500000099})}),{code:'game_login_incomplete'})
 await assert.rejects(()=>enterBiliPcGame({...options,session:async()=>({completed:true,login_succeeded:true,uid:500000088})}),{code:'game_uid_mismatch'})
})

test('B dispatch uses the same strictly allowlisted client-egress HTTP path',()=>{
 assert.equal(officialRequest({url:'https://cnqddispatch.yuanshen.com/query_cur_region',method:'GET'},{},new Map()).url.hostname,'cnqddispatch.yuanshen.com')
 for(const url of ['https://cnqddispatch.yuanshen.com.evil.invalid/query_cur_region','http://cnqddispatch.yuanshen.com/query_cur_region','https://127.0.0.1/query_cur_region']) {
  assert.throws(()=>officialRequest({url,method:'GET'},{},new Map()))
 }
})