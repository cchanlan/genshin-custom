import fs from 'node:fs/promises'
import path from 'node:path'
import YAML from 'yaml'

const text = value => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''
const cookie = value => Object.fromEntries(String(value || '').split(';').map(part => {
  const index = part.indexOf('=')
  return index < 1 ? [] : [part.slice(0, index).trim(), part.slice(index + 1).trim()]
}).filter(part => part.length === 2))
const ids = fields => ['stuid', 'uid', 'ltuid', 'ltuid_v2', 'account_id', 'account_id_v2'].map(key => text(fields?.[key])).filter(Boolean)
const mids = fields => ['mid', 'ltmid_v2', 'account_mid_v2'].map(key => text(fields?.[key])).filter(Boolean)
const token = value => typeof value === 'string' && value.length <= 8192 && /^[^;\s]+$/.test(value) ? value : ''

function normalize(account, owner, currentCookie) {
  if (!account || typeof account !== 'object') return null
  const st = cookie(account.stoken_cookie), ck = cookie(account.cookie)
  const owners = [...ids(account), ...ids(st), ...ids(ck)]
  if (!owners.length || owners.some(id => id !== owner)) return null
  const ownMids = [...mids(account), ...mids(st), ...mids(ck)]
  if (new Set(ownMids).size > 1) return null
  const currentMids = mids(currentCookie)
  const mid = token(ownMids[0] || (new Set(currentMids).size === 1 ? currentMids[0] : ''))
  const stoken = token(account.stoken || st.stoken)
  if (!stoken || !mid || (currentMids.length && currentMids.some(value => value !== mid))) return null
  const ltoken = token(account.ltoken || st.ltoken || ck.ltoken_v2 || ck.ltoken)
  const entry = { stuid: owner, stoken, mid, ...(ltoken ? { ltoken } : {}) }
  // Prefer the login that produced the currently bound cookie. This prevents an
  // old Xiaoyao login from shadowing a fresh Lotus profile for the same account.
  const currentLt = currentCookie.ltoken_v2 || currentCookie.ltoken
  const currentToken = currentCookie.cookie_token_v2 || currentCookie.cookie_token
  const savedToken = ck.cookie_token_v2 || ck.cookie_token
  const match = (currentLt && ltoken === currentLt ? 1 : 0) + (currentToken && savedToken === currentToken ? 2 : 0)
  return { entry, match }
}

async function readYaml(file) {
  try {
    const stat = await fs.stat(file)
    if (!stat.isFile() || stat.size > 256 * 1024) return null
    return { data: YAML.parse(await fs.readFile(file, 'utf8')), at: stat.mtimeMs }
  } catch { return null } // Parser errors may contain credentials; never log them.
}

/** Read only this chat user's matching game/account login; never scan other users. */
export async function readGameCredentials({ userId, uid, owner, game = 'gs', ck = '' }) {
  userId = text(userId); uid = text(uid); owner = text(owner)
  if (!/^\d{1,20}$/.test(userId) || !/^\d{6,12}$/.test(uid) || !/^\d{1,20}$/.test(owner) || !['gs', 'sr'].includes(game)) return null
  const currentCookie = cookie(ck)
  if (ids(currentCookie).some(id => id !== owner)) return null
  const candidates = []
  const add = (account, at) => {
    const value = normalize(account, owner, currentCookie)
    if (value) candidates.push({ ...value, at })
  }
  const legacy = await readYaml(path.resolve('plugins/xiaoyao-cvs-plugin/data/yaml', `${userId}.yaml`))
  const old = legacy?.data?.[uid]
  if (old && text(old.stuid) === owner && (!old.uid || text(old.uid) === uid) && (!old.userId || text(old.userId) === userId)) {
    add({ stuid: old.stuid, stoken: old.stoken, mid: old.mid, ltoken: old.ltoken }, legacy.at)
  }

  let plugins = []
  try { plugins = await fs.readdir(path.resolve('plugins'), { withFileTypes: true }) } catch {}
  await Promise.all(plugins.filter(item => item.isDirectory() || item.isSymbolicLink()).map(async item => {
    const root = path.resolve('plugins', item.name)
    try {
      // Identify the package, so renaming the Lotus installation still works.
      const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'))
      if (pkg.name !== 'lotus-plugin') return
      const dir = path.join(root, 'data/users')
      const pattern = new RegExp(`^${userId}(?:-([1-9]\\d*))?\\.yaml$`)
      const files = (await fs.readdir(dir)).filter(file => pattern.test(file)).sort()
      for (const file of files) {
        const saved = await readYaml(path.join(dir, file)), profile = saved?.data
        const profileId = Number(file.match(pattern)[1] || 1)
        if (text(profile?.user?.qq) !== userId || Number(profile?.profile?.id) !== profileId) continue
        const roles = profile?.account?.game_roles?.[game]
        if (!Array.isArray(roles) || !roles.some(role => text(role?.uid || role?.game_uid || role) === uid)) continue
        if (!profile.account.cookie) continue
        add(profile.account, saved.at)
      }
    } catch {} // Optional plugin, malformed or concurrently removed profile.
  }))
  candidates.sort((a, b) => b.match - a.match || b.at - a.at || a.entry.stoken.localeCompare(b.entry.stoken))
  return candidates[0]?.entry || null
}
