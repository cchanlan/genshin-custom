import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const TOKEN = 'gsb_' + 'A'.repeat(43)
async function make(stubs={}) {
  const raw = await fs.readFile(new URL('../apps/genshinToken.js', import.meta.url), 'utf8')
  const code = raw.slice(raw.indexOf('export class')).replace('export class', 'return class')
  class Plugin { constructor(options) { Object.assign(this, options) } }
  const replies = []
  const calls = { admin: [], public: [], private: [], save: [], clear: [] }
  const fns = {
    plugin: Plugin,
    getOtherUserMention: e => String(e.at || ''),
    mentionTarget: e => String(e.at || ''),
    cleanNote: value => String(value || '').replace(/^@[^\s]+\s*/, '').trim(),
    memberName: async () => '群友',
    sendPrivate: async (id, text, opts) => { calls.private.push({ id: String(id), text, opts }); return stubs.sendPrivate?.(id, text) || { ok: true } },
    adminRequest: async (path, options) => { calls.admin.push({ path, options }); return stubs.adminRequest?.(path, options) || { ok: true, token: TOKEN, tokens: [] } },
    publicRequest: async (path, options) => { calls.public.push({ path, options }); return stubs.publicRequest?.(path, options) || { ok: true, token: { id: 't_1234abcd', botId: options.body.botId } } },
    parseIssueCommand: msg => msg.startsWith('#原神分发发令牌') ? { action: 'issue', note: msg.replace('#原神分发发令牌', '').trim() } : null,
    parseTokenCommand: msg => msg.startsWith('#原神令牌注册+') ? { action: 'register', token: msg.slice('#原神令牌注册+'.length) } : null,
    formatTime: () => '12-24 08:00',
    getBotId: e => String(e.self_id || e.bot?.uin || ''),
    saveToken: (id, token) => { calls.save.push({ id, token }); return stubs.saveToken?.(id, token) },
    clearToken: id => { calls.clear.push(id); return true },
    loadToken: () => TOKEN,
    tokenStatus: id => ({ tokenPrefix: TOKEN.slice(0, 12) + '…', registeredAt: 1 }),
    logger: { mark() {}, warn() {} },
  }
  const H = new Function(...Object.keys(fns), code)(...Object.values(fns))
  const h = new H()
  h.reply = async value => { replies.push(value); return true }
  return { h, replies, calls }
}
test('issue sends token only privately and never leaks into group reply', async () => {
  const { h, replies, calls } = await make()
  h.e = { msg: '#原神分发发令牌@群友', self_id: '999', user_id: '100', isGroup: true, group_id: 'g1', at: '222', bot: {} }
  await h.issue()
  assert.equal(calls.admin[0].path, '/api/v1/admin/tokens')
  assert.equal(calls.private[0].id, '222')
  assert.match(calls.private[0].text, new RegExp(TOKEN))
  assert.equal(calls.private[0].text.includes('972915804'), true)
  assert.equal(replies.join('').includes(TOKEN), false)
})
test('issue falls back to master private when target delivery fails', async () => {
  const { h, replies, calls } = await make({ sendPrivate: (id) => ({ ok: id === '100' }) })
  h.e = { msg: '#原神分发发令牌@群友 备注', self_id: '999', user_id: '100', isGroup: true, group_id: 'g1', at: '222', bot: {} }
  await h.issue()
  assert.equal(calls.private.length, 2)
  assert.match(calls.private[1].text, new RegExp(TOKEN))
  assert.equal(replies.join('').includes(TOKEN), false)
  assert.match(replies[0], /私聊/)
})
test('register rejects group and never calls register API', async () => {
  const { h, replies, calls } = await make()
  h.e = { msg: '#原神令牌注册+' + TOKEN, self_id: '999', user_id: '100', isGroup: true, group_id: 'g1' }
  await h.register()
  assert.equal(calls.public.length, 0)
  assert.match(replies[0], /私聊/)
  assert.equal(replies[0].includes(TOKEN), false)
})
test('register binds current bot in private and saves token locally', async () => {
  const { h, replies, calls } = await make()
  h.e = { msg: '#原神令牌注册+' + TOKEN, self_id: '999', user_id: '100', isGroup: false }
  await h.register()
  assert.equal(calls.public[0].path, '/api/v1/register')
  assert.deepEqual(calls.public[0].options.body, { token: TOKEN, botId: '999' })
  assert.deepEqual(calls.save[0], { id: '999', token: TOKEN })
  assert.match(replies[0], /注册成功/)
  assert.equal(replies[0].includes(TOKEN), false)
})
test('register reports local save failure without leaking the token', async () => {
  const { h, replies } = await make({ saveToken: () => { throw new Error('disk full') } })
  h.e = { msg: '#原神令牌注册+' + TOKEN, self_id: '999', user_id: '100', isGroup: false }
  await h.register()
  assert.match(replies[0], /服务端绑定当前机器人/)
  assert.match(replies[0], /本机 Token 保存失败/)
  assert.equal(replies[0].includes(TOKEN), false)
})

test('换绑后旧 Bot 不再显示有效；断网和未绑定不能误报或自动注册', async () => {
  for (const [code, expected] of [['auth_bot_mismatch', /绑定其他 Bot/], ['auth_unregistered', /已解绑/], ['auth_expired', /已过期/], ['auth_invalid', /已失效/], [undefined, /无法向服务端核实/]]) {
    const { h, replies, calls } = await make({ publicRequest: () => ({ ok: false, code }) })
    h.e = { self_id: 'old', isGroup: true }
    await h.status()
    assert.deepEqual(calls.public.map(c => c.path), ['/api/v1/token/status'])
    assert.match(replies[0], expected)
    assert.doesNotMatch(replies[0], /永久有效|gsb_/)
    assert.equal(calls.save.length + calls.clear.length, 0)
  }
})
test('QQBot 状态核实保留字符串 ID，主人私聊显示令牌 ID，群聊隐藏明细', async () => {
  const { h, replies, calls } = await make({ publicRequest: () => ({ ok: true, id: 't_1234abcd', permanent: false, expiresAt: 1, scopes: ['domain'] }) })
  h.e = { self_id: 'app:OPENID', isMaster: true }
  await h.status()
  assert.deepEqual(calls.public[0].options.body, { botId: 'app:OPENID', token: TOKEN })
  assert.match(replies[0], /t_1234abcd/)
  assert.match(replies[0], /作用范围：一条龙秘境\n到期时间/)
  assert.equal(replies[0].includes(TOKEN), false)
  h.e.group_id = 'app:GROUP'
  await h.status()
  assert.doesNotMatch(replies[1], /gsb_|t_1234abcd|OPENID/)
})

test('服务端未确认对应 Bot 时不替换本地令牌', async () => {
  const { h, replies, calls } = await make({ publicRequest: () => ({ ok: true, token: { id: 't_1234abcd', botId: 'different' } }) })
  h.e = { self_id: 'current', msg: '#原神令牌注册+' + TOKEN }
  await h.register()
  assert.equal(calls.save.length, 0)
  assert.match(replies[0], /未确认/)
})
