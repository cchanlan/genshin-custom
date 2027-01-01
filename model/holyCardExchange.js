// Inventory matching uses only the MiYouShe record API. It never opens a game session.
export class CardExchangeError extends Error {}
export const PAGE_SIZE = 4
export const RESULT_TTL = 600
export function parseExchangeCommand(message = '') {
  const m = /^#原神圣牌交换(?:\s+(.+))?$/.exec(String(message).trim())
  if (!m) return null
  const arg = (m[1] || '').trim()
  if (!arg) return { action: 'query', keyword: '' }
  if (['参与', '退出'].includes(arg)) return { action: arg === '参与' ? 'join' : 'leave' }
  const contact = /^联系\s*([1-9]\d{0,3})(?:\s+([a-z0-9]{6}))?$/i.exec(arg)
  if (contact) return { action: 'contact', rank: Number(contact[1]), ...(contact[2] ? { queryId: contact[2].toUpperCase() } : {}) }
  const page = /^第?([1-9]\d{0,3})页$/.exec(arg)
  if (page) return { action: 'page', page: Number(page[1]) }
  if (/^(联系|第?\d|帮助)/.test(arg) || arg.length > 16) throw new CardExchangeError('发送 #原神圣牌交换 查询；指定牌名可在后面加空格和牌名。联系群友请发送 #原神圣牌交换 联系 1。')
  return { action: 'query', keyword: arg }
}
export function normalizeCardState(raw, now = Date.now()) {
  if (!raw || !Array.isArray(raw.list) || !Number.isInteger(raw.total_num) || raw.total_num < 1 || raw.list.length !== raw.total_num) {
    throw new CardExchangeError('圣牌数据不完整，暂时无法确认可交换数量，请稍后再试。')
  }
  const seen = new Set()
  const cards = raw.list.map(c => {
    const name = typeof c?.name === 'string' ? c.name.trim() : ''
    const count = c?.unlock_num
    if (!name || seen.has(name) || typeof c.is_unlock !== 'boolean' || !Number.isSafeInteger(count) || count < 0 || (!c.is_unlock && count > 0)) {
      throw new CardExchangeError('圣牌数据不完整，暂时无法确认可交换数量，请稍后再试。')
    }
    seen.add(name)
    const icon = /^https:\/\/[\w.-]*mihoyo\.com\//.test(c.icon || '') || /^https:\/\/[\w.-]*hoyoverse\.com\//.test(c.icon || '') ? c.icon : ''
    return { name, count, unlocked: c.is_unlock, icon }
  })
  return { cards, time: now, total: cards.length, collected: cards.filter(c => c.unlocked && c.count > 0).length }
}
const needs = card => !card.unlocked || card.count < 1
export function matchCards(self, other, keyword = '') {
  // Unknown/missing card rows are never interpreted as missing inventory.
  const own = new Map(self.cards.map(c => [c.name, c]))
  const theirs = new Map(other.cards.map(c => [c.name, c]))
  const receive = other.cards.filter(c => c.unlocked && c.count > 1 && own.has(c.name) && needs(own.get(c.name))).map(c => ({ ...c, extra: c.count - 1 }))
  const give = self.cards.filter(c => c.unlocked && c.count > 1 && theirs.has(c.name) && needs(theirs.get(c.name))).map(c => ({ ...c, extra: c.count - 1 }))
  if (!receive.length || (keyword && !receive.some(c => c.name.includes(keyword)))) return null
  return { receive, give, mutual: give.length > 0, score: Math.min(receive.length, give.length), time: other.time }
}
export function rankMatches(matches) {
  return matches.sort((a, b) => Number(b.mutual) - Number(a.mutual) || b.score - a.score || b.receive.length - a.receive.length || String(a.member.id).localeCompare(String(b.member.id)) || String(a.uid).localeCompare(String(b.uid)))
}
export function exchangeText(data) {
  const lines = [`原神圣牌交换 · ${data.nickname}`, `UID ${data.uid} · 已收集 ${data.collected}/${data.total}`, data.coverage, data.freshness]
  if (data.emptyText) lines.push('', data.emptyText)
  for (const m of data.matches) lines.push('', `${m.rank}. ${m.member.name} · UID ${m.uid}${m.mutual ? '' : '（可求赠）'}`, `TA 给你：${m.receive.map(c => `${c.name}（余${c.extra}）`).join('、')}`, m.mutual ? `你给 TA：${m.give.map(c => `${c.name}（余${c.extra}）`).join('、')}` : '你暂无 TA 缺少的重复牌，需对方同意赠送。')
  lines.push('', `第 ${data.page}/${data.pages} 页 · 共 ${data.matchCount} 个候选角色`, `联系：#原神圣牌交换 联系 序号 ${data.queryId}`, ...(data.pages > 1 ? [`翻页：#原神圣牌交换 第${data.nextPage}页`] : []), '每种留一张；各项是备选，不代表可同时成交。交换前请游戏内确认数量和赠送限制。')
  return lines.join('\n')
}
