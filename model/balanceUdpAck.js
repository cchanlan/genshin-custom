// Acknowledge only datagrams already accepted by this connection's bounded
// reliable WSS sender. A broken tunnel tears down the temporary game socket.
export const UDP_EDGE_ACK = 'udp-edge-ack-v1'
export function createUdpAck(headerSize, prefix, send) {
  if (![28,32].includes(headerSize) || !Buffer.isBuffer(prefix) || prefix.length !== 8) throw new Error('Invalid UDP acknowledgement context')
  let next = 0, closed = false
  const pending = new Set(), stats = { received: 0, acknowledgements: 0 }
  return {
    receive(data) {
      if (closed || !Buffer.isBuffer(data) || data.length < headerSize) return
      const pushes = []
      for (let at = 0; at < data.length;) {
        if (at + headerSize > data.length || !data.subarray(at,at+8).equals(prefix)) return
        const command=data[at+8],length=data.readUInt32LE(at+24)
        if (![81,82,83,84].includes(command) || length > data.length-at-headerSize || (command!==81 && length!==0)) return
        if (command===81) pushes.push({at,sequence:data.readUInt32LE(at+16)})
        at += headerSize + length
      }
      const accepted = []
      for (const item of pushes) {
        const delta=(item.sequence-next)|0
        if (delta >= 256) continue
        if (delta >= 0) pending.add(item.sequence)
        accepted.push(item)
        while (pending.delete(next)) next=(next+1)>>>0
      }
      stats.received += pushes.length
      // The accepted bytes now live in the reliable relay queue. Keep the
      // receive window bounded, including out-of-order sequence numbers.
      for (let index=0;index<accepted.length;index+=32) {
        const entries=accepted.slice(index,index+32),out=Buffer.alloc(entries.length*headerSize)
        entries.forEach(({at,sequence},i)=>{
          const offset=i*headerSize
          prefix.copy(out,offset);out[offset+8]=82
          out.writeUInt16LE(Math.max(0,256-pending.size),offset+10)
          out.writeUInt32LE(data.readUInt32LE(at+12),offset+12)
          out.writeUInt32LE(sequence,offset+16);out.writeUInt32LE(next,offset+20)
        })
        if(out.length){send(out);stats.acknowledgements+=entries.length}
      }
    },
    stats(){return {...stats}},
    close(){closed=true;pending.clear()}
  }
}
