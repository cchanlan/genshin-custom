import plugin from "../../../lib/plugins/plugin.js"
import { withRenderPaths } from "./renderPaths.js"
import { appendQQBotButtons } from "./qqBotButtons.js"

/** 仅调整本插件出图，不修改宿主或其他插件的 Runtime。 */
export default class RenderPlugin extends plugin {
  /** 统一回复出口：QQBot 消息附按钮键盘，其它平台与原行为一致 */
  reply(msg = "", quote = false, data = {}) {
    return super.reply(msg ? appendQQBotButtons(this.e, msg) : msg, quote, data)
  }

  async renderImg(pluginName, tpl, data = {}, cfg = {}) {
    if (pluginName !== "genshin") return super.renderImg(pluginName, tpl, data, cfg)
    try {
      const context = Object.create(this)
      context.e = withRenderPaths(this.e, tpl)
      return await super.renderImg.call(context, pluginName, tpl, data, cfg)
    } catch (error) {
      globalThis.logger?.error?.("[genshin] 出图失败", error)
      return false
    }
  }
}
