import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { BILI_PC_GAME_ID, BILI_PC_QR_CREATE, BILI_PC_QR_POLL, BILI_PC_COMBO_LOGIN,
  BiliPcQrError, createBiliPcQr, makeQrUrl, classifyBiliPcPoll, createBiliPcQrImage,
  waitForBiliPcQr, loginBiliPcGame, enterBiliPcGame, checkBiliPcApiReady, encryptBiliCredentialStore, decryptBiliCredentialStore, isSupportedChatContext, qrSessionKey,
  parseBiliPcLoginCommand, loadBiliPcAccessKey, saveBiliPcAccessKey, clearBiliPcAccessKey } from '../model/biliPcQrLogin.js'

const ticket = 'pc.synthetic-only-test-ticket'
const generated = () => ({ code: 0, ticket, redirect_url: 'https://game.bilibili.com/sdk/scanH5/', game_base_id: 105667 })
const response = value => ({ ok: true, text: async () => JSON.stringify(value) })

test('request creates official PC QR using game_id 4963 and emits expected Bilibili App route', async () => {
  let request
  const transaction = await createBiliPcQr({ fetchImpl: async (url, init) => { request = { url, init }; return response(generated()) } })
  assert.equal(request.url, BILI_PC_QR_CREATE)
  assert.equal(request.init.method, 'POST')
  assert.deepEqual(Object.fromEntries(request.init.body), { game_id: BILI_PC_GAME_ID })
  const url = new URL(transaction.qrUrl)
  assert.equal(url.origin, 'https://game.bilibili.com')
  assert.equal(url.pathname, '/sdk/scanH5/')
  assert.equal(url.searchParams.get('ticket'), ticket)
  assert.equal(url.searchParams.get('fromNative'), 'biligame://portal/auth/login/qrcode')
  assert.equal(url.searchParams.get('id'), '105667')
})

test('QR creation rejects an untrusted redirect before encoding', () => {
  for (const redirect_url of ['http://game.bilibili.com/sdk/scanH5/', 'https://elsewhere.invalid/sdk/scanH5/', 'https://user:pw@game.bilibili.com/sdk/scanH5/']) {
    assert.throws(() => makeQrUrl({ ...generated(), redirect_url }), BiliPcQrError)
  }
})

test('QR creation rejects non-PC ticket and invalid game entry id', () => {
  assert.throws(() => makeQrUrl({ ...generated(), ticket: 'android.fake' }), BiliPcQrError)
  assert.throws(() => makeQrUrl({ ...generated(), game_base_id: '../../' }), BiliPcQrError)
})

test('QR image renderer requests an ordinary PNG and enforces provider size limit', async () => {
  let seen
  const buffer = Buffer.from('PNG-test')
  const result = await createBiliPcQrImage(makeQrUrl(generated()).qrUrl, {
    QRCode: { toBuffer: async (url, options) => { seen = { url, options }; return buffer } },
  })
  assert.equal(result, buffer)
  assert.equal(seen.options.type, 'png')
  assert.equal(seen.options.width, 420)
  await assert.rejects(() => createBiliPcQrImage(makeQrUrl(generated()).qrUrl, {
    QRCode: { toBuffer: async () => Buffer.alloc(900000) },
  }), /二维码生成失败/)
})

test('poll stays pending until actual access_key exists; code 0 alone is not a login', () => {
  assert.deepEqual(classifyBiliPcPoll({ code: 122022 }), { state: 'waiting_scan' })
  assert.deepEqual(classifyBiliPcPoll({ code: 122021, message: '已扫码，请确认' }), { state: 'waiting_confirmation' })
  assert.deepEqual(classifyBiliPcPoll({ code: 122023 }), { state: 'expired' })
  assert.deepEqual(classifyBiliPcPoll({ code: 122024 }), { state: 'waiting_result' })
  assert.deepEqual(classifyBiliPcPoll({ code: 0, data: {} }), { state: 'unrecognized_success', code: 0 })
})

test('poll returns an access_key only from a recognized response field and rejects a different game', () => {
  const value = 'test_only_access_key_not_real'
  assert.equal(classifyBiliPcPoll({ code: 0, data: { access_key: value, game_id: '4963' } }).accessKey, value)
  assert.equal(classifyBiliPcPoll({ code: 122024, data: { accessKey: value } }).state, 'authorized')
  assert.equal(classifyBiliPcPoll({ code: 0, data: { accessKey: value } }).state, 'authorized')
  assert.deepEqual(classifyBiliPcPoll({ code: 0, game_id: '2270', access_key: value }), { state: 'wrong_game', code: 0 })
  assert.equal(classifyBiliPcPoll({ code: 0, data: { token: value } }).state, 'unrecognized_success')
})

test('poll sends only game_id and ticket and silently waits for scan/confirmation', async () => {
  const urls = [], states = []
  let now = 0, request = 0
  const fetchImpl = async (url, init) => {
    urls.push([url, Object.fromEntries(init.body)])
    request++
    return response(request === 1 ? { code: 122022 } : { code: 122021, message: '已扫码，请确认' })
  }
  const promise = waitForBiliPcQr({ transaction: { ticket }, fetchImpl, intervalMs: 1, timeoutMs: 4,
    now: () => now, sleepImpl: async ms => { now += ms }, onState: state => states.push(state) })
  await assert.rejects(promise, /等待时间已到/)
  assert.ok(urls.every(([url, fields]) => url === BILI_PC_QR_POLL && fields.game_id === '4963' && fields.ticket === ticket))
  assert.deepEqual(states, ['waiting_confirmation'])
})

test('poll never accepts a mismatched game or expires silently', async () => {
  await assert.rejects(() => waitForBiliPcQr({ transaction: { ticket }, timeoutMs: 10,
    fetchImpl: async () => response({ code: 122023 }), sleepImpl: async () => {} }), /二维码已过期/)
  await assert.rejects(() => waitForBiliPcQr({ transaction: { ticket }, timeoutMs: 10,
    fetchImpl: async () => response({ code: 0, access_key: 'test_only_access_key', game_id: '2270' }) }), /游戏不一致/)
})

test('channel exchange delegates to the shared API without a local channel key or worker', async () => {
  let request
  const result = await loginBiliPcGame('test_only_access_key_not_real', {
    device: 'a'.repeat(32), session: async options => {
      request = options
      return { completed: true, credential: { account_uid: '123456789', account_token: 'synthetic_combo_token', account_type: 14, device: options.device } }
    },
  })
  assert.equal(request.mode, 'bili_auth')
  assert.equal(request.biliAccessKey, 'test_only_access_key_not_real')
  assert.equal(result.openId, '123456789')
  assert.equal(result.accountType, 14)
  await assert.rejects(() => loginBiliPcGame('test_only_access_key_not_real', {
    device:'a'.repeat(32), session:async()=>({completed:false,code:'game_login_rejected',message:'授权未接受'}),
  }), {code:'game_login_rejected'})
  await assert.rejects(() => loginBiliPcGame('test_only_access_key_not_real', {
    device:'a'.repeat(32), session:async()=>({completed:true,credential:{}}),
  }), {code:'game_login_incomplete'})
})

test('API capability is checked before scanning and encrypted storage never exposes tokens', async () => {
  assert.equal(await checkBiliPcApiReady({session:async()=>({biliApiVersion:1,configured:true})}),true)
  for(const result of [{completed:false},{biliApiVersion:1,configured:false}]) {
    await assert.rejects(()=>checkBiliPcApiReady({session:async()=>result}),{code:'bili_api_unavailable'})
  }
  const encrypted = encryptBiliCredentialStore({accessKey:'test-only-access-key'},'test-only-storage-key')
  assert.equal(encrypted.includes('test-only-access-key'),false)
  assert.deepEqual(decryptBiliCredentialStore(encrypted,'test-only-storage-key'),{accessKey:'test-only-access-key'})
})

test('QR is delivered in the triggering private chat or QQ group, but not channel contexts', () => {
  assert.equal(isSupportedChatContext({ isPrivate: true, user_id: 'opaque-user-id' }), true)
  assert.equal(isSupportedChatContext({ message_type: 'private', user_id: 123 }), true)
  assert.equal(isSupportedChatContext({ isGroup: true, group_id: 'group-openid', user_id: 'openid-user' }), true)
  assert.equal(isSupportedChatContext({ group_openid: 'group-openid', user_id: 'openid-user' }), true)
  assert.equal(isSupportedChatContext({ isPrivate: true, user_id: 'x', guild_id: 'g', channel_id: 'c' }), false)
  assert.equal(isSupportedChatContext({ user_id: 'x' }), false)
  assert.equal(isSupportedChatContext({platform:'guild-channel',isGroup:true,group_id:'qg_demo-room'}),false)
  assert.equal(isSupportedChatContext({platform:'guild-private',isPrivate:true}),false)
})

test('session identity preserves QQBot OpenID and isolates each group context', () => {
  assert.equal(qrSessionKey({ self_id: 'bot:100', user_id: 'openid-ABC_xyz' }), '["bot:100","private","","openid-ABC_xyz"]')
  assert.equal(qrSessionKey({ self_id: 123, group_id: 'group-openid', user_id: 'openid-ABC_xyz' }), '["123","group","group-openid","openid-ABC_xyz"]')
  assert.notEqual(qrSessionKey({ self_id: 123, group_id: 'group-A', user_id: 'openid' }), qrSessionKey({ self_id: 123, group_id: 'group-B', user_id: 'openid' }))
  assert.equal(qrSessionKey({ self_id: 'bot', user_id: '' }), '')
})

test('cancelled poll does not make a network request', async () => {
  const controller = new AbortController(); controller.abort()
  let called = false
  await assert.rejects(() => waitForBiliPcQr({ transaction: { ticket }, signal: controller.signal,
    fetchImpl: async () => { called = true; return response({ code: 0, access_key: 'test_only_access_key' }) } }), /已取消/)
  assert.equal(called, false)
})

test('B服扫码指令支持重新扫码并保留原有别名',()=>{
 assert.deepEqual(parseBiliPcLoginCommand('#B服扫码登录'),{action:'start',force:false})
 assert.deepEqual(parseBiliPcLoginCommand('#原神B服扫码登录'),{action:'start',force:false})
 assert.deepEqual(parseBiliPcLoginCommand('#重新B服扫码登录'),{action:'start',force:true})
 assert.deepEqual(parseBiliPcLoginCommand('#原神重新B服扫码登录'),{action:'start',force:true})
 assert.deepEqual(parseBiliPcLoginCommand('#取消B服扫码登录'),{action:'cancel'})
 assert.equal(parseBiliPcLoginCommand('#B服扫码登录 额外参数'),null)
})

// A test must never read or write the installed plugin's private configuration or store.
async function isolatedLoginModule(root) {
 const dir=path.join(root,'plugins/genshin/model')
 await fs.mkdir(dir,{recursive:true})
 await fs.writeFile(path.join(root,'package.json'),'{"type":"module"}')
 for (const file of ['biliPcQrLogin.js','qqBotDelivery.js','gameOperationQueue.js','biliSession.js','biliApiClient.js','biliQrEncoder.js']) {
  await fs.copyFile(new URL('../model/'+file,import.meta.url),path.join(dir,file))
 }
 return pathToFileURL(path.join(dir,'biliPcQrLogin.js')).href
}

test('clean installation generates only local storage keys; cwd changes and legacy stores remain safe',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'bili-preflight-'))
 t.after(()=>fs.rm(root,{recursive:true,force:true}))
 const moduleUrl=await isolatedLoginModule(root)
 const env={...process.env}
 delete env.BILI_PC_APP_KEY
 delete env.BILI_PC_STORAGE_KEY
 const code=`import fs from 'node:fs'; import assert from 'node:assert/strict';
 import {checkBiliPcLoginReady as check,saveBiliPcAccessKey as save} from ${JSON.stringify(moduleUrl)};
 const file=new URL('../config/bili.pc.private.json',${JSON.stringify(moduleUrl)});
 const store=new URL('bili.pc.credentials.enc',file),key=new URL('bili.pc.storage.key',file);
 assert.equal(check(),true);assert.match(fs.readFileSync(key,'utf8'),/^[a-f0-9]{64}$/);
 assert.equal(fs.existsSync(file),false);
 save({selfId:'bot',userId:'openid'},'test-only-synthetic','500000099');
 const before=fs.readFileSync(store);assert.equal(check(),true);
 process.env.BILI_PC_STORAGE_KEY='test-wrong';
 assert.throws(check,{code:'storage_unavailable'});assert.deepEqual(fs.readFileSync(store),before);
 delete process.env.BILI_PC_STORAGE_KEY;
 fs.unlinkSync(key);assert.throws(check,{code:'storage_key_missing'});assert.deepEqual(fs.readFileSync(store),before);
 fs.writeFileSync(file,'{');assert.throws(check,{code:'config_invalid'});
 fs.writeFileSync(file,String.fromCharCode(0xfeff)+JSON.stringify({storage_key:'test-storage-key'}));
 fs.unlinkSync(store);assert.equal(check(),true);`
 const run=spawnSync(process.execPath,['--input-type=module','-e',code],{cwd:root,encoding:'utf8',env})
 assert.equal(run.status,0,run.stderr)
})

test('B服授权按 UID 隔离保存，兼容旧记录、子账号和统一余额队列',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'bili-credential-store-'))
 const moduleUrl=await isolatedLoginModule(root)
 const code=`import fs from 'node:fs';import crypto from 'node:crypto';
delete process.env.BILI_PC_STORAGE_KEY;
import {saveBiliPcAccessKey,loadBiliPcAccessKey,clearBiliPcAccessKey,queryBiliPcBalance,encryptBiliCredentialStore,decryptBiliCredentialStore} from ${JSON.stringify(moduleUrl)};
fs.mkdirSync('plugins/genshin/config',{recursive:true});
fs.writeFileSync('plugins/genshin/config/bili.pc.private.json',JSON.stringify({storage_key:'test-storage-key',credential_store:'store.enc'}));
const main={selfId:'9',userId:'2606138772'};
saveBiliPcAccessKey(main,'test_access_key_one','501616623');
saveBiliPcAccessKey(main,'test_access_key_two','507903604');
const one=loadBiliPcAccessKey(main,{uid:'501616623'}),two=loadBiliPcAccessKey(main,{uid:'507903604'}),missing=loadBiliPcAccessKey(main,{uid:'999999999'});
saveBiliPcAccessKey({selfId:'9',userId:'sub-account'},'test_access_key_sub','534293677');
const sub=loadBiliPcAccessKey({selfId:'9',userId:'main-account',loginUserId:'sub-account'},{uid:'534293677'});
clearBiliPcAccessKey(main,{uid:'501616623',accessKey:'test_access_key_one'});
const storageSecret=crypto.createHash('sha256').update('test-storage-key').digest();
const raw=decryptBiliCredentialStore(fs.readFileSync('store.enc','utf8'),storageSecret);
const legacyUser={selfId:'9',userId:'legacy-user'};
raw[crypto.createHash('sha256').update('9'+String.fromCharCode(0)+'legacy-user').digest('hex')]={accessKey:'legacy_access_key',gameUid:'',savedAt:1};
fs.writeFileSync('store.enc',encryptBiliCredentialStore(raw,storageSecret));
const legacyBefore=loadBiliPcAccessKey(legacyUser,{uid:'507903604'});
saveBiliPcAccessKey(legacyUser,'legacy_access_key','507903604');
const legacyAfter=loadBiliPcAccessKey(legacyUser,{uid:'507903604'});
let queued='';const balance=await queryBiliPcBalance({self_id:'9',user_id:'2606138772'},{uid:'507903604',runOperation:async(options,task)=>{queued=options.identity;return task()},login:async()=>({openId:'123456789',comboToken:'x'.repeat(40),accountType:14,device:'a'.repeat(32)}),enter:async()=>({completed:true,uid:'507903604',balances:{primogems:6,mora:1950,intertwined_fate:0,acquaint_fate:0}})});
console.log(JSON.stringify({one:one.accessKey,two:two.accessKey,missing,sub:sub.accessKey,firstCleared:loadBiliPcAccessKey(main,{uid:'501616623'}),secondStill:loadBiliPcAccessKey(main,{uid:'507903604'}).accessKey,legacyBefore:legacyBefore.accessKey,legacyAfter:legacyAfter.accessKey,queued,balance:balance.available}));`
 try {
  const run=spawnSync(process.execPath,['--input-type=module','-e',code],{cwd:root,encoding:'utf8'})
  assert.equal(run.status,0,run.stderr||run.stdout)
  const result=JSON.parse(run.stdout.trim().split(/\r?\n/).at(-1))
  assert.deepEqual(result,{one:'test_access_key_one',two:'test_access_key_two',missing:null,sub:'test_access_key_sub',firstCleared:null,secondStill:'test_access_key_two',legacyBefore:'legacy_access_key',legacyAfter:'legacy_access_key',queued:'gs:2606138772:507903604',balance:true})
 } finally { await fs.rm(root,{recursive:true,force:true}) }
})


test('confirmed but unbound authorization resumes only through login, never through another UID balance/routine',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'bili-pending-resume-'))
 t.after(()=>fs.rm(root,{recursive:true,force:true}))
 const moduleUrl=await isolatedLoginModule(root)
 const env={...process.env};delete env.BILI_PC_STORAGE_KEY;delete env.BILI_PC_APP_KEY
 const code=`import fs from 'node:fs';import assert from 'node:assert/strict';
 import {checkBiliPcLoginReady,saveBiliPcAccessKey as save,loadBiliPcAccessKey as load,clearBiliPcAccessKey as clear,loadBiliPcGameCredential,queryBiliPcBalance} from ${JSON.stringify(moduleUrl)};
 checkBiliPcLoginReady();
 const who={selfId:'bot:mine',userId:'openid-mine'};
 save(who,'synthetic_pending_one');
 assert.equal(load(who),null);assert.equal(load(who,{uid:'500000011'}),null);
 assert.equal(load(who,{includePending:true}).accessKey,'synthetic_pending_one');
 assert.equal(load(who,{uid:'500000011',includePending:true}).gameUid,'');
 assert.equal(load({selfId:'bot:other',userId:who.userId},{includePending:true}),null);
 assert.equal(load({selfId:who.selfId,userId:'openid-other'},{includePending:true}),null);
 await assert.rejects(()=>loadBiliPcGameCredential({...who,uid:'500000011'}),{code:'bili_access_missing'});
 const balance=await queryBiliPcBalance({self_id:who.selfId,user_id:who.userId},{uid:'500000011',login:()=>assert.fail('pending authorization must not enter UID-bound operations')});
 assert.equal(balance.available,false);
 save(who,'synthetic_bound_one','500000011');save(who,'synthetic_pending_two');
 assert.equal(load(who,{uid:'500000011'}).accessKey,'synthetic_bound_one');
 const file=new URL('../config/bili.pc.credentials.enc',${JSON.stringify(moduleUrl)}),before=fs.readFileSync(file);
 const resumed=load(who,{uid:'500000011',includePending:true});
 assert.equal(resumed.accessKey,'synthetic_pending_two');assert.equal(resumed.gameUid,'');
 assert.deepEqual(fs.readFileSync(file),before);
 clear(who,{uid:'500000011',accessKey:'synthetic_pending_two'});
 assert.equal(load(who,{uid:'500000011',includePending:true}).accessKey,'synthetic_bound_one');
 save(who,'synthetic_pending_three');save(who,'synthetic_pending_three','500000022');
 assert.equal(load(who,{includePending:true}).gameUid,'500000022');
 assert.equal(load(who,{uid:'500000011'}).accessKey,'synthetic_bound_one');
 assert.equal(load(who,{uid:'500000022'}).accessKey,'synthetic_pending_three');`
 const run=spawnSync(process.execPath,['--input-type=module','-e',code],{cwd:root,encoding:'utf8',env})
 assert.equal(run.status,0,run.stderr)
})
