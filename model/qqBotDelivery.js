// Only the current connection may deliver a reply. Never route through another bot.
export function eventBot(event) {
  if (event?.bot) return event.bot
  const id = event?.self_id, root = globalThis.Bot
  if (id == null || !root) return null
  for (const table of [root.bots, root]) {
    const key = String(id), keys = [id, key]
    if (/^[1-9]\d*$/.test(key) && Number.isSafeInteger(Number(key))) keys.push(Number(key))
    const bot = table instanceof Map ? keys.map(k => table.get(k)).find(Boolean) : table?.[key]
    const owned = table instanceof Map || Object.prototype.hasOwnProperty.call(table ?? {}, key)
    if (bot && String(bot.uin ?? bot.self_id ?? (owned ? key : '')) === key) return bot
  }
  if (!Array.isArray(root.uin) && String(root.uin ?? root.self_id ?? '') === String(id)) return root
  return null
}
function confirmed(value) {
  if (!value || typeof value !== 'object') return false
  if (Array.isArray(value)) return value.some(confirmed)
  if ([value.message_id, value.msg_id, value.id].flat().some(id => id != null && id !== '' && id !== false)) return true
  return Array.isArray(value.data) ? value.data.some(confirmed) : Boolean(value.data?.id)
}
export function rejected(receipt) {
  return !confirmed(receipt) && (receipt === false || receipt?.ok === false || receipt?.success === false ||
    [receipt?.error, receipt?.errors].flat().some(Boolean) ||
    (receipt?.retcode != null && ![0, 1].includes(Number(receipt.retcode))))
}

export function isQQBot(event, bot = eventBot(event)) {
  return [bot?.adapter, event?.adapter, bot?.version].some(adapter =>
    [adapter?.id, adapter?.name, typeof adapter === 'string' ? adapter : '']
      .some(id => String(id || '').toLowerCase() === 'qqbot'))
}

export function isGuild(event) {
  return event?.platform === 'guild-channel' || event?.platform === 'guild-private' ||
    event?.message_type === 'guild' || event?.guild_id != null || event?.guildId != null ||
    event?.channel_id != null || event?.channelId != null ||
    (isQQBot(event) && String(event?.group_id ?? event?.user_id ?? '').startsWith('qg_'))
}

export function qqImage(event, image, bot = eventBot(event)) {
  if (!isQQBot(event, bot)) return image
  const group = event?.isGroup || event?.group_id != null || event?.groupId != null ||
    event?.group_openid != null || event?.raw_event?.d?.group_openid != null
  const guild = isGuild(event)
  const method = guild ? (event?.platform === 'guild-private' || (!group && event?.isPrivate) ? 'sendDirectMessage' : 'sendGuildMessage')
    : (group ? 'sendGroupMessage' : 'sendPrivateMessage')
  if (typeof bot?.sdk?.[method] !== 'function') return null
  const file = Buffer.isBuffer(image) ? image : image?.file ?? image?.data?.file
  if (!file) return null
  // Keep the standard image segment so the adapter can combine it with buttons.
  return typeof globalThis.segment?.image === 'function'
    ? globalThis.segment.image(file)
    : { type: 'image', file }
}

export function qqDelivered(receipt) {
  return receipt === true || confirmed(receipt)
}

export function replyLimited(receipt) {
  const errors = [receipt, receipt?.error, receipt?.errors].flat()
  return !qqDelivered(receipt) && errors.some(e => [e?.code, e?.err_code, e?.detail?.code].some(code => String(code) === '40034128'))
}

// null: passive reply window exhausted; do not try another message on this event.
export async function sendReportImage(event, image, send) {
  if (!image) return false
  // 云崽 / JiuLi 的 e.reply 发送失败时返回 { error: [...] } 而不是 false，必须用 rejected 判定，否则失败会被当成成功、兜底文字发不出去
  if (!isQQBot(event)) {
    let receipt
    try { receipt = await send(image) } catch (error) { receipt = { error } }
    return !rejected(receipt)
  }
  const message = qqImage(event, image)
  if (!message) return false
  let receipt
  try { receipt = await send(message) } catch (error) { receipt = { error } }
  if (qqDelivered(receipt)) return true
  if (replyLimited(receipt)) {
    globalThis.logger?.warn?.('[原神] QQBot 被动回复已超时或超限，未继续补发')
    return null
  }
  return false
}
