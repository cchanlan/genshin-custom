import { createRequire } from 'node:module'
import { createHmac, randomBytes, createCipheriv, createDecipheriv, createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { runGameOperation } from './gameOperationQueue.js'
import { withBiliSession } from './biliSession.js'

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

function privateConfig() {
  try {
    const file = path.resolve('plugins/genshin/config/bili.pc.private.json')
    const value = JSON.parse(fs.readFileSync(file, 'utf8'))
    return value && typeof value === 'object' ? value : {}
  } catch { return {} }
}

function credentialStorageKey() {
  const config = privateConfig()
  const raw = String(process.env.BILI_PC_STORAGE_KEY || config.storage_key || '').trim()
  if (!raw) throw new BiliPcQrError('storage_key_missing', 'B服授权保存配置未就绪，未保存二维码授权。')
  return createHash('sha256').update(raw).digest()
}

function credentialStoragePath() {
  const config = privateConfig()
  const configured = String(config.credential_store || '').trim()
  return path.resolve(configured || 'plugins/genshin/config/bili.pc.credentials.enc')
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

export function loadBiliPcAccessKey(identity, { uid = '' } = {}) {
  try {
    const file = credentialStoragePath()
    const store = decryptBiliCredentialStore(fs.readFileSync(file, 'utf8'), credentialStorageKey())
    const records = credentialIdentityKeys(identity).map(key => normalizeCredentialRecord(store?.[key]))
    const wanted = credentialUid(uid)
    const output = record => ({ accessKey: record.accessKey, savedAt: Number(record.savedAt) || 0, gameUid: String(record.gameUid || '') })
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

function readPrivateAppKey() {
  const env = String(process.env.BILI_PC_APP_KEY || '').trim()
  if (env) return env
  try {
    const file = path.resolve('plugins/genshin/config/bili.pc.private.json')
    const value = JSON.parse(fs.readFileSync(file, 'utf8')).app_key
    return typeof value === 'string' ? value.trim() : ''
  } catch { return '' }
}

function validateAccessKey(accessKey) {
  if (typeof accessKey !== 'string' || accessKey.length < 8 || accessKey.length > MAX_ACCESS_KEY_LENGTH || /[;\s]/.test(accessKey)) {
    throw new BiliPcQrError('invalid_access_key', '官方扫码结果中没有有效的游戏渠道票。')
  }
}

/** Complete the official Bilibili channel-14 game login in memory; no token is persisted. */
function readPrivateGameConfig() { return privateConfig() }

export function readBiliPcGameConfig() {
  const value = readPrivateGameConfig()
  const uid = String(value.game_uid || '').trim()
  const worker = String(value.game_worker || '').trim()
  const python = String(value.game_python || '').trim()
  return { uid: /^\d{8,12}$/.test(uid) ? uid : '', worker, python }
}

export async function loginBiliPcGame(accessKey, { fetchImpl = globalThis.fetch, signal,
  appKey = readPrivateAppKey(), device = String(privateConfig().game_device || randomBytes(16).toString('hex')), timeoutMs = 15000 } = {}) {
  validateAccessKey(accessKey)
  if (typeof appKey !== 'string' || appKey.length < 16 || appKey.length > 256 || /[;\s]/.test(appKey)) {
    throw new BiliPcQrError('app_key_missing', 'B服游戏登录配置未就绪，二维码已确认但未建立游戏会话。')
  }
  if (!/^[0-9a-f]{32,128}$/i.test(device)) throw new BiliPcQrError('invalid_device', '游戏登录设备参数无效，未建立会话。')
  const data = JSON.stringify({ access_key: accessKey })
  const body = { app_id: 4, channel_id: 14, data, device }
  const signText = Object.keys(body).sort().map(key => `${key}=${body[key]}`).join('&')
  body.sign = createHmac('sha256', appKey).update(signText).digest('hex')
  const response = await fetchWithTimeout(fetchImpl, BILI_PC_COMBO_LOGIN, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', Accept: 'application/json',
      'User-Agent': 'UnityPlayer/2017.4.30f1 (UnityWebRequest/1.0, libcurl/7.51.0-DEV)',
      'x-rpc-client_type': '3', 'x-rpc-device_id': device,
    },
    body: JSON.stringify(body),
  }, signal, timeoutMs)
  if (response?.retcode !== 0 || !response?.data || typeof response.data !== 'object') {
    const code = safeCode(response?.retcode)
    throw new BiliPcQrError('game_login_rejected', code != null ? `米哈游 B服游戏登录未接受本次授权（代码 ${code}）。` : '米哈游 B服游戏登录未接受本次授权。')
  }
  const result = response.data
  if (typeof result.combo_token !== 'string' || result.combo_token.length < 16 ||
      typeof result.open_id !== 'string' || !result.open_id || !Number.isInteger(result.account_type)) {
    throw new BiliPcQrError('game_login_incomplete', '米哈游 B服游戏登录返回不完整，未保存游戏会话。')
  }
  return { validated: true, accountType: result.account_type, openId: result.open_id, comboToken: result.combo_token, device }
}

export async function enterBiliPcGame({ accountUid, accountToken, accountType, device, uid: expectedUid, discoverUid = false, signal, timeoutMs = 120000 } = {}) {
  const config = readBiliPcGameConfig()
  const targetUid = String(expectedUid || config.uid || '').trim()
  if ((!discoverUid && !/^\d{8,12}$/.test(targetUid)) || !config.worker || !config.python) {
    throw new BiliPcQrError('game_worker_missing', 'B服游戏登录配置未就绪，二维码授权已保存，但尚未建立游戏会话。')
  }
  if (typeof accountUid !== 'string' || !/^\d{6,20}$/.test(accountUid) || typeof accountToken !== 'string' || accountToken.length < 16 || !Number.isInteger(accountType) || !/^[0-9a-f]{32,128}$/i.test(device)) {
    throw new BiliPcQrError('game_credentials_invalid', 'B服游戏会话材料不完整，未发起进服。')
  }
  return await new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new BiliPcQrError('cancelled', '已取消本次进服测试。'))
    const child = spawn(config.python, [config.worker], { cwd: path.dirname(config.worker), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    let output = ''; let settled = false
    const finish = (error, value) => { if (settled) return; settled = true; clearTimeout(timer); signal?.removeEventListener('abort', abort); try { child.kill('SIGKILL') } catch {} ; error ? reject(error) : resolve(value) }
    const abort = () => { try { child.kill('SIGKILL') } catch {}; finish(new BiliPcQrError('cancelled', '已取消本次进服测试。')) }
    signal?.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(() => finish(new BiliPcQrError('game_worker_timeout', '游戏进服测试超时，已停止本次连接。')), timeoutMs)
    child.stdout.on('data', chunk => { output += chunk.toString('utf8'); if (Buffer.byteLength(output) > 1024 * 1024) finish(new BiliPcQrError('game_worker_output', '游戏进服返回异常，已停止。')) })
    child.stderr.on('data', () => {})
    child.on('error', () => finish(new BiliPcQrError('game_worker_unavailable', '游戏进服服务暂不可用，未完成登录。')))
    child.on('close', () => {
      if (settled) return
      try {
        const raw = JSON.parse(output)
        const report = { completed: raw.completed === true, uid: String(raw.uid || ''), login_succeeded: raw.login_response?.retcode_field1 === 0, failed_stage: typeof raw.failed_stage === 'string' ? raw.failed_stage : '', failure_code: typeof raw.failure_code === 'string' ? raw.failure_code : '', token_retcode: Number.isSafeInteger(raw.GetPlayerToken_retcode) ? raw.GetPlayerToken_retcode : undefined, balances: raw.balances && typeof raw.balances === 'object' ? raw.balances : undefined, player_login: raw.login_response && typeof raw.login_response === 'object' ? raw.login_response : undefined }
        if (!report.completed && !report.login_succeeded) return finish(new BiliPcQrError('game_login_failed', `B服游戏进服未完成（阶段 ${report.failed_stage || 'unknown'}${report.failure_code ? `，${report.failure_code}` : ''}${report.token_retcode !== undefined ? `，retcode ${report.token_retcode}` : ''}）。`))
        if (!/^\d{8,12}$/.test(report.uid)) return finish(new BiliPcQrError('game_uid_missing', 'B服游戏服未返回可确认的原神 UID，未写入 #uid。'))
        if (!discoverUid && report.uid !== targetUid) return finish(new BiliPcQrError('game_uid_mismatch', 'B服游戏服返回 UID 与当前绑定不一致，未写入 #uid。'))
        finish(null, report)
      } catch { finish(new BiliPcQrError('game_worker_invalid', '游戏进服返回格式异常，未标记成功。')) }
    })
    child.stdin.end(JSON.stringify({ uid: discoverUid ? 0 : Number(targetUid), discover_uid: discoverUid === true, credential: { account_uid: accountUid, account_token: accountToken, account_type: accountType, device } }))
  })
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
  try { return createRequire(import.meta.url)('qrcode') } catch {}
  // Reuse the QR encoder already installed for the existing official miHoYo QR flow.
  // Resolution is anchored to the sibling plugin, not an absolute machine path.
  try { return createRequire(new URL('../../xiaoyao-cvs-plugin/apps/qrLogin.js', import.meta.url))('qrcode') } catch {}
  throw new BiliPcQrError('qr_dependency_missing', '二维码组件不可用，请管理员检查已安装的扫码依赖。')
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
