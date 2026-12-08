import fs from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

export const resourceRoot = fileURLToPath(new URL("../resources/", import.meta.url))

// 按请求的游戏目录查实际文件；只兼容原神的新旧目录，不把其他游戏映射到原神。
export function resolveRenderPaths(tpl, root = resourceRoot, { required = true } = {}) {
  const requested = String(tpl).replace(/\\/g, "/").replace(/\.html$/, "").replace(/^\.\//, "")
  if (requested.startsWith("/") || requested.split("/").includes("..")) throw new Error("无效的模板路径")
  const candidates = [requested]
  if (requested.startsWith("Genshin/html/")) candidates.push(requested.slice(8))
  else if (requested.startsWith("html/")) candidates.push("Genshin/" + requested)
  const relative = candidates.find(item => fs.existsSync(path.join(root, item + ".html"))) || (!required && requested)
  if (!relative) throw new Error(`未找到出图模板：${requested}`)
  // 绝区零现有模板自己拼接 ZZZero/，其资源前缀仍是 resources/。
  const gameDir = /^(Genshin|StarRail)\//.exec(relative)?.[1] || ""
  const resources = path.join(root, gameDir) + path.sep
  return {
    tplFile: path.join(root, relative + ".html"),
    pluResPath: pathToFileURL(resources).href,
    _res_path: pathToFileURL(resources).href,
  }
}

// Common/Runtime 会重新生成 tplFile，必须在它们完成 beforeRender 后恢复真实路径。
export function withRenderPaths(e, tpl) {
  const resolved = resolveRenderPaths(tpl)
  const runtime = e?.runtime
  if (!runtime?.render) throw new Error("出图服务不可用")
  const wrapped = Object.create(runtime)
  wrapped.render = (plugin, route, data, options = {}) => runtime.render(plugin, route, data, {
    ...options,
    beforeRender(context) {
      const output = options.beforeRender?.(context) || context.data
      return { ...output, ...resolved }
    },
  })
  const event = Object.create(e)
  event.runtime = wrapped
  return event
}
