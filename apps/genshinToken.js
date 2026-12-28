import plugin from '../../../lib/plugins/plugin.js'
import { getOtherUserMention } from '../model/queryIdentity.js'
import { sendPrivate } from '../model/privateMessage.js'
import { adminRequest, publicRequest, parseIssueCommand, parseTokenCommand, formatTime } from '../model/apiTokenAdmin.js'
import { getBotId, saveToken, clearToken, loadToken, tokenStatus, MISSING_TOKEN_MESSAGE } from '../model/apiTokenStore.js'

const AT_HEAD = '(?:^\\s*@[^#]*(?=#)|^)'

function mentionTarget(e) {
  const direct = getOtherUserMention(e)
  if (direct) return direct
  const self = String(e?.self_id ?? e?.bot?.uin ?? e?.bot?.self_id ?? '')
  const raw = String(e?.raw_message || e?.msg || '')
  for (const match of raw.matchAll(/\[CQ:at,qq=([^,\]]+)/g)) {
    const id = String(match[1] || '').trim()
    if (id && id !== 'all' && id !== self) return id
  }
  const plain = raw.match(/@(\d{5,20})(?:\s|$)/)
  if (plain && plain[1] !== self) return plain[1]
  return ''
}

function cleanNote(text = '') {
  return String(text || '')
    .replace(/\[CQ:at,[^\]]*\]/g, ' ')
    .replace(/^\s*@[^#\s]+\s*/, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64)
}

async function memberName(e, userId) {
  try {
    const map = e?.bot?.gml?.get?.(e.group_id) || await e?.group?.getMemberMap?.()
    const info = map?.get?.(userId) ?? map?.get?.(Number(userId))
    return String(info?.card || info?.nickname || '').trim()
  } catch { return '' }
}

export class genshinToken extends plugin {
  constructor() {
    super({
      name: '原神 API 令牌',
      dsc: '签发、注册和管理原神 API 鉴权令牌',
      event: 'message',
      priority: 297,
      rule: [
        { reg: /(?:^\s*@[^#]*(?=#)|^)#原神分发发令牌(?:\s*.*)?$/, fnc: 'issue', permission: 'master' },
        { reg: /^#原神令牌注册(?:\s*\+?\s*\S+)?$/, fnc: 'register', permission: 'master' },
        { reg: /^#原神令牌状态$/, fnc: 'status' },
        { reg: /^#原神令牌解绑$/, fnc: 'unbind', permission: 'master' },
        { reg: /^#原神令牌列表$/, fnc: 'list', permission: 'master' },
        { reg: /^#原神令牌吊销\s+t_[a-f0-9]{8}$/, fnc: 'revoke', permission: 'master' },
      ],
    })
  }

  async issue() {
    const e = this.e || {}
    const parsed = parseIssueCommand(e.msg)
    if (!parsed) return false
    const targetId = mentionTarget(e) || cleanNote(parsed.note).match(/^\d{5,20}/)?.[0] || ''
    if (!targetId) {
      await this.reply('请 @ 要发给谁，例如：#原神分发发令牌 @群友 备注')
      return true
    }
    const name = await memberName(e, targetId)
    const note = cleanNote(parsed.note)
    const label = note || (name ? `${name}的Bot` : `QQ ${targetId} 的Bot`)
    const result = await adminRequest('/api/v1/admin/tokens', { method: 'POST', body: { label, targetQQ: String(targetId), scopes: ['routine', 'domain'] } })
    if (!result.ok) {
      await this.reply(result.error || '签发令牌失败，请稍后重试。')
      return true
    }
    const token = result.token
    const text = [
      `🔑 原神 API 令牌（只显示这一次，请勿转发或发群）`,
      '',
      `备注：${label}`,
      `Token：${token}`,
      '',
      '请让拿到令牌的人私聊自己的机器人发送：',
      `#原神令牌注册+${token}`,
      '',
      '首次注册会绑定到当前机器人，之后每个 Token 只能由这一个 Bot 使用；令牌永久有效，可在管理台随时吊销。',
      '还没拿到 Token 的人请加群 972915804 找群主。',
    ].join('\n')
    const sent = await sendPrivate(targetId, text, { bot: e.bot, selfId: getBotId(e), groupId: e.group_id })
    if (sent.ok) {
      logger.mark(`[原神令牌] 已私聊令牌给 ${targetId}：${label}`)
      await this.reply(`已经把「${label}」的令牌私聊发给对方了。`)
      return true
    }
    logger.mark(`[原神令牌] 私聊 ${targetId} 未确认成功（${sent.reason}），改发主人`)
    const owner = await sendPrivate(e.user_id, text, { bot: e.bot, selfId: getBotId(e), groupId: e.group_id })
    await this.reply(owner.ok
      ? '私聊给对方未确认成功，令牌已经私聊发给主人，请主人转发给对方。'
      : '私聊给对方和主人都未确认成功，请主人私聊机器人再发一次这条指令。')
    return true
  }

  async register() {
    const e = this.e || {}
    if (e.isGroup || e.group_id != null || e.groupId != null) {
      await this.reply('请私聊机器人发送 #原神令牌注册+Token，群里发送会泄露令牌。')
      return true
    }
    const text = String(e.msg || '').trim().replaceAll('：', ':')
    const raw = text.match(/^#原神令牌注册\s*\+?\s*(.*)$/)?.[1]?.trim() || ''
    if (!raw) {
      await this.reply('格式：#原神令牌注册+你的Token\n还没有 Token 请加群 972915804 找群主。')
      return true
    }
    if (!/^gsb_[A-Za-z0-9_-]{43}$/.test(raw)) {
      await this.reply('Token 格式不正确，请完整复制以 gsb_ 开头的 47 位 Token。')
      return true
    }
    const parsed = { token: raw }
    const botId = getBotId(e)
    if (!botId) {
      await this.reply('暂时无法识别当前机器人，本次未注册 Token。')
      return true
    }
    const result = await publicRequest('/api/v1/register', { method: 'POST', body: { token: parsed.token, botId } })
    if (!result.ok) {
      await this.reply(result.error || 'Token 注册失败，请稍后重试。')
      return true
    }
    if (!result.token?.id || String(result.token.botId) !== botId) {
      await this.reply('服务端未确认当前 Bot 的绑定，本机令牌未改动。请稍后重试。')
      return true
    }
    let saved = true
    try { saveToken(botId, parsed.token) } catch { saved = false; logger.warn('[原神令牌] 注册成功但本机 Token 保存失败') }
    await this.reply(saved
      ? `原神 API 令牌注册成功。\n当前 Bot：${botId}\n令牌 ID：${result.token.id}\n发送 #原神令牌状态 查看权限和有效期。`
      : 'Token 已在服务端绑定当前机器人，但本机 Token 保存失败。\n请稍后重新私聊发送 #原神令牌注册+Token，让机器人重试保存。')
    return true
  }

  async status() {
    const e = this.e || {}
    const botId = getBotId(e)
    if (!botId) { await this.reply('暂时无法识别当前机器人。'); return true }
    const privateMaster = e.isMaster && !e.isGroup && e.group_id == null && e.groupId == null
    const token = loadToken(botId)
    if (!token) { await this.reply((privateMaster ? `当前 Bot：${botId}\n` : '') + MISSING_TOKEN_MESSAGE); return true }
    const result = await publicRequest('/api/v1/token/status', { method: 'POST', body: { token, botId } })
    if (!result.ok || !Array.isArray(result.scopes)) {
      const errors = {
        auth_bot_mismatch: '本机保存的令牌已绑定其他 Bot，当前机器人不可用。换绑后请私聊新机器人发送 #原神令牌注册+原Token。',
        auth_unregistered: '这枚令牌已解绑，请由机器人主人私聊发送 #原神令牌注册+原Token。',
        auth_invalid: '本机保存的令牌已失效，请由机器人主人私聊发送 #原神令牌注册+新Token。',
        auth_expired: '这枚令牌已过期，请联系群主续期。',
      }
      await this.reply(errors[result.code] || '本机已保存令牌，暂时无法向服务端核实绑定，请稍后重试。')
      return true
    }
    const scopes = result.scopes.map(s => ({ routine: '一条龙', domain: '一条龙秘境' })[s]).filter(Boolean)
    const expiry = result.permanent === false ? `到期时间：${formatTime(result.expiresAt)}` : '永久有效'
    const saved = privateMaster ? tokenStatus(botId) : null
    const details = saved
      ? `\n当前 Bot：${botId}\n令牌 ID：${result.id}\n前缀：${saved.tokenPrefix}\n注册时间：${formatTime(saved.registeredAt)}` : ''
    await this.reply(`服务端已确认绑定当前机器人。${details}\n作用范围：${scopes.join('、') || '暂无'}\n${expiry}`)
    return true
  }

  async unbind() {
    const e = this.e || {}
    if (e.isGroup || e.group_id != null || e.groupId != null) {
      await this.reply('请私聊机器人发送 #原神令牌解绑。')
      return true
    }
    const botId = getBotId(e)
    const removed = clearToken(botId)
    await this.reply(removed ? '已清除本机保存的原神 API Token。\n服务端仍保留绑定关系，重新私聊发送 #原神令牌注册+原Token 即可恢复。' : '当前机器人没有保存原神 API Token。')
    return true
  }

  async list() {
    const e = this.e || {}
    if (e.isGroup || e.group_id != null || e.groupId != null) {
      await this.reply('请私聊机器人发送 #原神令牌列表，避免在群里暴露管理信息。')
      return true
    }
    const result = await adminRequest('/api/v1/admin/tokens')
    if (!result.ok) { await this.reply(result.error || '令牌列表读取失败。'); return true }
    const tokens = result.tokens || []
    if (!tokens.length) { await this.reply('还没有签发任何原神 API 令牌。'); return true }
    const lines = tokens.slice(0, 20).map(t => `${t.id} · ${t.label}\n${t.tokenPrefix}… · ${t.enabled ? (t.botId ? '已绑定 ' + t.botId : '待注册') : '已吊销'} · ${(t.scopes || []).join('+')}`)
    await this.reply('原神 API 令牌列表（最多显示 20 条）\n\n' + lines.join('\n\n') + '\n\n吊销：#原神令牌吊销 令牌ID')
    return true
  }

  async revoke() {
    const e = this.e || {}
    if (e.isGroup || e.group_id != null || e.groupId != null) {
      await this.reply('请私聊机器人发送 #原神令牌吊销 令牌ID。')
      return true
    }
    const parsed = parseTokenCommand(e.msg)
    if (parsed?.action !== 'revoke') return false
    const result = await adminRequest(`/api/v1/admin/tokens/${parsed.id}`, { method: 'DELETE' })
    if (!result.ok) { await this.reply(result.error || '令牌吊销失败。'); return true }
    const record = result.record || {}
    if (record.botId) clearToken(record.botId)
    await this.reply(`已吊销令牌 ${parsed.id}（${record.label || '未命名'}）。该 Token 现在立刻失效。`)
    return true
  }
}
