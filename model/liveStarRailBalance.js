import { isOtherUserMention, linkedScanId } from './queryIdentity.js'
import { appendQQBotButtons } from './qqBotButtons.js'
import fs from "node:fs/promises"
import crypto from "node:crypto"
import path from "node:path"
import NoteUser from "./mys/NoteUser.js"
import { readGameCredentials, isLoginUserId } from './gameCredentials.js'
import { runBalanceSession } from "./balanceTransport.js"
import { validResourceBalances, validStarRailCache } from "./balanceValidation.js"
import { getBalanceConfig } from "./balanceConfig.js"
import { runGameOperation, findGameOperation } from "./gameOperationQueue.js"
import { pruneEntries, setBoundedEntry, trimMap } from "./boundedMap.js"

const cache = globalThis[Symbol.for("genshin.starrail.balance.cache.v1")] ||= new Map()
trimMap(cache, 128)
const cacheDir = path.resolve("data/SR_NoteData/live-balance-cache")
const cooldown = new Map()
let active = false
const warning = "注意：查询星琼与车票余额需要登录游戏，可能使同账号正在游玩的《崩坏：星穹铁道》下线，请在游戏离线时使用。"
const unavailable = message => ({ available: false, message })
const format = n => n.toLocaleString("en-US")

export async function getLiveStarRailBalance(e, requestedUid, { forceRefresh = false } = {}) {
  if (isOtherUserMention(e)) return unavailable("余额仅支持查询本人绑定的星铁账号")
  if (!isLoginUserId(e?.user_id)) return unavailable("请先绑定本人星铁账号")
  let identity, uid, userId, loginUserId, saved
  const cacheResult = value => ({ ...value, cached: true, message: "余额为上次获取的数据；发送 *更新星琼 可刷新。" })
  const failure = message => saved ? { ...saved.value, cached: true, stale: true, message: message + "，显示上次余额；稍后可发送 *更新星琼 重试。" } : unavailable(message)
  try {
    const user = await NoteUser.create(e)
    userId = String(user.qq || e.user_id)
    loginUserId = linkedScanId(user, e)
    uid = String(requestedUid || user.getCkUid("sr") || "")
    const binding = user.getUidData(uid, "sr")
    const mys = binding?.type === "ck" ? user.mysUsers?.[binding.ltuid] : null
    if (!/^[1-3]\d{8}$/.test(uid) || !mys?.ck || String(mys.ltuid) !== String(binding.ltuid) || !mys.getUids("sr").map(String).includes(uid)) return unavailable("请先绑定本人星铁国服账号")
    identity = `${mys.ltuid}:${uid}`
    pruneEntries(cooldown, until => !Number.isFinite(until) || until <= Date.now())
    const owner = String(mys.ltuid)
    const canContinue = async () => {
      try {
        const fresh = await NoteUser.create(e), freshUid = String(typeof fresh.getUid === 'function' ? fresh.getUid('sr') || '' : fresh.getCkUid('sr') || ''), freshBinding = fresh.getUidData(freshUid, 'sr'), freshMys = freshBinding?.type === 'ck' ? fresh.mysUsers?.[freshBinding.ltuid] : null
        return String(fresh.qq || e.user_id) === userId && freshUid === uid && String(freshMys?.ltuid) === owner && String(freshBinding?.ltuid) === owner && freshMys?.ck === mys.ck && freshMys.getUids('sr').map(String).includes(uid)
      } catch { return false }
    }
    saved = await readCache(identity, uid)
    if (saved && !forceRefresh) return cacheResult(saved.value)
    const existing = findGameOperation(`sr:${identity}`, "starrail-balance")
    if (existing) return existing
    let entry
    try { entry = await readGameCredentials({ userId, loginUserId, uid, owner, game: 'sr', ck: mys.ck }) } catch {}
    if (!entry?.stoken || !entry?.mid || String(entry.stuid) !== owner) return failure("缺少本人登录凭据，请私聊机器人发送 #扫码登录 后重试")
    const { apiUrl } = getBalanceConfig()
    if (!apiUrl) return failure("当前机器人尚未配置余额API，请联系机器人管理员")
    const queuedResult = await runGameOperation({
      identity: `sr:${identity}`, kind: "starrail-balance", dedupeKey: "starrail-balance",
      onQueued: position => e.reply(appendQQBotButtons(e, "星铁余额查询已加入游戏操作队列，当前排第 " + position + " 位。"))
    }, async () => {
      if (!await canContinue()) return unavailable('排队期间账号绑定或登录状态已变更，本次未查询，请重新发送指令。')
      try { entry = await readGameCredentials({ userId, loginUserId, uid, owner, game: 'sr', ck: mys.ck }) } catch { entry = null }
      if (!entry?.stoken || !entry?.mid || String(entry.stuid) !== owner) return failure('排队期间登录凭据已变更或失效，本次未查询；请重新登录后再试。')
      const latest = !forceRefresh && await readCache(identity, uid)
      if (latest) return cacheResult(latest.value)
      if ((cooldown.get(identity) || 0) > Date.now()) return failure("上次余额查询未完成，请稍后再试")
      const sent = await e.reply(appendQQBotButtons(e, warning + "\n" + (forceRefresh ? "正在更新当前余额，请稍候…" : "正在读取当前余额，请稍候…")))
      if (sent === false) throw new Error("提示未成功发送")
      let fp
      try {
        const { default: LiteMysApi } = await import("../../xhh-TL/utils/mysClient.js")
        fp = await new LiteMysApi(uid, mys.ck, { game: "sr", device: mys.device, log: false }).getData("getFp", { Getfp: true })
      } catch {}
      const credentials = { ck: mys.ck, entry }
      const beforeConnect = async () => {
        try {
          if (!await canContinue()) return false
          entry = await readGameCredentials({ userId, loginUserId, uid, owner, game: 'sr', ck: mys.ck })
          if (!entry?.stoken || !entry?.mid || String(entry.stuid) !== owner) return false
          credentials.entry = entry
          return true
        } catch { return false }
      }
      const result = await runBalanceSession({ apiUrl, uid, owner, device: mys.device || "", fp, credentials, mode: "starrail", beforeConnect })
      const b = result?.balances
      const names = ["stellar_jade", "star_rail_pass", "star_rail_special_pass"]
      if (!validResourceBalances(result, uid, names, { maxAge: 300000 })) {
        if (result?.failure_stage) logger.warn(`[星琼余额] 私有查询失败 · ${String(result.failure_stage).replace(/[^a-z_]/gi, "")} · ${String(result.failure_code || "unknown").replace(/[^a-z0-9:_-]/gi, "")}`)
        cooldown.set(identity, Date.now() + 30000)
        return failure(result?.message || "星铁余额暂未读取成功，请稍后再试")
      }
      cooldown.delete(identity)
      const value = { available: true, cached: false, uid, nickname: String(result.nickname || ""), level: Number(result.level) || 0,
        stellarJade: format(b.stellar_jade), normalPass: format(b.star_rail_pass), specialPass: format(b.star_rail_special_pass),
        wishes: format(Math.floor(b.stellar_jade / 160) + b.star_rail_special_pass), gemWishes: format(Math.floor(b.stellar_jade / 160)),
        timestamp: new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(result.queried_at)) }
      const record = { uid, identity, at: Date.parse(result.queried_at), value }
      setBoundedEntry(cache, identity, record, 128)
      await writeCache(identity, uid, record)
      return value
    })
    return typeof queuedResult?.available === "boolean" ? queuedResult : failure(queuedResult?.message || "星铁余额查询暂未完成，请稍后重试")
  } catch {
    if (identity) cooldown.set(identity, Date.now() + 30000)
    logger.warn("[星琼余额] 查询未完成，账号信息未写入日志")
    return failure("星铁余额暂不可用，请稍后再试")
  }
}

async function readCache(identity, uid) {
  let memory = cache.get(identity)
  if (!validStarRailCache(memory, uid, identity)) memory = null
  try {
    const file = path.join(cacheDir, `${crypto.createHash("sha256").update(String(uid)).digest("hex")}.json`)
    const saved = JSON.parse(await fs.readFile(file, "utf8"))
    if (validStarRailCache(saved, uid, identity) && (!memory || saved.at > memory.at)) {
      setBoundedEntry(cache, identity, saved, 128)
      memory = saved
    }
  } catch {}
  return memory || null
}

async function writeCache(identity, uid, record) {
  try {
    await fs.mkdir(cacheDir, { recursive: true, mode: 0o700 })
    await fs.chmod(cacheDir, 0o700)
    const file = path.join(cacheDir, `${crypto.createHash("sha256").update(String(uid)).digest("hex")}.json`)
    const temp = `${file}.${crypto.randomBytes(6).toString("hex")}.tmp`
    await fs.writeFile(temp, JSON.stringify({ uid, ...record }), { encoding: "utf8", mode: 0o600, flag: "wx" })
    await fs.rename(temp, file)
    await fs.chmod(file, 0o600)
  } catch {}
}
