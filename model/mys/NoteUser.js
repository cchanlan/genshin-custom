/**
 * Bot实际User用户类
 * 主键QQ
 *
 *  User可以注册UID，通过 getRegUid / setRegUid
 *  一个User可以绑定多个MysUser CK，绑定MysUser
 */
import BaseModel from "./BaseModel.js"
import lodash from "lodash"
import MysUser from "./MysUser.js"
import MysUtil from "./MysUtil.js"
import { UserDB } from "../db/index.js"
import { Data } from "#miao"
import { eventUserId } from '../queryIdentity.js'

export default class NoteUser extends BaseModel {
  constructor(qq) {
    super()
    // 检查实例缓存
    let cacheObj = this._getThis("user", qq)
    if (cacheObj) {
      return cacheObj
    }
    this.qq = qq
    return this._cacheThis()
  }

  /**
   * OLD Func {{
   */

  get uid() {
    console.warn("NoteUser.uid 默认返回原神UID，可更改为 user.getUid(game)")
    return this.getUid()
  }

  // 获取绑定CK的UID列表，如未绑定CK则返回空数组
  get ckUids() {
    console.warn("NoteUser.ckUids 默认返回原神UID，可更改为 user.getCkUidList(game)")
    let uids = this.getCkUidList("gs")
    return lodash.map(uids, ds => ds.uid)
  }

  /**
   * 获取当前用户的所有ck
   * @returns { {ltuid:{ckData, ck, uids}} }
   */
  get cks() {
    console.warn("NoteUser.cks 即将废弃")
    let game = "gs"
    let cks = {}
    if (!this.hasCk) {
      return cks
    }
    for (let ltuid in this.mysUsers) {
      let mys = this.mysUsers[ltuid]
      if (mys && mys.ltuid && mys.uid) {
        cks[ltuid] = cks[ltuid] || {
          ckData: mys.getCkInfo(game),
          ck: mys.ck,
          uids: mys.getUids(game),
        }
      }
    }
    return cks
  }

  /**
   * End OLD Func }}
   */

  // 当前用户是否具备CK
  get hasCk() {
    return !lodash.isEmpty(this.mysUsers)
  }

  /**
   * 创建NoteUser实例
   * @param qq NoterUser对应id（qq）
   * @param db
   * * 若传入e对象则会识别e.user_id，并将user对象添加至e.user
   * @param data 用户对应MysCookie数据，为空则自动读取
   * @returns {Promise<NoteUser|*>}
   */
  static async create(qq, db = false) {
    // 兼容处理传入e；官机事件可能把发送者放在 sender/author 中
    if (qq && typeof qq === 'object' && (qq.user_id || qq.originalUserId || qq.sender || qq.author || qq.raw_event || qq.raw)) {
      let e = qq
      const sender = eventUserId(e)
      let id = e.originalUserId || sender
      let mainId = id ? await redis.get(`Yz:NoteUser:mainId:${id}`) : null
      if (mainId) {
        id = mainId
        e.mainUserId = mainId
        e.originalUserId = e.originalUserId || sender
      }
      let user = await NoteUser.create(id || '')
      e.user = user
      return user
    }

    let user = new NoteUser(qq)
    await user.initDB(db)

    // 传入data则使用，否则读取
    return user
  }

  static async forEach(fn) {
    let dbs = await UserDB.findAll()
    await Data.forEach(dbs, async db => {
      let user = await NoteUser.create(db.id, db)
      return await fn(user)
    })
  }

  // 初始化数据
  async initDB(db = false) {
    if (this.db && !db) {
      return
    }
    if (db && db !== true) {
      this.db = db
    } else {
      this.db = await UserDB.find(this.qq, "qq")
    }
    await this.initMysUser()
    this._games = this.db.games
    await this.save()
  }

  // 初始化MysUser对象
  async initMysUser() {
    let ltuids = this.db?.ltuids || ""
    this.mysUsers = {}
    for (let ltuid of ltuids.split(",")) {
      let mys = await MysUser.create(ltuid)
      if (mys) {
        this.mysUsers[ltuid] = mys
      }
    }
  }

  async save() {
    // 删除UID或CK后校准当前绑定；同号 CK/B服 通过 bindingKey 区分，不能只按数字UID归一。
    this._map = false
    for (const game of Object.keys(this._games || {})) {
      const ds = this.getGameDs(game)
      const state = this.getUidMapList(game, "all")
      let selected = ds.bindingKey ? state.bindingMap[ds.bindingKey] : null
      if (!selected && ds.uid) selected = state.map[String(ds.uid)]
      if (!selected) selected = state.list[0]
      ds.uid = selected?.uid ? String(selected.uid) : ""
      ds.bindingKey = selected?.bindingKey || ""
    }
    await this.db.saveDB(this)
  }

  getUidMapList(game = "gs", type = "all") {
    if (this._map?.[game]?.[type]) return this._map[game][type]
    game = this.gameKey(game)
    const uidMap = {}
    const uidList = []
    const bindingMap = {}
    lodash.forEach(this.mysUsers, mys => {
      if (!mys) return
      lodash.forEach(mys.uids[game] || [], rawUid => {
        const uid = String(rawUid || "")
        if (!uid) return
        const binding = mys.getUidData(uid, game)
        const bindingKey = `ck:${uid}:${String(binding?.ltuid || mys.ltuid || "")}`
        if (uidMap[uid]) return
        const entry = { ...binding, uid, bindingKey, hasCk: true, hasBiliPc: false }
        bindingMap[bindingKey] = entry
        uidMap[uid] = entry
        uidList.push(entry)
      })
    })
    if (type === "all") {
      const gameDs = this.getGameDs(game)
      lodash.forEach(gameDs.data, raw => {
        if (!raw?.uid) return
        const uid = String(raw.uid)
        const bindingKey = raw.type === "bili_pc" ? `bili_pc:${uid}` : `reg:${uid}`
        if (bindingMap[bindingKey]) return
        const entry = raw.type === "bili_pc"
          ? { ...raw, uid, source: "bili_pc", queryable: false, bindingKey, hasCk: false, hasBiliPc: true }
          : { ...raw, uid, bindingKey, hasCk: false, hasBiliPc: false }
        if (raw.type === "bili_pc") {
          // Keep one visible row per numeric UID, but retain both channel records
          // in bindingMap so CK-only and B game operations remain independent.
          bindingMap[bindingKey] = entry
          const index = uidList.findIndex(item => String(item.uid) === uid)
          if (index >= 0) {
            const previous = uidList[index]
            const activeKey = String(gameDs.bindingKey || "")
            uidList[index] = {
              ...previous,
              type: "bili_pc",
              hasCk: previous.hasCk === true || previous.type === "ck",
              hasBiliPc: true,
              ckBindingKey: previous.ckBindingKey || (previous.type === "ck" ? previous.bindingKey : ""),
              biliBindingKey: bindingKey,
              bindingKey: activeKey === bindingKey || activeKey === previous.bindingKey ? activeKey : previous.bindingKey,
            }
          } else {
            uidList.push(entry)
            if (!uidMap[uid]) uidMap[uid] = entry
          }
        } else if (!uidMap[uid]) {
          bindingMap[bindingKey] = entry
          uidMap[uid] = entry
          uidList.push(entry)
        }
      })
      const activeKey = String(gameDs.bindingKey || "")
      const active = activeKey ? bindingMap[activeKey] : null
      if (active && String(active.uid) === String(gameDs.uid)) uidMap[String(gameDs.uid)] = active
    }
    this._map = this._map || {}
    this._map[game] = this._map[game] || {}
    this._map[game][type] = { map: uidMap, list: uidList, bindingMap }
    return this._map[game][type]
  }

  getUidData(uid = "", game = "gs") {
    game = this.gameKey(game)
    if (!uid) uid = this.getUid(game)
    const target = String(uid || "")
    if (!target) return undefined
    const state = this.getUidMapList(game, "all")
    const main = this.getGameDs(game)
    if (String(main.uid || "") === target && main.bindingKey && state.bindingMap[main.bindingKey]) {
      return state.bindingMap[main.bindingKey]
    }
    return state.map[target]
  }

  hasUid(uid = "", game = "") {
    if (!uid) return this.getUidMapList(game, "all").list.length > 0
    const target = String(uid)
    return this.getUidMapList(game, "all").list.some(item => String(item.uid) === target)
  }

  getCkUid(game = "gs") {
    const current = String(this.getUid(game) || "")
    const state = this.getUidMapList(game, "ck")
    return (state.map[current] ? current : state.list[0]?.uid) || ""
  }

  getCkUidData(uid = "", game = "gs") {
    if (!uid) uid = this.getCkUid(game)
    return this.getUidMapList(game, "ck").map[String(uid || "")]
  }

  getMainBindingKey(game = "gs") {
    const uid = String(this.getUid(game) || "")
    return String(this.getUidData(uid, game)?.bindingKey || "")
  }

  getCkUidList(game = "gs") {
    return this.getUidMapList(game, "ck").list
  }

  /** 获取当前UID */
  getUid(game = "gs") {
    game = this.gameKey(game)
    let ds = this.getGameDs(game)
    if (!ds.uid || !this.hasUid(ds.uid, game)) {
      this.setMainUid("", game)
    }
    return ds.uid || ""
  }

  /** 获取UID列表 */
  getUidList(game = "gs") {
    return this.getUidMapList(game, "all").list
  }

  /** 获取当前的MysUser对象 */
  getMysUser(game = "gs") {
    if (lodash.isEmpty(this.mysUsers)) return false
    const uid = this.getCkUid(game)
    if (!uid) return false
    const uidData = this.getCkUidData(uid, game)
    return uidData ? this.mysUsers[uidData.ltuid] : false
  }

  addRegUid(uid, game = "gs", save = true, meta = {}) {
    game = this.gameKey(game)
    uid = String(uid)
    const gameDs = this.getGameDs(game)
    gameDs.data[uid] = { uid, ...meta, type: meta.type || "reg" }
    this._map = false
    const bindingKey = meta.type === "bili_pc" ? `bili_pc:${uid}` : `reg:${uid}`
    this.setMainUid(uid, game, false, bindingKey)
    if (save) return this.save()
  }

  addBiliPcUid(uid, game = "gs", save = true) {
    return this.addRegUid(uid, game, save, { type: "bili_pc", source: "bili_pc", queryable: false })
  }

  // 删除UID
  async delRegUid(uid, game = "gs") {
    game = this.gameKey(game)
    delete this.getGameDs(game).data[String(uid)]
    await this.save()
  }

  getGameDs(game = "gs") {
    game = this.gameKey(game)
    if (!this._games[game]) this._games[game] = { uid: "", bindingKey: "", data: {} }
    return this._games[game]
  }

  autoRegUid(uid = "", game = "gs") {
    if (this.getUid(game)) {
      return uid
    }
    this.addRegUid(uid, game)
    return uid
  }

  // 切换绑定CK生效的UID
  setMainUid(uid = "", game = "gs", save = true, bindingKey = "") {
    game = this.gameKey(game)
    const state = this.getUidMapList(game, "all")
    let selected
    const index = (typeof uid === "number" || /^\d{1,2}$/.test(String(uid || ""))) ? Number(uid) : NaN
    if (Number.isInteger(index) && index >= 0 && index < 100) {
      selected = state.list[index]
    } else {
      const target = String(uid || "")
      if (bindingKey) selected = state.bindingMap[String(bindingKey)]
      if (!selected && target) {
        const gameDs = this.getGameDs(game)
        if (String(gameDs.uid || "") === target && gameDs.bindingKey) selected = state.bindingMap[gameDs.bindingKey]
        if (!selected) selected = state.map[target]
      }
      if (!selected && !target) selected = state.list[0]
    }
    if (!selected?.uid) return false
    const gameDs = this.getGameDs(game)
    gameDs.uid = String(selected.uid)
    gameDs.bindingKey = String(selected.bindingKey || "")
    this._map = false
    if (save) return this.save()
    return true
  }

  async addMysUser(mysUser) {
    this.mysUsers[mysUser.ltuid] = mysUser
    this._map = false
    await MysUtil.eachGame(game => {
      let uid = mysUser.getUid(game)
      if (uid && this.getUid(game) == "") {
        this.setMainUid(uid, game, false)
      }
    })
    await this.save()
  }

  // 删除当前用户绑定CK
  async delCk(ltuid = "") {
    console.warn("delCk即将废弃")
    return await this.delMysUser(ltuid)
  }

  async delMysUser(mysUser = "") {
    let ltuid = mysUser.ltuid || mysUser
    if (ltuid && this.mysUsers[ltuid]) {
      let mys = this.mysUsers[ltuid]
      this.mysUsers[ltuid] = false
      this._map = false
      await mys.del()
    }
    this._map = false
    await this.save()
  }

  async eachMysUser(fn) {
    await Data.forEach(this.mysUsers, async (mys, ltuid) => {
      if (!mys) {
        return true
      }
      return fn(mys, ltuid)
    })
  }

  async eachAllMysUser(fn) {
    return MysUser.forEach(fn)
  }

  /**
   * 检查当前用户绑定的CK状态
   */
  async checkCk() {
    // TODO:待完善文案
    let cks = this.cks
    let ret = []
    for (let ltuid in cks) {
      let ck = cks[ltuid].ck
      if (!ltuid || !ck) {
        continue
      }
      let checkRet = await MysUser.checkCkStatus(ck)
      // TODO: 若checkRet中返回了不同的uid，进行CK保存更新
      // 失效
      let mysUser = await MysUser.create(ck)
      if (mysUser) {
        let status = checkRet.status
        if (status === 0 || status === 1) {
          // status为1时无法查询天赋，但仍可查询角色，保留CK
          await mysUser.initCache()
        } else if (status === 2) {
          // status为2时无法查询角色，删除ck cache
          // 因仍能查询体力，故保留ck记录不直接删除
          await mysUser.del()
        } else if (status === 3) {
          // status为3时CK完全失效，用户删除此CK
          await this.delCk(ltuid)
        }
      }
      ret.push({
        ltuid,
        ...checkRet,
      })
    }
    return ret
  }
}
