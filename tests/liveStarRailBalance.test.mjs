import { isOtherUserMention, linkedScanId } from '../model/queryIdentity.js'
import { readGameCredentials, isLoginUserId } from '../model/gameCredentials.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import YAML from 'yaml'
import { validResourceBalances, validStarRailCache } from '../model/balanceValidation.js'
import { createGameOperationQueue } from '../model/gameOperationQueue.js'
import { pruneEntries, setBoundedEntry, trimMap } from '../model/boundedMap.js'

// Real files, validation, memory bound and queue. Account storage and game transport are isolated.
const raw = await fs.readFile(new URL('../model/liveStarRailBalance.js', import.meta.url), 'utf8')
const source = raw.replace(/^import .*$/gm, '').replace(/export /g, '')
const uid = '100000001', owner = '7', identity = owner + ':' + uid
const memoryKey = Symbol.for('genshin.starrail.balance.cache.v1')
const snapshot = (jade = 160, age = 0) => ({ uid, completed: true, queried_at: new Date(Date.now() - age).toISOString(), balances: { stellar_jade: jade, star_rail_pass: 0, star_rail_special_pass: 2 } })
const record = (age = 0) => ({ uid, identity, at: Date.now() - age, value: { available: true, cached: false, uid, stellarJade: '160', normalPass: '0', specialPass: '2', gemWishes: '1', wishes: '3', timestamp: '12/01 12:00' } })
globalThis.logger ||= { warn() {} }
async function harness(fn) {
  const cwd = process.cwd(), temp = await fs.mkdtemp(path.join(os.tmpdir(), 'stellar-cache-'))
  process.chdir(temp)
  delete globalThis[memoryKey]
  const entryFile = path.resolve('plugins/xiaoyao-cvs-plugin/data/yaml/42.yaml')
  const cacheFile = path.resolve('data/SR_NoteData/live-balance-cache', crypto.createHash('sha256').update(uid).digest('hex') + '.json')
  await fs.mkdir(path.dirname(entryFile), { recursive: true })
  await fs.writeFile(entryFile, YAML.stringify({ [uid]: { stoken: 'test-ticket', mid: 'test-mid', stuid: owner } }))
  const mys = { ltuid: owner, ck: 'test-cookie', device: 'test-device', getUids: () => [uid] }
  const user = { qq: '42', getCkUid: () => uid, getUidData: value => value === uid ? { type: 'ck', ltuid: owner } : undefined, mysUsers: { [owner]: mys } }
  const queue = createGameOperationQueue({ maxWaitMs: 1000 }), calls = [], replies = []
  let apiUrl = 'https://example.invalid', reply = () => snapshot(), account = () => user, entryReads = 0, warningReply = true
  const credentials = options => { entryReads++; return readGameCredentials(options) }
  const e = { user_id: '42', reply: async message => { replies.push(message); return warningReply } }
  const create = () => new Function('isOtherUserMention','linkedScanId','isLoginUserId','readGameCredentials','fs','crypto','path','NoteUser','YAML','runBalanceSession','validResourceBalances','validStarRailCache','getBalanceConfig','runGameOperation','findGameOperation','pruneEntries','setBoundedEntry','trimMap', source + '\nreturn getLiveStarRailBalance')(
    isOtherUserMention, linkedScanId, isLoginUserId, credentials, fs, crypto, path, { create: async () => account() }, YAML, async options => { calls.push(options); return reply(options) }, validResourceBalances, validStarRailCache, () => ({ apiUrl }), queue.run, queue.find, pruneEntries, setBoundedEntry, trimMap)
  const save = async value => { await fs.mkdir(path.dirname(cacheFile), { recursive: true }); await fs.writeFile(cacheFile, JSON.stringify(value)) }
  try {
    await fn({ run: create(), reload: () => { delete globalThis[memoryKey]; return create() }, e, user, calls, replies, queue, save, cacheFile, entryFile,
      entryReads: () => entryReads, setReply: value => { reply = value }, setAccount: value => { account = value }, disableApi: () => { apiUrl = '' }, failWarning: () => { warningReply = false } })
  } finally {
    process.chdir(cwd)
    delete globalThis[memoryKey]
    await fs.rm(temp, { recursive: true, force: true })
  }
}
test('first success persists and ordinary reads reuse the same snapshot', () => harness(async ({ run, e, calls, replies, cacheFile }) => {
  const result = await run(e, uid)
  assert.equal(result.available, true)
  assert.equal(result.stellarJade, '160')
  const before = await fs.readFile(cacheFile, 'utf8')
  const cached = await run(e, uid)
  assert.equal(cached.cached, true)
  assert.match(cached.message, /\*更新星琼/)
  assert.equal(calls.length, 1)
  assert.equal(replies.length, 1)
  assert.equal(await fs.readFile(cacheFile, 'utf8'), before)
}))
for (const age of [3600000, 30 * 86400000]) test('old cache survives simulated process restart, age=' + age, () => harness(async ({ reload, e, save, calls, entryFile, entryReads, disableApi }) => {
  await save(record(age))
  await fs.unlink(entryFile)
  disableApi()
  const result = await reload()(e, uid)
  assert.equal(result.cached, true)
  assert.equal(result.stellarJade, '160')
  assert.equal(calls.length, 0)
  assert.equal(entryReads(), 0)
}))
for (const age of [0, 30 * 86400000]) test('explicit update bypasses any cache age=' + age, () => harness(async ({ run, e, save, calls, replies, cacheFile, setReply }) => {
  await save(record(age))
  setReply(() => snapshot(320))
  const result = await run(e, uid, { forceRefresh: true })
  assert.equal(result.cached, false)
  assert.equal(result.stellarJade, '320')
  assert.equal(calls.length, 1)
  assert.match(replies[0], /正在更新/)
  assert.equal(JSON.parse(await fs.readFile(cacheFile, 'utf8')).value.stellarJade, '320')
}))
for (const outcome of ['failure', 'exception', 'negative', 'fraction', 'wrong_uid', 'stale', 'incomplete']) test('update preserves old file on ' + outcome, () => harness(async ({ run, e, save, cacheFile, setReply }) => {
  await save(record(86400000))
  const before = await fs.readFile(cacheFile, 'utf8')
  setReply(() => {
    if (outcome === 'exception') throw Error('isolated failure')
    if (outcome === 'failure') return { completed: false, message: '测试失败' }
    const value = snapshot()
    if (outcome === 'negative') value.balances.stellar_jade = -1
    if (outcome === 'fraction') value.balances.stellar_jade = 1.5
    if (outcome === 'wrong_uid') value.uid = '100000002'
    if (outcome === 'stale') value.queried_at = new Date(Date.now() - 600000).toISOString()
    if (outcome === 'incomplete') value.completed = false
    return value
  })
  const result = await run(e, uid, { forceRefresh: true })
  assert.equal(result.available, true)
  assert.equal(result.cached, true)
  assert.equal(result.stale, true)
  assert.equal(result.stellarJade, '160')
  assert.match(result.message, /显示上次余额/)
  assert.equal(await fs.readFile(cacheFile, 'utf8'), before)
}))
for (const condition of ['no_credentials', 'api_disabled', 'warning_failed']) test('update safely keeps cached data when ' + condition, () => harness(async ({ run, e, save, entryFile, disableApi, failWarning, calls }) => {
  await save(record())
  if (condition === 'no_credentials') await fs.unlink(entryFile)
  if (condition === 'api_disabled') disableApi()
  if (condition === 'warning_failed') failWarning()
  const result = await run(e, uid, { forceRefresh: true })
  assert.equal(result.cached, true)
  assert.equal(result.stale, true)
  assert.equal(calls.length, 0)
}))
test('failure without a cache does not invent a zero balance', () => harness(async ({ run, e, setReply }) => {
  setReply(() => ({ completed: false }))
  const result = await run(e, uid)
  assert.equal(result.available, false)
  assert.equal(result.stellarJade, undefined)
}))
test('cooldown blocks another update while ordinary query still reads old cache', () => harness(async ({ run, e, save, setReply, calls }) => {
  await save(record())
  setReply(() => ({ completed: false }))
  await run(e, uid, { forceRefresh: true })
  const retry = await run(e, uid, { forceRefresh: true })
  assert.match(retry.message, /稍后再试/)
  const cached = await run(e, uid)
  assert.equal(cached.cached, true)
  assert.equal(cached.stale, undefined)
  assert.equal(calls.length, 1)
}))
test('ordinary cache query returns while explicit update is still pending', () => harness(async ({ run, e, save, setReply, calls }) => {
  await save(record())
  let release, started
  const ready = new Promise(resolve => { started = resolve })
  setReply(() => { started(); return new Promise(resolve => { release = resolve }) })
  const pending = run(e, uid, { forceRefresh: true })
  await ready
  const cached = await run(e, uid)
  assert.equal(cached.cached, true)
  assert.equal(cached.stellarJade, '160')
  release(snapshot(320))
  assert.equal((await pending).stellarJade, '320')
  assert.equal(calls.length, 1)
}))
test('concurrent updates merge into one transport call', () => harness(async ({ run, e, save, setReply, calls }) => {
  await save(record())
  let release, started
  const ready = new Promise(resolve => { started = resolve })
  setReply(() => { started(); return new Promise(resolve => { release = resolve }) })
  const first = run(e, uid, { forceRefresh: true })
  await ready
  const second = run(e, uid, { forceRefresh: true })
  await new Promise(resolve => setTimeout(resolve, 20))
  release(snapshot(320))
  assert.equal((await first).stellarJade, '320')
  assert.equal((await second).stellarJade, '320')
  assert.equal(calls.length, 1)
}))
for (const change of ['owner', 'uid', 'corrupt']) test('ordinary query rejects invalid cache: ' + change, () => harness(async ({ run, e, save, calls, entryFile }) => {
  const old = record()
  if (change === 'owner') old.identity = '8:' + uid
  if (change === 'uid') old.uid = '100000002'
  if (change === 'corrupt') old.value.stellarJade = 'invalid'
  await save(old)
  await fs.unlink(entryFile)
  const result = await run(e, uid)
  assert.equal(result.available, false)
  assert.equal(calls.length, 0)
}))
test('mentioning another sender cannot read or refresh a saved balance', () => harness(async ({ run, e, save, calls }) => {
  await save(record())
  for (const forceRefresh of [false, true]) assert.equal((await run({ ...e, at: '43' }, uid, { forceRefresh })).available, false)
  assert.equal(calls.length, 0)
}))
test('changed binding while queued cannot return the former account cache', () => harness(async ({ run, e, save, queue, setAccount, user, calls }) => {
  await save(record())
  let release, started
  const ready = new Promise(resolve => { started = resolve })
  const blocker = queue.run({ identity: 'sr:' + identity, kind: 'other-operation' }, () => { started(); return new Promise(resolve => { release = resolve }) })
  await ready
  const pending = run(e, uid, { forceRefresh: true })
  while (!queue.state.waiting.length) await new Promise(resolve => setTimeout(resolve, 5))
  setAccount(() => ({ ...user, mysUsers: {} }))
  release({})
  await blocker
  const result = await pending
  assert.equal(result.available, false)
  assert.match(result.message, /绑定或登录状态已变更/)
  assert.equal(calls.length, 0)
}))

test('官机子账号扫码的星琼查询贯穿真实凭据读取与队列重验，不替其他成员查询',()=>harness(async ({run,e,entryFile,calls})=>{
  const actor='qg_ABC0123456789DEF', self='bot-local'; Object.assign(e,{user_id:actor,originalUserId:actor,mainUserId:'42',self_id:self,at:self,atBot:true})
  await fs.rename(entryFile,path.join(path.dirname(entryFile),actor+'.yaml'))
  const result=await run(e,uid); assert.equal(result.available,true); assert.equal(calls.length,1)
  e.at='qg_other'; const denied=await run(e,uid,{forceRefresh:true}); assert.equal(denied.available,false); assert.equal(calls.length,1)
}))
