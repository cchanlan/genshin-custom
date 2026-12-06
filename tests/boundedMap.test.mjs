import test from 'node:test'
import assert from 'node:assert/strict'
import { pruneEntries, setBoundedEntry, trimMap } from '../model/boundedMap.js'

test('prunes expired entries while preserving live cooldowns', () => {
  const map = new Map([['expired', 10], ['live', 20], ['invalid', NaN]])
  const removed = pruneEntries(map, until => !Number.isFinite(until) || until <= 15)
  assert.equal(removed, 2)
  assert.deepEqual([...map], [['live', 20]])
})

test('bounded cache writes refresh recency and evict the oldest key', () => {
  const map = new Map([['a', 1], ['b', 2], ['c', 3]])
  setBoundedEntry(map, 'a', 4, 3)
  setBoundedEntry(map, 'd', 5, 3)
  assert.deepEqual([...map], [['c', 3], ['a', 4], ['d', 5]])
  assert.equal(trimMap(map, 2), 2)
  assert.deepEqual([...map.keys()], ['a', 'd'])
})
