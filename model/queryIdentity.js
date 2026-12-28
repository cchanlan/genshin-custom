import { eventBot, isGuild, isQQBot } from './qqBotDelivery.js'

const id = value => typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint' ? String(value) : ''
const firstId = (...values) => { for (const value of values) { const key = id(value); if (key) return key } return '' }
const mentionId = value => id(value?.qq ?? value?.data?.qq ?? value?.user_id ?? value?.id ?? value)
const selfTag = part => part?.is_you === true || part?.is_you === 'true' || part?.data?.is_you === true || part?.data?.is_you === 'true'

/** Official-bot adapters have exposed the sender at several depths; keep the original opaque ID. */
export function eventUserId(e) {
  const direct = id(e?.user_id)
  if (direct && !/^\[object\s+.+\]$/i.test(direct) && !/^(?:undefined|null)$/i.test(direct)) return direct
  return firstId(
    e?.sender?.user_id,
    e?.sender?.user_openid,
    e?.sender?.member_openid,
    e?.author?.id,
    e?.author?.user_openid,
    e?.author?.member_openid,
    e?.member_openid,
    e?.user_openid,
    e?.raw_event?.d?.author?.id,
    e?.raw_event?.d?.author?.user_openid,
    e?.raw_event?.d?.author?.member_openid,
    e?.raw?.author?.id,
    e?.raw?.author?.user_openid,
    e?.raw?.author?.member_openid,
  )
}

/** The host can set BOTH atBot and at on a message. Only discard targets identified as this bot or the sender. */
export function getOtherUserMention(e) {
  const scalar = Array.isArray(e?.at) ? e.at : [e?.at]
  const parts = Array.isArray(e?.message) ? e.message.filter(p => p?.type === 'at' || p?.type === 'mention') : []
  const bot = eventBot(e), self = id(e?.self_id ?? bot?.uin)
  const ignored = new Set(['', '0', 'all', eventUserId(e)])
  // 官机可能只有 mentions；优先保留适配器已生成的 qq，原始 OpenID 按当前连接的规则补前缀。
  if (isQQBot(e, bot)) {
    const guild = isGuild(e)
    const normalized = raw => {
      const key = id(raw)
      if (!key) return ''
      if (guild) return key.startsWith('qg_') ? key : 'qg_' + key
      return typeof bot?.addPerfix === 'function' ? bot.addPerfix(key) : key
    }
    for (const raw of [e?.bot_openid, bot?.info?.id, bot?.info?.tiny_id]) {
      if (id(raw)) { ignored.add(id(raw)); ignored.add(normalized(raw)) }
    }
    const mentions = e?.mentions ?? e?.raw_event?.d?.mentions
    if (Array.isArray(mentions)) for (const m of mentions) {
      if (!m || m.scope === 'all') continue
      const raw = firstId(m.member_openid, m.user_openid, m.user_id, m.id)
      if (raw) parts.push({ ...m, user_id: raw, qq: normalized(raw) })
    }
  }
  for (const raw of [self, bot?.uin, bot?.self_id, bot?.user_id, bot?.id, bot?.tiny_id, bot?.info?.id, bot?.info?.appid, bot?.info?.tiny_id]) {
    const key = id(raw)
    if (!key) continue
    ignored.add(key); ignored.add('qg_' + key)
    if (self) { ignored.add(self + ':' + key); ignored.add(self + '\uf03a' + key) }
  }
  // A guild mention may carry the bot's OpenID instead of its local connection ID.
  for (const p of [...parts, ...scalar]) {
    if (!selfTag(p)) continue
    for (const key of [mentionId(p), id(p?.user_id), id(p?.data?.user_id)]) if (key) ignored.add(key)
  }
  for (const p of [...scalar, ...parts]) {
    const target = mentionId(p)
    if (!ignored.has(target)) return target
  }
  return ''
}
export const isOtherUserMention = e => !!getOtherUserMention(e)

/** Xiaoyao saves under the actual sender. Accept a second key only for a main/sub binding resolved by NoteUser. */
export function linkedScanId(user, e) {
  const sender = eventUserId(e), main = id(user?.qq)
  return sender && main && sender !== main && id(e?.mainUserId) === main && id(e?.originalUserId) === sender ? sender : undefined
}
