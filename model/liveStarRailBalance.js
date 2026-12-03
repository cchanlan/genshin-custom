import fs from "node:fs/promises"
import crypto from "node:crypto"
import path from "node:path"
import NoteUser from "./mys/NoteUser.js"
import YAML from "yaml"
import { runBalanceSession } from "./balanceTransport.js"
import { validResourceBalances, validStarRailCache } from "./balanceValidation.js"
import { getBalanceConfig } from "./balanceConfig.js"

const cache = globalThis[Symbol.for("genshin.starrail.balance.cache.v1")] ||= new Map()
const cacheDir = path.resolve("data/SR_NoteData/live-balance-cache")
const cooldown = new Map()
let active = false
const warning = "注意：查询星琼与车票余额需要登录游戏，可能使同账号正在游玩的《崩坏：星穹铁道》下线，请在游戏离线时使用。\n正在读取当前余额，请稍候…"
const unavailable = message => ({ available: false, message })
const format = n => n.toLocaleString("en-US")

export async function getLiveStarRailBalance(e, requestedUid) {
  if (e.at && String(e.at) !== String(e.user_id)) return unavailable("余额仅支持查询本人绑定的星铁账号")
  if (!/^\d{1,20}$/.test(String(e.user_id || ""))) return unavailable("请先绑定本人星铁账号")
  let identity, uid, userId, ownsLock = false
  try {
    const user = await NoteUser.create(e)
    userId = String(user.qq || e.user_id)
    uid = String(requestedUid || user.getCkUid("sr") || "")
    const binding = user.getUidData(uid, "sr")
    const mys = binding?.type === "ck" ? user.mysUsers?.[binding.ltuid] : null
    if (!/^[1-3]\d{8}$/.test(uid) || !mys?.ck || !mys.getUids("sr").map(String).includes(uid)) return unavailable("请先绑定本人星铁国服账号")
    identity = `${mys.ltuid}:${uid}`
    const owner = String(mys.ltuid)
    let entry
    try { entry = YAML.parse(await fs.readFile(path.resolve("plugins/xiaoyao-cvs-plugin/data/yaml", `${userId}.yaml`), "utf8"))?.[uid] } catch {}
    if (!entry?.stoken || !entry?.mid || String(entry.stuid) !== owner) return unavailable("缺少本人登录凭据，请私聊机器人发送 #扫码登录 后重试")
    const saved = await readCache(identity, uid)
    if (saved) return { ...saved.value, cached: true }
    if (active) return unavailable("当前有其他星铁余额查询正在进行，请稍后再试")
    if ((cooldown.get(identity) || 0) > Date.now()) return unavailable("上次余额查询未完成，请稍后再试")
    const { apiUrl } = getBalanceConfig()
    if (!apiUrl) return unavailable("当前机器人尚未配置余额API，请联系机器人管理员")
    active = true
    ownsLock = true
    const sent = await e.reply(warning)
    if (sent === false) throw new Error("提示未成功发送")
    let fp
    try {
      const { default: LiteMysApi } = await import("../../xhh-TL/utils/mysClient.js")
      fp = await new LiteMysApi(uid, mys.ck, { game: "sr", device: mys.device, log: false }).getData("getFp", { Getfp: true })
    } catch {}
    const result = await runBalanceSession({ apiUrl, uid, owner, device: mys.device || "", fp, credentials: { ck: mys.ck, entry }, mode: "starrail" })
    const b = result?.balances
    const names = ["stellar_jade", "star_rail_pass", "star_rail_special_pass"]
    if (!validResourceBalances(result, uid, names, { maxAge: 300000 })) {
      if (result?.failure_stage) logger.warn(`[星琼余额] 私有查询失败 · ${String(result.failure_stage).replace(/[^a-z_]/gi, "")} · ${String(result.failure_code || "unknown").replace(/[^a-z0-9:_-]/gi, "")}`)
      cooldown.set(identity, Date.now() + 30000)
      return unavailable(result?.message || "星铁余额暂未读取成功，请稍后再试")
    }
    cooldown.delete(identity)
    const value = { available: true, cached: false, uid, nickname: String(result.nickname || ""), level: Number(result.level) || 0,
      stellarJade: format(b.stellar_jade), normalPass: format(b.star_rail_pass), specialPass: format(b.star_rail_special_pass),
      wishes: format(Math.floor(b.stellar_jade / 160) + b.star_rail_special_pass), gemWishes: format(Math.floor(b.stellar_jade / 160)),
      timestamp: new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(result.queried_at)) }
    const record = { uid, identity, at: Date.parse(result.queried_at), value }
    cache.set(identity, record)
    while (cache.size > 128) cache.delete(cache.keys().next().value)
    await writeCache(identity, uid, record)
    return value
  } catch {
    if (identity) cooldown.set(identity, Date.now() + 30000)
    logger.warn("[星琼余额] 查询未完成，账号信息未写入日志")
    return unavailable("星铁余额查询暂不可用，请稍后再试")
  } finally {
    if (ownsLock) active = false
  }
}

async function readCache(identity, uid) {
  let memory = cache.get(identity)
  if (!validStarRailCache(memory, uid, identity)) memory = null
  try {
    const file = path.join(cacheDir, `${crypto.createHash("sha256").update(String(uid)).digest("hex")}.json`)
    const saved = JSON.parse(await fs.readFile(file, "utf8"))
    if (validStarRailCache(saved, uid, identity) && (!memory || saved.at > memory.at)) {
      cache.set(identity, saved)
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
