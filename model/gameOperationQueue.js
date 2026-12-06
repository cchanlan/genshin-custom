const QUEUE_KEY = Symbol.for('genshin.balance.operation.queue.v1')
const DEFAULT_LIMIT = 2
const DEFAULT_MAX_QUEUE = 30
const DEFAULT_MAX_WAIT_MS = 15 * 60 * 1000
const fullResult = () => ({ completed: false, status: 'not_sent', message: '游戏操作队列已满，请稍后重试；本次未开始操作。' })
const timeoutResult = () => ({ completed: false, status: 'not_sent', message: '等待游戏操作超时，本次未开始操作，请重新发送指令。' })

export function createGameOperationQueue({ limit = DEFAULT_LIMIT, maxQueue = DEFAULT_MAX_QUEUE, maxWaitMs = DEFAULT_MAX_WAIT_MS } = {}) {
  const state = { active: new Map(), waiting: [], sequence: 0 }
  const cap = Math.max(1, Math.min(DEFAULT_LIMIT, Number(limit) || DEFAULT_LIMIT))

  function find(identity, kind, dedupeKey) {
    const active = state.active.get(String(identity))
    if (active && active.kind === kind && (dedupeKey === undefined || active.dedupeKey === dedupeKey)) return active.promise
    const queued = state.waiting.find(item => item.identity === String(identity) && item.kind === kind && (dedupeKey === undefined || item.dedupeKey === dedupeKey))
    return queued?.promise
  }

  function isOwner(identity, token) {
    const active = state.active.get(String(identity))
    return !!token && active?.token === token
  }

  function pump() {
    while (state.active.size < cap) {
      // Preserve FIFO among runnable accounts while not wasting a free slot on
      // a task that is blocked behind another task for the same account.
      const index = state.waiting.findIndex(item => !state.active.has(item.identity))
      if (index < 0) return
      const item = state.waiting.splice(index, 1)[0]
      if (item.timer) clearTimeout(item.timer)
      item.timer = null
      item.started = true
      const lease = { id: item.id, identity: item.identity, kind: item.kind, token: item.token, dedupeKey: item.dedupeKey, promise: null }
      state.active.set(item.identity, lease)
      const work = Promise.resolve().then(item.task)
      lease.promise = item.promise
      const finish = () => {
        if (state.active.get(item.identity) === lease) state.active.delete(item.identity)
        pump()
      }
      work.then(value => { finish(); item.resolve(value) }, error => { finish(); item.reject(error) })
    }
  }

  function run({ identity, kind, token, dedupeKey, onQueued }, task) {
    identity = String(identity || '')
    if (!identity || typeof task !== 'function') return Promise.resolve(fullResult())
    if (token && isOwner(identity, token)) return Promise.resolve().then(task)
    const existing = dedupeKey === undefined ? null : find(identity, kind, dedupeKey)
    if (existing) return existing
    if (state.waiting.length >= maxQueue) return Promise.resolve(kind === 'routine' ? { ...fullResult(), busy: true } : fullResult())
    let resolve, reject
    const promise = new Promise((res, rej) => { resolve = res; reject = rej })
    const item = { id: ++state.sequence, identity, kind, token: token || Symbol(kind || 'operation'), dedupeKey, task, resolve, reject, promise, started: false, timer: null }
    state.waiting.push(item)
    if (Number.isFinite(maxWaitMs) && maxWaitMs > 0) {
      item.timer = setTimeout(() => {
        const index = state.waiting.indexOf(item)
        if (index < 0) return
        state.waiting.splice(index, 1)
        item.timer = null
        resolve(item.kind === 'routine' ? { ...timeoutResult(), busy: true } : timeoutResult())
        pump()
      }, maxWaitMs)
      item.timer.unref?.()
    }
    pump()
    if (!item.started && typeof onQueued === 'function') {
      const position = state.waiting.indexOf(item) + 1
      Promise.resolve().then(() => onQueued(position)).catch(() => {})
    }
    return promise
  }

  return { run, find, isOwner, pump, state, limit: cap }
}

const globalQueue = globalThis[QUEUE_KEY] ||= createGameOperationQueue()
export const runGameOperation = (options, task) => globalQueue.run(options, task)
export const findGameOperation = (identity, kind, dedupeKey) => globalQueue.find(identity, kind, dedupeKey)
export const isGameOperationOwner = (identity, token) => globalQueue.isOwner(identity, token)
export const gameOperationQueueState = globalQueue.state
