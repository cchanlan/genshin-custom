import fs from "node:fs"
import http from "node:http"
import https from "node:https"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { Character } from "#miao.models"
import NoteUser from "./mys/NoteUser.js"
import { getOtherUserMention } from "./queryIdentity.js"
import { getCardConfig } from "./cardConfig.js"
import { normalizeCardData, parseCardUid, validPanelUid } from "./accountCardFormat.js"

const DATA_DIR = fileURLToPath(new URL("../resources/data/", import.meta.url))
const CARD_IMG_DIR = fileURLToPath(new URL("../resources/img/card/", import.meta.url))
const DEFAULT_PROFILE = pathToFileURL(fileURLToPath(new URL("../resources/img/icon/paimon.png", import.meta.url))).href
const NAME_CARDS = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "namecards.json"), "utf8"))
const PROFILE_PICTURES = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "profile-pictures.json"), "utf8"))
const MIAO_ROOT = path.join(process.cwd(), "plugins", "miao-plugin", "resources")

export class CardError extends Error {
  constructor(code, message) {
    super(message)
    this.name = "CardError"
    this.code = code
  }
}

function miaoAssetUrl(assetPath) {
  const relative = String(assetPath || "").replace(/^[/\\]+/, "")
  if (!relative) return ""
  return pathToFileURL(path.join(MIAO_ROOT, relative)).href
}

function resolveCharacter(avatarId) {
  const char = Character.get(avatarId, "gs")
  if (!char) return null
  return {
    name: char.name || char.abbr || "",
    elem: char.elem || "",
    star: Number(char.star || 0),
    faceUrl: miaoAssetUrl(char.imgs?.face),
  }
}

function resolveNamecard(nameCardId) {
  const id = Number(nameCardId || 0)
  if (!id) return ""
  const localFile = path.join(CARD_IMG_DIR, "namecards", `${id}.jpg`)
  if (fs.existsSync(localFile)) return pathToFileURL(localFile).href
  const icon = NAME_CARDS[String(id)]?.Icon
  return icon ? `https://enka.network${icon}` : ""
}

function resolveProfile(picture = {}) {
  const avatarId = Number(picture.avatarId ?? picture.avatarID ?? 0)
  if (avatarId > 0) {
    const char = Character.get(avatarId, "gs")
    const url = miaoAssetUrl(char?.imgs?.face)
    if (url) return { imageUrl: url }
  }
  const pictureId = Number(picture.profilePictureId ?? 0)
  if (pictureId > 0) {
    const localFile = path.join(CARD_IMG_DIR, "profiles", `${pictureId}.png`)
    if (fs.existsSync(localFile)) return { imageUrl: pathToFileURL(localFile).href }
    const icon = PROFILE_PICTURES[String(pictureId)]
    if (icon) return { imageUrl: `https://enka.network/ui/${encodeURIComponent(icon)}.png` }
  }
  return { imageUrl: DEFAULT_PROFILE }
}

function requestViaHttp(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith("https:") ? https : http
    const req = client.get(url, { headers: { accept: "application/json" } }, res => {
      let body = ""
      res.setEncoding("utf8")
      res.on("data", chunk => {
        body += chunk
        if (body.length > 2_000_000) req.destroy(new CardError("bad_response", "面板服务返回内容异常"))
      })
      res.on("end", () => {
        let data = null
        try {
          data = body ? JSON.parse(body) : null
        } catch {
          reject(new CardError("bad_response", "面板服务返回内容异常"))
          return
        }
        const status = Number(res.statusCode || 0)
        resolve({ ok: status >= 200 && status < 300, status, data })
      })
    })
    req.setTimeout(timeoutMs, () => req.destroy(new CardError("timeout", "面板服务响应超时")))
    req.on("error", error => {
      if (error instanceof CardError) reject(error)
      else reject(new CardError("network", "面板服务暂时不可用"))
    })
  })
}

async function requestJson(url, timeoutMs = 20000) {
  if (typeof globalThis.fetch !== "function") return requestViaHttp(url, timeoutMs)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { headers: { accept: "application/json" }, signal: controller.signal })
    const text = await response.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      throw new CardError("bad_response", "面板服务返回内容异常")
    }
    return { ok: response.ok, status: response.status, data }
  } catch (error) {
    if (error instanceof CardError) throw error
    if (error?.name === "AbortError") throw new CardError("timeout", "面板服务响应超时")
    throw new CardError("network", "面板服务暂时不可用")
  } finally {
    clearTimeout(timer)
  }
}

function panelResponseError(result) {
  const code = result?.data?.code
  if (code === "wrong_uid" || result?.status === 400) return new CardError("wrong_uid", "UID格式不正确，应为 8～12 位数字")
  if (code === "not_found" || result?.status === 404) return new CardError("not_found", "没查到该 UID 的公开资料，可能不存在或暂未公开")
  if (code === "session_unavailable" || result?.status === 503) return new CardError("session_unavailable", "面板服务暂时没有在线协议号，请稍后再试")
  return new CardError("upstream", result?.data?.message || "面板服务暂时不可用，请稍后再试")
}

export default class PlayerCard {
  constructor(e = {}) {
    this.e = e
  }

  async resolveUid() {
    const parsed = parseCardUid(this.e?.msg)
    if (!parsed.matched) throw new CardError("wrong_command", "卡片指令格式不正确")
    if (parsed.uid) {
      if (!validPanelUid(parsed.uid)) throw new CardError("wrong_uid", "UID格式不正确，应为 8～12 位数字")
      return parsed.uid
    }
    const target = getOtherUserMention(this.e)
    let user
    try {
      // 用独立事件解析对方的主子账号绑定，避免改写发送者的 user 和回复上下文。
      user = await NoteUser.create(target ? { user_id: target } : this.e)
    } catch (error) {
      globalThis.logger?.warn?.("[genshin] 读取绑定 UID 失败", error)
      throw new CardError("bind_uid", target ? "读取对方的原神 UID 失败，请稍后再试" : "读取绑定 UID 失败，请先发送 #绑定uid")
    }
    const uid = String(user?.getUid?.("gs") || "").trim()
    if (!uid && target) throw new CardError("bind_uid", "对方还没有绑定原神 UID，可用 #卡片 UID 查询")
    if (!uid) throw new CardError("bind_uid", "还没有绑定原神 UID，请先发送 #绑定uid，或使用 #卡片 UID")
    return uid
  }

  async getData() {
    const uid = await this.resolveUid()
    const { apiUrl } = getCardConfig()
    const result = await requestJson(`${apiUrl}/api/uid/${encodeURIComponent(uid)}`)
    if (!result.ok) throw panelResponseError(result)
    if (!result.data?.playerInfo) throw new CardError("not_found", "没查到该 UID 的公开资料，可能不存在或暂未公开")
    const data = normalizeCardData(result.data, {
      uid,
      resolveCharacter,
      resolveNamecard,
      resolveProfile,
      defaultProfile: DEFAULT_PROFILE,
    })
    return { ...data, imgType: "jpeg", quality: 92 }
  }
}