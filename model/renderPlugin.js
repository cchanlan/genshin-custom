import plugin from "../../../lib/plugins/plugin.js"
import { withRenderPaths } from "./renderPaths.js"

/** 仅调整本插件出图，不修改宿主或其他插件的 Runtime。 */
export default class RenderPlugin extends plugin {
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
