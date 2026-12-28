import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { getBalanceConfig } from './balanceConfig.js'

export const ADMIN_SECRET_FILE = fileURLToPath(new URL('../config/genshin-token-admin.secret', import.meta.url))
export const API_URL_FILE = fileURLToPath(new URL('../config/genshin-token-api.json', import.meta.url))
function adminSecretFile() { return process.env.GENSHIN_TOKEN_ADMIN_SECRET_FILE || ADMIN_SECRET_FILE }
function apiUrlFile() { return process.env.GENSHIN_TOKEN_API_FILE || API_URL_FILE }

export function publicBase() {
  try {
    const data = JSON.parse(fs.readFileSync(apiUrlFile(), 'utf8'))
    const value = String(data.apiUrl || '').trim()
    if (/^https?:\/\//i.test(value)) return new URL(value).origin
  } catch {}
  const configured = String(getBalanceConfig().apiUrl || '').trim()
  try {
    const url = new URL(configured)
    if (url.protocol === 'wss:') url.protocol = 'https:'
    else if (url.protocol === 'ws:') url.protocol = 'http:'
    if (['http:', 'https:'].includes(url.protocol)) return url.origin
  } catch {}
  return 'http://127.0.0.1:6872'
}

export function adminBase() {
  const env = String(process.env.GENSHIN_ADMIN_API_URL || '').trim()
  if (/^https?:\/\//i.test(env)) return env.replace(/\/$/, '')
  return publicBase()
}

export function adminSecret() {
  const env = String(process.env.GENSHIN_ADMIN_SECRET || '').trim()
  if (env) return env
  try { return fs.readFileSync(adminSecretFile(), 'utf8').trim() } catch { return '' }
}

async function requestJson(base, pathname, { method = 'GET', body, headers = {}, timeout = 8000, admin = false } = {}) {
  const secret = admin ? adminSecret() : ''
  if (admin && !secret) return { ok: false, error: '本机还没有配置原神 API 管理密钥，请联系群主。' }
  let response
  try {
    response = await fetch(base + pathname, {
      method,
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', ...(admin ? { 'X-Admin-Secret': secret } : {}), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeout),
    })
  } catch {
    return { ok: false, error: '连不上原神 API，请稍后重试。' }
  }
  let data = {}
  try { data = await response.json() } catch {}
  if (admin && (response.status === 401 || response.status === 403)) return { ok: false, error: '原神 API 管理密钥不正确，请检查本机配置。' }
  if (!response.ok) return { ok: false, code: data.error, error: data.message || data.error || `原神 API 返回 ${response.status}` }
  if (!admin && data?.ok !== true) return { ok: false, error: '服务端未确认令牌状态，请稍后重试。' }
  return { ok: true, ...data }
}

export async function adminRequest(pathname, options = {}) {
  return requestJson(adminBase(), pathname, { ...options, admin: true })
}

export async function publicRequest(pathname, options = {}) {
  return requestJson(publicBase(), pathname, { ...options, admin: false })
}

export function parseTokenRegistration(message = '') {
  const text = String(message || '').trim().replaceAll('：', ':')
  const match = text.match(/^#原神令牌注册\s*\+\s*(gsb_[A-Za-z0-9_-]{43})$/)
  return match ? { token: match[1] } : null
}

export function parseTokenCommand(message = '') {
  const text = String(message || '').trim().replaceAll('：', ':')
  if (/^#原神令牌注册$/.test(text)) return { action: 'register-missing' }
  const register = parseTokenRegistration(text)
  if (register) return { action: 'register', token: register.token }
  if (/^#原神令牌状态$/.test(text)) return { action: 'status' }
  if (/^#原神令牌解绑$/.test(text)) return { action: 'unbind' }
  if (/^#原神令牌列表$/.test(text)) return { action: 'list' }
  const revoke = text.match(/^#原神令牌吊销\s+(t_[a-f0-9]{8})$/)
  if (revoke) return { action: 'revoke', id: revoke[1] }
  return null
}

export function parseIssueCommand(message = '') {
  const text = String(message || '').trim().replaceAll('：', ':').replace(/^\s*@[^#]*(?=#)/, '').trim()
  const match = text.match(/^#原神分发发令牌\s*(.*)$/)
  if (!match) return null
  return { action: 'issue', note: String(match[1] || '').trim() }
}

export function formatTime(ts) {
  if (!Number.isFinite(Number(ts)) || Number(ts) <= 0) return '—'
  return new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(Number(ts)))
}
