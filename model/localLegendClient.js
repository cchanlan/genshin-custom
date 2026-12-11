import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { readGameCredentials, isLoginUserId } from './gameCredentials.js'
import { runBalanceSession } from './balanceTransport.js'
import { getBalanceConfig } from './balanceConfig.js'
import { runGameOperation, findGameOperation } from './gameOperationQueue.js'
import { validLocalLegendResult } from './localLegend.js'
import { pruneEntries } from './boundedMap.js'
const cacheDir = path.resolve('data/genshin-local-legends/cache')
const state = globalThis[Symbol.for('genshin.local-legends.runtime.v1')] ||= { cooldown: new Map() }
const failure = message => ({ completed: false, message })
const cacheFile = (uid, owner) => path.join(cacheDir, `${owner}-${uid}.json`)
export async function saveLocalLegendSnapshot(result, uid, owner) {
  if (!/^[1-3]\d{8}$/.test(String(uid)) || !/^\d{1,20}$/.test(String(owner)) || !validLocalLegendResult(result, uid)) throw new Error('invalid legend snapshot')
  const safe = { owner: String(owner), uid: Number(uid), completed: true, legend_snapshot_seen: true, queried_at: result.queried_at,
    legends: result.legends.map(b => ({ id: b.id, medals: b.medals.map(m => m === null ? null : { completed: m.completed, claimed: m.claimed }) })) }
  await fs.mkdir(cacheDir, { recursive: true, mode: 0o700 })
  const file = cacheFile(uid, owner), tmp = `${file}.${crypto.randomBytes(6).toString('hex')}.tmp`
  try { await fs.writeFile(tmp, JSON.stringify(safe), { mode: 0o600 }); await fs.rename(tmp, file) }
  finally { await fs.unlink(tmp).catch(() => {}) }
  return safe
}
async function readCache(uid, owner) {
  try {
    const file = cacheFile(uid, owner), stat = await fs.stat(file)
    if (stat.size > 128 * 1024) return null
    const result = JSON.parse(await fs.readFile(file, 'utf8'))
    return result.owner === owner && validLocalLegendResult(result, uid) ? result : null
  } catch { return null }
}
export async function queryLocalLegends({ uid, owner, ck, device, userId, loginUserId, forceRefresh = false, canContinue, onStart, onQueued }) {
  uid = String(uid); owner = String(owner); userId = String(userId ?? '')
  if (!/^[1-3]\d{8}$/.test(uid) || !/^\d{1,20}$/.test(owner) || !isLoginUserId(userId) || typeof ck !== 'string') return failure('请先绑定当前本人原神国服官服账号。')
  const kv = Object.fromEntries(ck.split(';').map(s => { const i=s.indexOf('='); return [s.slice(0,i).trim(),s.slice(i+1).trim()] }))
  if (!['ltuid','ltuid_v2','account_id','account_id_v2'].some(k => kv[k] === owner)) return failure('账号归属未核实，请重新登录后查询。')
  try { if (await canContinue?.() === false) return failure('账号绑定已变更，请重新查询。') }
  catch { return failure('账号状态暂时无法核实，请稍后重新查询。') }
  const old = await readCache(uid, owner)
  const cached = r => ({ ...r, cached: true })
  const failed = message => old ? { ...old, cached: true, stale: true, message: message + '；显示上次记录，发送 #更新地方传奇 可重试。' } : failure(message)
  if (old && !forceRefresh) return cached(old)
  const identity = `gs:${owner}:${uid}`, existing = findGameOperation(identity, 'legends')
  if (existing) return existing
  let apiUrl
  try { ({ apiUrl } = getBalanceConfig()) }
  catch { return failed('游戏查询API配置无法读取，请联系管理员检查。') }
  if (!apiUrl) return failed('当前机器人尚未配置游戏查询API。')
  pruneEntries(state.cooldown, until => !Number.isFinite(until) || until <= Date.now())
  if (state.cooldown.has(identity)) return failed('上次查询未完成，请稍后再试。')
  const queuedResult = await runGameOperation({ identity, kind: 'legends', dedupeKey: 'legends', onQueued }, async () => {
    try {
      if (await canContinue?.() === false) return failure('排队期间账号绑定已变更，本次未查询，请重新发送指令。')
      const latest = !forceRefresh && await readCache(uid, owner)
      if (latest) return cached(latest)
      const credentials = { ck, entry: null }
      const beforeConnect = async () => {
        if (await canContinue?.() === false) return false
        credentials.entry = await readGameCredentials({ uid, owner, userId, loginUserId, game: 'gs', ck })
        return !!credentials.entry?.stoken && !!credentials.entry.mid && String(credentials.entry.stuid) === owner
      }
      if (!await beforeConnect()) return failed('缺少本人登录凭据，请私聊机器人发送 #扫码登录 后重试。')
      if (await onStart?.() === false) return failed('查询提示未发送成功，请重试。')
      let fp
      try { const { default: LiteMysApi } = await import('../../xhh-TL/utils/mysClient.js'); fp = await new LiteMysApi(uid, ck, { game:'gs', device, log:false }).getData('getFp', { Getfp:true }) } catch {}
      const result = await runBalanceSession({ apiUrl, uid, owner, device, fp, credentials, beforeConnect, mode: 'legends' })
      if (await canContinue?.() === false) return failure('查询期间账号绑定已变更，请重新查询当前账号。')
      if (!validLocalLegendResult(result, uid, { maxAge: 300000 })) {
        state.cooldown.set(identity, Date.now() + 60000)
        return failed(typeof result?.message === 'string' ? result.message.replaceAll('余额', '地方传奇') : '地方传奇数据暂未完整读取，请稍后再试。')
      }
      state.cooldown.delete(identity)
      try { return await saveLocalLegendSnapshot(result, uid, owner) }
      catch { return { ...result, message: '本次查询成功，但记录保存失败；下次查询可能需要重新登录游戏。' } }
    } catch {
      state.cooldown.set(identity, Date.now() + 60000)
      return failed('地方传奇查询暂未完成，请稍后再试。')
    }
  })
  if (!queuedResult?.completed && queuedResult?.status === 'not_sent') {
    try { if (await canContinue?.() === false) return failure('账号绑定已变更，请重新查询。') }
    catch { return failure('账号状态暂时无法核实，请稍后重新查询。') }
    return failed(queuedResult.message || '队列暂时无法执行查询，请稍后重试。')
  }
  return queuedResult
}
