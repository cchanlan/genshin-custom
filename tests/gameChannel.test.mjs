import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveGenshinBindingChannel, resolveGenshinClientChannel } from '../model/gameChannel.js'

test('game channel requires an explicit persisted Bilibili binding and matching credential path', () => {
  assert.equal(resolveGenshinBindingChannel({ type: 'ck', ltuid: '7' }), 'official')
  assert.equal(resolveGenshinBindingChannel({ type: 'bili_pc', source: 'bili_pc' }), 'bilibili_pc')
  assert.equal(resolveGenshinBindingChannel({ type: 'ck', source: 'bili_pc' }), null)
  assert.equal(resolveGenshinBindingChannel({ type: 'bili_pc', source: 'ck' }), null)
  assert.equal(resolveGenshinClientChannel(undefined, 'ltuid=7;', null), 'official')
  assert.equal(resolveGenshinClientChannel('bili_pc', '', { account_uid: '123456789' }), 'bilibili_pc')
  assert.equal(resolveGenshinClientChannel(undefined, 'ltuid=7;', { account_uid: '123456789' }), null)
  assert.equal(resolveGenshinClientChannel('official', '', { account_uid: '123456789' }), null)
  assert.equal(resolveGenshinClientChannel('bili_pc', 'ltuid=7;', { account_uid: '123456789' }), null)
})
