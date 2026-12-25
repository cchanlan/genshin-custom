import fs from "node:fs"
import { fileURLToPath } from "node:url"
import YAML from "yaml"

export const DEFAULT_CARD_API = "http://123.207.244.165:668"
const defaults = new URL("../defSet/bot/card.yaml", import.meta.url)
const local = new URL("../config/bot.card.yaml", import.meta.url)

function read(file) {
  try {
    return YAML.parse(fs.readFileSync(file, "utf8")) || {}
  } catch (error) {
    if (error?.code === "ENOENT") return {}
    throw error
  }
}

export function normalizeCardApi(value) {
  const raw = String(value ?? "").trim()
  if (!raw) return DEFAULT_CARD_API
  const url = new URL(raw)
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("面板服务地址需为不带账号、查询串或片段的 HTTP/HTTPS 地址")
  }
  url.pathname = url.pathname.replace(/\/+$/, "")
  return url.href.replace(/\/+$/, "")
}

export function getCardConfig() {
  const def = read(defaults)
  const overrides = read(local)
  return { apiUrl: normalizeCardApi(overrides.apiUrl ?? def.apiUrl ?? DEFAULT_CARD_API) }
}

export function setCardConfig(data = {}) {
  const current = read(local)
  const apiUrl = normalizeCardApi(data.apiUrl ?? current.apiUrl ?? DEFAULT_CARD_API)
  fs.mkdirSync(new URL("../config/", import.meta.url), { recursive: true })
  const target = fileURLToPath(local)
  const tmp = `${target}.${process.pid}.tmp`
  fs.writeFileSync(tmp, YAML.stringify({ ...current, apiUrl }), { mode: 0o600 })
  fs.renameSync(tmp, target)
  return { apiUrl }
}