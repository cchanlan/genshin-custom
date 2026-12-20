import { createRequire } from 'node:module'

/** Reuse installed encoders; never require an unrelated plugin for clean JiuLi installs. */
export function loadBiliQrEncoder({ requireModule = createRequire(import.meta.url), requireSibling = createRequire(new URL('../../xiaoyao-cvs-plugin/apps/qrLogin.js', import.meta.url)) } = {}) {
  try { return requireModule('qrcode') } catch {}
  try { return requireSibling('qrcode') } catch {}
  const { QRCodeWriter, BarcodeFormat, EncodeHintType } = requireModule('@zxing/library')
  const sharp = requireModule('sharp')
  return {
    async toBuffer(text, options) {
      const width = options.width || 420
      const hints = new Map([[EncodeHintType.MARGIN, options.margin ?? 4], [EncodeHintType.ERROR_CORRECTION, options.errorCorrectionLevel || 'M']])
      const matrix = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, width, width, hints)
      const w = matrix.getWidth(), h = matrix.getHeight(), pixels = Buffer.alloc(w * h, 255)
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (matrix.get(x, y)) pixels[y * w + x] = 17
      return sharp(pixels, { raw: { width: w, height: h, channels: 1 } }).png().toBuffer()
    },
  }
}