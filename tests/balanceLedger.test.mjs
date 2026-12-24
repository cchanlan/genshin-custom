import { isOtherUserMention, getOtherUserMention, linkedScanId } from '../model/queryIdentity.js'
import { resolveGenshinBindingChannel } from '../model/gameChannel.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'

// Exercise the real handlers and identity policy with only account storage, API and rendering isolated.
const source = await fs.readFile(new URL('../apps/ledger.js', import.meta.url), 'utf8')
const identitySource = await fs.readFile(new URL('../model/balanceIdentity.js', import.meta.url), 'utf8')
const identityFactory = new Function('isOtherUserMention', 'NoteUser', 'resolveGenshinBindingChannel', identitySource.replace(/^import .*\r?\n/gm, '').replace(/export /g, '') + '\nreturn { balanceIdentity, prepareBalanceIdentity }')
const { balanceIdentity, prepareBalanceIdentity } = identityFactory(isOtherUserMention, { create: async e => {
  if (e.lookupFails) throw Error('account database unavailable')
  return e.bindingUser
} }, resolveGenshinBindingChannel)
globalThis.segment = { button: value => ({ type: 'button', value }) }
globalThis.logger = { warn() {} }
const uid = '100000001', otherUid = '100000002'
function account(game, kind = 'valid') {
  const chosen = kind === 'no_uid' || kind === 'other_game' ? '' : uid
  const mys = { ltuid: '7', ck: kind === 'empty_ck' ? '  ' : 'test-cookie', getUids: g => g === game && kind !== 'uid_mismatch' ? [uid] : [otherUid] }
  return {
    qq: '42',
    getUid: g => g === game ? chosen : otherUid,
    getCkUid: () => assert.fail('must not fall back to another CK UID'),
    getUidData: (u, g) => u === uid && g === game ? { type: kind === 'uid_only' || kind === 'other_ck' ? 'reg' : 'ck', ltuid: kind === 'owner_mismatch' ? '8' : '7' } : undefined,
    mysUsers: kind === 'no_ck' ? {} : { 7: mys, 8: mys },
  }
}
function harness(game, { kind = 'valid', method = 'ledger', history = false, data, balance, prepare = prepareBalanceIdentity, at, lookupFails = false, beforeRead, beforeBalance, message } = {}) {
  const state = { reads: 0, logins: 0, renders: [], replies: [], balanceOptions: [] }
  class Ledger {
    constructor(e) { this.e = e; if (e.msg.includes('星琼')) e.isSr = true; this.screenData = { game } }
    async read() {
      state.reads++
      if (beforeRead) await beforeRead(this.e)
      return data === undefined ? { uid, game } : data && { ...data }
    }
    get() { return this.read() }
    ledgerCount() { return this.read() }
    ledgerCountHistory() { return this.read() }
  }
  const query = async (e, requestedUid, options) => {
    state.balanceOptions.push(options)
    state.logins++
    assert.equal(requestedUid, uid)
    assert.equal(e.uid, uid)
    if (beforeBalance) await beforeBalance(e)
    return balance === undefined ? { available: true, uid } : { ...balance }
  }
  const Handler = new Function('plugin', 'Ledger', 'prepareBalanceIdentity', 'getLiveStarRailBalance', 'getLiveBalance', 'ledgerView', 'pickLedgerArtwork',
    source.slice(source.indexOf('export class')).replace('export class', 'return class'))(class { constructor(options) { this.rule = options.rule } }, Ledger, prepare, query, query, () => ({ available: false }), game => ({ game, name: game === 'sr' ? '三月七' : '芙宁娜', url: 'file:///official-splash.webp' }))
  const h = new Handler()
  let msg = game === 'sr' ? '*星琼' : '#原石'
  if (method === 'ledgerCount') msg += '统计'
  else if (method === 'ledgerCountHistory') msg = game === 'sr' ? '*去年星琼统计' : '#去年原石统计'
  else if (history) msg += '11月'
  h.e = { user_id: '42', msg: message || msg, isSr: game === 'sr', at, lookupFails, bindingUser: account(game, kind) }
  h.reply = async value => { state.replies.push(value); return true }
  h.e.reply = h.reply
  h.renderImg = async (plugin, template, value) => { state.renders.push(value); return 'image' }
  return { h, state, run: () => h[method]() }
}
for (const game of ['gs', 'sr']) {
  for (const kind of ['no_uid', 'uid_only', 'other_game', 'other_ck', 'no_ck', 'empty_ck', 'uid_mismatch', 'owner_mismatch']) {
    test(game + ' identity rejects ' + kind, () => {
      const result = balanceIdentity(account(game, kind), { user_id: '42' }, game)
      assert.equal(result.uid, undefined)
      assert.match(result.message, /绑定|扫码登录/)
    })
  }
  test(game + ' pins the current game and ignores an inherited UID', async () => {
    const e = { user_id: '42', uid: otherUid, mysSelfUid: true, bindingUser: account(game) }
    assert.deepEqual(await prepareBalanceIdentity(e, game), { uid })
    assert.equal(e.uid, uid)
    assert.equal(e.game, game)
    assert.equal(e.mysSelfUid, true)
  })
  test(game + ' preserves authorized main/sub account linking', async () => {
    const e = { user_id: '99', bindingUser: account(game) }
    assert.equal((await prepareBalanceIdentity(e, game)).uid, uid)
  })
  for (const route of [{ method: 'ledger' }, { method: 'ledger', history: true }, { method: 'ledgerCount' }, { method: 'ledgerCountHistory' }]) {
    const label = route.method + (route.history ? ' history' : '')
    for (const kind of ['no_uid', 'uid_only', 'other_ck']) {
      test(game + ' ' + label + ' stops ' + kind + ' before any data or render', async () => {
        const { run, state } = harness(game, { ...route, kind })
        await run()
        assert.equal(state.reads, 0)
        assert.equal(state.logins, 0)
        assert.equal(state.renders.length, 0)
        assert.equal(state.replies.length, 1)
        assert.match(state.replies[0], /#扫码登录/)
        if (kind === 'no_uid') assert.ok(state.replies[0].includes(game === 'sr' ? '#星铁绑定uid' : '#绑定uid'))
        else assert.match(state.replies[0], /本人CK/)
      })
    }
    test(game + ' ' + label + ' supports a verified account', async () => {
      const { run, state } = harness(game, route)
      await run()
      assert.equal(state.reads, 1)
      assert.equal(state.logins, route.method === 'ledger' && !route.history ? 1 : 0)
      assert.equal(state.renders.length, 1)
      assert.equal(state.renders[0].uid, uid)
    })
    test(game + ' ' + label + ' cannot query another sender by mention', async () => {
      const { run, state } = harness(game, { ...route, at: '43' })
      await run()
      assert.equal(state.reads + state.logins + state.renders.length, 0)
      assert.match(state.replies[0], /本人绑定/)
    })
  }
  test(game + ' lookup failure stops both paths', async () => {
    const { run, state } = harness(game, { lookupFails: true })
    await run()
    assert.equal(state.reads + state.logins + state.renders.length, 0)
    assert.equal(state.replies.length, 1)
    assert.match(state.replies[0], /稍后重试/)
  })
  test(game + ' a self mention is allowed', async () => {
    const { run, state } = harness(game, { at: 42 })
    await run()
    assert.equal(state.renders.length, 1)
  })
  test(game + ' ledger and balance stay parallel after authorization', { timeout: 2000 }, async () => {
    let release, started = 0
    const gate = new Promise(resolve => { release = resolve })
    const begin = async e => { assert.equal(e.uid, uid); if (++started === 2) release(); await gate }
    const { run, state } = harness(game, { beforeRead: begin, beforeBalance: begin })
    await run()
    assert.equal(started, 2)
    assert.equal(state.renders.length, 1)
  })
  test(game + ' failed ledger and balance produce text without a placeholder image', async () => {
    const { run, state } = harness(game, { data: false, balance: { available: false, message: '请扫码登录' } })
    await run()
    assert.equal(state.renders.length, 0)
    assert.deepEqual(state.replies, ['请扫码登录'])
  })
  test(game + ' successful balance can render when ledger is unavailable', async () => {
    const { run, state } = harness(game, { data: false })
    await run()
    assert.equal(state.renders.length, 1)
    assert.equal(state.renders[0].uid, uid)
    assert.equal(state.renders[0].balance.available, true)
  })
  test(game + ' successful ledger remains available without a balance session', async () => {
    const { run, state } = harness(game, { balance: { available: false, message: '缺少本人登录凭据' } })
    await run()
    assert.equal(state.renders.length, 1)
    assert.equal(state.renders[0].balance.available, false)
  })
  test(game + ' mismatched balance is discarded', async () => {
    const { run, state } = harness(game, { balance: { available: true, uid: otherUid } })
    await run()
    assert.equal(state.renders[0].uid, uid)
    assert.equal(state.renders[0].balance.available, false)
  })
  test(game + ' mismatched ledger is discarded even when both responses match each other', async () => {
    const { run, state } = harness(game, { data: { uid: otherUid, game }, balance: { available: true, uid: otherUid } })
    await run()
    assert.equal(state.renders.length, 0)
    assert.match(state.replies[0], /账号已切换/)
  })
  for (const method of ['ledgerCount', 'ledgerCountHistory']) test(game + ' ' + method + ' discards mismatched saved data', async () => {
    const { run, state } = harness(game, { method, data: { uid: otherUid, game } })
    await run()
    assert.equal(state.renders.length, 0)
    assert.match(state.replies[0], /账号已切换/)
  })
}
test('missing sender does not load an account or use a supplied UID', async () => {
  const e = { uid, bindingUser: account('gs'), mysSelfUid: true }
  assert.equal((await prepareBalanceIdentity(e, 'gs')).uid, undefined)
})

for (const message of ['#原石', '#札记', '札记']) test(message + ' uses the persistent balance policy without forcing a refresh', async () => {
  const { run, state } = harness('gs', { message })
  await run()
  assert.deepEqual(state.balanceOptions, [{ forceRefresh: false }])
})
test('#更新原石 forces a balance refresh and still renders the current month ledger', async () => {
  const { run, state } = harness('gs', { message: '#更新原石' })
  await run()
  assert.equal(state.reads, 1)
  assert.deepEqual(state.balanceOptions, [{ forceRefresh: true }])
  assert.equal(state.renders.length, 1)
  assert.equal(state.renders[0].showBalance, true)
})
for (const kind of ['no_uid', 'uid_only', 'other_ck']) test('#更新原石 rejects ' + kind + ' before any query', async () => {
  const { run, state } = harness('gs', { message: '#更新原石', kind })
  await run()
  assert.equal(state.reads + state.logins + state.renders.length, 0)
})
test('#更新原石 cannot refresh another sender by mention', async () => {
  const { run, state } = harness('gs', { message: '#更新原石', at: '43' })
  await run()
  assert.equal(state.reads + state.logins + state.renders.length, 0)
})

for (const message of ['*星琼', '#星琼', '#星铁星琼']) test(message + ' reads balance without forcing a refresh', async () => {
  const { run, state } = harness('sr', { message })
  await run()
  assert.deepEqual(state.balanceOptions, [{ forceRefresh: false }])
})
for (const message of ['*更新星琼', '#星铁更新星琼']) {
  test(message + ' forces a balance refresh and renders the current month', async () => {
    const { run, state } = harness('sr', { message })
    await run()
    assert.equal(state.reads, 1)
    assert.deepEqual(state.balanceOptions, [{ forceRefresh: true }])
    assert.equal(state.renders.length, 1)
    assert.equal(state.renders[0].balance.available, true)
  })
  for (const kind of ['no_uid', 'uid_only', 'other_ck']) test(message + ' rejects ' + kind + ' before any query', async () => {
    const { run, state } = harness('sr', { message, kind })
    await run()
    assert.equal(state.reads + state.logins + state.renders.length, 0)
  })
  test(message + ' cannot refresh another sender by mention', async () => {
    const { run, state } = harness('sr', { message, at: '43' })
    await run()
    assert.equal(state.reads + state.logins + state.renders.length, 0)
  })
}
test('refresh route matches the real JiuLi star rail prefix rewrite', async () => {
  const loader = await fs.readFile(new URL('../../../lib/core/loader.js', import.meta.url), 'utf8')
  const definition = loader.match(/this\.srReg = (\/.+?\/[a-z]*);/)
  assert.ok(definition)
  const srReg = new Function('return ' + definition[1])()
  const { h } = harness('sr')
  for (const original of ['*更新星琼', '#星铁更新星琼']) {
    const normalized = original.replace(srReg, '#星铁')
    assert.equal(normalized, '#星铁更新星琼')
    assert.ok(h.rule.some(rule => rule.fnc === 'ledger' && new RegExp(rule.reg).test(normalized)))
  }
  for (const msg of ['*更新星琼11月', '#星铁更新星琼11月', '*更新星琼统计']) {
    assert.ok(!h.rule.some(rule => rule.fnc === 'ledger' && new RegExp(rule.reg).test(msg)))
  }
})

for (const game of ['gs', 'sr']) test(game + ' balance renders a fresh choice from its own artwork pool', async () => {
  const { run, state } = harness(game)
  await run()
  assert.equal(state.renders[0].artwork.game, game)
  assert.equal(state.renders[0].artwork.name, game === 'sr' ? '三月七' : '芙宁娜')
})

test('官机前缀不替换本人；同一消息真的 @ 了其他成员时仍保持对方目标', () => {
  const e={user_id:'Bot42:sender',self_id:'Bot42',bot:{uin:'Bot42',info:{id:'bot-open'}}}
  for (const at of [false, undefined, 'Bot42', 'qg_bot-open', 'Bot42:bot-open']) assert.equal(getOtherUserMention({...e,at}), '')
  const self={type:'at',qq:'qg_other-self-id',is_you:true}, other={type:'at',qq:'Bot42:member'}
  assert.equal(getOtherUserMention({...e,at:self.qq,message:[self]}), '')
  for (const message of [[self,other],[other,self]]) {
    const event={...e,at:self.qq,atBot:true,atme:true,message}; assert.equal(getOtherUserMention(event),other.qq)
    assert.match(balanceIdentity(account('gs'),event,'gs').message,/本人/)
  }
  assert.equal(getOtherUserMention({...e,atBot:true,at:other.qq}),other.qq)
  assert.equal(linkedScanId({qq:'42'},e),undefined)
  assert.equal(linkedScanId({qq:'42'},{...e,mainUserId:'42',originalUserId:e.user_id}),e.user_id)
})
