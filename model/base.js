import { resolveRenderPaths, resourceRoot, withRenderPaths } from "./renderPaths.js"
import { appendQQBotButtons } from "./qqBotButtons.js"
import _ from "lodash"
import cfg from "../../../lib/config/config.js"
import { Common, Version } from "#miao"
import { Character } from "#miao.models"

export default class base {
  constructor(e = {}) {
    this.e = e
    this.userId = e?.user_id
    this.model = "genshin"
    this._path = process.cwd().replace(/\\/g, "/")
  }

  /** 统一回复出口：QQBot 消息附按钮键盘，其它平台与原行为一致 */
  reply(msg = "", quote = false, data = {}) {
    if (!this.e?.reply || !msg) return false
    return this.e.reply(appendQQBotButtons(this.e, msg), quote, data)
  }

  get prefix() {
    return `Yz:genshin:${this.model}:`
  }

  // 统一封装渲染
  async renderImg(tpl, data, cfg = {}) {
    // 格式同时放入数据和配置，兼容只转发渲染数据的包装层。
    const imgType = cfg.imgType || data?.imgType || "jpeg"
    return Common.render("genshin", `html/${tpl}`, { ...data, imgType }, {
      imgType,
      ...cfg,
      e: withRenderPaths(this.e, `html/${tpl}`),
    })
  }

  /**
   * 截图默认数据
   * @param saveId html保存id
   * @param tplFile 模板html路径
   * @param pluResPath 插件资源路径
   */
  get screenData() {
    const layout = name => resolveRenderPaths(`html/layout/${name}`, resourceRoot, { required: false }).tplFile
    const screen = prefix => resolveRenderPaths(`${prefix}html/${this.model}/${this.model}`, resourceRoot, { required: false })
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
    let data = {
      saveId: this.userId,
      cwd: this._path,
      yzVersion: `v${Version.yunzai}`,
      yzName: yunzaiName,
      genshinLayout: layout("genshin"),
      defaultLayout: layout("default"),
    }
    if (this.e?.isSr) {
      let char = Character.get("黑天鹅", "sr")
      return {
        ...data,
        ...screen("StarRail/"),
        srtempFile: "StarRail/",
        headImg: char?.imgs?.banner,
        game: "sr",
      }
    }
    let char = Character.get("闲云", "gs")
    return {
      ...data,
      ...screen(""),
      headImg: char?.imgs?.banner,
      srtempFile: "",
      game: "gs",
    }
  }
}
