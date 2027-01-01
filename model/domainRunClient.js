import crypto from 'node:crypto'
import { readGameCredentials, isLoginUserId } from './gameCredentials.js'
import { getBalanceConfig } from './balanceConfig.js'
import { runBalanceSession } from './balanceTransport.js'
import { runGameOperation, isGameOperationOwner } from './gameOperationQueue.js'
import { resolveGenshinClientChannel } from './gameChannel.js'
import { acquireBiliSession } from './biliSession.js'
import { MISSING_TOKEN_MESSAGE, loadToken } from './apiTokenStore.js'
import { domainMaxCount } from './genshinDomain.js'

const hash = value => crypto.createHash('sha256').update(value).digest('hex')
const notSent = message => ({completed:false,status:'not_sent',message})
const unknown = (message='秘境操作结果尚未确认，请在游戏内核对；本次不会自动重试。') => ({completed:false,status:'unknown',message})

function validDomainResult(result, uid, domain, count, requestId) {
  return result?.completed === true && String(result.uid) === String(uid) && result.requestId === requestId && Number(result.domainOrder) === Number(domain.order) && Number(result.runs) === count && Number(result.claims) === count && (Array.isArray(result.artifacts) || Array.isArray(result.materials))
}

export async function runDomain({ uid, owner, ck, device, userId, loginUserId, selfId, source, biliCredential, domain, count, eventKey = '', onStart, onQueued, canContinue, actionToken, sessionTransport = runBalanceSession }) {
  uid = String(uid || '')
  owner = String(owner || '')
  userId = String(userId ?? '')
  if (!domain || !Number.isInteger(Number(domain.order)) || !Number.isInteger(Number(domain.dungeon_id))) return notSent('未找到指定的白名单秘境。')
  const autoCount = count === null || count === undefined || count === 0
  if (!autoCount && (!Number.isInteger(count) || count < 1 || count > domainMaxCount)) return notSent('次数须为1～'+domainMaxCount+'的整数。')
  const channel = resolveGenshinClientChannel(source, ck, biliCredential)
  if (channel === null) return notSent('游戏渠道与登录凭据不匹配，请重新绑定账号后重试。')
  const biliPc = channel === 'bilibili_pc'
  if ((!biliPc && !/^[1-3]\d{8}$/.test(uid)) || (biliPc && !/^\d{8,12}$/.test(uid))) return notSent(biliPc ? '当前 B服游戏UID格式异常，请重新完成 B服扫码登录。' : '原神秘境刷取目前仅支持原神国服官服账号。')
  if (!isLoginUserId(userId)) return notSent('当前聊天账号标识不受支持，请联系管理员更新原神插件；这不代表未绑定UID。')
  if (!/^\d{1,20}$/.test(owner)) return notSent('当前UID的米游社账号绑定异常，请私聊机器人发送 #扫码登录。')
  let entry
  if (!biliPc) {
    if (typeof ck !== 'string' || !ck.trim()) return notSent('未读取到当前UID的登录Cookie，请私聊机器人发送 #扫码登录。')
    const kv = Object.fromEntries(ck.split(';').filter(v => v.includes('=')).map(v => { const i = v.indexOf('='); return [v.slice(0, i).trim(), v.slice(i + 1).trim()] }))
    if (!['ltuid', 'ltuid_v2', 'account_id', 'account_id_v2'].some(k => kv[k] === owner)) return notSent('当前UID与CK账号不一致，请私聊机器人发送 #扫码登录。')
    try { entry = await readGameCredentials({ userId, loginUserId, uid, owner, game: 'gs', ck }) } catch {}
    if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return notSent('缺少当前UID的本人登录凭据，请私聊机器人发送 #扫码登录 后重试。')
  } else if (!biliCredential?.account_uid || !biliCredential?.account_token) return notSent('B服扫码授权未就绪，请先发送 #B服扫码登录。')
  const { apiUrl } = getBalanceConfig()
  if (!apiUrl) return notSent('当前机器人尚未配置游戏服务，请联系管理员配置余额API地址。')
  if (sessionTransport === runBalanceSession && (!String(selfId || '').trim() || !loadToken(selfId))) return notSent(MISSING_TOKEN_MESSAGE)
  const identity = owner + ':' + uid
  if (actionToken && isGameOperationOwner('gs:' + identity, actionToken)) return await run()
  return runGameOperation({ identity: 'gs:' + identity, kind: 'domain', token: actionToken, dedupeKey: eventKey || undefined, onQueued }, run)

  async function run() {
    let dispatched = false
    const releaseBili = biliPc ? await acquireBiliSession({ selfId, userId }) : null
    try {
      if (await canContinue?.() === false) return notSent('排队期间账号绑定或登录状态已变更，本次未开始，请重新发送指令。')
      if (!biliPc) {
        try { entry = await readGameCredentials({ userId, loginUserId, uid, owner, game: 'gs', ck }) } catch { entry = null }
        if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return notSent('排队期间登录凭据已变更或失效，本次未开始；请重新登录后再试。')
      } else if (!biliCredential?.account_uid || !biliCredential?.account_token) return notSent('排队期间 B服扫码授权不可用，请重新发送 #B服扫码登录。')
      if (await onStart?.() === false) return notSent('操作提示未发送成功，本次未开始。')
      const requestId = eventKey ? hash(userId + ':' + identity + ':' + eventKey) : crypto.randomBytes(32).toString('hex')
      const credentials = biliPc ? { biliPc: true, biliCredential } : { ck, entry }
      dispatched = true
      const targetCount = autoCount ? 0 : count
      const result = await sessionTransport({
        apiUrl, uid, owner, device, credentials, mode: 'domain', botId: String(selfId || ''), apiToken: loadToken(selfId),
        ...(biliPc ? { channel: 'bilibili_pc', biliCredential } : {}),
        domainOrder: Number(domain.order), dungeonId: Number(domain.dungeon_id), domainCount: targetCount, requestId,
        beforeConnect: async () => {
          if (await canContinue?.() === false) return false
          if (biliPc) return !!biliCredential?.account_uid && !!biliCredential?.account_token
          try {
            entry = await readGameCredentials({ userId, loginUserId, uid, owner, game: 'gs', ck })
            if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return false
            credentials.entry = entry
            return true
          } catch { return false }
        },
      })
      if (String(result?.code || '').startsWith('auth_')) return notSent(result.message || MISSING_TOKEN_MESSAGE)
      if (result?.status === 'insufficient_condensed_resin' && result.requestId === requestId && Number(result.required) === targetCount && Number.isInteger(result.available)) return result
      if (result?.status === 'insufficient_resin' && result.requestId === requestId && Number(result.required) === targetCount) return result
      if (autoCount && result?.completed === true && Array.isArray(result.artifacts) && result.requestId === requestId && String(result.uid) === String(uid)) return result
      if (validDomainResult(result, uid, domain, targetCount, requestId)) return result
      if (result?.status && ['blocked', 'unknown', 'failed', 'failed_before_start', 'not_sent'].includes(result.status)) return { ...result, uid: Number(uid), requestId, domainOrder: Number(domain.order), dungeonId: Number(domain.dungeon_id), count: targetCount, completed: false }
      if (result?.transportFailure && result.startSent === false) return notSent('游戏服务连接未建立，本次未开始；请稍后再试。')
      if (result?.message) return unknown(result.message)
      return unknown()
    } catch {
      return dispatched ? unknown() : notSent('秘境操作准备未完成，本次未开始。')
    } finally { releaseBili?.() }
  }
}