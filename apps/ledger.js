import plugin from "../model/renderPlugin.js"
import Ledger from "../model/ledger.js"
import { prepareBalanceIdentity } from "../model/balanceIdentity.js"
import { getLiveBalance } from "../model/liveBalance.js"
import { getLiveStarRailBalance } from "../model/liveStarRailBalance.js"
import { ledgerView } from "../model/ledgerView.js"
import { pickLedgerArtwork } from "../model/ledgerArtwork.js"
import puppeteer from "../../../lib/puppeteer/puppeteer.js"
import fs from "node:fs"

export class ledger extends plugin {
  constructor() {
    super({
      name: "札记查询",
      dsc: "米游社札记·开拓月历查询",
      event: "message",
      priority: 300,
      rule: [
        {
          reg: "^(?:#更新原石|(?:\\*|#星铁)更新星琼)$",
          fnc: "ledger",
        },
        {
          reg: "^(#原石|#*札记|(?:#*|\\*)(?:星铁)?星琼)([0-9]|[一二两三四五六七八九十]+)*月*$",
          fnc: "ledger",
        },
        {
          reg: "^#(原石|(星铁)?星琼)任务$",
          permission: "master",
          fnc: "ledgerTask",
        },
        {
          reg: "^(?:#*|\\*)(原石|札记|(星铁)?星琼)统计$",
          fnc: "ledgerCount",
        },
        {
          reg: "^(?:#*|\\*)(去年|今年|\\d{4}年)(原石|札记|(星铁)?星琼)统计$",
          fnc: "ledgerCountHistory",
        },
      ],
    })

    Object.defineProperty(this, "button", {
      get() {
        this.prefix = this.e?.isSr ? "*星琼" : "#原石"
        return segment.button([
          { text: "记录", callback: this.prefix },
          { text: "统计", callback: `${this.prefix}统计` },
        ])
      },
    })
  }

  async init() {
    let file = ["./data/NoteData", "./data/SR_NoteData"]
    for (let i of file) {
      if (!fs.existsSync(i)) {
        fs.mkdirSync(i, { recursive: true })
      }
    }
  }

  async checkLedgerIdentity() {
    let identity
    try {
      identity = await prepareBalanceIdentity(this.e, this.e.isSr ? 'sr' : 'gs')
    } catch {
      logger.warn('[札记查询] 本人绑定信息校验失败，已停止查询')
    }
    if (!identity?.uid) {
      await this.reply(identity?.message || '暂时无法读取本人绑定信息，请稍后重试。')
      return ''
    }
    return identity.uid
  }

  /** 当前余额与月历；历史月份只查月历，不触发游戏登录。 */
  async ledger() {
    const model = new Ledger(this.e)
    // Authorize before starting either I/O path, including historical ledger queries.
    const requestedUid = await this.checkLedgerIdentity()
    if (!requestedUid) return
    const biliPc = this.e.biliPcUid === true && !this.e.isSr
    const msg = String(this.e.msg || '').trim()
    const forceRefresh = msg === '#更新原石' || /^(?:\*|#星铁)更新星琼$/.test(msg)
    const current = this.e.isSr
      ? forceRefresh || /^(?:#*|\*)(?:星铁)?星琼$/.test(msg)
      : forceRefresh || /^(?:#原石|#*札记)$/.test(msg)
    const [dataResult, balanceResult] = await Promise.all([
      biliPc ? null : model.get(),
      current ? (this.e.isSr ? getLiveStarRailBalance(this.e, requestedUid, { forceRefresh }) : getLiveBalance(this.e, requestedUid, { forceRefresh })) : null,
    ])
    let data = dataResult, balance = balanceResult
    const changed = data && String(data.uid) !== requestedUid
    if (changed) data = false
    if (balance?.available && String(balance.uid) !== requestedUid) {
      balance = { available: false, message: '账号已切换，请重新查询余额' }
    }
    if (!data && !balance?.available) {
      if (changed) return this.reply('账号已切换，请重新查询。')
      if (!current) return
      return this.reply(balance?.message || '暂未获取到余额和月历，请稍后重试。')
    }
    if (this.e.isSr) {
      if (!data) data = { ...model.screenData, uid: requestedUid, income: { available: false, month: new Date().getMonth() + 1 } }
      data.balance = current ? balance : { available: false, message: '历史月历查询不触发游戏登录' }
    } else {
      if (!data) data = { ...model.screenData, uid: requestedUid, income: ledgerView(null, new Date().getMonth() + 1) }
      if (biliPc) data.income = { available: false, message: 'B服扫码账号仅支持游戏内余额，米游社札记和月历不可用。' }
      data.balance = balance
      data.showBalance = current
    }
    data.artwork = pickLedgerArtwork(this.e.isSr ? 'sr' : 'gs')
    return this.reply([
      await this.renderImg('genshin', `html/ledger/ledger-${data.game}`, data, { retType: 'base64', imgType: 'png' }),
      this.button,
    ])
  }

  /** 原石任务 */
  async ledgerTask() {
    let ledger = new Ledger(this.e)
    await ledger.ledgerTask(!!this?.e?.msg)
  }

  async ledgerCount() {
    const model = new Ledger(this.e)
    const uid = await this.checkLedgerIdentity()
    if (!uid) return
    if (this.e.biliPcUid) return this.reply('B服扫码账号仅支持游戏内余额，不支持米游社原石统计。')
    let data = await model.ledgerCount()
    if (!data) return
    if (String(data.uid) !== uid) return this.reply('账号已切换，请重新查询。')

    /** 生成图片 */
    this.reply([
      await this.renderImg("genshin", `html/ledger/ledger-count-${data.game}`, data, {
        retType: "base64",
      }),
      this.button,
    ])
  }

  async ledgerCountHistory() {
    const model = new Ledger(this.e)
    const uid = await this.checkLedgerIdentity()
    if (!uid) return
    if (this.e.biliPcUid) return this.reply('B服扫码账号仅支持游戏内余额，不支持米游社历史统计。')
    let data = await model.ledgerCountHistory()
    if (!data) return
    if (String(data.uid) !== uid) return this.reply('账号已切换，请重新查询。')

    /** 生成图片 */
    this.reply([
      await this.renderImg("genshin", `html/ledger/ledger-count-${data.game}`, data, {
        retType: "base64",
      }),
      this.button,
    ])
  }
}
