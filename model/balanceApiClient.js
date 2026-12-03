import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import YAML from 'yaml'
import { runBalanceSession } from './balanceTransport.js'
import { validResourceBalances } from './balanceValidation.js'
import { getBalanceConfig } from './balanceConfig.js'
const cacheDir = path.resolve('data/genshin-balance/cache')
const keys = ['primogems', 'mora', 'intertwined_fate', 'acquaint_fate']
const stateKey = Symbol.for('genshin.balance.api.runtime.v1')
const state = globalThis[stateKey] ||= { active: null, cooldown: new Map() }
const error = message => ({ completed: false, message })
export function validBalance(r, uid, options) {
  return r?.primary_store_snapshot_seen === true && validResourceBalances(r, uid, keys, options)
}
async function cached(uid, owner) {
  try {
    const r = JSON.parse(await fs.readFile(path.join(cacheDir, `${uid}.json`), 'utf8'))
    return r.owner === owner && validBalance(r, uid) ? r : null
  } catch { return null }
}
export async function queryBalance({ uid, owner, ck, device, userId, onStart }) {
  uid = String(uid); owner = String(owner); userId = String(userId)
  if (!/^[1-3]\d{8}$/.test(uid)) return error('当前余额查询仅支持原神国服官服')
  if (!/^\d{1,20}$/.test(userId) || !/^\d{1,20}$/.test(owner) || typeof ck !== 'string') return error('请先绑定本人账号')
  const kv = Object.fromEntries(ck.split(';').map(v => { const p = v.indexOf('='); return [v.slice(0, p).trim(), v.slice(p + 1)] }))
  if (!['ltuid', 'ltuid_v2', 'account_id', 'account_id_v2'].some(k => kv[k] === owner)) return error('请先绑定本人账号')
  let entry
  try { entry = YAML.parse(await fs.readFile(path.resolve('plugins/xiaoyao-cvs-plugin/data/yaml', `${userId}.yaml`), 'utf8'))?.[uid] } catch {}
  if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return error('缺少本人登录凭据，请私聊机器人发送 #扫码登录 后重试')
  const { apiUrl } = getBalanceConfig()
  if (!apiUrl) return error('当前机器人尚未配置余额API，札记仍可正常查看')
  const old = await cached(uid, owner)
  if (old && Date.now() - Date.parse(old.queried_at) < 3600000) return { ...old, cached: true }
  const identity = `${owner}:${uid}`
  if (state.active?.identity === identity) return state.active.promise
  if (state.active) return old ? { ...old, cached: true, stale: true, message: '查询繁忙，显示上次余额' } : error('余额正在查询中，请稍后再试')
  for (const [key, until] of state.cooldown) if (until <= Date.now()) state.cooldown.delete(key)
  if (state.cooldown.has(identity)) return old ? { ...old, cached: true, stale: true, message: '本次未更新，显示上次余额' } : error('上次余额查询未完成，请稍后再试')
  // Install the lock before any network or reply callback can yield.
  const promise = Promise.resolve().then(run)
  state.active = { identity, promise }
  try { return await promise } finally { if (state.active?.promise === promise) state.active = null }
  async function run() {
    try {
      if (await onStart?.() === false) return error('查询提示未发送成功，请重试')
      let fp
      try {
        const { default: LiteMysApi } = await import('../../xhh-TL/utils/mysClient.js')
        fp = await new LiteMysApi(uid, ck, { game: 'gs', device, log: false }).getData('getFp', { Getfp: true })
      } catch {}
      const result = await runBalanceSession({ apiUrl, uid, owner, device, fp, credentials: { ck, entry } })
      if (validBalance(result, uid, { maxAge: 300000 })) {
        const safe = { owner, uid: Number(uid), completed: true, balances: Object.fromEntries(keys.map(k => [k, result.balances[k]])), queried_at: result.queried_at, primary_store_snapshot_seen: true }
        await fs.mkdir(cacheDir, { recursive: true, mode: 0o700 })
        const target = path.join(cacheDir, `${uid}.json`), tmp = `${target}.${crypto.randomBytes(6).toString('hex')}.tmp`
        await fs.writeFile(tmp, JSON.stringify(safe), { mode: 0o600 }); await fs.rename(tmp, target)
        state.cooldown.delete(identity); return safe
      }
      state.cooldown.set(identity, Date.now() + 60000)
      return old ? { ...old, cached: true, stale: true, message: '本次未更新，显示上次余额' } : error(result?.message || '余额暂未读取成功，请稍后再试')
    } catch {
      state.cooldown.set(identity, Date.now() + 60000)
      return old ? { ...old, cached: true, stale: true, message: '本次未更新，显示上次余额' } : error('余额查询暂不可用，请稍后再试')
    }
  }
}
