import plugin from '../model/renderPlugin.js'
import NoteUser from '../model/mys/NoteUser.js'
import MysApi from '../model/mys/mysApi.js'
import { HolyCardService } from '../model/holyCardService.js'
import { CardExchangeError, parseExchangeCommand, exchangeText } from '../model/holyCardExchange.js'
import { sendReportImage, replyLimited } from '../model/qqBotDelivery.js'

const exchangeService = new HolyCardService({
  async user(event) {
    const user = await NoteUser.create(event)
    const accounts = user.getCkUidList('gs').flatMap(binding => {
      const mys = user.mysUsers[binding.ltuid]
      return typeof mys?.ck === 'string' && mys.ck.trim() ? [{ uid: String(binding.uid), owner: String(user.qq), ltuid: String(binding.ltuid), ck: mys.ck, device: mys.device }] : []
    })
    const currentUid = String(user.getUid('gs') || '')
    return { owner: String(user.qq), currentUid, currentType: user.getUidData(currentUid, 'gs')?.type, accounts }
  },
  fetchState(account) {
    // getData reads its shared 5-minute cache even when cached=false. An ignored,
    // per-request argument avoids that cache without deleting other features' keys.
    return new MysApi(account.uid, account.ck, { game: 'gs', log: false, device: account.device })
      .getData('role_combat', { holyCardQuery: `${Date.now()}-${Math.random()}` }, false)
  },
})

export class holyCardExchange extends plugin {
  constructor() {
    super({
      name: '原神圣牌交换',
      dsc: '查询本群已绑定账号的圣牌，匹配可交换群友',
      event: 'message',
      priority: 179,
      rule: [{ reg: /^#原神圣牌交换(?:\s+.*)?$/, fnc: 'exchange' }],
    })
  }
  async exchange() {
    try {
      const command = parseExchangeCommand(this.e.msg)
      if (!command) return false
      if (command.action === 'join' || command.action === 'leave') {
        await this.reply(await exchangeService.participation(this.e, command.action === 'join'))
        return true
      }
      if (command.action === 'contact') {
        const contact = await exchangeService.contact(this.e, command.rank, command.queryId)
        if (typeof globalThis.segment?.at !== 'function') {
          await this.reply('当前连接暂不支持安全提及群友，请按查询图上的群名片和 UID 自行联系。')
          return true
        }
        await this.reply([globalThis.segment.at(contact.target), contact.text])
        return true
      }
      const data = command.action === 'page'
        ? await exchangeService.page(this.e, command.page)
        : await exchangeService.query(this.e, command.keyword)
      const image = await this.renderImg('genshin', 'html/holyCard/index', data, { retType: 'base64', imgType: 'jpeg', quality: 86 })
      if (image) {
        const sent = await sendReportImage(this.e, image, message => this.reply(message))
        if (sent !== false) return true // Includes exhausted QQBot passive replies: never send again.
      }
      await this.reply(exchangeText(data))
      return true
    } catch (error) {
      if (replyLimited({ error })) return true
      if (!(error instanceof CardExchangeError)) globalThis.logger?.warn?.('[原神圣牌交换] 查询失败', error)
      await this.reply(error instanceof CardExchangeError ? error.message : '圣牌交换查询暂时失败，请稍后再试。')
      return true
    }
  }
}
