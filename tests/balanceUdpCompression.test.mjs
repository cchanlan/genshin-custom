import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { brotliCompressSync } from 'node:zlib'
import { createUdpCompression } from '../model/balanceUdpCompression.js'

async function roundtrip(frames, split = false) {
  const output = []; let sender, receiver, finish, fail
  const done = new Promise((resolve, reject) => { finish = resolve; fail = reject })
  const timer = setTimeout(() => fail(new Error('roundtrip timeout')), 5000)
  receiver = createUdpCompression(() => {}, data => { output.push(Buffer.from(data)); if (output.length === frames.length) finish() }, fail)
  sender = createUdpCompression(data => {
    if (split) for (let i=0;i<data.length;i+=7) receiver.receive(data.subarray(i,i+7))
    else receiver.receive(data)
  }, () => {}, fail)
  try {
    for (const data of frames) sender.send(data)
    await done
    assert.deepEqual(output, frames)
    return sender.stats()
  } finally { clearTimeout(timer); sender.close(); receiver.close() }
}

test('random and maximum batches preserve every byte and boundary', async () => {
  await roundtrip([Buffer.from([0]),crypto.randomBytes(1402),crypto.randomBytes(65536),crypto.randomBytes(47)])
})
test('arbitrary compressed chunk boundaries preserve ordered datagrams', async () => {
  await roundtrip(Array.from({length:25},(_,i)=>crypto.randomBytes(32+i*101)),true)
})
test('dictionary compresses retransmission-shaped repeated ciphertext', async () => {
  const distinct=Array.from({length:6},()=>crypto.randomBytes(30000));
  const repeated=[...distinct,...distinct,...distinct];
  const stats=await roundtrip(repeated)
  assert.ok(stats.wireSent < stats.rawSent * .45, JSON.stringify(stats))
  console.log(JSON.stringify({compression:stats}))
})
test('concurrent sessions have independent dictionaries', async () => {
  await Promise.all(Array.from({length:4},()=>roundtrip([crypto.randomBytes(4096),crypto.randomBytes(8192)])))
})
test('close clears pending output and ignores late input', async () => {
  let emitted=0
  const codec=createUdpCompression(()=>emitted++,()=>emitted++,()=>emitted++)
  codec.send(crypto.randomBytes(65000));codec.close();codec.send(Buffer.from([1]));codec.receive(Buffer.from([1]));
  await new Promise(r=>setTimeout(r,20));assert.equal(emitted,0)
})
test('invalid decompressed frame length is rejected', async () => {
  let codec
  const error=await new Promise(resolve=>{codec=createUdpCompression(()=>{},()=>assert.fail('invalid frame accepted'),resolve);const b=Buffer.alloc(4);b.writeUInt32BE(65537);codec.receive(brotliCompressSync(b))})
  assert.match(error.message,/Invalid compressed UDP frame/);codec.close()
})
test('outbound frame and queue bounds are enforced', () => {
  const codec=createUdpCompression(()=>{},()=>{},()=>{})
  assert.throws(()=>codec.send(Buffer.alloc(65537)),/Invalid UDP batch/)
  assert.throws(()=>{for(let i=0;i<100;i++)codec.send(Buffer.alloc(65536))},/queue limit/)
  codec.close()
})
