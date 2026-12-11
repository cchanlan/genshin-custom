const id = value => typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint' ? String(value) : ''
const mentionId = value => id(value?.qq ?? value?.data?.qq ?? value?.user_id ?? value?.id ?? value)
const selfTag = part => part?.is_you === true || part?.is_you === 'true' || part?.data?.is_you === true || part?.data?.is_you === 'true'

/** The host can set BOTH atBot and at on a message. Only discard targets identified as this bot or the sender. */
export function getOtherUserMention(e) {
  const scalar = Array.isArray(e?.at) ? e.at : [e?.at]
  const parts = Array.isArray(e?.message) ? e.message.filter(p => p?.type === 'at' || p?.type === 'mention') : []
  const self = id(e?.self_id ?? e?.bot?.uin), bot = e?.bot ?? (self ? globalThis.Bot?.[self] : undefined)
  const ignored = new Set(['', '0', id(e?.user_id)])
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
  const sender = id(e?.user_id), main = id(user?.qq)
  return sender && main && sender !== main && id(e?.mainUserId) === main && id(e?.originalUserId) === sender ? sender : undefined
}
