import { BiliPcQrError } from './biliPcQrLogin.js'

function eventBot(event) {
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
  return Array.isArray(value.data) && value.data.some(confirmed)
}
function rejected(receipt) {
  return !confirmed(receipt) && (receipt === false || receipt?.ok === false || receipt?.success === false ||
    [receipt?.error, receipt?.errors].flat().some(Boolean) ||
    (receipt?.retcode != null && ![0, 1].includes(Number(receipt.retcode))))
}

/** QR encoder supplies PNG bytes. Keep the original reply/context; no sibling plugin or image host. */
export async function sendBiliPcQr(event, text, image, reply) {
  if (!Buffer.isBuffer(image) || image.length < 8 || image.length >= 900000 ||
      !image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new BiliPcQrError('invalid_qr_image', '二维码图片异常，未发送；请稍后重试。')
  }
  const bot = eventBot(event), adapter = bot?.adapter
  const qqbot = [adapter?.id, typeof adapter === 'string' ? adapter : '', event?.adapter?.id, bot?.version?.id]
    .some(id => String(id || '').toLowerCase() === 'qqbot')
  let message
  if (qqbot) {
    const sdk = bot?.sdk
    const group = event?.isGroup || event?.group_id != null || event?.groupId != null || event?.group_openid != null || event?.raw_event?.d?.group_openid != null
    const method = group ? 'sendGroupMessage' : 'sendPrivateMessage'
    if (typeof sdk?.[method] !== 'function') {
      throw new BiliPcQrError('qqbot_image_unavailable', '当前 QQBot 适配器没有可用的原生图片发送能力，二维码未发送；请管理员检查适配器。')
    }
    message = [text, { type: 'raw', data: [{ type: 'image', file: image }] }]
  } else {
    message = [text, globalThis.segment.image(image)]
  }
  const receipt = await reply(message)
  if (rejected(receipt)) throw new BiliPcQrError('image_send_failed', '二维码图片发送失败，请稍后重试。')
  return receipt
}