import crypto from 'node:crypto'
import { readGameCredentials } from './gameCredentials.js'
import { getBalanceConfig } from './balanceConfig.js'
import { validBalance, saveBalanceSnapshot } from './balanceApiClient.js'
const failed = message => ({ completed: false, status: 'not_sent', message })
export async function refreshRoutineBalance({ uid, owner, userId, loginUserId, ck, device, eventKey, freshCycle = false, canContinue, beforeDispatch, sessionTransport }) {
  if (typeof sessionTransport !== 'function') return failed('原石更新连接未就绪，请重试一条龙。')
  const credentials = { ck }
  const beforeConnect = async () => {
    if (await canContinue?.() === false) return false
    credentials.entry = await readGameCredentials({ uid, owner, userId, loginUserId, ck })
    return !!credentials.entry
  }
  try {
    if (!await beforeConnect()) return failed('登录凭据已变更，请重新登录后再更新原石。')
    if (await beforeDispatch?.() === false) return failed('本次已停止，原石余额未更新。')
    const result = await sessionTransport({ apiUrl: getBalanceConfig().apiUrl, uid, owner, device, credentials, freshCycle, mode: 'balance',
      requestId: crypto.createHash('sha256').update(String(eventKey)).digest('hex'), beforeConnect })
    if (!validBalance(result, uid, { maxAge: 300000 })) return failed(result?.message || '原石余额更新未完成，已完成的日常步骤保留。')
    const safe = await saveBalanceSnapshot(result, uid, owner)
    return { ...safe, status: 'completed' }
  } catch { return failed('原石余额更新或保存失败，已完成的日常步骤保留，请重试一条龙。') }
}
