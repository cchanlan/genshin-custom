import test from 'node:test'
import assert from 'node:assert/strict'
import {createUdpAck} from '../model/balanceUdpAck.js'
const prefix=Buffer.from('1234567890abcdef','hex')
function packet(h,sn,ts=123){const b=Buffer.alloc(h+3);prefix.copy(b);b[8]=81;b.writeUInt32LE(ts,12);b.writeUInt32LE(sn,16);b.writeUInt32LE(3,24);return b}
for(const h of [28,32])test('local ack '+h+' preserves timestamp and cumulative gap boundary',()=>{
 const sent=[],a=createUdpAck(h,prefix,b=>sent.push(b));a.receive(packet(h,0));assert.equal(sent.at(-1).readUInt32LE(20),1);a.receive(packet(h,2));assert.equal(sent.at(-1).readUInt32LE(20),1);a.receive(packet(h,1));assert.equal(sent.at(-1).readUInt32LE(20),3);assert.equal(sent.at(-1).readUInt32LE(12),123);assert.equal(sent.at(-1).readUInt32LE(24),0);a.receive(packet(h,1));assert.equal(sent.at(-1).readUInt32LE(20),3);a.receive(packet(h,300));assert.equal(sent.length,4);a.close();a.receive(packet(h,3));assert.equal(sent.length,4)
})
test('wrong session and malformed data cannot generate ack',()=>{let n=0;const a=createUdpAck(28,prefix,()=>n++);a.receive(Buffer.alloc(20));const b=packet(28,0);b[0]^=1;a.receive(b);const c=packet(28,0);c.writeUInt32LE(100,24);a.receive(c);assert.equal(n,0)})
