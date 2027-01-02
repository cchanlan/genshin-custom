import { CardExchangeError, normalizeCardState, matchCards, rankMatches, PAGE_SIZE, RESULT_TTL } from './holyCardExchange.js'
import { eventBot, isQQBot, isGuild } from './qqBotDelivery.js'
import { eventUserId } from './queryIdentity.js'

const CACHE_TTL = 60
const flights = new Map()
let active = 0
const waiting = []
async function limited(fn) {
  if (active >= 3) await new Promise(resolve => waiting.push(resolve))
  else active++
  try { return await fn() } finally {
    const next = waiting.shift()
    if (next) next()
    else active--
  }
}
const scalar = x => typeof x === 'string' || typeof x === 'number' || typeof x === 'bigint' ? String(x) : ''
const key = (...parts) => 'Yz:genshin:holy-card:v1:' + JSON.stringify(parts.map(String))
const displayTime = time => new Date(time).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
const safeName = text => String(text || '群友').replace(/[\x00-\x1f]/g, '').slice(0, 36)

function memberName(value, ids = []) {
  for (const [text, nameRank] of [[value?.card, 3], [value?.member_nickname, 3], [value?.nickname, 2], [value?.username, 2], [value?.user?.username, 2]]) {
    const name = scalar(text).replace(/[\x00-\x1f]/g, '').trim().slice(0, 36)
    if (name && !ids.includes(name)) return { name, nameRank }
  }
  return { name: '群友', nameRank: 0 }
}
const nameRank = member => member?.nameRank ?? (member?.name && member.name !== member.id && member.name !== '群友' ? 2 : 0)
function mergeMemberName(member, other) {
  if (other && nameRank(other) > nameRank(member)) Object.assign(member, { name: other.name, nameRank: nameRank(other) })
  return member
}
function normalizeMember(e, value, mapKey = '') {
  if (value?.error || value?.bot || value?.is_bot) return null
  const bot = eventBot(e)
  // List endpoints may return bare IDs; keyed Maps and member objects remain valid.
  const ids = [mapKey, value, value?.user_id, value?.member_openid, value?.user_openid, value?.openid, value?.user?.id, value?.tiny_id, value?.id].map(scalar).filter(Boolean)
  let id = ids[0]
  if (!id) return null
  if (isQQBot(e, bot)) {
    if (isGuild(e)) id = id.startsWith('qg_') ? id : 'qg_' + id
    else if (typeof bot?.addPerfix === 'function') id = bot.addPerfix(id)
  }
  if ([e.self_id, bot?.uin, bot?.self_id].some(x => x != null && String(x) === id)) return null
  return { id, ...memberName(value, [...ids, id]), qqLabel: '本群成员 · 按序号联系' }
}
// Only enrich confirmed members on the displayed page, never enumerate bindings or friends.
async function fillMemberNames(e, members) {
  const bot = eventBot(e), group = e.group || bot?.pickGroup?.(e.group_id)
  const pending = [...new Map(members.map(m => [m.id, m])).values()].filter(m => nameRank(m) < 3)
  let index = 0, requested = 0
  await Promise.all(Array.from({ length: Math.min(3, pending.length) }, async () => {
    while (index < pending.length) {
      const member = pending[index++]
      let timer
      try {
        const handle = typeof group?.pickMember === 'function' ? group.pickMember(member.id) : bot?.pickMember?.(e.group_id, member.id)
        let request
        if (typeof handle?.getInfo === 'function') request = () => handle.getInfo()
        else if (typeof handle?.getGroupMemberInfo === 'function') request = () => handle.getGroupMemberInfo()
        else if (typeof group?.getGroupMemberInfo === 'function') {
          // QQBot's group API takes raw OpenIDs; its pickMember handle accepts prefixed IDs.
          if (isQQBot(e, bot) && typeof bot?.removePerfix !== 'function') continue
          const id = isQQBot(e, bot) ? bot.removePerfix(member.id) : member.id
          request = () => group.getGroupMemberInfo(id)
        }
        if (!request) continue
        requested++
        const raw = await Promise.race([Promise.resolve().then(request), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('member info timeout')), 2500) })])
        if (raw?.error || raw?.status === 'failed' || (raw?.retcode != null && Number(raw.retcode) !== 0)) continue
        mergeMemberName(member, normalizeMember(e, raw?.data ?? raw, member.id))
      } catch { /* Nickname lookup must never prevent a valid exchange result. */ }
      finally { clearTimeout(timer) }
    }
  }))
  return requested
}
function memberRows(raw) {
  if (raw?.error || raw?.status === 'failed' || (raw?.retcode != null && Number(raw.retcode) !== 0)) return null
  if (raw instanceof Map) return { rows: [...raw].map(([id, value]) => [id, value]), complete: true }
  if (Array.isArray(raw)) return { rows: raw.map(v => ['', v]), complete: !raw.some(v => v?.error) }
  const data = raw?.data ?? raw
  if (Array.isArray(data?.members)) return { rows: data.members.map(v => ['', v]), cursor: data.next_cursor, complete: !data.next_cursor && !data.error }
  if (data && data !== raw && typeof data === 'object') return memberRows(data)
  if (raw && typeof raw === 'object' && !('retcode' in raw) && !('error' in raw) && !('data' in raw)) {
    const entries = Object.entries(raw)
    if (entries.length && entries.every(([, v]) => v && typeof v === 'object')) return { rows: entries, complete: true }
  }
  return null
}
/** Never enumerate a global binding table to guess group membership. */
export async function groupMembers(e) {
  const bot = eventBot(e), group = e.group || bot?.pickGroup?.(e.group_id)
  const members = new Map()
  let complete = false
  const add = (rows, namesOnly = false) => {
    for (const [id, value] of rows) {
      const member = normalizeMember(e, value, id)
      if (!member) continue
      const previous = members.get(member.id)
      if (previous) mergeMemberName(previous, member)
      else if (!namesOnly) members.set(member.id, member)
    }
  }
  // Official adapters may expose only a partial observed-member Map. Prefer the list endpoint.
  const list = group?.getMemberList || group?.getGroupMemberList
  if (typeof list === 'function') {
    try {
      let cursor
      const cursors = new Set()
      for (let page = 0; page < 100; page++) {
        const parsed = memberRows(await list.call(group, cursor))
        if (!parsed) break
        add(parsed.rows)
        if (!parsed.cursor) { complete = parsed.complete; break }
        if (cursors.has(parsed.cursor)) break
        cursors.add(parsed.cursor); cursor = parsed.cursor
      }
    } catch { /* Fall back only to members observed on this connection in this group. */ }
  }
  // Even a complete bare-ID list needs the local group cache for display names.
  // A cache may enrich that list, but must not resurrect members absent from it.
  let cached
  try { if (typeof group?.getMemberMap === 'function') cached = await group.getMemberMap() } catch { /* Try this bot's group cache below. */ }
  cached ??= bot?.gml?.get?.(e.group_id) ?? bot?.gml?.get?.(String(e.group_id))
  const parsed = memberRows(cached)
  if (parsed) {
    add(parsed.rows, complete)
    if (!complete) complete = !isQQBot(e, bot) && parsed.complete
  }
  const sender = members.get(eventUserId(e))
  if (sender) mergeMemberName(sender, normalizeMember(e, e.sender, sender.id))
  return { members, complete }
}

export class HolyCardService {
  constructor({ user, fetchState, store = () => globalThis.redis, now = () => Date.now(), members = groupMembers }) {
    Object.assign(this, { user, fetchState, store, now, members })
  }
  context(e) {
    if (!e?.group_id || isGuild(e)) throw new CardExchangeError(isGuild(e) ? '圣牌交换目前仅支持群聊，不支持频道或私信；请在群里发送 #原神圣牌交换。' : '圣牌交换仅支持在群聊中查询，请在群里发送 #原神圣牌交换。')
    const sender = eventUserId(e), botId = scalar(e.self_id ?? eventBot(e)?.uin)
    if (!sender || !botId) throw new CardExchangeError('暂时无法确认当前群聊身份，请稍后再试。')
    return { sender, botId, groupId: String(e.group_id), scope: [botId, String(e.group_id)] }
  }
  async read(k) {
    const value = await this.store().get(k)
    if (!value) return null
    try { return JSON.parse(value) } catch { return null }
  }
  async write(k, value, ttl) {
    const store = this.store(), text = JSON.stringify(value)
    if (typeof store.setEx === 'function') return store.setEx(k, ttl, text)
    return store.set(k, text, { EX: ttl })
  }
  async options(context) { return await this.store().hGetAll(key('options', ...context.scope)) || {} }
  async participation(e, enabled) {
    const c = this.context(e)
    await this.store().hSet(key('options', ...c.scope), c.sender, enabled ? '0' : '1')
    return enabled ? '已参与本群圣牌交换匹配。发送 #原神圣牌交换 查看可交换群友。' : '已退出本群圣牌交换匹配，不再向本群展示你的交换信息。重新参与请发送 #原神圣牌交换 参与。'
  }
  async inventory(account, force = false) {
    const cacheKey = key('inventory', account.owner, account.uid, account.ltuid)
    if (!force) {
      const cache = await this.read(cacheKey)
      if (cache && this.now() - cache.time < CACHE_TTL * 1000 && Array.isArray(cache.cards)) return cache
    }
    // A forced contact verification never joins an older ordinary query.
    const flightKey = cacheKey + (force ? ':verify' : '')
    if (flights.has(flightKey)) return flights.get(flightKey)
    const request = limited(async () => {
      const raw = await this.fetchState(account)
      if (Number(raw?.retcode) !== 0) {
        const message = [-100, 10001].includes(Number(raw?.retcode)) ? '米游社 Cookie 已失效，请私聊机器人发送 #扫码登录 后重试。' : Number(raw?.retcode) === 10102 ? '米游社战绩未公开，暂时无法读取圣牌，请在米游社开启对应战绩展示后重试。' : '暂时无法读取圣牌数据，请稍后重试。'
        throw new CardExchangeError(message)
      }
      const state = normalizeCardState(raw?.data?.tarot_card_state, this.now())
      await this.write(cacheKey, state, CACHE_TTL)
      return state
    }).finally(() => flights.delete(flightKey))
    flights.set(flightKey, request)
    return request
  }
  async identity(e, id) {
    return this.user({ user_id: id, self_id: e.self_id, bot: eventBot(e), game: 'gs' })
  }
  async query(e, keyword = '') {
    const c = this.context(e), opts = await this.options(c)
    if (opts[c.sender] === '1') throw new CardExchangeError('你已退出本群交换匹配。重新参与请发送 #原神圣牌交换 参与。')
    const selfUser = await this.identity(e, c.sender)
    if (!selfUser?.currentUid) throw new CardExchangeError('请先绑定原神账号；私聊机器人发送 #扫码登录 后再查询。')
    const account = selfUser.accounts.find(a => a.uid === selfUser.currentUid && selfUser.currentType === 'ck')
    if (!account) throw new CardExchangeError('当前原神账号没有可用的米游社 Cookie。圣牌查询不登录游戏，请先切换到已绑定 Cookie 的账号，或私聊 #扫码登录。')
    const own = await this.inventory(account)
    if (keyword && !own.cards.some(card => card.name.includes(keyword))) throw new CardExchangeError(`没有找到「${keyword}」这张圣牌，请检查牌名。`)
    const group = await this.members(e)
    // A message itself confirms only its sender, never anyone from another group.
    const sender = group.members.get(c.sender) || { id: c.sender, ...memberName(e.sender, [c.sender]) }
    const excluded = new Set(selfUser.accounts.map(a => a.uid))
    const candidates = new Map()
    let bindFailures = 0
    for (const member of group.members.values()) {
      if (member.id === c.sender || opts[member.id] === '1') continue
      try {
        const person = await this.identity(e, member.id)
        if (!person || person.owner === selfUser.owner) continue
        for (const item of person.accounts) {
          if (!excluded.has(item.uid) && !candidates.has(item.uid)) candidates.set(item.uid, { account: item, member })
        }
      } catch { bindFailures++ }
    }
    const list = [...candidates.values()], results = []
    let index = 0, failed = 0, checked = 0, cached = 0, timedOut = 0
    const deadline = this.now() + 45000
    const worker = async () => {
      while (index < list.length) {
        const { account: item, member } = list[index++]
        if (this.now() > deadline) { timedOut++; continue }
        try {
          const state = await this.inventory(item)
          checked++; if (this.now() - state.time > 1000) cached++
          const match = matchCards(own, state, keyword)
          if (match) results.push({ ...match, member, uid: item.uid, owner: item.owner })
        } catch { failed++ }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, list.length) }, worker))
    const ordered = rankMatches(results), mutualResults = ordered.filter(m => m.mutual)
    await fillMemberNames(e, [sender, ...(mutualResults.length ? mutualResults : ordered).slice(0, PAGE_SIZE).map(m => m.member)])
    // Re-check live membership and opt-outs after inventory AND nickname requests.
    const latest = await this.members(e), latestOpts = await this.options(c)
    if (latestOpts[c.sender] === '1') throw new CardExchangeError('你已退出本群圣牌交换匹配。')
    const available = rankMatches(results.filter(m => latest.members.has(m.member.id) && latestOpts[m.member.id] !== '1'))
    const mutual = available.filter(m => m.mutual)
    const matches = (mutual.length ? mutual : available).map((m, i) => ({ ...m, rank: i + 1, member: mergeMemberName(latest.members.get(m.member.id), m.member) }))
    const session = { version: 1, queryId: Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, '0'), scope: c.scope, sender: c.sender, uid: account.uid, owner: account.owner, nickname: sender.name, own, keyword, matches, time: this.now(), stats: { candidates: list.length, checked, failed, cached, timedOut, bindFailures, complete: group.complete && latest.complete } }
    await this.write(key('result', ...c.scope, c.sender), session, RESULT_TTL)
    return this.view(session, 1)
  }
  async session(e) {
    const c = this.context(e), saved = await this.read(key('result', ...c.scope, c.sender))
    if (!saved || saved.version !== 1 || this.now() - saved.time > RESULT_TTL * 1000) throw new CardExchangeError('查询结果已过期，请重新发送 #原神圣牌交换。')
    if ((await this.options(c))[c.sender] === '1') throw new CardExchangeError('你已退出本群圣牌交换匹配。')
    return { c, saved }
  }
  view(saved, page) {
    const pages = Math.max(1, Math.ceil(saved.matches.length / PAGE_SIZE))
    if (page > pages) throw new CardExchangeError(`这次查询只有 ${pages} 页。请发送 #原神圣牌交换 第${pages}页。`)
    const s = saved.stats, total = saved.matches.length
    const emptyText = total ? '' : saved.own.collected === saved.own.total ? '你的圣牌已集齐；本次没有你需要交换的牌。' : s.checked === 0 ? '本次未取得其他群友的有效圣牌数据，暂时无法匹配。' : '本次查到的群友中，暂时没有可交换或可求赠的圣牌。'
    return { queryId: saved.queryId, nickname: saved.nickname, uid: saved.uid, collected: saved.own.collected, total: saved.own.total, keyword: saved.keyword, matches: saved.matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(m => ({ ...m, member: { ...m.member, name: m.member.name === m.member.id ? '群友' : safeName(m.member.name), qqLabel: '本群成员 · 按序号联系' }, updatedAt: displayTime(m.time) })), matchCount: total, memberCount: new Set(saved.matches.map(m => m.member.id)).size, page, pages, nextPage: page < pages ? page + 1 : 1, donationOnly: total > 0 && !saved.matches[0].mutual, emptyText,
      missing: saved.own.cards.filter(c => !c.unlocked || c.count < 1).map(c => c.name).join(' · ') || '已集齐',
      extras: saved.own.cards.filter(c => c.unlocked && c.count > 1).map(c => `${c.name} ×${c.count - 1}`).join(' · ') || '暂无重复牌',
      coverage: `候选 ${s.candidates} 个角色 · 成功 ${s.checked} · 失败 ${s.failed} · 未完成 ${s.timedOut}${s.bindFailures ? ` · 绑定读取失败 ${s.bindFailures}` : ''}${s.complete ? '' : ' · 仅覆盖已确认的本群成员'}`,
      freshness: `本人数据 ${displayTime(saved.own.time)} · 查询完成 ${displayTime(saved.time)}${s.cached ? ` · ${s.cached} 个角色复用60秒内数据` : ''} · 结果保留10分钟`,
    }
  }
  async page(e, number) {
    const { c, saved } = await this.session(e), current = await this.members(e), opts = await this.options(c)
    // Keep the original ranks so a member leaving never makes a contact number point at someone else.
    saved.matches = saved.matches.filter(m => current.members.has(m.member.id) && opts[m.member.id] !== '1').map(m => ({ ...m, member: current.members.get(m.member.id) }))
    const sender = current.members.get(c.sender) || { id: c.sender, ...memberName(e.sender, [c.sender]) }
    const requested = await fillMemberNames(e, [sender, ...saved.matches.slice((number - 1) * PAGE_SIZE, number * PAGE_SIZE).map(m => m.member)])
    if (requested) {
      const finalMembers = await this.members(e), finalOpts = await this.options(c)
      if (finalOpts[c.sender] === '1') throw new CardExchangeError('你已退出本群圣牌交换匹配。')
      saved.matches = saved.matches.filter(m => finalMembers.members.has(m.member.id) && finalOpts[m.member.id] !== '1')
    }
    saved.nickname = sender.name
    return this.view(saved, number)
  }
  async contact(e, rank, queryId = '') {
    const { c, saved } = await this.session(e), match = saved.matches.find(m => m.rank === rank)
    if (!match) throw new CardExchangeError('没有这个交换序号，请先查看本次查询结果。')
    if (!queryId) throw new CardExchangeError(`为避免联系错人，请发送查询图上的完整指令：#原神圣牌交换 联系 ${rank} ${saved.queryId}`)
    if (queryId !== saved.queryId) throw new CardExchangeError('这条联系指令对应的查询结果已更新，请使用最新查询图上的完整联系指令。')
    const members = await this.members(e), opts = await this.options(c)
    if (!members.members.has(match.member.id) || opts[match.member.id] === '1') throw new CardExchangeError('这位群友目前不在可联系范围内，请重新查询。')
    const [selfUser, otherUser] = await Promise.all([this.identity(e, c.sender), this.identity(e, match.member.id)])
    const a = selfUser?.accounts.find(a => a.uid === saved.uid && a.owner === saved.owner)
    const b = otherUser?.accounts.find(a => a.uid === match.uid && a.owner === match.owner)
    if (!a || !b || a.owner === b.owner) throw new CardExchangeError('账号绑定已变化，请重新查询圣牌交换。')
    const [self, other] = await Promise.all([this.inventory(a, true), this.inventory(b, true)])
    const fresh = matchCards(self, other, saved.keyword)
    if (!fresh || fresh.mutual !== match.mutual) throw new CardExchangeError('双方圣牌数量已变化，原交换方案不再适用，请重新查询。')
    // Do not mention after a user opts out while the upstream requests are running.
    const finalOpts = await this.options(c), finalMembers = await this.members(e)
    if (finalOpts[c.sender] === '1' || finalOpts[match.member.id] === '1' || !finalMembers.members.has(match.member.id)) throw new CardExchangeError('群友的参与状态已变化，请重新查询。')
    const give = fresh.give.map(c => c.name).join('、'), receive = fresh.receive.map(c => c.name).join('、')
    const requester = memberName(e.sender, [c.sender])
    const requesterName = requester.nameRank ? requester.name : saved.nickname === c.sender ? '群友' : saved.nickname
    return { target: match.member.id, text: `\n${safeName(requesterName)} 想和你${fresh.mutual ? '交换圣牌' : '商量赠送圣牌'}：\n对方 UID ${saved.uid} · 你的 UID ${match.uid}\n${fresh.mutual ? `对方可给你：${give}\n希望你提供：${receive}` : `希望你赠送：${receive}\n对方暂没有你缺少的重复牌，可自行决定是否赠送。`}\n每种留一张，各牌为备选；已重新查询数量，请双方在游戏内确认后操作。` }
  }
}
