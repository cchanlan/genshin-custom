import test from 'node:test'
import assert from 'node:assert/strict'
import { createGameOperationQueue } from '../model/gameOperationQueue.js'
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
const tick = () => new Promise(resolve => setImmediate(resolve))
test('runs at most two different accounts and starts the next queued task when a slot opens', async () => {
 const q = createGameOperationQueue({ limit: 2 }), a = deferred(), b = deferred(), started = []
 const p1 = q.run({ identity: 'gs:1:100000001', kind: 'craft' }, async () => { started.push('a'); await a.promise; return 'a' })
 const p2 = q.run({ identity: 'gs:2:100000002', kind: 'daily' }, async () => { started.push('b'); await b.promise; return 'b' })
 const p3 = q.run({ identity: 'gs:3:100000003', kind: 'expedition' }, async () => { started.push('c'); return 'c' })
 await tick(); assert.deepEqual(started, ['a', 'b']); assert.equal(q.state.active.size, 2); assert.equal(q.state.waiting.length, 1)
 a.resolve(); assert.equal(await p1, 'a'); assert.equal(await p3, 'c'); assert.deepEqual(started, ['a', 'b', 'c'])
 b.resolve(); assert.equal(await p2, 'b'); assert.equal(q.state.active.size, 0)
})
test('keeps the same account serialized but lets another account use a free slot', async () => {
 const q = createGameOperationQueue({ limit: 2 }), first = deferred(), other = deferred(), started = []
 const p1 = q.run({ identity: 'gs:1:100000001', kind: 'craft' }, async () => { started.push('first'); await first.promise })
 await tick()
 const p2 = q.run({ identity: 'gs:1:100000001', kind: 'routine' }, async () => { started.push('same-account-second') })
 const p3 = q.run({ identity: 'sr:2:200000002', kind: 'balance' }, async () => { started.push('other-account'); await other.promise })
 await tick(); assert.deepEqual(started, ['first', 'other-account']); assert.equal(q.state.active.size, 2)
 first.resolve(); await p1; await p2; other.resolve(); await p3; assert.deepEqual(started, ['first', 'other-account', 'same-account-second'])
})
test('routine token allows nested steps to reuse its account lease', async () => {
 const q = createGameOperationQueue({ limit: 2 }), token = Symbol('routine'), started = []
 await q.run({ identity: 'gs:7:100000007', kind: 'routine', token }, async () => {
  await q.run({ identity: 'gs:7:100000007', kind: 'craft', token }, async () => { started.push('nested') })
  assert.equal(q.state.active.size, 1)
 })
 assert.deepEqual(started, ['nested']); assert.equal(q.state.active.size, 0)
})
test('deduplicates queued copies of the same message and reports queue position', async () => {
 const q = createGameOperationQueue({ limit: 1 }), hold = deferred(), notices = []
 const active = q.run({ identity: 'gs:1:100000001', kind: 'craft' }, () => hold.promise); await tick()
 let runs = 0
 const opts = { identity: 'gs:2:100000002', kind: 'daily', dedupeKey: 'message-9', onQueued: n => notices.push(n) }
 const one = q.run(opts, async () => ++runs), two = q.run(opts, async () => ++runs)
 assert.equal(one, two); await tick(); assert.deepEqual(notices, [1]); hold.resolve(); await active
 assert.equal(await one, 1); assert.equal(runs, 1)
})
test('expires a task that waited too long without running its operation', async () => {
 const q = createGameOperationQueue({ limit: 1, maxWaitMs: 15 }), hold = deferred()
 const active = q.run({ identity: 'gs:1:100000001', kind: 'craft' }, () => hold.promise); await tick()
 let ran = false
 const result = await q.run({ identity: 'gs:2:100000002', kind: 'daily' }, async () => { ran = true })
 assert.equal(ran, false); assert.equal(result.status, 'not_sent'); assert.match(result.message, /超时/)
 hold.resolve(); await active
})
test('routine queue saturation and timeout remain retryable busy results', async () => {
 const q = createGameOperationQueue({ limit: 1, maxQueue: 0 }), hold = deferred()
 const active = q.run({ identity: 'gs:1:100000001', kind: 'craft' }, () => hold.promise); await tick()
 const full = await q.run({ identity: 'gs:2:100000002', kind: 'routine' }, async () => 'never')
 assert.equal(full.busy, true); assert.equal(full.status, 'not_sent')
 hold.resolve(); await active
 const t = createGameOperationQueue({ limit: 1, maxWaitMs: 10 }), held = deferred()
 const active2 = t.run({ identity: 'gs:1:100000001', kind: 'craft' }, () => held.promise); await tick()
 const timed = await t.run({ identity: 'gs:2:100000002', kind: 'routine' }, async () => 'never')
 assert.equal(timed.busy, true); assert.equal(timed.status, 'not_sent')
 held.resolve(); await active2
})
