/**
 * 私聊发送：只以有效回执确认成功，群里绝不回退发令牌。
 * 适配 OneBot v11 群临时会话与 QQBot 原生私聊。
 */
const flatten = value => Array.isArray(value) ? value.flat(Infinity) : [value]

function pickMessageIds(result) {
  const data = Array.isArray(result?.data) ? result.data : [result?.data]
  const raw = [
    result?.message_id, result?.messageId, result?.seq, result?.id,
    ...data.flatMap(item => [item?.message_id, item?.messageId, item?.seq, item?.id]),
  ]
  return flatten(raw)
    .map(item => typeof item === 'number' && Number.isFinite(item) ? String(item) : item)
    .map(item => typeof item === 'string' ? item.trim() : '')
    .filter(Boolean)
}

function receiptErrors(result) {
  const data = Array.isArray(result?.data) ? result.data : [result?.data]
  return flatten([result?.error, result?.errors, ...data.flatMap(item => [item?.error, item?.errors])]).filter(Boolean)
}

function pickMessageId(result) {
  return pickMessageIds(result)[0] || ''
}

export function isConfirmedReceipt(result) {
  if (Array.isArray(result)) return result.some(isConfirmedReceipt)
  if (!result || typeof result !== 'object') return false
  if (receiptErrors(result).length || result.ok === false || result.success === false) return false
  if (result.status !== undefined && !['ok', 'success'].includes(result.status)) return false
  if (result.retcode !== undefined && ![0, 1].includes(Number(result.retcode))) return false
  return Boolean(pickMessageId(result))
}

function resolveBot(bot, selfId) {
  if (bot) return bot
  const id = String(selfId || '').trim()
  const root = globalThis.Bot
  if (!root) return null
  if (!id) return root
  for (const table of [root.bots, root]) {
    if (!table) continue
    const value = table instanceof Map ? table.get(id) : table[id]
    if (value) return value
  }
  const direct = [root.uin, root.self_id, root.user_id, root.id]
    .flatMap(value => Array.isArray(value) ? value : [value])
    .some(value => String(value ?? '') === id)
  return direct ? root : null
}

export async function sendPrivate(userId, message, { bot, selfId, groupId } = {}) {
  const target = String(userId || '').trim()
  if (!target) return { ok: false, reason: 'no_target' }
  const api = resolveBot(bot, selfId)
  let reason = 'no_api'
  try {
    const friend = api?.pickFriend?.(target)
    if (typeof friend?.sendMsg === 'function') {
      const result = await friend.sendMsg(message)
      if (isConfirmedReceipt(result)) return { ok: true, via: 'friend', messageId: pickMessageId(result) }
      reason = result?.message || result?.error || 'unconfirmed_receipt'
    }
  } catch (error) {
    reason = error?.message || 'send_failed'
  }
  globalThis.logger?.debug?.(`[原神令牌] 私聊 ${target} 未确认成功：${reason}`)

  const numeric = value => /^\d+$/.test(String(value ?? '')) && Number.isSafeInteger(Number(value)) && Number(value) > 0
  if (api?.adapter?.name === 'OneBotv11' && typeof api.sendApi === 'function' && numeric(target) && numeric(groupId)) {
    try {
      const result = await api.sendApi('send_private_msg', {
        user_id: Number(target), group_id: Number(groupId),
        message: [{ type: 'text', data: { text: String(message) } }],
      })
      if (isConfirmedReceipt(result)) return { ok: true, via: 'group_temp', messageId: pickMessageId(result) }
      reason = result?.message || result?.error || 'unconfirmed_receipt'
    } catch (error) { reason = error?.message || 'send_failed' }
  }
  return { ok: false, reason }
}
