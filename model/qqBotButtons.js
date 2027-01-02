// 原神插件 · 官机（QQBot）按钮：回复下方附指令键盘，帮助图对应 9 个模块，每个模块一页常用指令。
// 写法参照 xhh-TL/utils/qqbotButtons.js：只对 QQBot 消息回复生效，其他平台原样返回。
import { eventBot, isQQBot } from './qqBotDelivery.js'
import { helpModules } from './gsHelp.js'

// 按钮指令只在这里维护：open 点击直接回调，fill 只填入输入框、补完参数或确认后再发。
const open = (text, input, module) => ({ text, input, module, send: true })
const fill = (text, input, module) => ({ text, input, module, send: false })

export const BUTTON_ACTIONS = {
  daily: [
    open('原石', '#原石', 'daily'),
    open('更新原石', '#更新原石', 'daily'),
    open('原石统计', '#原石统计', 'daily'),
    fill('合成体力', '#合成体力+3', 'daily'),
    fill('一条龙', '#原神一条龙', 'daily'),
    open('一条龙状态', '#原神一条龙状态', 'daily'),
  ],
  account: [
    fill('绑定UID', '#绑定uid ', 'account'),
    open('我的UID', '#uid', 'account'),
    fill('删除UID', '#删除uid2', 'account'),
    open('B服扫码', '#B服扫码登录', 'account'),
    fill('令牌注册', '#原神令牌注册+', 'account'),
    open('令牌状态', '#原神令牌状态', 'account'),
    fill('绑定ck', '#绑定Cookie ', 'account'),
    open('我的ck', '#我的ck', 'account'),
    open('ck代码', '#Cookie代码', 'account'),
    open('ck状态', '#检查ck状态', 'account'),
  ],
  roles: [
    open('角色卡片', '#角色卡片', 'roles'),
    open('卡片', '#卡片', 'roles'),
    open('武器', '#武器', 'roles'),
    open('探索', '#探索', 'roles'),
    open('深渊', '#深渊', 'roles'),
    open('剧诗', '#剧诗', 'roles'),
    open('圣牌交换', '#原神圣牌交换', 'roles'),
    open('星铁角色', '#星铁角色列表', 'roles'),
    open('邦布', '#绝区零邦布', 'roles'),
  ],
  growth: [
    open('圣遗物秘境', '#圣遗物秘境', 'growth'),
    open('天赋秘境', '#天赋秘境', 'growth'),
    open('武器秘境', '#武器秘境', 'growth'),
    fill('角色攻略', '#刻晴攻略', 'growth'),
    fill('角色养成', '#刻晴养成', 'growth'),
    fill('角色突破', '#刻晴突破', 'growth'),
    fill('角色别名', '#刻晴别名', 'growth'),
    fill('尘歌壶', '#尘歌壶模数', 'growth'),
    fill('设置攻略', '#设置默认攻略', 'growth'),
  ],
  gacha: [
    open('角色记录', '#角色记录', 'gacha'),
    open('武器记录', '#武器记录', 'gacha'),
    open('角色统计', '#角色池统计', 'gacha'),
    open('武器统计', '#武器池统计', 'gacha'),
    fill('导入记录', '#导入记录', 'gacha'),
    open('导出记录', '#导出记录v4', 'gacha'),
    open('全量更新', '#设置全量更新抽卡记录开', 'gacha'),
  ],
  news: [
    open('公告', '#公告', 'news'),
    open('资讯', '#资讯', 'news'),
    open('原石预估', '#原石预估', 'news'),
    open('兑换码', '#兑换码', 'news'),
    fill('兑换', '#兑换码使用 ', 'news'),
    open('七七', '#米游社七七', 'news'),
    open('公告推送', '#开启公告推送', 'news'),
  ],
  extra: [
    open('十连', '#十连', 'extra'),
    open('十连武器', '#十连武器', 'extra'),
    open('十连常驻', '#十连常驻', 'extra'),
    open('定轨', '#定轨', 'extra'),
    open('七圣卡组', '#七圣查询卡组列表', 'extra'),
    open('七圣角色', '#七圣查询角色牌', 'extra'),
    open('留影', '#留影', 'extra'),
  ],
  billing: [
    open('充值记录', '#充值记录', 'billing'),
    open('消费统计', '#消费统计', 'billing'),
    open('更新统计', '#更新充值统计', 'billing'),
  ],
  admin: [
    open('用户统计', '#用户统计', 'admin'),
    open('刷新缓存', '#刷新用户缓存', 'admin'),
    open('删除失效', '#删除失效ck', 'admin'),
    open('令牌列表', '#原神令牌列表', 'admin'),
    open('原石任务', '#原石任务', 'admin'),
    fill('推送公告', '#原神推送公告', 'admin'),
    fill('令牌吊销', '#原神令牌吊销 ', 'admin'),
    fill('分发令牌', '#原神分发发令牌', 'admin'),
  ],
}

const used = new WeakSet()

export function qqbotCommandText(e, text = e?.msg) {
  const value = String(text ?? '')
  if (!isQQBot(e)) return value
  const clean = input => input.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
  const current = clean(value)
  // 仅恢复有原始文本佐证的重复前缀；用户自己输入的 ## 不回退。
  if (/^##[^#]/.test(current) && current === '#' + clean(String(e.raw_message ?? '').trim())) return current.slice(1)
  return current
}

export function supportsQQBotButtons(e) {
  if (!isQQBot(e) || typeof globalThis.segment?.button !== 'function' || !String(e?.msg || '').trim()) return false
  // 只附在原始被动事件，不给定时推送或其它账号拼接键盘。
  if (!(e.message_id || e.msg_id || e.raw_event?.d?.id)) return false
  const bot = eventBot(e), raw = e.raw_event?.d
  if (e.legacy || bot?.adapter?.config?.markdown?.[e.self_id ?? bot.uin] === 'legacy') return false
  if (e.guild_id || e.guildId || e.channel_id || e.channelId || raw?.guild_id || raw?.channel_id ||
      e.message_type === 'guild' || e.platform?.startsWith?.('guild-') ||
      String(e.user_id || e.sender?.user_id || '').startsWith('qg_') || String(e.group_id || '').startsWith('qg_')) return false
  return true
}

function groupEvent(e) {
  const raw = e?.raw_event?.d
  return Boolean(e?.isGroup || e?.message_type === 'group' || e?.group_openid || e?.group?.group_openid || raw?.group_openid ||
    (e?.isGroup == null && e?.group_id != null && String(e.group_id) !== '0' && String(e.group_id)))
}

const labelWidth = text => [...String(text)].reduce((n, c) => n + (c.charCodeAt(0) < 128 ? 0.5 : 1), 0)

function rowsFor(items) {
  const rows = []
  let row = []
  for (const item of items) {
    if (labelWidth(item.text) > 4) {
      if (row.length) rows.push(row)
      rows.push([item]); row = []
    } else {
      row.push(item)
      if (row.length === 3) { rows.push(row); row = [] }
    }
  }
  if (row.length) rows.push(row)
  return rows
}

const help = () => open('总帮助', '#原神帮助', 'main')
const defaultMenu = () => ({ page: 1, pages: 1, title: '原神', hint: '原神 · 发送 #原神帮助 查看全部功能', rows: [[open('原神帮助', '#原神帮助', 'main')]] })

export function buildQQBotMenu(word = '') {
  if (!word) {
    const items = helpModules.map(m => open(m.key, m.command, m.id))
    return { page: 1, pages: 1, title: '原神', hint: '原神 · 功能与帮助', rows: rowsFor(items) }
  }
  const module = helpModules.find(m => m.id === word || m.key === word || m.command === word)
  if (!module) return null
  const rows = rowsFor((BUTTON_ACTIONS[module.id] || []).filter(b => b.module === module.id))
  rows.push([help()])
  return { page: 1, pages: 1, title: module.key, hint: module.title + ' · 常用指令', rows }
}

const normalize = value => String(value ?? '').trim().replace(/^#+/, '').replace(/\s+/g, ' ')

export function menuForQQBotEvent(e) {
  if (!isQQBot(e)) return null
  const text = qqbotCommandText(e).trim()
  if (text === '#原神帮助') return buildQQBotMenu('')
  const module = helpModules.find(m => m.command === text)
  if (module) return buildQQBotMenu(module.id)
  const incoming = normalize(text)
  const actions = Object.entries(BUTTON_ACTIONS).flatMap(([id, list]) => list.map(action => ({ id, action, target: normalize(action.input) })))
  // 完整指令优先；再认「指令 + 参数」的写法（如 #原神圣牌交换 女皇、#深渊十二层、#原神令牌注册+xx）。
  const exact = actions.find(x => x.target && incoming === x.target)
  if (exact) return buildQQBotMenu(exact.id)
  const withArg = actions.find(x => x.target && incoming.startsWith(x.target))
  if (withArg) return buildQQBotMenu(withArg.id)
  return defaultMenu()
}

export function menuFallbackText(menu) {
  return [menu.hint, ...menu.rows.map(row => row.map(b => `${b.text}：${b.input}`).join(' / '))].join('\n')
}

function containsButton(message) {
  return Array.isArray(message) ? message.some(containsButton) : message?.type === 'button' || (message?.type === 'raw' && Array.isArray(message.data) && message.data.some(containsButton))
}

/** 同一事件只在第一条结果附键盘；保留图片段、raw 原生上传及被动回复，不自动重试。 */
export function appendQQBotButtons(e, message, menu) {
  if (!supportsQQBotButtons(e) || used.has(e) || containsButton(message)) return message
  menu ??= menuForQQBotEvent(e)
  if (!menu?.rows?.length) return message
  const owner = String(e.user_id || e.sender?.user_id || '')
  if (groupEvent(e) && !owner) return message
  try {
    const rows = menu.rows.map(row => row.map(button => ({
      text: button.text, clicked_text: button.text,
      // input 优先于 callback；直接执行按钮不能同时保留 input。
      ...(button.send
        ? { callback: button.input, toCallback: true }
        : { input: button.input, send: false }),
      ...(groupEvent(e) ? { permission: [owner] } : {}),
      QQBot: { render_data: { style: 0 }, action: { unsupport_tips: `请发送 ${button.input}` } },
    })))
    if (rows.length > 5 || rows.some(row => !row.length || row.length > 3)) return message
    const keyboard = globalThis.segment.button(...rows)
    if (keyboard?.type !== 'button') return message
    used.add(e)
    return [...(Array.isArray(message) ? message : [message]), keyboard]
  } catch {
    globalThis.logger?.warn?.('[genshin][QQBot按钮] 构建失败，保留原回复')
    return message
  }
}
