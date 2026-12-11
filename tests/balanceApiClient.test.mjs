import { readGameCredentials, isLoginUserId } from '../model/gameCredentials.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import YAML from 'yaml'
import { validResourceBalances } from '../model/balanceValidation.js'
import { createGameOperationQueue } from '../model/gameOperationQueue.js'
import { pruneEntries } from '../model/boundedMap.js'

// Real cache files, validation and queue; only the remote game transport is isolated.
const raw = await fs.readFile(new URL('../model/balanceApiClient.js', import.meta.url), 'utf8')
const source = raw.replace(/^import .*$/gm, '').replace(/export /g, '')
const args = { uid: '100000001', owner: '7', userId: '42', ck: 'ltuid=7;' }
const runtime = Symbol.for('genshin.balance.api.runtime.v1')
const snapshot = (age = 0, primogems = 160) => ({
  owner: args.owner, uid: Number(args.uid), completed: true, primary_store_snapshot_seen: true,
  queried_at: new Date(Date.now() - age).toISOString(),
  balances: { primogems, mora: 1000, intertwined_fate: 2, acquaint_fate: 0 },
})
async function harness(fn) {
  const cwd = process.cwd(), tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'balance-cache-'))
  process.chdir(tmp)
  delete globalThis[runtime]
  const cacheFile = path.resolve('data/genshin-balance/cache', args.uid + '.json')
  const entryFile = path.resolve('plugins/xiaoyao-cvs-plugin/data/yaml', args.userId + '.yaml')
  await fs.mkdir(path.dirname(entryFile), { recursive: true })
  await fs.writeFile(entryFile, YAML.stringify({ [args.uid]: { stoken: 'test-ticket', mid: 'test-mid', stuid: args.owner } }))
  const calls = [], queue = createGameOperationQueue({ maxWaitMs: 1000 })
  let reply = () => snapshot(), apiUrl = 'https://example.invalid'
  const create = () => new Function('isLoginUserId','readGameCredentials','fs', 'path', 'crypto', 'YAML', 'runBalanceSession', 'validResourceBalances', 'getBalanceConfig', 'runGameOperation', 'findGameOperation', 'pruneEntries', source + '\nreturn queryBalance')(
    isLoginUserId, readGameCredentials, fs, path, crypto, YAML, async options => { calls.push(options); return reply(options) }, validResourceBalances, () => ({ apiUrl }), queue.run, queue.find, pruneEntries)
  const save = async value => { await fs.mkdir(path.dirname(cacheFile), { recursive: true }); await fs.writeFile(cacheFile, JSON.stringify(value)) }
  try {
    await fn({ run: create(), reload: () => { delete globalThis[runtime]; return create() }, calls, queue, save, cacheFile, entryFile,
      setReply: value => { reply = value }, disableApi: () => { apiUrl = '' } })
  } finally {
    process.chdir(cwd)
    delete globalThis[runtime]
    await fs.rm(tmp, { recursive: true, force: true })
  }
}

test('first successful request persists a snapshot and later ordinary requests never reconnect', () => harness(async ({ run, calls, cacheFile }) => {
  let starts = 0
  const first = await run({ ...args, onStart: () => { starts++ } })
  const bytes = await fs.readFile(cacheFile, 'utf8')
  const next = await run({ ...args, onStart: () => { starts++ } })
  assert.equal(first.completed, true)
  assert.equal(next.cached, true)
  assert.equal(next.queried_at, first.queried_at)
  assert.match(next.message, /#更新原石/)
  assert.equal(calls.length, 1)
  assert.equal(starts, 1)
  assert.equal(await fs.readFile(cacheFile, 'utf8'), bytes)
}))
for (const age of [3600001, 7 * 86400000, 366 * 86400000]) test('ordinary cache survives age ' + age + ' and a module restart without login credentials', () => harness(async ({ save, reload, calls, entryFile, disableApi }) => {
  const old = snapshot(age)
  await save(old)
  await fs.rm(entryFile)
  disableApi()
  const result = await reload()({ ...args, onStart: () => assert.fail('cached view must not send a login warning') })
  assert.equal(result.cached, true)
  assert.equal(result.queried_at, old.queried_at)
  assert.deepEqual(result.balances, old.balances)
  assert.equal(calls.length, 0)
}))
test('explicit refresh bypasses even a one-second-old cache and replaces it with current balances', () => harness(async ({ run, save, setReply, calls, cacheFile }) => {
  await save(snapshot(1000, 160))
  setReply(() => snapshot(0, 480))
  let starts = 0
  const result = await run({ ...args, forceRefresh: true, onStart: () => { starts++ } })
  assert.equal(result.completed, true)
  assert.equal(result.cached, undefined)
  assert.equal(result.balances.primogems, 480)
  assert.equal(calls.length, 1)
  assert.equal(starts, 1)
  assert.equal(JSON.parse(await fs.readFile(cacheFile, 'utf8')).balances.primogems, 480)
  assert.equal((await run(args)).balances.primogems, 480)
  assert.equal(calls.length, 1)
}))
test('explicit refresh also works before any ordinary request', () => harness(async ({ run, calls }) => {
  const result = await run({ ...args, forceRefresh: true })
  assert.equal(result.completed, true)
  assert.equal(calls.length, 1)
}))
for (const mode of ['failed', 'thrown', 'wrong_uid', 'bad_number', 'old_response', 'future_response', 'missing_snapshot']) test('failed refresh preserves the exact old snapshot: ' + mode, () => harness(async ({ run, save, setReply, cacheFile, calls }) => {
  const old = snapshot(8 * 86400000, 320)
  await save(old)
  const bytes = await fs.readFile(cacheFile, 'utf8')
  setReply(() => {
    if (mode === 'thrown') throw Error('transport unavailable')
    if (mode === 'failed') return { completed: false, message: '登录未完成' }
    const r = snapshot()
    if (mode === 'wrong_uid') r.uid++
    if (mode === 'bad_number') r.balances.primogems = -1
    if (mode === 'old_response') r.queried_at = new Date(Date.now() - 300001).toISOString()
    if (mode === 'future_response') r.queried_at = new Date(Date.now() + 61000).toISOString()
    if (mode === 'missing_snapshot') delete r.primary_store_snapshot_seen
    return r
  })
  const result = await run({ ...args, forceRefresh: true })
  assert.equal(result.cached, true)
  assert.equal(result.stale, true)
  assert.deepEqual(result.balances, old.balances)
  assert.equal(await fs.readFile(cacheFile, 'utf8'), bytes)
  assert.match(result.message, /上次余额/)
  await run({ ...args, forceRefresh: true })
  assert.equal(calls.length, 1, 'failure cooldown must still suppress repeated login')
  assert.equal((await run(args)).cached, true)
  assert.equal(calls.length, 1)
}))
for (const mode of ['owner', 'uid', 'number', 'future', 'snapshot']) test('invalid cached identity or data cannot be displayed: ' + mode, () => harness(async ({ run, save, calls }) => {
  const old = snapshot(1000, 320)
  if (mode === 'owner') old.owner = '8'
  if (mode === 'uid') old.uid++
  if (mode === 'number') old.balances.primogems = '320'
  if (mode === 'future') old.queried_at = new Date(Date.now() + 61000).toISOString()
  if (mode === 'snapshot') old.primary_store_snapshot_seen = false
  await save(old)
  const result = await run(args)
  assert.equal(result.completed, true)
  assert.equal(result.cached, undefined)
  assert.equal(result.balances.primogems, 160)
  assert.equal(calls.length, 1)
}))
test('owner mismatch in the current cookie rejects a cached balance before any login', () => harness(async ({ run, save, calls }) => {
  await save(snapshot())
  const result = await run({ ...args, ck: 'ltuid=8;' })
  assert.equal(result.completed, false)
  assert.equal(calls.length, 0)
}))
for (const mode of ['ticket', 'disabled', 'warning']) test('refresh preparation failure retains existing cache: ' + mode, () => harness(async ({ run, save, calls, entryFile, disableApi, cacheFile }) => {
  await save(snapshot(1000))
  const bytes = await fs.readFile(cacheFile, 'utf8')
  if (mode === 'ticket') await fs.rm(entryFile)
  if (mode === 'disabled') disableApi()
  const result = await run({ ...args, forceRefresh: true, onStart: () => false })
  assert.equal(result.cached, true)
  assert.equal(result.stale, true)
  assert.equal(calls.length, 0)
  assert.equal(await fs.readFile(cacheFile, 'utf8'), bytes)
}))
test('missing credentials without cache cannot start a game request', () => harness(async ({ run, calls, entryFile }) => {
  await fs.rm(entryFile)
  const result = await run(args)
  assert.equal(result.completed, false)
  assert.match(result.message, /#扫码登录/)
  assert.equal(calls.length, 0)
}))
test('a failed first request creates no cache and cooldown prevents a second login', () => harness(async ({ run, setReply, calls, cacheFile }) => {
  setReply(() => ({ completed: false, message: '暂未完成' }))
  assert.equal((await run(args)).completed, false)
  await assert.rejects(fs.access(cacheFile))
  assert.equal((await run(args)).completed, false)
  assert.equal(calls.length, 1)
}))
test('parallel refresh requests join one session while an ordinary request immediately reads old cache', () => harness(async ({ run, save, setReply, calls }) => {
  await save(snapshot(1000, 160))
  let release, started
  const gate = new Promise(resolve => { release = resolve }), began = new Promise(resolve => { started = resolve })
  setReply(async () => { started(); await gate; return snapshot(0, 640) })
  const first = run({ ...args, forceRefresh: true })
  await began
  const second = run({ ...args, forceRefresh: true })
  const cached = await run(args)
  assert.equal(cached.balances.primogems, 160)
  assert.equal(cached.cached, true)
  release()
  const results = await Promise.all([first, second])
  assert.equal(calls.length, 1)
  assert.ok(results.every(r => r.balances.primogems === 640))
}))
test('binding changed while queued prevents refresh and leaves the old cache untouched', () => harness(async ({ run, save, calls, cacheFile }) => {
  await save(snapshot())
  const bytes = await fs.readFile(cacheFile, 'utf8')
  const result = await run({ ...args, forceRefresh: true, canContinue: () => false })
  assert.equal(result.completed, false)
  assert.match(result.message, /绑定/)
  assert.equal(calls.length, 0)
  assert.equal(await fs.readFile(cacheFile, 'utf8'), bytes)
}))

test('Lotus-only refresh reaches transport and rechecks profile removal before connection', () => harness(async ({ run, entryFile, setReply }) => {
  await fs.rm(entryFile)
  const root = path.resolve('plugins/renamed-lotus')
  await fs.mkdir(path.join(root, 'data/users'), { recursive: true })
  await fs.writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'lotus-plugin' }))
  const file = path.join(root, 'data/users/42-2.yaml')
  await fs.writeFile(file, YAML.stringify({ user: { qq: '42' }, profile: { id: 2 }, account: {
    stuid: '7', stoken: 'v2_lotus', mid: 'lotus-mid', cookie: 'ltuid=7;', game_roles: { gs: [{ uid: args.uid }] }
  } }))
  setReply(async options => {
    assert.equal(options.credentials.entry.stoken, 'v2_lotus')
    assert.equal(await options.beforeConnect(), true)
    await fs.rm(file)
    assert.equal(await options.beforeConnect(), false)
    return { completed: false, message: 'fixture removed' }
  })
  assert.equal((await run({ ...args, forceRefresh: true })).completed, false)
}))

test('simultaneous first refreshes share one game login after asynchronous credential discovery', () => harness(async ({ run, calls }) => {
  const results = await Promise.all([run({ ...args, forceRefresh: true }), run({ ...args, forceRefresh: true })])
  assert.ok(results.every(r => r.completed)); assert.equal(calls.length, 1)
}))
