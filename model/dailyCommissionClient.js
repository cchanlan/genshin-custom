import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import YAML from 'yaml'
import { getBalanceConfig } from './balanceConfig.js'
import { runBalanceSession } from './balanceTransport.js'
import { validDailyResult } from './dailyCommission.js'
import { runGameOperation, isGameOperationOwner } from './gameOperationQueue.js'
const shared = globalThis[Symbol.for('genshin.balance.api.runtime.v1')] ||= { cooldown: new Map() }
const root = path.resolve('data/genshin-daily-commission')
const hash = value => crypto.createHash('sha256').update(value).digest('hex')
const uncertain = () => ({ completed: false, status: 'unknown', message: '委托结果暂未确认，请先在游戏内核对。再次发送指令只会核查原请求，不会重复消耗或领取。' })
async function read(file) { try { return JSON.parse(await fs.readFile(file, 'utf8')) } catch (e) { if (e.code === 'ENOENT') return null; throw e } }
async function save(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.' + crypto.randomBytes(6).toString('hex') + '.tmp'
  const h = await fs.open(tmp, 'wx', 0o600)
  try { await h.writeFile(JSON.stringify(value)); await h.sync() } finally { await h.close() }
  await fs.rename(tmp, file)
}
export async function runDailyCommission({ uid, owner, ck, device, userId, eventKey = '', onStart, onCheck, actionToken, checkOnly = false, beforeDispatch, claimOnly = false, onQueued, canContinue, sessionTransport = runBalanceSession }) {
  let reconciling = checkOnly
  // Local preflight failures say nothing about an older operation's outcome.
  const failure = message => ({ completed: false, status: reconciling ? 'unknown' : 'not_sent', message })
  uid = String(uid); owner = String(owner); userId = String(userId)
  if (!/^[1-3]\d{8}$/.test(uid)) return failure('一键委托目前仅支持原神国服官服。')
  if (!/^\d{1,20}$/.test(owner) || !/^\d{1,20}$/.test(userId) || typeof ck !== 'string') return failure('请先绑定本人UID，并私聊机器人发送 #扫码登录。')
  const kv = Object.fromEntries(ck.split(';').filter(v => v.includes('=')).map(v => { const i=v.indexOf('='); return [v.slice(0,i).trim(),v.slice(i+1).trim()] }))
  if (!['ltuid','ltuid_v2','account_id','account_id_v2'].some(k => kv[k] === owner)) return failure('当前UID与CK账号不一致，请私聊机器人发送 #扫码登录。')
  let entry
  try { entry = YAML.parse(await fs.readFile(path.resolve('plugins/xiaoyao-cvs-plugin/data/yaml', userId + '.yaml'), 'utf8'))?.[uid] } catch {}
  if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return failure('缺少当前UID的本人登录凭据，请私聊机器人发送 #扫码登录 后重试。')
  const { apiUrl } = getBalanceConfig()
  if (!apiUrl) return failure('当前机器人尚未配置游戏服务，请联系管理员配置余额API地址。')
  const identity = owner + ':' + uid
  if (actionToken && isGameOperationOwner('gs:' + identity, actionToken)) return await run()
  return runGameOperation({ identity: 'gs:' + identity, kind: 'daily', token: actionToken, dedupeKey: eventKey || undefined, onQueued }, run)
  async function session(options) {
    const beforeConnect = async () => {
      try {
        if (await canContinue?.() === false) return false
        entry = YAML.parse(await fs.readFile(path.resolve('plugins/xiaoyao-cvs-plugin/data/yaml', userId + '.yaml'), 'utf8'))?.[uid]
        if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return false
        if (options.credentials) options.credentials.entry = entry
        return true
      } catch { return false }
    }
    try { return await sessionTransport({ ...options, beforeConnect }) } catch { return { completed: false } }
  }
  async function run() {
    const accountDir = path.join(claimOnly ? path.resolve('data/genshin-daily-claims') : root, hash(identity)), pendingFile = path.join(accountDir, 'pending.json')
    let dispatched = false
    try {
      if (await canContinue?.() === false) return failure('排队期间账号绑定或登录状态已变更，本次未开始操作，请重新发送指令。')
      try { entry = YAML.parse(await fs.readFile(path.resolve('plugins/xiaoyao-cvs-plugin/data/yaml', userId + '.yaml'), 'utf8'))?.[uid] } catch { entry = null }
      if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return failure('排队期间登录凭据已变更或失效，本次未开始操作；请重新登录后再试。')
      const pending = await read(pendingFile)
      reconciling ||= !!pending
      const newId = eventKey ? hash(userId + ':' + identity + ':' + eventKey) : crypto.randomBytes(32).toString('hex')
      const requestId = pending?.requestId || newId
      if (!/^[a-f0-9]{64}$/.test(requestId)) return uncertain()
      const recordFile = path.join(accountDir, requestId + '.json')
      if (actionToken && pending && pending.requestId !== newId) return failure('该账号有其他尚未核实的操作，请先用对应单项指令核查。')
      const previous = await read(recordFile)
      if (!pending && previous) return (validDailyResult(previous, uid, requestId) && (!claimOnly || previous.crafted === 0)) ? { ...previous, replayed: true } : uncertain()
      const checking = !!pending || checkOnly
      if (await (checking ? onCheck?.() : onStart?.()) === false) return failure('操作提示未发送成功，本次未发起委托操作。')
      if (!checking && await beforeDispatch?.() === false) return failure('本次操作已停止，未发起新的游戏请求。')
      if (!pending) await save(pendingFile, { requestId, at: new Date().toISOString() })
      dispatched = true
      let result = await session({ apiUrl, uid, owner, device, credentials: { ck, entry }, mode: claimOnly ? (checking ? 'daily_claim_status' : 'daily_claim') : (checking ? 'daily_status' : 'daily'), requestId })
      // Recover only the persisted original operation; never repeat claim or dispatch.
      if (!checking && (!validDailyResult(result, uid, requestId) || result.status === 'unknown')) {
        for (const waitMs of [300, 800, 1500]) {
          await new Promise(resolve => setTimeout(resolve, waitMs))
          result = await session({ apiUrl, uid, owner, device, credentials: { ck, entry }, mode: claimOnly ? 'daily_claim_status' : 'daily_status', requestId })
          if (validDailyResult(result, uid, requestId) && result.status !== 'unknown') break
        }
      }
      if (!validDailyResult(result, uid, requestId) || (claimOnly && result.crafted !== 0)) return uncertain()
      if (result.status === 'unknown') return result
      let recorded = false
      try { await save(recordFile, result); recorded = true } catch { globalThis.logger?.warn?.('[一键委托] 结果已确认，本机记录待恢复') }
      // Journal cleanup errors must not turn confirmed consumption into failure.
      if ((result.crafted > 0 || result.stages > 0 || result.bonus)) {
        // Keep the last balance snapshot until #更新原石 explicitly refreshes it.
        shared.cooldown.delete(identity)
      }
      if (recorded && result.status !== 'partial') { try { await fs.rm(pendingFile, { force: true }) } catch { globalThis.logger?.warn?.('[一键委托] 已完成请求的等待记录未清理') } }
      return checking ? { ...result, message: (result.crafted > 0 || result.stages > 0 || result.bonus) ? result.message : (result.message + '\n本次仅核查上次结果，未发起新的消耗或领取。'), replayed: true } : result
    } catch { return dispatched ? uncertain() : failure('委托准备未完成，请稍后再试。') }
  }
}
