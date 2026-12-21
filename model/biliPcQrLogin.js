import { randomBytes, createCipheriv, createDecipheriv, createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runGameOperation } from './gameOperationQueue.js'
import { withBiliSession } from './biliSession.js'
import { runBiliApiSession } from './biliApiClient.js'
import { loadBiliQrEncoder } from './biliQrEncoder.js'

export const BILI_PC_GAME_ID = '4963'
export const BILI_PC_QR_CREATE = 'https://wpg-api.biligame.com/api/pcg/qrcode/login/generate'
export const BILI_PC_QR_POLL = 'https://wpg-api.biligame.com/api/pcg/qrcode/login/status/poll'
export const BILI_PC_COMBO_LOGIN = 'https://hk4e-sdk.mihoyo.com/hk4e_cn/combo/granter/login/v2/login'
const MAX_RESPONSE_BYTES = 1024 * 1024
const MAX_TICKET_LENGTH = 1024
const MAX_ACCESS_KEY_LENGTH = 8192
const PENDING_SCAN = 122022
const EXPIRED = 122023

export class BiliPcQrError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'BiliPcQrError'
    this.code = code
  }
}

function safeCode(value) {
  return Number.isInteger(value) ? value : null
}

function fetchJson(response) {
  return response.text().then(text => {
    if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) throw new BiliPcQrError('response_too_large', '官方扫码服务返回异常，请稍后重试。')
    try {
      const value = JSON.parse(text)
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object')
      return value
    } catch {
      throw new BiliPcQrError('invalid_response', '官方扫码服务返回格式异常，请稍后重试。')
    }
  })
}

async function fetchWithTimeout(fetchImpl, url, init, parentSignal, timeoutMs) {
  if (parentSignal?.aborted) throw new BiliPcQrError('cancelled', '已取消本次扫码。')
  const controller = new AbortController()
  const abortParent = () => controller.abort()
  parentSignal?.addEventListener('abort', abortParent, { once: true })
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal, redirect: 'error', cache: 'no-store', credentials: 'omit' })
    if (!response?.ok) throw new BiliPcQrError('http_error', '官方扫码服务暂不可用，请稍后重试。')
    return await fetchJson(response)
  } catch (error) {
    if (parentSignal?.aborted) throw new BiliPcQrError('cancelled', '已取消本次扫码。')
    if (error instanceof BiliPcQrError) throw error
    throw new BiliPcQrError('network_error', '连接官方扫码服务失败，请检查网络后重试。')
  } finally {
    clearTimeout(timer)
    parentSignal?.removeEventListener('abort', abortParent)
  }
}

function postForm(fetchImpl, url, fields, signal, timeoutMs) {
  const body = new URLSearchParams(fields)
  return fetchWithTimeout(fetchImpl, url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      'User-Agent': 'BiliGame-QR-Interop/1.0',
    },
    body,
  }, signal, timeoutMs)
}

export function makeQrUrl(response) {
  if (response?.code !== 0) {
    const code = safeCode(response?.code)
    throw new BiliPcQrError('create_rejected', code ? `官方暂未发出二维码（代码 ${code}）。` : '官方暂未发出二维码，请稍后重试。')
  }
  const ticket = response.ticket
  if (typeof ticket !== 'string' || !ticket.startsWith('pc.') || ticket.length > MAX_TICKET_LENGTH) {
    throw new BiliPcQrError('invalid_ticket', '官方未返回有效的 PC 扫码票，已停止。')
  }
  const redirectUrl = response.redirect_url
  if (typeof redirectUrl !== 'string') throw new BiliPcQrError('invalid_redirect', '官方未返回扫码入口，已停止。')
  let url
  try { url = new URL(redirectUrl) } catch { throw new BiliPcQrError('invalid_redirect', '官方扫码入口格式异常，已停止。') }
  if (url.protocol !== 'https:' || url.hostname !== 'game.bilibili.com' || url.port || url.username || url.password || url.hash || url.pathname.replace(/\/$/, '') !== '/sdk/scanH5') {
    throw new BiliPcQrError('invalid_redirect', '官方返回了尚未适配的扫码入口，已停止。')
  }
  const gameBaseId = String(response.game_base_id ?? '')
  if (!/^\d{1,18}$/.test(gameBaseId)) throw new BiliPcQrError('invalid_game', '官方未返回有效的游戏入口标识，已停止。')
  url.searchParams.set('ticket', ticket)
  url.searchParams.set('fromNative', 'biligame://portal/auth/login/qrcode')
  url.searchParams.set('id', gameBaseId)
  return { ticket, qrUrl: url.toString(), gameBaseId }
}

export async function createBiliPcQr({ fetchImpl = globalThis.fetch, signal, gameId = BILI_PC_GAME_ID, timeoutMs = 15000 } = {}) {
  if (typeof fetchImpl !== 'function') throw new BiliPcQrError('fetch_unavailable', '当前运行环境不支持扫码网络请求。')
  const response = await postForm(fetchImpl, BILI_PC_QR_CREATE, { game_id: String(gameId) }, signal, timeoutMs)
  return { ...makeQrUrl(response), createdAt: Date.now() }
}

function credentialIdentityKey(identity) {
  const selfId = String(identity?.selfId ?? '').trim()
  const userId = String(identity?.userId ?? identity?.loginUserId ?? '').trim()
  if (!selfId || !userId) throw new BiliPcQrError('identity_missing', '暂时无法确认扫码账号，未保存授权。')
  return createHash('sha256').update(`${selfId}\0${userId}`).digest('hex')
}

function credentialIdentityKeys(identity) {
  const selfId = String(identity?.selfId ?? '').trim()
  const userIds = [...new Set([identity?.loginUserId, identity?.userId].map(value => String(value ?? '').trim()).filter(Boolean))]
  if (!selfId || !userIds.length) throw new BiliPcQrError('identity_missing', '暂时无法确认扫码账号，未保存授权。')
  return userIds.map(userId => createHash('sha256').update(`${selfId}\0${userId}`).digest('hex'))
}

function credentialUid(value) {
  const uid = String(value || '').trim()
  return /^\d{8,12}$/.test(uid) ? uid : ''
}

function validStoredAccessKey(value) {
  return typeof value === 'string' && value.length >= 8 && value.length <= MAX_ACCESS_KEY_LENGTH && !/[;\s]/.test(value)
}

function normalizeCredentialRecord(record) {
  const accounts = {}, unassigned = []
  let pending = null, lastUid = ''
  if (record?.version === 2 && record.accounts && typeof record.accounts === 'object') {
    for (const [rawUid, entry] of Object.entries(record.accounts)) {
      const uid = credentialUid(rawUid)
      if (!uid || !validStoredAccessKey(entry?.accessKey)) continue
      accounts[uid] = { accessKey: entry.accessKey, gameUid: uid, savedAt: Number(entry.savedAt) || 0 }
    }
    for (const entry of Array.isArray(record.unassigned) ? record.unassigned : []) {
      if (validStoredAccessKey(entry?.accessKey)) unassigned.push({ accessKey: entry.accessKey, savedAt: Number(entry.savedAt) || 0 })
    }
    if (validStoredAccessKey(record.pending?.accessKey)) pending = { accessKey: record.pending.accessKey, savedAt: Number(record.pending.savedAt) || 0 }
    lastUid = credentialUid(record.lastUid)
    return { version: 2, accounts, unassigned, pending, lastUid }
  }
  if (validStoredAccessKey(record?.accessKey)) {
    const savedAt = Number(record.savedAt) || 0, u = credentialUid(record.gameUid)
    if (u) {
      accounts[u] = { accessKey: record.accessKey, gameUid: u, savedAt }
      lastUid = u
    } else unassigned.push({ accessKey: record.accessKey, savedAt })
  }
  return { version: 2, accounts, unassigned, pending, lastUid }
}

function writeCredentialStore(file, secret, store) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  fs.writeFileSync(tmp, encryptBiliCredentialStore(store, secret), { mode: 0o600 })
  fs.renameSync(tmp, file)
  try { fs.chmodSync(file, 0o600) } catch {}
}

const configDir = fileURLToPath(new URL('../config/', import.meta.url))
const privateFile = path.join(configDir, 'bili.pc.private.json')

function privateConfig() {
  try {
    const value = JSON.parse(fs.readFileSync(privateFile, 'utf8').replace(/^\uFEFF/, ''))
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch (error) {
    if (error.code === 'ENOENT') return {}
  }
  throw new BiliPcQrError('config_invalid', 'B服登录配置无法读取，请联系管理员检查文件格式和读取权限。')
}

function credentialStorageKey(config = privateConfig()) {
  const raw = String(process.env.BILI_PC_STORAGE_KEY || config.storage_key || '').trim()
  if (raw) return createHash('sha256').update(raw).digest()
  const keyFile = path.join(configDir, 'bili.pc.storage.key')
  let local
  try { local = fs.readFileSync(keyFile, 'utf8').trim() }
  catch (error) {
    if (error.code !== 'ENOENT') throw new BiliPcQrError('storage_unavailable', '本机授权密钥无法读取，请联系管理员检查权限。')
    if (fs.existsSync(credentialStoragePath(config))) throw new BiliPcQrError('storage_key_missing', '已有 B服授权的本机密钥缺失，请管理员恢复原密钥，未覆盖旧记录。')
    fs.mkdirSync(configDir, { recursive: true })
    try { fs.writeFileSync(keyFile, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' }) }
    catch (error) { if (error.code !== 'EEXIST') throw new BiliPcQrError('storage_unavailable', '本机授权密钥无法保存，请联系管理员检查目录权限。') }
    local = fs.readFileSync(keyFile, 'utf8').trim()
  }
  if (!/^[a-f0-9]{64}$/.test(local)) throw new BiliPcQrError('storage_key_invalid', '本机授权密钥文件异常，请管理员恢复原文件，未覆盖旧记录。')
  return createHash('sha256').update(local).digest()
}

function credentialStoragePath(config = privateConfig()) {
  const configured = String(config.credential_store || '').trim()
  return configured ? path.resolve(configured) : path.join(configDir, 'bili.pc.credentials.enc')
}

export function encryptBiliCredentialStore(value, secret) {
  const key = createHash('sha256').update(String(secret)).digest()
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  return JSON.stringify({ version: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64') })
}

export function decryptBiliCredentialStore(serialized, secret) {
  const data = JSON.parse(String(serialized)), key = createHash('sha256').update(String(secret)).digest()
  if (data?.version !== 1 || typeof data.iv !== 'string' || typeof data.tag !== 'string' || typeof data.ciphertext !== 'string') throw new Error('invalid credential store')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(data.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(data.tag, 'base64'))
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data.ciphertext, 'base64')), decipher.final()]).toString('utf8'))
}

export function loadBiliPcAccessKey(identity, { uid = '', includePending = false } = {}) {
  try {
    const file = credentialStoragePath()
    const store = decryptBiliCredentialStore(fs.readFileSync(file, 'utf8'), credentialStorageKey())
    const records = credentialIdentityKeys(identity).map(key => normalizeCredentialRecord(store?.[key]))
    const wanted = credentialUid(uid)
    const output = record => ({ accessKey: record.accessKey, savedAt: Number(record.savedAt) || 0, gameUid: String(record.gameUid || '') })
    // Only the explicit login entry may resume unbound authorization. UID-bound
    // balance/routine callers must never use it as credentials for another UID.
    if (includePending) for (const record of records) if (record.pending) return output(record.pending)
    if (wanted) {
      for (const record of records) if (record.accounts[wanted]) return output(record.accounts[wanted])
      for (const record of records) if (record.unassigned.length === 1) return output(record.unassigned[0])
      return null
    }
    for (const record of records) if (record.lastUid && record.accounts[record.lastUid]) return output(record.accounts[record.lastUid])
    for (const record of records) {
      const values = Object.values(record.accounts), legacy = record.unassigned
      if (values.length === 1 && !legacy.length) return output(values[0])
      if (!values.length && legacy.length === 1) return output(legacy[0])
    }
    return null
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    return null
  }
}

export async function loadBiliPcGameCredential(identity) {
  const saved = loadBiliPcAccessKey(identity, { uid: identity?.uid })
  if (!saved?.accessKey) throw new BiliPcQrError('bili_access_missing', '当前没有保存的 B服扫码授权，请先发送 #B服扫码登录。')
  const game = await loginBiliPcGame(saved.accessKey)
  return { account_uid: game.openId, account_token: game.comboToken, account_type: game.accountType, device: game.device }
}

export function saveBiliPcAccessKey(identity, accessKey, gameUid) {
  validateAccessKey(accessKey)
  const file = credentialStoragePath(), key = credentialStorageKey(), subject = credentialIdentityKey(identity)
  let store = {}
  try { store = decryptBiliCredentialStore(fs.readFileSync(file, 'utf8'), key) || {} } catch (error) { if (error?.code !== 'ENOENT') throw new BiliPcQrError('storage_corrupt', '已有 B服授权记录无法读取，未覆盖保存。') }
  const record = normalizeCredentialRecord(store[subject]), savedAt = Date.now(), uid = credentialUid(gameUid)
  if (uid) {
    record.accounts[uid] = { accessKey, gameUid: uid, savedAt }
    record.lastUid = uid
    record.unassigned = record.unassigned.filter(entry => entry.accessKey !== accessKey)
    if (record.pending?.accessKey === accessKey) record.pending = null
  } else {
    record.pending = { accessKey, savedAt }
  }
  store[subject] = record
  writeCredentialStore(file, key, store)
}

export function clearBiliPcAccessKey(identity, { uid = '', accessKey = '' } = {}) {
  try {
    const file = credentialStoragePath(), key = credentialStorageKey()
    const store = decryptBiliCredentialStore(fs.readFileSync(file, 'utf8'), key) || {}
    const wanted = credentialUid(uid)
    let changed = false
    for (const subject of credentialIdentityKeys(identity)) {
      if (!store[subject]) continue
      if (!wanted && !accessKey) { delete store[subject]; changed = true; continue }
      const record = normalizeCredentialRecord(store[subject])
      let touched = false
      if (wanted && record.accounts[wanted] && (!accessKey || record.accounts[wanted].accessKey === accessKey)) {
        delete record.accounts[wanted]; touched = true
        if (record.lastUid === wanted) record.lastUid = ''
      }
      if (accessKey && !wanted) {
        for (const [entryUid, entry] of Object.entries(record.accounts)) {
          if (entry.accessKey === accessKey) { delete record.accounts[entryUid]; touched = true }
        }
      }
      if (accessKey) {
        const before = record.unassigned.length
        record.unassigned = record.unassigned.filter(entry => entry.accessKey !== accessKey)
        if (record.unassigned.length !== before) touched = true
        if (record.pending?.accessKey === accessKey) { record.pending = null; touched = true }
      } else if (wanted && record.pending) {
        record.pending = null; touched = true
      }
      if (!Object.keys(record.accounts).length && !record.unassigned.length && !record.pending) { delete store[subject]; changed = true }
      else if (touched) { store[subject] = record; changed = true }
    }
    if (changed) writeCredentialStore(file, key, store)
  } catch {}
}

function validateAccessKey(accessKey) {
  if (!validStoredAccessKey(accessKey)) throw new BiliPcQrError('invalid_access_key', '官方扫码结果中没有有效的游戏渠道票。')
}

export function checkBiliPcLoginReady() {
  const config = privateConfig(), key = credentialStorageKey(config), file = credentialStoragePath(config)
  try {
    fs.accessSync(path.dirname(file), fs.constants.W_OK | fs.constants.X_OK)
    try { decryptBiliCredentialStore(fs.readFileSync(file, 'utf8'), key) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  } catch { throw new BiliPcQrError('storage_unavailable', '本机 B服授权无法读写，请管理员检查存储权限和原密钥。已有记录未改动。') }
  return true
}

export async function checkBiliPcApiReady({ session = runBiliApiSession, signal } = {}) {
  const result = await session({ mode: 'bili_info', signal })
  if (result?.code === 'cancelled') throw apiFailure(result, 'cancelled')
  if (result?.biliApiVersion !== 1 || !result.configured) throw new BiliPcQrError('bili_api_unavailable', result?.message || '游戏 API 尚未提供 B服登录服务，请管理员更新 API 后再试。')
  return true
}

function apiFailure(result, fallback) {
  const codes = new Set(['game_login_rejected','game_exchange_rejected','invalid_access_key','game_uid_mismatch','game_uid_missing','cancelled'])
  return new BiliPcQrError(codes.has(result?.code) ? result.code : fallback,
    typeof result?.message === 'string' ? result.message : 'B服游戏 API 连接未完成，请稍后重试。')
}

export async function loginBiliPcGame(accessKey, { session = runBiliApiSession, signal, device } = {}) {
  validateAccessKey(accessKey)
  if (!device) device = String(privateConfig().game_device || '')
  if (!device) device = createHash('sha256').update('bili-pc-device:').update(credentialStorageKey()).update(accessKey).digest('hex').slice(0,32)
  if (!/^[0-9a-f]{32,128}$/i.test(device)) throw new BiliPcQrError('invalid_device', '游戏登录设备参数无效，未建立会话。')
  const result = await session({ mode: 'bili_auth', biliAccessKey: accessKey, device, signal })
  const c = result?.credential
  if (!result?.completed) throw apiFailure(result, 'game_login_failed')
  if (!c || !/^\d{6,20}$/.test(String(c.account_uid)) || typeof c.account_token !== 'string' || c.account_token.length < 16 || c.account_token.length > MAX_ACCESS_KEY_LENGTH || /[;\s]/.test(c.account_token) || c.account_type !== 14 || c.device !== device) {
    throw new BiliPcQrError('game_login_incomplete', 'B服游戏 API 返回不完整，未保存游戏会话。')
  }
  return { validated: true, accountType: c.account_type, openId: c.account_uid, comboToken: c.account_token, device }
}

export async function enterBiliPcGame({ accountUid, accountToken, accountType, device, uid: expectedUid, discoverUid = false, signal, session = runBiliApiSession } = {}) {
  const uid = String(expectedUid || '').trim()
  if ((!discoverUid && !/^\d{8,12}$/.test(uid)) || !/^\d{6,20}$/.test(String(accountUid)) || typeof accountToken !== 'string' || accountToken.length < 16 || accountToken.length > MAX_ACCESS_KEY_LENGTH || /[;\s]/.test(accountToken) || accountType !== 14 || !/^[0-9a-f]{32,128}$/i.test(device)) {
    throw new BiliPcQrError('game_credentials_invalid', 'B服游戏会话材料不完整，未发起进服。')
  }
  const result = await session({ mode: 'bili_login', uid: discoverUid ? '0' : uid, owner: accountUid,
    discoverUid, signal, biliCredential: { account_uid: accountUid, account_token: accountToken, account_type: accountType, device } })
  if (!result?.completed) throw apiFailure(result, 'game_login_failed')
  if (result.login_succeeded !== true) throw new BiliPcQrError('game_login_incomplete', 'B服游戏服尚未确认登录成功，未写入 #uid。')
  if (!/^\d{8,12}$/.test(String(result.uid))) throw new BiliPcQrError('game_uid_missing', 'B服游戏服未返回可确认的原神 UID，未写入 #uid。')
  if (!discoverUid && String(result.uid) !== uid) throw new BiliPcQrError('game_uid_mismatch', 'B服授权与当前绑定 UID 不一致，未写入 #uid。')
  return { ...result, uid: String(result.uid), login_succeeded: true }
}

export function parseBiliPcLoginCommand(message) {
  const text = String(message || '').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').trim()
  if (/^#{1,2}(?:原神)?B服扫码登录$/i.test(text)) return { action: 'start', force: false }
  if (/^#{1,2}(?:原神)?重新B服扫码登录$/i.test(text)) return { action: 'start', force: true }
  if (/^#{1,2}取消B服扫码登录$/i.test(text)) return { action: 'cancel' }
  return null
}

export async function queryBiliPcBalance(event, { forceRefresh = false, uid: requestedUid = '', onQueued, runOperation = runGameOperation, login = loginBiliPcGame, enter = enterBiliPcGame } = {}) {
  const selfId = event?.self_id ?? event?.bot?.uin ?? event?.bot?.self_id
  const sessionUserId = String(event?.mainUserId ?? event?.user_id ?? '').trim()
  const identity = { selfId, userId: event?.user_id, ...(event?.mainUserId && event?.originalUserId ? { loginUserId: event.originalUserId } : {}) }
  const sessionIdentity = { selfId, userId: sessionUserId }
  const expectedUid = String(requestedUid || '').trim()
  const unavailable = message => ({ available: false, message })
  if (!loadBiliPcAccessKey(identity, { uid: expectedUid })?.accessKey) return unavailable('当前没有保存的 B服扫码授权，请先发送 #B服扫码登录。')
  const execute = () => withBiliSession(sessionIdentity, async () => {
    const saved = loadBiliPcAccessKey(identity, { uid: expectedUid })
    if (!saved?.accessKey) return unavailable('当前没有保存的 B服扫码授权，请先发送 #B服扫码登录。')
    try {
      const game = await login(saved.accessKey)
      const result = await enter({ accountUid: game.openId, accountToken: game.comboToken, accountType: game.accountType, device: game.device, uid: expectedUid || undefined })
      if (expectedUid && result.uid !== expectedUid) return unavailable('本人的 B服授权与当前 #uid 不一致，请确认 B服 UID 后再试。')
      const balances = result.balances || {}
      const names = ['primogems', 'mora', 'intertwined_fate', 'acquaint_fate']
      if (!result.completed || !names.every(key => Number.isSafeInteger(balances[key]) && balances[key] >= 0)) {
        return unavailable('B服游戏已登录，但余额回包不完整，请稍后重试。')
      }
      try { saveBiliPcAccessKey(identity, saved.accessKey, result.uid) } catch {}
      const uid = result.uid
      const format = value => value.toLocaleString('en-US')
      return { available: true, uid, cached: false, stale: false,
        message: 'B服游戏内余额；米游社札记和月历不可用。',
        timestamp: new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()),
        primogems: format(balances.primogems), mora: format(balances.mora), intertwined: format(balances.intertwined_fate), acquaint: format(balances.acquaint_fate),
        wishes: format(Math.floor(balances.primogems / 160) + balances.intertwined_fate), gemWishes: format(Math.floor(balances.primogems / 160)), remainder: balances.primogems % 160,
        biliPc: true, forceRefresh }
    } catch (error) {
      if (error?.code === 'game_login_rejected' || error?.code === 'invalid_access_key') clearBiliPcAccessKey(identity, { uid: expectedUid, accessKey: saved.accessKey })
      return unavailable(error?.message || 'B服余额查询未完成，请稍后重试。')
    }
  })
  const owner = sessionUserId
  if (owner && expectedUid) {
    const queued = onQueued || (position => event?.reply?.('B服余额查询已加入游戏操作队列，当前排第 ' + position + ' 位。'))
    const outcome = await runOperation({ identity: 'gs:' + owner + ':' + expectedUid, kind: 'balance', ...(forceRefresh ? {} : { dedupeKey: 'bili-balance' }), onQueued: queued }, execute)
    if (outcome && typeof outcome === 'object' && 'available' in outcome) return outcome
    return unavailable(outcome?.message || 'B服余额查询未加入游戏操作队列。')
  }
  return execute()
}

function qrModule() {
  try { return loadBiliQrEncoder() } catch {}
  throw new BiliPcQrError('qr_dependency_missing', '二维码组件不可用，请管理员在机器人根目录执行 pnpm add qrcode -w 后重启。')
}

export async function createBiliPcQrImage(url, { QRCode = qrModule(), width = 420 } = {}) {
  if (typeof url !== 'string' || url.length > 4096 || !url.startsWith('https://game.bilibili.com/sdk/scanH5/')) {
    throw new BiliPcQrError('invalid_qr_url', '扫码链接无效，已停止。')
  }
  try {
    const image = await QRCode.toBuffer(url, {
      type: 'png', errorCorrectionLevel: 'M', margin: 4, width,
      color: { dark: '#111111ff', light: '#ffffffff' },
    })
    if (!Buffer.isBuffer(image) || !image.length || image.length >= 900000) throw new Error('invalid image size')
    return image
  } catch {
    throw new BiliPcQrError('qr_render_failed', '二维码生成失败，请稍后重试。')
  }
}

function findAccessKey(response) {
  const queue = [{ value: response, depth: 0 }]
  for (let i = 0; i < queue.length && i < 24; i++) {
    const { value, depth } = queue[i]
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    for (const field of ['access_key', 'accessKey']) {
      const key = value[field]
      if (typeof key === 'string' && key.length >= 8 && key.length <= MAX_ACCESS_KEY_LENGTH && !/[;\s]/.test(key)) return key
    }
    if (depth < 3) for (const field of ['data', 'login_info', 'user_info', 'result']) {
      if (value[field] && typeof value[field] === 'object') queue.push({ value: value[field], depth: depth + 1 })
    }
  }
  return ''
}

export function classifyBiliPcPoll(response, gameId = BILI_PC_GAME_ID) {
  const code = response?.code
  // Some WPG status responses carry the final ticket before changing code to 0.
  // Inspect the whole response first so a terminal-looking status cannot discard it.
  const key = findAccessKey(response)
  if (key) {
    const echoedGameId = response.game_id ?? response.gameId ?? response.data?.game_id ?? response.data?.gameId
    if (echoedGameId != null && String(echoedGameId) !== String(gameId)) return { state: 'wrong_game', code: safeCode(code) }
    return { state: 'authorized', accessKey: key }
  }
  if (code === PENDING_SCAN) return { state: 'waiting_scan' }
  if (code === EXPIRED) return { state: 'expired' }
  if (code === 122024) return { state: 'waiting_result' }
  if (code !== 0) {
    const message = typeof response?.message === 'string' ? response.message : ''
    if (/(?:等待确认|已扫码|请确认)/.test(message)) return { state: 'waiting_confirmation' }
    if (/(?:登录中|处理中|确认成功|扫码成功|等待登录|已确认)/.test(message)) return { state: 'waiting_result' }
    return { state: 'unknown', code: safeCode(code) }
  }
  return { state: 'unrecognized_success', code: 0 }
}

function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(new BiliPcQrError('cancelled', '已取消本次扫码。'))
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); resolve() }, ms)
    const abort = () => { cleanup(); reject(new BiliPcQrError('cancelled', '已取消本次扫码。')) }
    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort) }
    signal?.addEventListener('abort', abort, { once: true })
  })
}

export async function waitForBiliPcQr({ transaction, fetchImpl = globalThis.fetch, signal, gameId = BILI_PC_GAME_ID,
  intervalMs = 2000, timeoutMs = 180000, requestTimeoutMs = 12000, onState = () => {}, now = Date.now, sleepImpl = sleep } = {}) {
  if (!transaction?.ticket || typeof fetchImpl !== 'function') throw new BiliPcQrError('invalid_session', '扫码会话无效，请重新发起。')
  const deadline = now() + timeoutMs
  let confirmationSent = false
  let failures = 0
  while (!signal?.aborted && now() < deadline) {
    let response
    try {
      response = await postForm(fetchImpl, BILI_PC_QR_POLL, { game_id: String(gameId), ticket: transaction.ticket }, signal, requestTimeoutMs)
      failures = 0
    } catch (error) {
      if (error?.code === 'cancelled') throw error
      failures++
      if (failures >= 3) throw new BiliPcQrError('poll_network_error', '连续多次无法读取扫码状态，请稍后重新发起。')
      await sleepImpl(Math.max(intervalMs, 4000), signal)
      continue
    }
    const result = classifyBiliPcPoll(response, gameId)
    if (result.state === 'authorized') return result.accessKey
    if (result.state === 'expired') throw new BiliPcQrError('expired', '二维码已过期，请重新发起。')
    if (result.state === 'wrong_game') throw new BiliPcQrError('wrong_game', '扫码结果与本次游戏不一致，未保存登录信息。')
    if (result.state === 'unrecognized_success') throw new BiliPcQrError('unrecognized_success', '官方确认已完成，但返回格式尚未适配；未保存登录信息。')
    if (result.state === 'unknown') {
      if (result.code == null) throw new BiliPcQrError('unknown_status', '官方返回了无法识别的扫码状态，已停止。')
      throw new BiliPcQrError('unknown_status', `官方返回了尚未适配的状态（代码 ${result.code}），已停止。`)
    }
    if (['waiting_confirmation', 'waiting_result'].includes(result.state) && !confirmationSent) {
      confirmationSent = true
      onState(result.state)
    }
    await sleepImpl(intervalMs, signal)
  }
  if (signal?.aborted) throw new BiliPcQrError('cancelled', '已取消本次扫码。')
  throw new BiliPcQrError('expired', '等待时间已到，请重新发起扫码。')
}

export function qrSessionKey(event) {
  const selfId = event?.self_id ?? event?.bot?.uin ?? event?.bot?.self_id
  const userId = event?.user_id
  if (selfId == null || String(selfId).trim() === '' || userId == null || String(userId).trim() === '') return ''
  const isGroup = event.isGroup === true || event.group_id != null || event.groupId != null ||
    event.group_openid != null || event.raw_event?.d?.group_openid != null
  const chatType = isGroup ? 'group' : 'private'
  const chatId = isGroup ? String(event.group_id ?? event.groupId ?? event.group_openid ?? event.raw_event?.d?.group_openid ?? '') : ''
  return JSON.stringify([String(selfId), chatType, chatId, String(userId)])
}

export function isSupportedChatContext(event) {
  if (!event || event.guild_id != null || event.guildId != null || event.channel_id != null || event.channelId != null) return false
  const isGroup = event.isGroup === true || event.group_id != null || event.groupId != null ||
    event.group_openid != null || event.raw_event?.d?.group_openid != null
  if (isGroup) return true
  return event.isPrivate === true || event.message_type === 'private' || event.messageType === 'private' ||
    event.event_type === 'C2C_MESSAGE_CREATE' || event.t === 'C2C_MESSAGE_CREATE' ||
    event.raw_event?.t === 'C2C_MESSAGE_CREATE'
}
