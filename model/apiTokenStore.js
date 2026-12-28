import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const TOKEN_PATTERN = /^gsb_[A-Za-z0-9_-]{43}$/
export const MISSING_TOKEN_MESSAGE = '当前机器人还没有配置原神 API 鉴权 Token，暂时不能使用一条龙或原神一条龙秘境。\n如已在管理台换绑，请使用原 Token；没有 Token 请加入 QQ 群 972915804 找群主领取。请由机器人主人私聊当前机器人发送：\n#原神令牌注册+你的Token'

export function getBotId(e) {
  if (typeof e === 'string' || typeof e === 'number') return String(e).trim()
  const candidates = [e?.self_id, e?.selfId, e?.bot?.uin, e?.bot?.self_id, e?.bot?.bot_id, e?.bot_id, globalThis.Bot?.self_id, globalThis.Bot?.uin]
  for (const value of candidates) {
    const list = Array.isArray(value) ? value : [value]
    for (const item of list) {
      const id = String(item ?? '').trim()
      if (id && id !== '0' && !id.includes(',')) return id
    }
  }
  return ''
}

function configFile() {
  return process.env.GENSHIN_TOKEN_STORE_FILE || fileURLToPath(new URL('../config/genshin-token.json', import.meta.url))
}

function readStore() {
  try {
    const raw = JSON.parse(fs.readFileSync(configFile(), 'utf8'))
    if (!raw || raw.version !== 1 || !raw.bots || typeof raw.bots !== 'object') return { version: 1, bots: {} }
    return raw
  } catch (e) {
    if (e.code === 'ENOENT') return { version: 1, bots: {} }
    throw e
  }
}

function writeStore(store) {
  const file = configFile()
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 })
  fs.renameSync(tmp, file)
  try { fs.chmodSync(file, 0o600) } catch {}
}

export function loadToken(botId) {
  const id = String(botId || '').trim()
  if (!id) return ''
  const token = readStore().bots[id]?.token
  return typeof token === 'string' && TOKEN_PATTERN.test(token) ? token : ''
}

export function tokenStatus(botId) {
  const id = String(botId || '').trim()
  if (!id) return null
  const item = readStore().bots[id]
  if (!item?.token || !TOKEN_PATTERN.test(String(item.token))) return null
  return {
    tokenPrefix: item.token.slice(0, 12) + '…',
    registeredAt: Number(item.registeredAt) || 0,
    apiUrl: item.apiUrl || '',
  }
}

export function saveToken(botId, token, extra = {}) {
  const id = String(botId || '').trim()
  if (!id) throw new Error('无法识别当前机器人')
  if (!TOKEN_PATTERN.test(String(token || ''))) throw new Error('Token 格式不正确')
  const store = readStore()
  // 仅在服务端已确认注册到新 Bot 后，移除同一枚令牌在本机的旧绑定。
  for (const [otherId, entry] of Object.entries(store.bots)) {
    if (otherId !== id && entry?.token === token) delete store.bots[otherId]
  }
  store.bots[id] = { token: String(token), registeredAt: Date.now(), ...(extra.apiUrl ? { apiUrl: String(extra.apiUrl) } : {}) }
  writeStore(store)
  return tokenStatus(id)
}

export function clearToken(botId) {
  const id = String(botId || '').trim()
  if (!id) return false
  const store = readStore()
  if (!store.bots[id]) return false
  delete store.bots[id]
  writeStore(store)
  return true
}

export function authFromResult(result) {
  const code = typeof result?.code === 'string' && result.code.startsWith('auth_') ? result.code : ''
  if (!code) return ''
  return String(result?.message || MISSING_TOKEN_MESSAGE)
}

export function authHeadersForStart(botId) {
  const token = loadToken(botId)
  return token ? { apiToken: token, botId: String(botId || '') } : { botId: String(botId || '') }
}
