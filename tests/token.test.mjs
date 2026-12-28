import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { getBotId, loadToken, saveToken, clearToken, tokenStatus, MISSING_TOKEN_MESSAGE, authHeadersForStart } from '../model/apiTokenStore.js'
import { parseIssueCommand, parseTokenCommand, publicBase, adminBase } from '../model/apiTokenAdmin.js'
import { isConfirmedReceipt, sendPrivate } from '../model/privateMessage.js'
const TOKEN = 'gsb_' + 'A'.repeat(43)
test('plugin token store', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'genshin-plugin-token-'))
  const old = process.env.GENSHIN_TOKEN_STORE_FILE
  process.env.GENSHIN_TOKEN_STORE_FILE = path.join(dir, 'token.json')
  try {
    assert.equal(getBotId({ self_id: 12345, bot: { uin: [12345] } }), '12345')
    assert.equal(getBotId({ bot: { uin: [12345, 67890] } }), '12345')
    assert.equal(loadToken('12345'), '')
    saveToken('12345', TOKEN)
    assert.equal(loadToken('12345'), TOKEN)
    assert.equal(loadToken('67890'), '')
    assert.equal(tokenStatus('12345').tokenPrefix, TOKEN.slice(0, 12) + '…')
    assert.deepEqual(authHeadersForStart('12345'), { apiToken: TOKEN, botId: '12345' })
    assert.equal(clearToken('12345'), true)
    assert.equal(loadToken('12345'), '')
    assert.equal(getBotId({ self_id: 'app:NEW', selfId: 'old' }), 'app:NEW')
    const second = 'gsb_' + 'B'.repeat(43)
    saveToken('old', TOKEN)
    saveToken('other', second)
    saveToken('app:NEW', TOKEN)
    assert.equal(loadToken('old'), '')
    assert.equal(loadToken('other'), second)
    assert.equal(loadToken('app:NEW'), TOKEN)
    assert.equal((await fs.stat(path.join(dir, 'token.json'))).mode & 0o777, 0o600)
    assert.match(MISSING_TOKEN_MESSAGE, /972915804/)
  } finally {
    if (old === undefined) delete process.env.GENSHIN_TOKEN_STORE_FILE
    else process.env.GENSHIN_TOKEN_STORE_FILE = old
    await fs.rm(dir, { recursive: true, force: true })
  }
})
test('token command parsing', async () => {
  assert.deepEqual(parseIssueCommand('#原神分发发令牌 @群友 备注'), { action: 'issue', note: '@群友 备注' })
  assert.deepEqual(parseTokenCommand('#原神令牌注册+' + TOKEN), { action: 'register', token: TOKEN })
  assert.deepEqual(parseTokenCommand('#原神令牌状态'), { action: 'status' })
  assert.deepEqual(parseTokenCommand('#原神令牌吊销 t_1234abcd'), { action: 'revoke', id: 't_1234abcd' })
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'genshin-token-api-'))
  const file = path.join(dir, 'api.json')
  const old = process.env.GENSHIN_TOKEN_API_FILE
  process.env.GENSHIN_TOKEN_API_FILE = file
  try {
    await fs.writeFile(file, JSON.stringify({ apiUrl: 'https://example.test/api' }))
    assert.equal(publicBase(), 'https://example.test')
    assert.equal(adminBase(), 'https://example.test')
  } finally {
    if (old === undefined) delete process.env.GENSHIN_TOKEN_API_FILE
    else process.env.GENSHIN_TOKEN_API_FILE = old
    await fs.rm(dir, { recursive: true, force: true })
  }
  assert.equal(isConfirmedReceipt({ message_id: 'm1', status: 'ok' }), true)
  assert.equal(isConfirmedReceipt({ status: 'failed' }), false)
  assert.equal(isConfirmedReceipt({ message_id: ['m1'], error: [] }), true)
  assert.equal(isConfirmedReceipt({ message_id: [], error: [] }), false)
  assert.equal(isConfirmedReceipt({ message_id: ['m1'], error: [{ code: 1 }] }), false)
})

test('QQBot private delivery keeps OpenID and accepts array receipts', async () => {
  const calls = []
  const bot = {
    adapter: { id: 'QQBot' },
    pickFriend: id => ({ sendMsg: async message => { calls.push({ id, message }); return { message_id: ['sent-private'], error: [] } } }),
  }
  const result = await sendPrivate('app:OPENID_123', 'token message', { bot, selfId: 'bot:app', groupId: 'app:GROUP' })
  assert.equal(result.ok, true)
  assert.equal(result.via, 'friend')
  assert.equal(calls[0].id, 'app:OPENID_123')
})

test('balanceTransport sends apiToken and botId', async () => {
  const { WebSocketServer } = await import('ws')
  const { runBalanceSession } = await import('../model/balanceTransport.js')
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await new Promise(resolve => server.once('listening', resolve))
  let start
  server.on('connection', ws => ws.once('message', raw => {
    start = JSON.parse(raw.toString())
    ws.send(JSON.stringify({ type: 'result', result: { completed: false, code: 'auth_invalid', message: 'fixture auth' } }))
  }))
  try {
    const result = await runBalanceSession({ apiUrl: 'ws://127.0.0.1:' + server.address().port, mode: 'routine_info', uid: '100000001', owner: '123456789', apiToken: TOKEN, botId: 'bot-test' })
    assert.equal(start.mode, 'routine_info')
    assert.equal(start.apiToken, TOKEN)
    assert.equal(start.botId, 'bot-test')
    assert.equal(result.code, 'auth_invalid')
  } finally { await new Promise(resolve => server.close(resolve)) }
})
