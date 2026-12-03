import { createBrotliCompress, createBrotliDecompress, constants } from 'node:zlib'

export const UDP_BROTLI = 'udp-brotli-v1'
const MAX_FRAME = 65536, MAX_TOTAL = 48 * 1024 * 1024, MAX_PENDING = 4 * 1024 * 1024

// Each session/direction has its own dictionary. Only opaque UDP batches enter it.
// Length prefixes restore batch boundaries across arbitrary stream chunking.
export function createUdpCompression(send, receive, onError) {
  const encoder = createBrotliCompress({ params: {
    [constants.BROTLI_PARAM_QUALITY]: 3,
    [constants.BROTLI_PARAM_LGWIN]: 20
  } })
  const decoder = createBrotliDecompress()
  let closed = false, pending = Buffer.alloc(0), encodedInput = 0, decodedInput = 0
  const stats = { rawSent: 0, wireSent: 0, wireReceived: 0, rawReceived: 0 }
  const close = () => { if (closed) return; closed = true; encoder.destroy(); decoder.destroy(); pending = Buffer.alloc(0) }
  const fail = error => { if (closed) return; close(); onError(error) }
  encoder.on('error', fail); decoder.on('error', fail)
  encoder.on('data', data => {
    if (closed) return
    try { stats.wireSent += data.length; send(data) } catch (error) { fail(error) }
  })
  decoder.on('data', data => {
    if (closed) return
    try {
      decodedInput += data.length
      if (decodedInput > MAX_TOTAL) throw new Error('UDP decompression limit')
      pending = pending.length ? Buffer.concat([pending, data]) : data
      let offset = 0
      while (pending.length - offset >= 4) {
        const size = pending.readUInt32BE(offset)
        if (!size || size > MAX_FRAME) throw new Error('Invalid compressed UDP frame')
        if (pending.length - offset < size + 4) break
        stats.rawReceived += size
        const frame = pending.subarray(offset + 4, offset + 4 + size)
        offset += size + 4
        receive(frame)
        if (closed) return
      }
      pending = Buffer.from(pending.subarray(offset))
      if (pending.length > MAX_FRAME + 4) throw new Error('UDP frame buffer limit')
    } catch (error) { fail(error) }
  })
  return {
    send(data) {
      if (closed) return
      if (!Buffer.isBuffer(data) || !data.length || data.length > MAX_FRAME) throw new Error('Invalid UDP batch')
      encodedInput += data.length + 4
      if (encodedInput > MAX_TOTAL || encoder.writableLength > MAX_PENDING) throw new Error('UDP compression queue limit')
      const framed = Buffer.allocUnsafe(data.length + 4)
      framed.writeUInt32BE(data.length); data.copy(framed, 4)
      stats.rawSent += data.length
      encoder.write(framed)
      encoder.flush(constants.BROTLI_OPERATION_FLUSH)
    },
    receive(data) {
      if (closed) return
      if (!Buffer.isBuffer(data) || !data.length || data.length > MAX_FRAME || decoder.writableLength > MAX_PENDING) throw new Error('Invalid compressed UDP data')
      stats.wireReceived += data.length
      if (stats.wireReceived > MAX_TOTAL) throw new Error('UDP compressed traffic limit')
      decoder.write(data)
    },
    stats() { return { ...stats } },
    close
  }
}
