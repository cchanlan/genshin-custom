import { localLegendCatalog } from './localLegendCatalog.js'
import { isOtherUserMention, linkedScanId } from './queryIdentity.js'
export const localLegendRule = '^#(?:查询|更新)地方传奇$'
export const localLegendHelp = '发送 #查询地方传奇：查看当前本人账号的Boss图片和三枚徽章进度。首次查询需要登录游戏；之后显示上次成功结果。\n发送 #更新地方传奇：登录游戏读取最新进度。查询可能使正在游玩的同账号下线，请在游戏离线时使用。\n目前支持国服官服的豪斗旅纪地方传奇。请先私聊机器人发送 #扫码登录 绑定当前本人账号。'
export function localLegendIdentity(user, e) {
  if (isOtherUserMention(e)) return { message: '地方传奇仅支持查询当前绑定的本人账号。' }
  const uid = String(user?.getUid('gs') || '')
  if (!uid) return { message: '请先私聊机器人发送 #扫码登录，绑定本人原神账号。' }
  const binding = user.getUidData(uid, 'gs')
  const mys = binding?.type === 'ck' ? user.mysUsers?.[binding.ltuid] : null
  if (!mys?.ck || String(mys.ltuid) !== String(binding.ltuid) || !mys.getUids('gs').map(String).includes(uid)) return { message: '当前原神UID尚未绑定本人CK，请私聊机器人发送 #扫码登录 后重试。' }
  if (!/^[1-3]\d{8}$/.test(uid)) return { message: '地方传奇查询目前仅支持原神国服官服。' }
  return { uid, owner: String(mys.ltuid), ck: mys.ck, device: mys.device, userId: String(user.qq), loginUserId: linkedScanId(user, e) }
}
export function validLocalLegendResult(r, uid, { maxAge = Infinity, now = Date.now() } = {}) {
  const time = Date.parse(r?.queried_at)
  if (r?.completed !== true || String(r.uid) !== String(uid) || r.legend_snapshot_seen !== true ||
      !Number.isFinite(time) || time > now + 60000 || now - time > maxAge || !Array.isArray(r.legends) || r.legends.length !== localLegendCatalog.length) return false
  const seen = new Set()
  return r.legends.every(row => {
    const boss = localLegendCatalog.find(b => b.id === row?.id)
    if (!boss || seen.has(row.id) || !Array.isArray(row.medals) || row.medals.length !== boss.maxMedals) return false
    seen.add(row.id)
    return row.medals.every(m => m === null || (typeof m?.completed === 'boolean' && typeof m?.claimed === 'boolean' && (!m.claimed || m.completed)))
  })
}
export function localLegendView(result) {
  if (!validLocalLegendResult(result, result?.uid)) throw new Error('invalid local legend result')
  let earned = 0, unknown = 0, full = 0
  const rows = new Map(result.legends.map(b => [b.id, b]))
  const bosses = localLegendCatalog.map(b => {
    const medals = rows.get(b.id).medals.map(m => ({ state: m === null ? 'unknown' : m.completed ? 'earned' : 'locked', label: m === null ? '未解锁或暂无记录' : m.completed ? '已完成' : '未完成' }))
    const count = medals.filter(m => m.state === 'earned').length
    const missing = medals.filter(m => m.state === 'unknown').length
    earned += count; unknown += missing; if (count === b.maxMedals) full++
    return { ...b, medals, count, unknown: missing, complete: count === b.maxMedals, countText: missing ? `${count} + ?` : String(count) }
  })
  return { uid: result.uid, earned, unknown, full, total: localLegendCatalog.reduce((n,b) => n+b.maxMedals,0), bossCount: bosses.length,
    groups: [1,2].map(id => ({ title: id === 1 ? '挪德卡莱' : '至冬', earned: bosses.filter(b => b.group === id).reduce((n,b) => n+b.count,0), total: bosses.filter(b => b.group === id).reduce((n,b) => n+b.maxMedals,0), bosses: bosses.filter(b => b.group === id) })),
    time: new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false }).format(new Date(result.queried_at)),
    source: result.stale ? '更新未完成 · 显示上次记录' : result.cached ? '上次查询记录' : '本次游戏查询',
    hint: result.message || '发送 #更新地方传奇 获取最新进度', cached: !!result.cached }
}
export function localLegendText(result) {
  const v=localLegendView(result)
  return [`地方传奇 · UID ${v.uid}`, `徽章 ${v.earned}/${v.total}${v.unknown ? ` · ${v.unknown}项暂无记录` : ''}`, ...v.groups.flatMap(g => [g.title, ...g.bosses.map(b => `${b.name}：${b.countText}/${b.maxMedals}`)]), `${v.source} · ${v.time}`, v.hint].join('\n')
}
