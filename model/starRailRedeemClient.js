import crypto from 'node:crypto'
import { runBalanceSession } from './balanceTransport.js'
import { getBalanceConfig } from './balanceConfig.js'
import { readGameCredentials } from './gameCredentials.js'
import { runGameOperation } from './gameOperationQueue.js'

const fail = message => ({ completed: false, retcode: null, msg: message })

/**
 * 星铁游戏内兑换：协议 Token/Login 校验账号后，由同一 client-egress
 * 会话签发 H5 authkey 并调用官方 exchangeCdkey。兑换不走网页 webExchangeCdkey。
 */
export async function redeemStarRailViaGameApi({ e, user, uid, owner, ck, code, codeDigest }) {
  uid = String(uid || '')
  owner = String(owner || '')
  code = String(code || '').trim().toUpperCase()
  if (!/^[1-3]\d{8}$/.test(uid) || !/^\d{1,20}$/.test(owner) || !ck || !/^[A-Z0-9\p{Script=Han}]{2,64}$/u.test(code) || !/^[a-f0-9]{64}$/.test(String(codeDigest || ''))) {
    return fail('星铁兑换参数无效')
  }
  const apiUrl = getBalanceConfig().apiUrl
  if (!apiUrl) return fail('当前机器人未配置星铁游戏服务，请联系管理员')
  const userId = String(e?.user_id || '')
  let entry
  try { entry = await readGameCredentials({ userId, loginUserId: userId, uid, owner, game: 'sr', ck }) } catch {}
  if (!entry?.stoken || !entry.mid || String(entry.stuid) !== owner) return fail('缺少本人星铁登录凭据，请私聊机器人发送 #扫码登录')

  const mys = user?.mysUsers?.[owner] || {}
  const device = String(entry.device_id || mys.device || crypto.randomUUID())
  let fp = entry.device_fp ? { data: { device_fp: String(entry.device_fp) } } : (mys.device_fp ? { data: { device_fp: String(mys.device_fp) } } : null)
  if (!fp) {
    try {
      const { default: LiteMysApi } = await import('../../xhh-TL/utils/mysClient.js')
      fp = await new LiteMysApi(uid, ck, { game: 'sr', device, log: false }).getData('getFp', { Getfp: true })
    } catch {}
  }

  const result = await runGameOperation({
    identity: `sr:${owner}:${uid}`,
    kind: 'starrail-redeem',
    dedupeKey: `starrail-redeem:${uid}:${codeDigest}`,
  }, async () => runBalanceSession({
    apiUrl,
    uid,
    owner,
    device,
    fp,
    credentials: { ck, entry },
    mode: 'starrail_redeem',
    redeemCode: code,
  }))

  if (result?.completed && Number.isSafeInteger(result.retcode)) {
    return { completed: true, retcode: result.retcode, msg: String(result.message || '').slice(0, 180) }
  }
  return fail(result?.message || '星铁协议上号兑换未完成，请稍后再试')
}
