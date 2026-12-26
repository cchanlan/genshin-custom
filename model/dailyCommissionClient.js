import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { readGameCredentials, isLoginUserId } from './gameCredentials.js'
import { getBalanceConfig } from './balanceConfig.js'
import { runBalanceSession } from './balanceTransport.js'
import { validDailyResult } from './dailyCommission.js'
import { runGameOperation, isGameOperationOwner } from './gameOperationQueue.js'
import { resolveGenshinClientChannel } from './gameChannel.js'
const shared = globalThis[Symbol.for('genshin.balance.api.runtime.v1')] ||= { cooldown: new Map() }
const root = path.resolve('data/genshin-daily-claims')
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
export async function runDailyCommission({ uid, owner, ck, device, userId, loginUserId, source, biliCredential, eventKey = '', onStart, onCheck, actionToken, checkOnly = false, freshCycle = false, beforeDispatch, onQueued, canContinue, sessionTransport = runBalanceSession }) {
  let reconciling = checkOnly
  // Local preflight failures say nothing about an older operation's outcome.
  const failure = message => ({ completed: false, status: reconciling ? 'unknown' : 'not_sent', message })
  uid = String(uid); owner = String(owner); userId = String(userId ?? '')
  const channel = resolveGenshinClientChannel(source, ck, biliCredential)
  if (channel === null) return { completed: false, status: 'not_sent', message: '游戏渠道与登录凭据不匹配，请重新绑定账号后重试。' }
  const biliPc = channel === 'bilibili_pc'
  if ((!biliPc && !/^[1-3]\d{8}$/.test(uid)) || (biliPc && !/^\d{8,12}$/.test(uid))) return failure(biliPc ? '当前 B服游戏UID格式异常，请重新完成 B服扫码登录。' : '一条龙委托目前仅支持原神国服官服。')
  if (!isLoginUserId(userId)) return failure('当前聊天账号标识不受支持，请联系管理员更新原神插件；这不代表未绑定UID。')
  if (!/^\d{1,20}$/.test(owner)) return failure(biliPc ? '当前 B服扫码账号标识异常，请重新发送 #B服扫码登录。' : '当前UID的米游社账号绑定异常，请私聊机器人发送 #扫码登录。')
  let entry
  if (!biliPc) {
    if (typeof ck !== 'string' || !ck.trim()) return failure('未读取到当前UID的登录Cookie，请私聊机器人发送 #扫码登录。')
    const kv = Object.fromEntries(ck.split(';').filter(v => v.includes('=')).map(v => { const i=v.indexOf('='); return [v.slice(0,i).trim(),v.slice(i+1).trim()] }))
    if (!['ltuid','ltuid_v2','account_id','account_id_v2'].some(k => kv[k] === owner)) return failure('当前UID与CK账号不一致，请私聊机器人发送 #扫码登录。')
    try { entry = await readGameCredentials({ userId, loginUserId, uid, owner, game: 'gs', ck }) } catch {}
    if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return failure('缺少当前UID的本人登录凭据，请私聊机器人发送 #扫码登录 后重试。')
  } else if (!biliCredential?.account_uid || !biliCredential?.account_token) return failure('B服扫码授权未就绪，请先发送 #B服扫码登录。')
  const { apiUrl } = getBalanceConfig()
  if (!apiUrl) return failure('当前机器人尚未配置游戏服务，请联系管理员配置余额API地址。')
  const identity = owner + ':' + uid
  if (actionToken && isGameOperationOwner('gs:' + identity, actionToken)) return await run()
  return runGameOperation({ identity: 'gs:' + identity, kind: 'daily', token: actionToken, dedupeKey: eventKey || undefined, onQueued }, run)
  async function session(options) {
    const beforeConnect = async () => {
      try {
        if (await canContinue?.() === false) return false
        if (biliPc) return !!biliCredential?.account_uid && !!biliCredential?.account_token
        entry = await readGameCredentials({ userId, loginUserId, uid, owner, game: 'gs', ck })
        if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return false
        if (options.credentials) options.credentials.entry = entry
        return true
      } catch { return false }
    }
    try { return await sessionTransport({ ...options, beforeConnect }) } catch { return { completed: false } }
  }
  async function run() {
    const accountDir = path.join(root, hash(identity)), pendingFile = path.join(accountDir, 'pending.json')
    let dispatched = false
    try {
      if (await canContinue?.() === false) return failure('排队期间账号绑定或登录状态已变更，本次未开始操作，请重新发送指令。')
      if (!biliPc) {
        try { entry = await readGameCredentials({ userId, loginUserId, uid, owner, game: 'gs', ck }) } catch { entry = null }
        if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return failure('排队期间登录凭据已变更或失效，本次未开始操作；请重新登录后再试。')
      } else if (!biliCredential?.account_uid || !biliCredential?.account_token) return failure('排队期间 B服扫码授权不可用，请重新发送 #B服扫码登录。')
      let pending = await read(pendingFile)
      const newId = eventKey ? hash(userId + ':' + identity + ':' + eventKey) : crypto.randomBytes(32).toString('hex')
      if(freshCycle && !checkOnly && actionToken && isGameOperationOwner('gs:'+identity,actionToken) && pending && pending.requestId!==newId){
        if(!/^[a-f0-9]{64}$/.test(pending.requestId)) return uncertain()
        // Keep the original request as evidence, but don't use it for this cycle.
        await fs.rename(pendingFile,path.join(accountDir,pending.requestId+'.superseded-pending.json'))
        pending=null
      }
      reconciling ||= !!pending
      const requestId = pending?.requestId || newId
      if (!/^[a-f0-9]{64}$/.test(requestId)) return uncertain()
      const recordFile = path.join(accountDir, requestId + '.json')
      if (actionToken && pending && pending.requestId !== newId) return failure('该账号有其他尚未核实的操作，请先在游戏内核对委托进度。')
      const previous = await read(recordFile)
      if (!pending && previous) return validDailyResult(previous, uid, requestId) ? { ...previous, replayed: true } : uncertain()
      const checking = !!pending || checkOnly
      if (await (checking ? onCheck?.() : onStart?.()) === false) return failure('操作提示未发送成功，本次未发起委托操作。')
      if (!checking && await beforeDispatch?.() === false) return failure('本次操作已停止，未发起新的游戏请求。')
      if (!pending) await save(pendingFile, { requestId, at: new Date().toISOString() })
      dispatched = true
      let result = await session({ apiUrl, uid, owner, device, ...(biliPc ? { channel: 'bilibili_pc', biliCredential, credentials: { biliPc: true, biliCredential } } : { credentials: { ck, entry } }), freshCycle, mode: checking ? 'daily_claim_status' : 'daily_claim', requestId })
      // Recover only the persisted original operation; never repeat claim or dispatch.
      if (!checking && !(freshCycle && actionToken && isGameOperationOwner('gs:'+identity,actionToken)) && (!validDailyResult(result, uid, requestId) || result.status === 'unknown')) {
        for (const waitMs of [300, 800, 1500]) {
          await new Promise(resolve => setTimeout(resolve, waitMs))
          result = await session({ apiUrl, uid, owner, device, ...(biliPc ? { channel: 'bilibili_pc', biliCredential, credentials: { biliPc: true, biliCredential } } : { credentials: { ck, entry } }), mode: 'daily_claim_status', requestId })
          if (validDailyResult(result, uid, requestId) && result.status !== 'unknown') break
        }
      }
      if (!validDailyResult(result, uid, requestId)) return uncertain()
      if (result.status === 'unknown') return result
      let recorded = false
      try { await save(recordFile, result); recorded = true } catch { globalThis.logger?.warn?.('[一条龙委托] 结果已确认，本机记录待恢复') }
      // Journal cleanup errors must not turn confirmed consumption into failure.
      if (result.stages > 0 || result.bonus) {
        // Keep the last balance snapshot until #更新原石 explicitly refreshes it.
        shared.cooldown.delete(identity)
      }
      if (recorded && result.status !== 'partial') { try { await fs.rm(pendingFile, { force: true }) } catch { globalThis.logger?.warn?.('[一条龙委托] 已完成请求的等待记录未清理') } }
      return checking ? { ...result, message: (result.stages > 0 || result.bonus) ? result.message : (result.message + '\n本次仅核查上次结果，未发起新的消耗或领取。'), replayed: true } : result
    } catch { return dispatched ? uncertain() : failure('委托准备未完成，请稍后再试。') }
  }
}
