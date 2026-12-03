import plugin from "../../../lib/plugins/plugin.js"
import Ledger from "../model/ledger.js"
import { prepareBalanceIdentity } from "../model/balanceIdentity.js"
import { getLiveBalance } from "../model/liveBalance.js"
import { getLiveStarRailBalance } from "../model/liveStarRailBalance.js"
import { ledgerView } from "../model/ledgerView.js"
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
        fs.mkdirSync(i)
      }
    }
  }

  /** 当前余额与月历；历史月份只查月历，不触发游戏登录。 */
  async ledger() {
    const model = new Ledger(this.e)
    const msg = String(this.e.msg || "").trim()
    const current = this.e.isSr
      ? /^(?:#*|\*)(?:星铁)?星琼$/.test(msg)
      : /^(?:#原石|#*札记)$/.test(msg)
    let requestedUid = ''
    if (current) {
      try { requestedUid = await prepareBalanceIdentity(this.e, this.e.isSr ? 'sr' : 'gs') } catch {}
    }
    // Pin one verified UID before overlapping ledger I/O and game balance I/O.
    const [dataResult, balanceResult] = await Promise.all([
      model.get(),
      current ? (requestedUid ? (this.e.isSr ? getLiveStarRailBalance(this.e, requestedUid) : getLiveBalance(this.e, requestedUid)) : { available: false, message: '请先绑定当前游戏账号的本人登录凭据' }) : null,
    ])
    let data = dataResult, balance = balanceResult
    if (data && balance?.available && String(data.uid) !== String(balance.uid)) {
      balance = { available: false, message: '账号已切换，请重新查询余额' }
    }
    if (this.e.isSr) {
      if (!data && !current) return
      if (!data) data = { ...model.screenData, uid: balance?.uid || requestedUid || this.e.uid, income: { available: false, month: new Date().getMonth() + 1 } }
      data.balance = current ? balance : { available: false, message: '历史月历查询不触发游戏登录' }
    } else {
      if (!data && !balance?.available) return
      if (!data) data = { ...model.screenData, uid: balance.uid, income: ledgerView(null, new Date().getMonth() + 1) }
      data.balance = balance
      data.showBalance = current
    }
    return this.reply([
      await this.renderImg("genshin", `html/ledger/ledger-${data.game}`, data, { retType: "base64" }),
      this.button,
    ])
  }

  /** 原石任务 */
  async ledgerTask() {
    let ledger = new Ledger(this.e)
    await ledger.ledgerTask(!!this?.e?.msg)
  }

  async ledgerCount() {
    let data = await new Ledger(this.e).ledgerCount()
    if (!data) return

    /** 生成图片 */
    this.reply([
      await this.renderImg("genshin", `html/ledger/ledger-count-${data.game}`, data, {
        retType: "base64",
      }),
      this.button,
    ])
  }

  async ledgerCountHistory() {
    let data = await new Ledger(this.e).ledgerCountHistory()
    if (!data) return

    /** 生成图片 */
    this.reply([
      await this.renderImg("genshin", `html/ledger/ledger-count-${data.game}`, data, {
        retType: "base64",
      }),
      this.button,
    ])
  }
}
