import plugin from "../../../lib/plugins/plugin.js"
import Ledger from "../model/ledger.js"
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
    const currentSr = this.e.isSr && /^(?:#*|\*)(?:星铁)?星琼$/.test(msg)
    const srBalance = currentSr ? await getLiveStarRailBalance(this.e) : null
    let data = await model.get()
    if (this.e.isSr) {
      if (!data && !currentSr) return
      if (!data) data = { ...model.screenData, uid: srBalance?.uid || this.e.uid, income: { available: false, month: new Date().getMonth() + 1 } }
      data.balance = currentSr ? srBalance : { available: false, message: "历史月历查询不触发游戏登录" }
    } else {
      const current = /^(?:#原石|#*札记)$/.test(String(this.e.msg || '').trim())
      const balance = current ? await getLiveBalance(this.e, this.e.uid) : null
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
