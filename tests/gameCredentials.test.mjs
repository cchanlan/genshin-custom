import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import YAML from 'yaml'
import { readGameCredentials, isLoginUserId } from '../model/gameCredentials.js'
import { eventUserId } from '../model/queryIdentity.js'

const args = { userId: '42', uid: '102515702', owner: '7', game: 'gs', ck: 'ltuid_v2=7;ltmid_v2=test-mid;ltoken_v2=fresh-ltoken;' }
const entry = { uid: args.uid, userId: '42', stuid: '7', stoken: 'v2_test-ticket', mid: 'test-mid', ltoken: 'fresh-ltoken' }
const profile = () => ({ user: { qq: '42' }, profile: { id: 1 }, enabled: false,
  account: { ltuid: '7', stuid: '7', stoken: 'v2_lotus-ticket', mid: 'test-mid', ltoken: 'fresh-ltoken',
    cookie: args.ck, game_roles: { gs: [{ uid: args.uid }], sr: [{ uid: '100000002' }] } } })
async function harness(fn) {
  const cwd = process.cwd(), tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'game-credentials-'))
  process.chdir(tmp)
  const write = async (file, value) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : YAML.stringify(value)) }
  const legacy = async (value = entry) => write('plugins/xiaoyao-cvs-plugin/data/yaml/42.yaml', { [args.uid]: value })
  const lotus = async (value = profile(), name = 'renamed-login', file = '42.yaml') => {
    await write(`plugins/${name}/package.json`, JSON.stringify({ name: 'lotus-plugin' }))
    const target = `plugins/${name}/data/users/${file}`
    await write(target, value)
    return target
  }
  try { await fn({ legacy, lotus, write, read: options => readGameCredentials({ ...args, ...options }) }) }
  finally { process.chdir(cwd); await fs.rm(tmp, { recursive: true }) }
}

test('upstream Xiaoyao format keeps game UID separate from passport owner', () => harness(async ({ legacy, read }) => {
  await legacy(); assert.deepEqual(await read(), { stuid: '7', stoken: entry.stoken, mid: entry.mid, ltoken: entry.ltoken })
}))
test('Xiaoyao game UID and passport owner stay separate while carrying exact-UID device data', () => harness(async ({ legacy, read }) => {
  await legacy({ ...entry, region: 'prod_gf_cn', device_id: '11111111-2222-4333-8444-555555555555', device_fp: '38d81cb9911ed' })
  const selected = await read({ game: 'sr', uid: args.uid })
  assert.equal(selected.stuid, args.owner)
  assert.equal(selected.device_id, '11111111-2222-4333-8444-555555555555')
  assert.equal(selected.device_fp, '38d81cb9911ed')
}))

test('Lotus login works without Xiaoyao and regardless of install name or schedule enabled flag', () => harness(async ({ lotus, read }) => {
  await lotus(); assert.equal((await read()).stoken, 'v2_lotus-ticket')
}))
test('Lotus numbered profile selects the matching game role, not default/current UID', () => harness(async ({ lotus, read }) => {
  const a = profile(); a.account.game_roles.gs = [{ uid: '199999999' }]; await lotus(a)
  const b = profile(); b.profile.id = 3; b.account.current_uid = { gs: '199999999' }; await lotus(b, 'renamed-login', '42-3.yaml')
  assert.equal((await read()).stuid, '7')
}))
test('Star Rail roles are read from their own game list', () => harness(async ({ lotus, read }) => {
  await lotus(); assert.ok(await read({ uid: '100000002', game: 'sr' })); assert.equal(await read({ uid: '100000002', game: 'gs' }), null)
}))
test('legacy mid can come from the current same-owner v2 Cookie', () => harness(async ({ legacy, read }) => {
  const value = { ...entry }; delete value.mid; await legacy(value); assert.equal((await read()).mid, 'test-mid')
}))
test('Lotus stoken_cookie and v2 Cookie fields are supported', () => harness(async ({ lotus, read }) => {
  const value = profile(); delete value.account.stoken; delete value.account.mid; delete value.account.ltoken
  value.account.stoken_cookie = 'stuid=7;stoken=v2_cookie-ticket;mid=test-mid;'
  await lotus(value); assert.equal((await read()).stoken, 'v2_cookie-ticket')
}))
for (const [name, change] of [
  ['other QQ', p => { p.user.qq = '43' }],
  ['other passport', p => { p.account.stuid = '8' }],
  ['conflicting account ID', p => { p.account.cookie = 'ltuid=8;' }],
  ['other mid', p => { p.account.mid = 'other-mid' }],
  ['wrong UID', p => { p.account.game_roles.gs = [{ uid: '199999999' }] }],
  ['wrong profile ID', p => { p.profile.id = 2 }],
  ['missing Cookie', p => { delete p.account.cookie }],
  ['missing token', p => { delete p.account.stoken }],
  ['header injection', p => { p.account.stoken = 'token\r\nCookie: secret' }],
]) test('Lotus rejects ' + name, () => harness(async ({ lotus, read }) => { const p = profile(); change(p); await lotus(p); assert.equal(await read(), null) }))
for (const [name, change] of [
  ['passport', { stuid: '8' }], ['QQ', { userId: '43' }], ['UID', { uid: '199999999' }],
]) test('Xiaoyao rejects mismatched ' + name, () => harness(async ({ legacy, read }) => { await legacy({ ...entry, ...change }); assert.equal(await read(), null) }))
test('never reads another QQ profile or archived file', () => harness(async ({ lotus, read }) => {
  await lotus(profile(), 'renamed-login', '43.yaml'); await lotus(profile(), 'renamed-login', '42.yaml.bak'); assert.equal(await read(), null)
}))
test('fresh matching Lotus Cookie wins even if stale Xiaoyao file was recently touched', () => harness(async ({ lotus, legacy, read }) => {
  const file = await lotus(); await fs.utimes(file, new Date(1000), new Date(1000))
  await legacy({ ...entry, ltoken: 'old-ltoken' }); assert.equal((await read()).stoken, 'v2_lotus-ticket')
}))
test('fresh matching Xiaoyao Cookie wins over an old Lotus login', () => harness(async ({ lotus, legacy, read }) => {
  await legacy(); const p = profile(); p.account.cookie = 'ltuid=7;ltoken=old-ltoken;'; p.account.ltoken = 'old-ltoken'; await lotus(p)
  assert.equal((await read()).stoken, entry.stoken)
}))
test('malformed optional profile is ignored without exposing credential text', () => harness(async ({ lotus, legacy, read }) => {
  await lotus('account: [token-secret'); await legacy(); assert.equal((await read()).stoken, entry.stoken)
}))
test('deleted/rotated credentials are re-read before use without a stale memory cache', () => harness(async ({ lotus, read }) => {
  const file = await lotus(); assert.ok(await read()); const p = profile(); p.account.stoken = 'v2_rotated'; await lotus(p)
  assert.equal((await read()).stoken, 'v2_rotated'); await fs.rm(file); assert.equal(await read(), null)
}))
test('rejects path traversal and conflicting bound Cookie identity', () => harness(async ({ legacy, read }) => {
  await legacy(); assert.equal(await read({ userId: '../42' }), null); assert.equal(await read({ ck: 'ltuid=8;' }), null)
}))

test('ctrlcvs 旧单条、同 UID 与同通行证校验，绝不借另一角色的扫码', () => harness(async ({ write, read }) => {
  const file = 'plugins/xiaoyao-cvs-plugin/data/yaml/42.yaml'
  await write(file, { ...entry, region: 'cn_gf01' }); assert.equal((await read()).stoken, entry.stoken)
  assert.equal(await read({ game: 'sr' }), null)
  for (const wrong of [{ uid:'100000002' }, { userId:'43' }, { stuid:'8' }]) {
    await write(file, { ...entry, ...wrong }); assert.equal(await read(), null)
  }
}))
test('QQBot 的群、频道、Windows 标识按原名读，已证实绑定时才提供子账号查找键', () => harness(async ({ write, read }) => {
  const open = '0123456789ABCDEF0123456789ABCDEF'
  for (const actor of ['qg_' + open, 'Bot42!' + open, 'Bot42\uf03a' + open, ...(process.platform === 'win32' ? [] : ['Bot42:' + open])]) {
    await write(`plugins/xiaoyao-cvs-plugin/data/yaml/${actor}.yaml`, { [args.uid]: { ...entry, userId:actor } })
    assert.equal((await read({ userId:actor })).stuid, '7'); assert.equal(await read(), null)
    assert.equal((await read({ loginUserId:actor })).stuid, '7'); assert.equal(await read({ loginUserId:actor, owner:'8' }), null)
  }
  assert.equal(isLoginUserId('Bot42:' + open, 'win32'), false)
  assert.equal(isLoginUserId('Bot42!' + open, 'win32'), true)
  assert.equal(isLoginUserId('Bot42\uf03a' + open, 'win32'), true)
  for (const key of ['../42', 'x/y', 'x\\y', 'x::y', 'x.yaml', 'x\n', 'x'.repeat(181)]) assert.equal(isLoginUserId(key), false)
}))
test('ctrlcvs v2 CK 双写 ltoken 前缀仅用于挑选本人当前扫码，缺 mid 不向未确认属主的 CK 补', () => harness(async ({ legacy, lotus, read }) => {
  await legacy(); const p=profile(); p.account.ltoken='older'; p.account.cookie='ltuid=7;ltoken=older;'; await lotus(p)
  assert.equal((await read({ ck:'ltuid_v2=7;ltoken_v2=ltoken=fresh-ltoken;' })).stoken, entry.stoken)
  await legacy({ ...entry, mid:undefined }); assert.equal(await read({ ck:'ltmid_v2=test-mid;', game:'sr' }), null)
}))

test('官机自定义标识保留原名，兼容分隔符并禁止路径与控制字符', () => {
  for (const prefix of ['官机.1', '官机(一)', '官机+1', '官 机', 'bot[1]', 'bot{1}', 'bot$1', 'bot^1']) {
    for (const sep of [':', '!', '\uf03a']) assert.equal(isLoginUserId(prefix + sep + 'OPENID_123-456', 'linux'), true)
    assert.equal(isLoginUserId(prefix + '!OPENID_123-456', 'win32'), true)
    assert.equal(isLoginUserId(prefix + '\uf03aOPENID_123-456', 'win32'), true)
    assert.equal(isLoginUserId(prefix + ':OPENID_123-456', 'win32'), false)
  }
  assert.equal(isLoginUserId('Bot42!OPENID_123-456', 'linux'), true)
  assert.equal(isLoginUserId('Bot42!OPENID_123-456', 'win32'), true)
  assert.equal(isLoginUserId('Bot42|OPEN_ID', 'linux'), true)
  assert.equal(isLoginUserId('Bot42|OPEN_ID', 'win32'), false)
  assert.equal(isLoginUserId('Bot42:ID:extra', 'linux'), false)
  assert.equal(isLoginUserId('x:bad.id', 'linux'), false)
  for (const actor of ['', '.', '..', '../42', 'x/y:ID', 'x\\y:ID', 'x::ID', 'x!',
    'x\n:ID', 'x\r:ID', 'x\0:ID', 'x\u007f:ID', 'x\u202e:ID', 'x\u2028:ID', 'x\ud800:ID',
    '.:ID', '..:ID', ' bot:ID', 'bot :ID', 'bot.:ID', 'x.yaml', 'x:bad.id',
    'x'.repeat(181), '官'.repeat(60)+':ID', '[object Object]']) {
    assert.equal(isLoginUserId(actor, 'linux'), false, JSON.stringify(actor))
  }
  for (const actor of ['x*:ID','x?:ID','x|:ID','x<:ID','x>:ID','x":ID']) assert.equal(isLoginUserId(actor,'win32'), false, actor)
  for (const actor of ['con','PRN','aux','NUL','com1','LPT9']) assert.equal(isLoginUserId(actor,'win32'), false)
  assert.equal(isLoginUserId('x'.repeat(177)+':ID','linux'), true)
  assert.equal(isLoginUserId(42), true); assert.equal(isLoginUserId(1.5), false)
  for (const actor of [null,undefined,{},42n]) assert.equal(isLoginUserId(actor),false)
})

test('官机事件缺少顶层 user_id 时从 sender/author 读取原标识', () => {
  assert.equal(eventUserId({ sender: { user_id: 'Bot42!OPENID' } }), 'Bot42!OPENID')
  assert.equal(eventUserId({ sender: { member_openid: 'OPENID_123' } }), 'OPENID_123')
  assert.equal(eventUserId({ user_id: 'Bot42!OPENID', sender: { user_openid: 'other' } }), 'Bot42!OPENID')
  assert.equal(eventUserId({ user_id: '[object Object]', author: { id: 'OPENID_456' } }), 'OPENID_456')
})

test('官机特殊前缀精确匹配Lotus档名，正则元字符不会读相似账号档案', () => harness(async ({lotus,read}) => {
  const sep=process.platform==='win32'?'\uf03a':':'
  for(const prefix of ['官机.1', '官机(一)', '官机+1', 'bot[1]', 'bot$1', 'bot^1']) {
    const actor=prefix+sep+'OPENID'
    const own=profile();own.user.qq=actor
    await lotus(own,'renamed-login',actor+'.yaml')
    assert.equal((await read({userId:actor})).stoken,'v2_lotus-ticket')
    assert.equal((await read({loginUserId:actor})).stuid,'7')
    assert.equal(await read({userId:actor,owner:'8'}),null)
    assert.equal(await read({userId:actor,uid:'199999999'}),null)
    assert.equal(await read({userId:actor,ck:'ltuid=7;ltmid_v2=other-mid;'}),null)
  }
  const actor='exact.1'+sep+'OPENID', own=profile();own.user.qq=actor
  await lotus(own,'renamed-login','exactX1'+sep+'OPENID.yaml')
  assert.equal(await read({userId:actor}),null)
  own.profile.id=2
  await lotus(own,'renamed-login',actor+'-2.yaml')
  assert.equal((await read({userId:actor})).stoken,'v2_lotus-ticket')
  assert.equal(await read({userId:'exactX1'+sep+'OPENID'}),null)
}))
