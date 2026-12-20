import test from 'node:test'
import assert from 'node:assert/strict'
import { withBiliSession, biliSessionKey } from '../model/biliSession.js'

const tick=()=>new Promise(resolve=>setImmediate(resolve))
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}

test('same B服 user serializes game logins while different users can proceed',async()=>{
 const hold=deferred(),order=[],same={selfId:'9',userId:'42'},other={selfId:'9',userId:'43'}
 const first=withBiliSession(same,async()=>{order.push('same-1-start');await hold.promise;order.push('same-1-end')})
 await tick()
 const second=withBiliSession(same,async()=>{order.push('same-2')})
 const parallel=withBiliSession(other,async()=>{order.push('other')})
 await tick();assert.deepEqual(order,['same-1-start','other'])
 hold.resolve();await Promise.all([first,second,parallel])
 assert.deepEqual(order,['same-1-start','other','same-1-end','same-2'])
 assert.equal(biliSessionKey(same),'9\0'+'42')
})
