import plugin from "../../../lib/plugins/plugin.js"
import Calculator from "../model/calculator.js"
import Blueprint from "../model/blueprint.js"
import puppeteer from "../../../lib/puppeteer/puppeteer.js"
import gsCfg from "../model/gsCfg.js"

export class calculator extends plugin {
  constructor() {
    super({
      name: "养成计算",
      dsc: "角色养成材料计算器",
      event: "message",
      priority: 700,
      rule: [
        {
          reg: "^#*(星铁)?(.*)(养成|计算)([0-9]|,|，| )*$",
          fnc: "Calculator",
        },

        {
          reg: "^#*尘歌壶(模数|养成|养成计算)(\\d{10,15})$",
          fnc: "Blueprint",
        },
      ],
    })
    this._path = process.cwd().replace(/\\/g, "/")
  }



  async Blueprint() {
    let role = this.e.msg.replace(/#/, "").match(/\d+/g)
    let data = await new Blueprint(this.e).get(role)
    if (!data) return

    /** 生成图片 */
    let img = await puppeteer.screenshot("Blueprint", { imgType: "webp", ...data })
    if (img) await this.reply(img)
  }

  /** #刻晴养成 */
  async Calculator() {
    let role = gsCfg.getRole(this.e.msg, "#|＃|星铁|养成|计算|[0-9]|,|，| ", this.e.isSr)
    if (!role) return false

    if ([10000005, 10000007, 20000000].includes(Number(role.roleId))) {
      await this.e.reply("暂不支持旅行者养成计算")
      return true
    }

    let data = await new Calculator(this.e).get(role)
    if (!data) return

    this.renderImg("genshin", `html/calculator/calculator-${data.game}`, data)
  }
}
