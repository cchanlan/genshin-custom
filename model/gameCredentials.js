import fs from 'node:fs/promises'
import path from 'node:path'
import YAML from 'yaml'

const text = value => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
const cookie = value => Object.fromEntries(String(value || '').split(';').map(part => {
  const index = part.indexOf('=')
  return index < 1 ? [] : [part.slice(0, index).trim(), part.slice(index + 1).trim()]
}).filter(part => part.length === 2))
const ids = fields => {
  const explicit = ['stuid', 'ltuid', 'ltuid_v2', 'account_id', 'account_id_v2'].map(key => text(fields?.[key])).filter(Boolean)
  return explicit.length ? explicit : [text(fields?.uid)].filter(Boolean)
}
const mids = fields => ['mid', 'ltmid_v2', 'account_mid_v2'].map(key => text(fields?.[key])).filter(Boolean)
const token = value => typeof value === 'string' && value.length <= 8192 && /^[^;\s]+$/.test(value) ? value : ''

// One literal file component, never derive other accounts or strip an adapter's namespace.
// TRSS QQBot uses <bot>:<openid> on POSIX and U+F03A instead of ':' on Windows.
export function isLoginUserId(value, platform = process.platform) {
  if (typeof value !== 'string' && !(typeof value === 'number' && Number.isSafeInteger(value))) return false
  const key = String(value)
  if (!key || Buffer.byteLength(key) > 180 || /^\[object\s+.+\]$/u.test(key)) return false
  // Adapter prefixes may contain display-name punctuation; the identifier after
  // it stays to a literal file-safe OpenID grammar. QQBot deployments have used
  // ':', U+F03A and custom separators such as '!' (POSIX also allows '|').
  const unsafe = platform === 'win32'
    ? /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}<>:"/\\|?*]/u
    : /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}/\\]/u
  if (unsafe.test(key) || key.trim() !== key || key.endsWith('.')) return false
  if (platform === 'win32' && /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(key)) return false
  if (/^[\p{L}\p{N}_-]+$/u.test(key)) return true
  const namespaced = /^([^:!|\uf03a]+)[:!|\uf03a]([A-Za-z0-9_-]+)$/u.exec(key)
  return !!namespaced && !/^\.{1,2}$/.test(namespaced[1]) && namespaced[1].trim() === namespaced[1] && !namespaced[1].endsWith('.')
}
const currentLt = fields => text(fields.ltoken_v2 || fields.ltoken).replace(/^ltoken=/, '')

function normalize(account, owner, currentCookie, reject) {
  if (!account || typeof account !== 'object') return null
  const st = cookie(account.stoken_cookie), ck = cookie(account.cookie)
  const owners = [...ids(account), ...ids(st), ...ids(ck)]
  if (!owners.length || owners.some(id => id !== owner)) return reject('通行证不匹配')
  const ownMids = [...mids(account), ...mids(st), ...mids(ck)]
  if (new Set(ownMids).size > 1) return reject('登录记录的账号标识不一致')
  const currentMids = mids(currentCookie)
  const mid = token(ownMids[0] || (ids(currentCookie).includes(owner) && new Set(currentMids).size === 1 ? currentMids[0] : ''))
  const stoken = token(account.stoken || st.stoken)
  if (!stoken || !mid) return reject('当前角色的扫码记录不完整')
  if (currentMids.some(value => value !== mid)) return reject('扫码记录与当前绑定的账号标识不一致')
  const ltoken = token(account.ltoken || st.ltoken || ck.ltoken_v2 || ck.ltoken)
  const deviceId = token(account.device_id || st.device_id || ck.device_id)
  const deviceFp = token(account.device_fp || st.device_fp || ck.device_fp)
  const entry = { stuid: owner, stoken, mid, ...(ltoken ? { ltoken } : {}), ...(deviceId ? { device_id: deviceId } : {}), ...(deviceFp ? { device_fp: deviceFp } : {}) }
  // Prefer the login that produced the currently bound cookie. This prevents an
  // old Xiaoyao login from shadowing a fresh Lotus profile for the same account.
  const boundLt = currentLt(currentCookie)
  const currentToken = currentCookie.cookie_token_v2 || currentCookie.cookie_token
  const savedToken = ck.cookie_token_v2 || ck.cookie_token
  const match = (boundLt && ltoken === boundLt ? 1 : 0) + (currentToken && savedToken === currentToken ? 2 : 0)
  return { entry, match }
}

async function readYaml(file, reject) {
  try {
    const stat = await fs.stat(file)
    if (!stat.isFile() || stat.size > 256 * 1024) return reject('扫码记录无法读取')
    return { data: YAML.parse(await fs.readFile(file, 'utf8')), at: stat.mtimeMs }
  } catch (error) { return error?.code === 'ENOENT' ? null : reject('扫码记录无法解析或读取') } // Never log parser errors or paths.
}

const miss = reason => { globalThis.logger?.warn?.('[Genshin扫码] ' + reason); return null }

/** Exact sender or its verified linked main account, same role and passport only. No global lookup. */
export async function readGameCredentials({ userId, loginUserId, uid, owner, game = 'gs', ck = '' }) {
  uid = text(uid); owner = text(owner)
  if (!isLoginUserId(userId) || !/^\d{6,12}$/.test(uid) || !/^\d{1,20}$/.test(owner) || !['gs', 'sr'].includes(game)) return null
  const subjects = [...new Set([loginUserId, userId].filter(v => isLoginUserId(v)).map(String))]
  const currentCookie = cookie(ck)
  if (ids(currentCookie).some(id => id !== owner)) return miss('当前绑定的通行证不匹配')
  const candidates = [], reasons = new Set()
  const reject = reason => { reasons.add(reason); return null }
  const add = (account, at, subject) => {
    const value = normalize(account, owner, currentCookie, reject)
    if (value) candidates.push({ ...value, at, rank: subjects.indexOf(subject) })
  }
  for (const subject of subjects) {
    const saved = await readYaml(path.resolve('plugins/xiaoyao-cvs-plugin/data/yaml', `${subject}.yaml`), reject)
    if (!saved) continue
    const doc = saved.data
    // ctrlcvs getStoken() also accepts an old flat row, before its own on-demand migration.
    const row = doc && (Object.hasOwn(doc, uid) ? doc[uid] : text(doc.uid) === uid ? doc : null)
    if (!row) { reject('扫码文件中没有当前游戏角色'); continue }
    if ((row.uid != null && text(row.uid) !== uid) || (row.userId != null && String(row.userId) !== subject) || text(row.stuid) !== owner) {
      reject('扫码记录与当前角色或账号归属不一致'); continue
    }
    const region = text(row.region)
    if ((game === 'gs' && /^prod_/.test(region)) || (game === 'sr' && /^(?:cn|os)_/.test(region))) {
      reject('扫码记录属于另一款游戏'); continue
    }
    add({ stuid: row.stuid, stoken: row.stoken, mid: row.mid, ltoken: row.ltoken, device_id: row.device_id, device_fp: row.device_fp }, saved.at, subject)
  }

  let plugins = []
  try { plugins = await fs.readdir(path.resolve('plugins'), { withFileTypes: true }) } catch {}
  await Promise.all(plugins.filter(item => item.isDirectory() || item.isSymbolicLink()).map(async item => {
    const root = path.resolve('plugins', item.name)
    try {
      const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'))
      if (pkg.name !== 'lotus-plugin') return
      const dir = path.join(root, 'data/users'), names = await fs.readdir(dir)
      for (const subject of subjects) {
        const escaped = subject.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const pattern = new RegExp(`^${escaped}(?:-([1-9]\\d*))?\\.yaml$`)
        for (const file of names) {
          const match = pattern.exec(file)
          if (!match) continue
          const saved = await readYaml(path.join(dir, file), reject), profile = saved?.data
          if (!saved) continue
          if (String(profile?.user?.qq) !== subject || Number(profile?.profile?.id) !== Number(match[1] || 1)) { reject('扫码档案归属不一致'); continue }
          const roles = profile?.account?.game_roles?.[game]
          if (!Array.isArray(roles) || !roles.some(role => text(role?.uid || role?.game_uid || role) === uid)) { reject('扫码文件中没有当前游戏角色'); continue }
          if (!profile.account.cookie) { reject('当前角色的扫码记录不完整'); continue }
          add(profile.account, saved.at, subject)
        }
      }
    } catch {} // Optional package, malformed metadata or concurrently removed directory.
  }))
  candidates.sort((a, b) => b.match - a.match || b.at - a.at || a.rank - b.rank || a.entry.stoken.localeCompare(b.entry.stoken))
  return candidates[0]?.entry || miss(reasons.size ? [...reasons].sort().join('；') : '未找到当前发送账号的扫码记录')
}
