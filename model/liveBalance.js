import { queryBalance } from './balanceApiClient.js'
import { appendQQBotButtons } from './qqBotButtons.js'
import { queryBiliPcBalance } from './biliPcQrLogin.js'
import NoteUser from './mys/NoteUser.js'
import { balanceIdentity } from './balanceIdentity.js'
import { isOtherUserMention, linkedScanId } from './queryIdentity.js'
import { resolveGenshinBindingChannel } from './gameChannel.js'

const unavailable = message => ({ available: false, message })
export async function getLiveBalance(e, uid, { forceRefresh = false } = {}) {
  if (isOtherUserMention(e)) return unavailable('余额仅支持本人查询')
  try {
    const user = await NoteUser.create(e)
    uid = String(uid || user.getCkUid('gs') || '')
    const binding = user.getUidData(uid, 'gs')
    const channel = resolveGenshinBindingChannel(binding)
    if (channel === null && binding?.source === 'bili_pc') return unavailable('当前账号渠道记录异常，请重新绑定游戏账号。')
    if (channel === 'bilibili_pc') return queryBiliPcBalance(e, { forceRefresh, uid })
    const mys = binding?.type === 'ck' ? user.mysUsers?.[binding.ltuid] : null
    if (!mys?.ck || String(mys.ltuid) !== String(binding.ltuid) || !mys.getUids('gs').map(String).includes(uid)) return unavailable('请先绑定本人原神账号')
    const result = await queryBalance({ uid, forceRefresh, owner: String(mys.ltuid), ck: mys.ck, device: mys.device,
      userId: String(user.qq), loginUserId: linkedScanId(user, e), canContinue: async () => { try { const currentUser = await NoteUser.create(e); const current = balanceIdentity(currentUser, e, 'gs'); const b = currentUser.getUidData(uid, 'gs'); const m = b?.type === 'ck' ? currentUser.mysUsers?.[b.ltuid] : null; return !current.message && String(currentUser.qq) === String(user.qq) && current.uid === uid && String(m?.ltuid) === String(mys.ltuid) && m?.ck === mys.ck } catch { return false } }, onStart: () => e.reply(appendQQBotButtons(e, '注意：查询原石等余额需要登录游戏，可能使同账号正在游玩的《原神》下线，请在游戏离线时使用。\n' + (forceRefresh ? '正在更新当前余额，请稍候…' : '正在读取当前余额，请稍候…'))),
      onQueued: position => e.reply(appendQQBotButtons(e, '余额查询已加入游戏操作队列，当前排第 ' + position + ' 位。')) })
    const names = ['primogems', 'mora', 'intertwined_fate', 'acquaint_fate']
    if (!result?.completed || String(result.uid) !== uid || !result.primary_store_snapshot_seen ||
      !Number.isFinite(Date.parse(result.queried_at)) || !names.every(k => Number.isSafeInteger(result.balances?.[k]) && result.balances[k] >= 0)) return unavailable(result?.message || '余额暂未读取成功，请稍后再试')
    const b = result.balances, format = n => n.toLocaleString('en-US')
    return { available: true, uid, cached: !!result.cached, stale: !!result.stale, message: result.message || '', timestamp: new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(result.queried_at)), primogems: format(b.primogems), mora: format(b.mora), intertwined: format(b.intertwined_fate), acquaint: format(b.acquaint_fate), wishes: format(Math.floor(b.primogems / 160) + b.intertwined_fate), gemWishes: format(Math.floor(b.primogems / 160)), remainder: b.primogems % 160 }
  } catch {
    logger.warn('[原石余额] 查询未完成，账号信息未写入日志')
    return unavailable('余额查询暂不可用，请稍后再试')
  }
}
