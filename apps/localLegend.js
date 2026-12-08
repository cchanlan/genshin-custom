import fs from 'node:fs/promises'
import plugin from '../../../lib/plugins/plugin.js'
import puppeteer from '../../../lib/puppeteer/puppeteer.js'
import { fileURLToPath } from 'node:url'
import NoteUser from '../model/mys/NoteUser.js'
import { localLegendRule, localLegendHelp, localLegendIdentity, localLegendView, localLegendText } from '../model/localLegend.js'
import { queryLocalLegends } from '../model/localLegendClient.js'
export class localLegend extends plugin {
  constructor() { super({ name: '原神地方传奇', dsc: '#查询地方传奇', event: 'message', priority: 299, rule: [{ reg: localLegendRule, fnc: 'query' }, { reg: '^#地方传奇帮助$', fnc: 'help' }] }) }
  async help() { await this.reply(localLegendHelp); return true }
  async query() {
    const e = this.e
    let identity
    try { identity = localLegendIdentity(await NoteUser.create(e), e) } catch { identity = { message: '账号信息读取失败，请稍后重试。' } }
    if (identity.message) { await this.reply(identity.message); return true }
    const currentMatches = async () => {
      try { const now=localLegendIdentity(await NoteUser.create(e),e); return !now.message && ['uid','owner','userId','ck'].every(k => now[k] === identity[k]) } catch { return false }
    }
    let result
    try { result = await queryLocalLegends({ ...identity, forceRefresh: /^#更新/.test(e.msg), canContinue: currentMatches,
      onStart: async () => {
        const sent = await this.reply('注意：查询地方传奇需要登录游戏，可能使同账号正在游玩的《原神》下线，请在游戏离线时使用。\n正在读取地方传奇徽章进度，请稍候…')
        // The host recallMsg option also recalls the user's command; recall only this notice.
        const target = e.group || e.friend
        if (sent?.message_id && typeof target?.recallMsg === 'function') {
          const timer = setTimeout(() => {
            Promise.resolve().then(() => target.recallMsg(sent.message_id)).catch(() => globalThis.logger?.warn?.('[地方传奇] 查询提示自动撤回失败'))
          }, 60000)
          timer.unref?.()
        }
        return sent
      },
      onQueued: position => this.reply('地方传奇查询已加入游戏操作队列，当前排第 ' + position + ' 位。') }) }
    catch { await this.reply('地方传奇查询暂未完成，请稍后重试。'); return true }
    if (!await currentMatches()) { await this.reply('账号绑定已变更，请重新查询。'); return true }
    if (!result?.completed) { await this.reply(result?.message || '地方传奇查询暂未完成，请稍后再试。'); return true }
    try {
      const resourceRoot = new URL('../resources/', import.meta.url)
      const files = [...result.legends.map(b => `img/localLegend/game/card-${b.id}.png`), ...['medal','complete','paper','background-1','background-2','grid'].map(n => `img/localLegend/game/${n}.png`)]
      await Promise.all(files.map(f => fs.access(new URL(f, resourceRoot))))
      const image = await puppeteer.screenshot('genshin-local-legend', { ...localLegendView(result), saveId: `local-legend-${identity.uid}`, imgType:'jpeg', quality:88,
        tplFile: fileURLToPath(new URL('../resources/html/localLegend/index.html', import.meta.url)), _res_path: new URL('../resources/', import.meta.url).href })
      if (!await currentMatches()) { await this.reply('账号绑定已变更，请重新查询。'); return true }
      if (image && await this.reply(image) !== false) return true
    } catch { globalThis.logger?.warn?.('[地方传奇] 图片生成失败，改为文字结果') }
    if (!await currentMatches()) { await this.reply('账号绑定已变更，请重新查询。'); return true }
    await this.reply(localLegendText(result)); return true
  }
}
