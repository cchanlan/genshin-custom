import base from "./base.js"
import cfg from "../../../lib/config/config.js"
import common from "../../../lib/common/common.js"
import fs from "node:fs"
import path from "node:path"
import moment from "moment"
import GachaLog from "./gachaLog.js"
import lodash from "lodash"

export default class ExportLog extends base {
  constructor(e) {
    super(e)
    this.model = "gachaLog"

    this.urlKey = `${this.prefix}url:`
    /** 绑定的uid */
    this.uidKey = `Yz:genshin:mys:qq-uid:${this.userId}`

    this.path = this.e.isSr
      ? `./data/srJson/${this.e.user_id}/`
      : `./data/gachaJson/${this.e.user_id}/`

    this.game = this.e.game

    this.pool = (game = "gs") => {
      let pool = {
        gs: [
          { type: 301, typeName: "角色活动" },
          { type: 302, typeName: "武器活动" },
          { type: 500, typeName: "集录" },
          { type: 200, typeName: "常驻" },
        ],
        sr: [
          { type: 11, typeName: "角色活动" },
          { type: 12, typeName: "武器活动" },
          { type: 21, typeName: "角色联动" },
          { type: 22, typeName: "武器联动" },
          { type: 2, typeName: "新手活动" },
          { type: 1, typeName: "常驻" },
        ],
      }
      return pool[game]
    }

    this.typeName = (game = "gs") => {
      let type = {
        gs: {
          301: "角色",
          302: "武器",
          500: "集录",
          200: "常驻",
        },
        sr: {
          11: "角色",
          12: "武器",
          21: "角色联动",
          22: "武器联动",
          2: "新手",
          1: "常驻",
        },
      }
      return type[game]
    }
  }

  async exportJson() {
    if (!this.e.isSr) {
      await common.downFile(
        "https://api.uigf.org/dict/genshin/chs.json",
        "./temp/uigf/genshin.json",
      )
    }
    await this.getUid()

    if (!this.uid) return false

    let list = this.getAllList().list
    let yunzaiName = cfg.package.name
    if (yunzaiName == "miao-yunzai") {
      yunzaiName = "Miao-Yunzai"
    } else if (yunzaiName == "yunzai") {
      yunzaiName = "Yunzai-Bot"
    } else if (yunzaiName == "trss-yunzai") {
      yunzaiName = "TRSS-Yunzai"
    } else {
      yunzaiName = _.capitalize(yunzaiName)
    }
    let basic = {
      export_time: moment().format("YYYY-MM-DD HH:mm:ss"),
      export_timestamp: moment().format("X"),
      export_app: yunzaiName,
      export_app_version: cfg.package.version,
    }
    let data = ""
    if (this.e.uigfver === "v2") {
      data = {
        info: {
          uid: this.uid,
          lang: list[0].lang,
          ...basic,
        },
        list,
      }
      if (this.e.isSr) {
        data.info.srgf_version = "v1.0"
        data.info.region_time_zone = moment(list[0].time).utcOffset() / 60
      } else {
        data.info.uigf_version = "v2.3"
      }
    } else if (this.e.uigfver === "v4") {
      data = {
        info: {
          ...basic,
          version: "v4.0",
        },
        [this.e.game == "sr" ? "hkrpg" : "hk4e"]: [
          {
            uid: this.uid,
            lang: list[0].lang,
            timezone: moment(list[0].time).utcOffset() / 60,
            list,
          },
        ],
      }
    }

    let saveFile = `${this.path}${this.uid}/${this.uid}.json`

    fs.writeFileSync(saveFile, JSON.stringify(data, "", "\t"))

    logger.mark(`${this.e.logFnc} 导出成功${this.uid}.json`)

    this.e.reply(`导出成功：${this.uid}.json，共${list.length}条 \n请接收文件`)

    if (this.e.group?.sendFile) await this.e.group.sendFile(saveFile)
    else if (this.e.friend?.sendFile) await this.e.friend.sendFile(saveFile)
    else this.e.reply("导出失败：暂不支持发送文件")

    /** 删除文件 */
    fs.unlink(saveFile, () => {})
  }

  async getUid() {
    let gachLog = new GachaLog(this.e)
    let uid = await gachLog.getUid()

    if (!uid) return false

    this.uid = uid
    return this.uid
  }

  getAllList() {
    let uigf = "./temp/uigf/genshin.json"
    try {
      uigf = JSON.parse(fs.readFileSync(uigf, "utf8"))
    } catch (error) {
      uigf = false
    }
    let res = {
      list: [],
    }
    let tmpId = {}
    for (let v of this.pool(this.game)) {
      let json = `${this.path}${this.uid}/${v.type}.json`
      if (fs.existsSync(json)) {
        json = JSON.parse(fs.readFileSync(json, "utf8"))
        json = json.reverse()
      } else {
        json = []
      }
      res[v.type] = json
      for (let v of json) {
        if (!v.item_id && uigf) {
          v.item_id = String(uigf[v.name])
        }
        if (!this.e.isSr) {
          if (v.gacha_type == 301 || v.gacha_type == 400) {
            v.uigf_gacha_type = "301"
          } else {
            v.uigf_gacha_type = v.gacha_type
          }
        }
        let id = v.id
        if (!id) {
          id = moment(v.time).format("x") + "000000"
          v.id = id
        } else {
          if (id.length == 13) {
            v.id = `${id}000000`
          }
        }

        if (tmpId[id]) {
          let newId = `${id}00000${tmpId[id].length}`
          tmpId[id].push(newId)
          v.id = newId
        } else {
          tmpId[id] = [id]
        }
        res.list.push(v)
      }
    }
    res.list = lodash.orderBy(res.list, ["id", "asc"])
    return res
  }

  loadJson(json) {
    if (!fs.existsSync(json)) return []
    return JSON.parse(fs.readFileSync(json, "utf8"))
  }

  getMessageFileUrl(msg = "") {
    if (typeof msg !== "string") return ""
    return msg.match(/https?:\/\/[^\s]+/i)?.[0]?.replace(/[)>】」』"'，。！？；;]+$/g, "") || ""
  }

  getImportFileName(fileName = "", fileUrl = "") {
    if (fileName) return fileName
    if (!fileUrl) return `${this.e.user_id}.json`

    try {
      const url = new URL(fileUrl)
      for (const key of ["filename", "fileName", "name"]) {
        const value = url.searchParams.get(key)
        if (value) return decodeURIComponent(value)
      }

      const baseName = decodeURIComponent(path.basename(url.pathname || ""))
      if (baseName) return baseName
    } catch {}

    return `${this.e.user_id}.json`
  }

  normalizeImportFileName(fileName = "") {
    const baseName = path.basename(String(fileName).replace(/\\/g, "/")).trim()
    if (!baseName || [".", ".."].includes(baseName)) return `${this.e.user_id}.json`

    const safeName = baseName.replace(/[\\/:*?"<>|]/g, "_")
    if (!safeName) return `${this.e.user_id}.json`
    if (path.extname(safeName)) return safeName

    return `${safeName}.json`
  }

  async getImportSource() {
    const messageFile = this.e.message?.find?.(item => item.type === "file")
    const file = { ...messageFile?.data, ...messageFile, ...this.e.file }
    const isHttp = value => typeof value === "string" && /^https?:\/\//i.test(value)
    let fileUrl = isHttp(file.url) ? file.url : this.getMessageFileUrl(this.e.msg)
    let fileName = file.name || file.file_name || (typeof file.file === "string" ? file.file : "")
    const fileId = file.file_id ?? file.id ?? file.fid
    let base64, localFile

    // 按事件字段和接口能力兼容 Miao/TRSS/JiuLi，不依赖宿主包名。
    const isOneBot = /napcat|llonebot/i.test(this.e.bot?.version?.app_name || "")
    if (fileId != null && this.e.bot?.sendApi && (isOneBot || !fileUrl)) {
      try {
        const response = await this.e.bot.sendApi("get_file", { file_id: fileId })
        const data = response?.data || response
        if (data && response?.status !== "failed" && (response?.retcode == null || Number(response.retcode) === 0)) {
          fileName ||= data.file_name || data.name || ""
          if (typeof data.base64 === "string" && data.base64) base64 = data.base64
          if (typeof data.file === "string" && fs.existsSync(data.file)) localFile = data.file
          if (isHttp(data.url)) fileUrl = data.url
          else if (isHttp(data.file)) fileUrl = data.file
        }
      } catch (error) {
        logger.warn("[抽卡导入] get_file 获取失败，尝试文件链接", error)
      }
    }

    if (!base64 && !localFile && !fileUrl) {
      const fid = file.fid ?? fileId
      try {
        if (fid != null && this.e.group?.getFileUrl) fileUrl = await this.e.group.getFileUrl(fid)
        else if (fid != null && this.e.friend?.getFileUrl) fileUrl = await this.e.friend.getFileUrl(fid)
      } catch (error) {
        logger.warn("[抽卡导入] 文件链接获取失败", error)
      }
    }
    if (!base64 && !localFile && !isHttp(fileUrl)) return false
    const importName = this.normalizeImportFileName(this.getImportFileName(fileName, fileUrl))
    return { fileUrl, importName, base64, localFile }
  }

  getImportAccounts(json) {
    if (!json || typeof json !== "object" || Array.isArray(json)) return false
    if (Array.isArray(json.list)) {
      const srPool = ["1", "2", "11", "12", "21", "22"].includes(String(json.list[0]?.gacha_type))
      const game = json.info?.srgf_version || (!json.info?.uigf_version && srPool) ? "sr" : "gs"
      return [{ ...json.info, game, uid: json.info?.uid ?? json.list[0]?.uid, list: json.list }]
    }
    const accounts = []
    for (const [key, game] of [["hk4e", "gs"], ["hkrpg", "sr"]]) {
      if (json[key] === undefined) continue
      if (!Array.isArray(json[key])) return false
      for (const account of json[key]) {
        if (!account || !Array.isArray(account.list)) return false
        accounts.push({ ...account, game })
      }
    }
    return accounts.length ? accounts : false
  }

  async completeImportItems(list, game) {
    const incomplete = list.filter(record => record && (!record.name || !record.item_type || !record.rank_type))
    if (!incomplete.length) return true
    if (incomplete.some(record => !record.item_id)) {
      await this.e.reply("json文件内容错误：缺少物品名称、类型或星级，且没有 item_id 可补全")
      return false
    }
    const mapping = game === "sr" ? {
      url: "https://api-takumi.mihoyo.com/event/rpgsimulator/config?game=hkrpg",
      role: "avatar", weapon: "equipment", rank: "rarity", weaponName: "光锥",
    } : {
      url: "https://api-takumi.mihoyo.com/event/platsimulator/config?gids=2&game=hk4e",
      role: "all_avatar", weapon: "all_weapon", rank: "level", weaponName: "武器",
    }
    try {
      const response = await fetch(mapping.url)
      if (!response.ok) throw new Error("配置请求失败")
      const config = await response.json()
      if (!Array.isArray(config.data?.[mapping.role]) || !Array.isArray(config.data?.[mapping.weapon])) {
        throw new Error("配置内容错误")
      }
      const items = new Map()
      for (const [key, type] of [[mapping.role, "角色"], [mapping.weapon, mapping.weaponName]]) {
        for (const item of config.data[key]) items.set(String(item.id ?? item.item_id), { item, type })
      }
      for (const record of incomplete) {
        const match = items.get(String(record.item_id))
        if (!match) {
          await this.e.reply(`物品 ${record.item_id} 的资料暂未收录，请使用包含名称、类型和星级的完整记录重新导入`)
          return false
        }
        record.name ||= match.item.name || match.item.item_name
        record.item_type ||= match.type
        record.rank_type ||= String(match.item[mapping.rank] || "")
      }
      return true
    } catch (error) {
      logger.error("[抽卡导入] 获取物品资料失败", error)
      await this.e.reply("获取物品资料失败，请稍后重试，或导入包含名称、类型和星级的完整记录")
      return false
    }
  }

  /** json导入抽卡记录；所有账号校验完成后才写入。 */
  async logJson() {
    let tempDir
    try {
      const source = await this.getImportSource()
      if (!source) {
        await this.e.reply("文件链接获取失败，请重新发送Json文件或可下载的文件链接")
        return false
      }
      const { fileUrl, importName, base64, localFile } = source
      fs.mkdirSync("./temp/uigf", { recursive: true })
      tempDir = fs.mkdtempSync("./temp/uigf/import-")
      const textPath = path.join(tempDir, "records.json")
      if (base64) fs.writeFileSync(textPath, Buffer.from(base64, "base64"))
      else if (localFile) fs.copyFileSync(localFile, textPath)
      else if (!(await common.downFile(fileUrl, textPath))) {
        await this.e.reply("下载json文件错误")
        return false
      }

      let json
      try {
        json = JSON.parse(fs.readFileSync(textPath, "utf8").replace(/^\uFEFF/, ""))
      } catch (error) {
        await this.e.reply(`${importName}，json格式错误`)
        return false
      }
      const accounts = this.getImportAccounts(json)
      if (!accounts) {
        await this.e.reply("json文件内容错误：非统一祈愿记录标准")
        return false
      }

      const plans = new Map()
      let skipped = 0
      for (const account of accounts) {
        if (!account.list.length) continue
        const uid = String(account.uid ?? "")
        if (!/^\d{1,20}$/.test(uid) || (typeof account.uid === "number" && !Number.isSafeInteger(account.uid))) {
          await this.e.reply("json文件内容错误：缺少有效UID")
          return false
        }
        if (account.list.some(record => record?.uid != null && String(record.uid) !== uid)) {
          await this.e.reply("json文件内容错误：记录UID与所属账号不一致")
          return false
        }
        if (!(await this.completeImportItems(account.list, account.game))) return false
        const data = this.dealJson(account.list, account.game)
        if (!data) return false
        const names = this.typeName(account.game)
        for (const [type, records] of Object.entries(data)) {
          if (!names[type]) { skipped += records.length; continue }
          const key = `${account.game}:${uid}:${type}`
          if (!plans.has(key)) {
            const event = { ...this.e, game: account.game, isSr: account.game === "sr", msg: "" }
            const gacha = new GachaLog(event)
            gacha.uid = uid
            gacha.type = type
            const file = path.join(gacha.path, uid, `${type}.json`)
            plans.set(key, {
              gacha, file, name: names[type], game: account.game, records: new Map(),
            })
          }
          const plan = plans.get(key)
          for (const record of records) {
            plan.records.set(record.id, {
              ...plan.records.get(record.id), ...record, uid,
              lang: record.lang || account.lang || "zh-cn",
            })
          }
        }
      }
      if (!plans.size) {
        await this.e.reply(skipped ? "文件中没有支持的卡池记录，未修改已有记录" : "文件中没有可导入的记录，未修改已有记录")
        return false
      }

      // 在目标目录写好临时文件再替换，避免下载同名文件或写入中断截断历史。
      const staged = []
      try {
        for (const plan of plans.values()) {
          const old = plan.gacha.readJson().list
          const merged = new Map(old.map(record => [String(record.id), record]))
          for (const [id, record] of plan.records) merged.set(id, { ...merged.get(id), ...record })
          const list = this.sortImportRecords([...merged.values()])
          fs.mkdirSync(path.dirname(plan.file), { recursive: true })
          const staging = fs.mkdtempSync(path.join(path.dirname(plan.file), ".import-"))
          const pending = path.join(staging, "records.json")
          staged.push({ ...plan, staging, pending, count: list.length, before: old.length })
          fs.writeFileSync(pending, JSON.stringify(list, "", "\t"))
        }
        for (const plan of staged) fs.renameSync(plan.pending, plan.file)
      } finally {
        for (const plan of staged) fs.rmSync(plan.staging, { recursive: true, force: true })
      }
      const msg = staged.map(plan => `${plan.game === "sr" ? "星铁" : "原神"} UID ${plan.gacha.uid} ${plan.name}记录：新增${Math.max(0, plan.count - plan.before)}条，共${plan.count}条`)
      if (skipped) msg.push(`另有${skipped}条暂不支持的卡池记录未导入`)
      await this.e.reply(`${importName}，记录导入成功\n${msg.join("\n")}`)
      return true
    } catch (error) {
      logger.error("[抽卡导入] 导入失败", error)
      await this.e.reply("抽卡记录导入失败，请检查文件或稍后重试")
      return false
    } finally {
      if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true })
    }
  }

  sortImportRecords(list) {
    return list.sort((a, b) => {
      const idA = String(a.id), idB = String(b.id)
      return idB.length - idA.length || (idA === idB ? 0 : idB > idA ? 1 : -1)
    })
  }

  dealJson(list, game = this.game) {
    if (!Array.isArray(list) || !list.length) {
      this.e.reply("文件中没有可导入的记录")
      return false
    }
    const data = {}
    const required = ["id", "gacha_type", "item_type", "name", "rank_type", "time"]
    for (let index = 0; index < list.length; index++) {
      const record = list[index]
      const missing = required.filter(field => !record?.[field])
      if (missing.length) {
        this.e.reply(`json文件内容错误：第${index + 1}条记录缺少必要字段 ${missing.join(", ")}`)
        return false
      }
      if (!/^\d+$/.test(String(record.gacha_type))) {
        this.e.reply(`json文件内容错误：第${index + 1}条记录卡池类型无效`)
        return false
      }
      if (!/^\d+$/.test(String(record.id)) || (typeof record.id === "number" && !Number.isSafeInteger(record.id))) {
        this.e.reply(`json文件内容错误：第${index + 1}条记录ID无效或已丢失精度，请将ID保存为字符串后重新导出`)
        return false
      }
      if (!["3", "4", "5"].includes(String(record.rank_type))) {
        this.e.reply(`json文件内容错误：第${index + 1}条记录星级无效`)
        return false
      }
      record.id = String(record.id)
      record.gacha_type = String(record.gacha_type)
      record.rank_type = String(record.rank_type)
      const type = game === "gs" && ["301", "400"].includes(record.gacha_type) ? "301" : record.gacha_type
      record.uigf_gacha_type = type
      if (!Object.hasOwn(data, type)) data[type] = []
      data[type].push(record)
    }
    for (const records of Object.values(data)) this.sortImportRecords(records)
    return data
  }
}
