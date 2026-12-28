import plugin from "../model/renderPlugin.js"
import { sendReportImage } from "../model/qqBotDelivery.js"
import PlayerCard, { CardError } from "../model/accountCard.js"

export class accountCard extends plugin {
  constructor() {
    super({
      name: "原神资料卡",
      dsc: "查询自己、@成员或指定 UID 的原神社交资料卡",
      event: "message",
      priority: 180,
      rule: [
        {
          reg: "^#卡片(?:[ |+]*(\\d+))?$",
          fnc: "card",
        },
      ],
    })
  }

  async card() {
    try {
      const data = await new PlayerCard(this.e).getData()
      const image = await this.renderImg("genshin", "html/player/account-card", data, {
        retType: "base64",
        imgType: "jpeg",
        quality: 92,
      })
      if (!image) throw new CardError("render_failed", "原神卡片生成失败，请稍后再试")
      const sent = await sendReportImage(this.e, image, msg => this.reply(msg))
      if (sent === false) throw new CardError("send_failed", "原神卡片发送失败，请稍后再试")
      return true
    } catch (error) {
      if (!(error instanceof CardError)) {
        globalThis.logger?.warn?.("[genshin] 原神卡片查询失败", error)
      } else if (error.code === "upstream" || error.code === "render_failed") {
        globalThis.logger?.warn?.(`[genshin] 原神卡片查询失败：${error.code}`)
      }
      const message = error instanceof CardError ? error.message : "原神卡片查询失败，请稍后再试"
      await this.reply(message)
      return true
    }
  }
}