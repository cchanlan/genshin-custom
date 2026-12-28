import { BiliPcQrError } from './biliPcQrLogin.js'
import { eventBot, isQQBot, qqImage, rejected, replyLimited } from './qqBotDelivery.js'

/** QR encoder supplies PNG bytes. Keep the original reply/context; no sibling plugin or image host. */
export async function sendBiliPcQr(event, text, image, reply) {
  if (!Buffer.isBuffer(image) || image.length < 8 || image.length >= 900000 ||
      !image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new BiliPcQrError('invalid_qr_image', '二维码图片异常，未发送；请稍后重试。')
  }
  const bot = eventBot(event)
  let message
  if (isQQBot(event, bot)) {
    const native = qqImage(event, image, bot)
    if (!native) {
      throw new BiliPcQrError('qqbot_image_unavailable', '当前 QQBot 适配器没有可用的原生图片发送能力，二维码未发送；请管理员检查适配器。')
    }
    message = [text, native]
  } else {
    message = [text, globalThis.segment.image(image)]
  }
  const receipt = await reply(message)
  if (replyLimited(receipt)) throw new BiliPcQrError('reply_limit', '本次回复已超时或超限，请重新发起扫码。')
  if (rejected(receipt)) throw new BiliPcQrError('image_send_failed', '二维码图片发送失败，请稍后重试。')
  return receipt
}
