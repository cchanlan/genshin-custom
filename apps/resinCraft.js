import plugin from '../../../lib/plugins/plugin.js'
import NoteUser from '../model/mys/NoteUser.js'
import { craftRule, craftHelp, parseCraftCount, craftIdentity, craftResultText } from '../model/resinCraft.js'
import { craftResin } from '../model/resinCraftClient.js'
import { loadBiliPcGameCredential } from '../model/biliPcQrLogin.js'

export class resinCraft extends plugin {
  constructor() {
    super({ name: '原神合成体力', dsc: '#合成体力+数量', event: 'message', priority: 299,
      rule: [{ reg: craftRule, fnc: 'craft' }] })
  }
  async craft() {
    const e = this.e
    let identity
    try { identity = craftIdentity(await NoteUser.create(e), e) } catch { identity = { message: '账号信息读取失败，请稍后再试。' } }
    if (identity.message) { await this.reply(identity.message); return true }
    const count = parseCraftCount(e.msg)
    if (!count) { await this.reply(craftHelp + '\n完整指令见 #原神日常。'); return true }
    if (identity.source === 'bili_pc') {
      try {
        identity.biliCredential = await loadBiliPcGameCredential({ selfId: identity.selfId, userId: identity.userId, loginUserId: identity.loginUserId, uid: identity.uid })
      } catch (error) {
        await this.reply(error?.message || 'B服扫码授权读取失败，请重新发送 #B服扫码登录。'); return true
      }
    }
    const messageId = e.message_id ?? e.msg_id ?? e.seq
    const eventKey = messageId == null ? '' : [e.self_id || '', e.group_id || 'private', e.user_id, messageId].join(':')
    const result = await craftResin({ ...identity, count, eventKey,
      onStart: () => this.reply('注意：合成体力需要登录游戏，可能使同账号正在游玩的《原神》下线。\n正在检查材料并合成 ' + count + ' 个浓缩树脂；需要 ' + (60 * count) + ' 点原粹树脂、' + count + ' 个晶核和 ' + (100 * count) + ' 摩拉。'),
      onCheck: () => this.reply('正在核查上次合成结果，本次不会重复合成。'),
      onQueued: position => this.reply('已加入游戏操作队列，当前排第 ' + position + ' 位。'),
      canContinue: async () => { try { const current = craftIdentity(await NoteUser.create(e), e); return !current.message && current.uid === identity.uid && current.owner === identity.owner && current.userId === identity.userId && String(current.source || 'official') === String(identity.source || 'official') && String(current.selfId || '') === String(identity.selfId || '') && current.ck === identity.ck } catch { return false } } })
    await this.reply(craftResultText(result)); return true
  }
}
