import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { readGameCredentials, isLoginUserId } from './gameCredentials.js'
import { runBalanceSession } from './balanceTransport.js'
import { validResourceBalances } from './balanceValidation.js'
import { getBalanceConfig } from './balanceConfig.js'
import { runGameOperation, findGameOperation } from './gameOperationQueue.js'
import { pruneEntries } from './boundedMap.js'
const cacheDir = path.resolve('data/genshin-balance/cache')
const keys = ['primogems', 'mora', 'intertwined_fate', 'acquaint_fate']
const stateKey = Symbol.for('genshin.balance.api.runtime.v1')
const state = globalThis[stateKey] ||= { cooldown: new Map() }
const error = message => ({ completed: false, message })
export function validBalance(r, uid, options) {
  return r?.primary_store_snapshot_seen === true && validResourceBalances(r, uid, keys, options)
}
async function cached(uid, owner) {
  try {
    if (!/^[1-3]\d{8}$/.test(String(uid))) return null
    const r = JSON.parse(await fs.readFile(path.join(cacheDir, `${uid}.json`), 'utf8'))
    return r.owner === owner && (r.channel == null || r.channel === 'official') && validBalance(r, uid) ? r : null
  } catch { return null }
}
export async function queryBalance({ uid, owner, ck, device, userId, loginUserId, onStart, onQueued, canContinue, forceRefresh = false }) {
  uid = String(uid); owner = String(owner); userId = String(userId ?? '')
  if (!/^[1-3]\d{8}$/.test(uid)) return error('当前余额查询仅支持原神国服官服')
  if (!isLoginUserId(userId) || !/^\d{1,20}$/.test(owner) || typeof ck !== 'string') return error('请先绑定本人账号')
  const kv = Object.fromEntries(ck.split(';').map(v => { const p = v.indexOf('='); return [v.slice(0, p).trim(), v.slice(p + 1)] }))
  if (!['ltuid', 'ltuid_v2', 'account_id', 'account_id_v2'].some(k => kv[k] === owner)) return error('请先绑定本人账号')
  const identity = `${owner}:${uid}`, queueIdentity = `gs:${identity}`
  const old = await cached(uid, owner)
  const cacheResult = value => ({ ...value, cached: true, message: '余额为上次获取的数据；发送 #更新原石 可刷新。' })
  const failure = message => old ? { ...old, cached: true, stale: true, message: message + '，显示上次余额；稍后可发送 #更新原石 重试。' } : error(message)
  // A successful snapshot persists until an explicit refresh, including after restarts.
  if (old && !forceRefresh) return cacheResult(old)
  const existing = findGameOperation(queueIdentity, 'balance')
  if (existing) return existing
  let entry
  try { entry = await readGameCredentials({ userId, loginUserId, uid, owner, game: 'gs', ck }) } catch {}
  if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return failure('缺少本人登录凭据，请私聊机器人发送 #扫码登录 后重试')
  const { apiUrl } = getBalanceConfig()
  if (!apiUrl) return failure('当前机器人尚未配置余额API，札记仍可正常查看')
  pruneEntries(state.cooldown, until => !Number.isFinite(until) || until <= Date.now())
  if (state.cooldown.has(identity)) return failure('上次余额查询未完成，请稍后再试')
  return runGameOperation({ identity: queueIdentity, kind: 'balance', dedupeKey: 'balance', onQueued }, run)
  async function run() {
    try {
      if (await canContinue?.() === false) return error('排队期间账号绑定或登录状态已变更，本次未查询，请重新发送指令。')
      const latest = !forceRefresh && await cached(uid, owner)
      if (latest) return cacheResult(latest)
      try { entry = await readGameCredentials({ userId, loginUserId, uid, owner, game: 'gs', ck }) } catch { entry = null }
      if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return failure('排队期间登录凭据已变更或失效，本次未查询；请重新登录后再试')
      if (await onStart?.() === false) return failure('查询提示未发送成功，请重试')
      let fp
      try {
        const { default: LiteMysApi } = await import('../../xhh-TL/utils/mysClient.js')
        fp = await new LiteMysApi(uid, ck, { game: 'gs', device, log: false }).getData('getFp', { Getfp: true })
      } catch {}
      const credentials = { ck, entry }
      const beforeConnect = async () => {
        try {
          if (await canContinue?.() === false) return false
          entry = await readGameCredentials({ userId, loginUserId, uid, owner, game: 'gs', ck })
          if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return false
          credentials.entry = entry
          return true
        } catch { return false }
      }
      const result = await runBalanceSession({ apiUrl, uid, owner, device, fp, credentials, beforeConnect })
      if (validBalance(result, uid, { maxAge: 300000 })) {
        const safe = { owner, uid: Number(uid), completed: true, balances: Object.fromEntries(keys.map(k => [k, result.balances[k]])), queried_at: result.queried_at, primary_store_snapshot_seen: true }
        await saveBalanceSnapshot(safe, uid, owner)
        state.cooldown.delete(identity); return safe
      }
      state.cooldown.set(identity, Date.now() + 60000)
      return failure(result?.message || '余额暂未读取成功，请稍后再试')
    } catch {
      state.cooldown.set(identity, Date.now() + 60000)
      return failure('余额查询暂不可用，请稍后再试')
    }
  }
}

export async function saveBalanceSnapshot(result, uid, owner, channel = 'official') {
  const official = channel === 'official'
  const uidValid = official ? /^[1-3]\d{8}$/.test(String(uid)) : channel === 'bilibili_pc' && /^\d{8,12}$/.test(String(uid))
  if (!uidValid || !/^\d{1,20}$/.test(String(owner)) || !validBalance(result, uid, { maxAge: 300000 })) throw new Error('invalid balance snapshot')
  const safe = { channel, owner: String(owner), uid: Number(uid), completed: true, primary_store_snapshot_seen: true,
    queried_at: result.queried_at, balances: Object.fromEntries(keys.map(key => [key, result.balances[key]])) }
  await fs.mkdir(cacheDir, { recursive: true, mode: 0o700 })
  const cacheName = official ? `${uid}.json` : `bili_pc-${uid}.json`
  const target = path.join(cacheDir, cacheName), tmp = `${target}.${crypto.randomBytes(6).toString('hex')}.tmp`
  await fs.writeFile(tmp, JSON.stringify(safe), { mode: 0o600 }); await fs.rename(tmp, target)
  state.cooldown.delete(`${owner}:${uid}`)
  return safe
}
