// Negotiated UDP framing: uint16 length followed by each unchanged datagram.
export const UDP_BATCH = 'udp-batch-v1'
const MAX_PACKET = 4096, MAX_BATCH = 65536, MAX_COUNT = 64
export function decodeBatch(data) {
  if (!Buffer.isBuffer(data) || !data.length || data.length > MAX_BATCH) throw new Error('Invalid UDP batch')
  const packets = []; let offset = 0
  while (offset < data.length) {
    if (offset + 2 > data.length || packets.length >= MAX_COUNT) throw new Error('Invalid UDP framing')
    const size = data.readUInt16BE(offset); offset += 2
    if (!size || size > MAX_PACKET || offset + size > data.length) throw new Error('Invalid UDP packet')
    packets.push(data.subarray(offset, offset + size)); offset += size
  }
  return packets
}
export function createBatchSender(send, onError) {
  let queue = [], bytes = 0, timer, closed = false
  const flush = () => {
    clearTimeout(timer); timer = undefined
    if (closed || !queue.length) return
    const out = Buffer.allocUnsafe(bytes); let offset = 0
    for (const packet of queue) { out.writeUInt16BE(packet.length, offset); packet.copy(out, offset + 2); offset += packet.length + 2 }
    queue = []; bytes = 0; send(out)
  }
  return {
    push(packet) {
      if (closed) return
      if (!packet.length || packet.length > MAX_PACKET) throw new Error('Invalid UDP packet')
      if (bytes + packet.length + 2 > MAX_BATCH || queue.length >= MAX_COUNT) flush()
      queue.push(packet); bytes += packet.length + 2
      if (!timer) timer = setTimeout(() => { try { flush() } catch { onError() } }, 2)
    },
    close() { closed = true; clearTimeout(timer); queue = []; bytes = 0 }
  }
}
