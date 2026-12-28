import plugin from '../../../lib/plugins/plugin.js'
import NoteUser from '../model/mys/NoteUser.js'
import { checkBiliPcLoginReady, checkBiliPcApiReady, createBiliPcQr, createBiliPcQrImage, waitForBiliPcQr, loginBiliPcGame, enterBiliPcGame, loadBiliPcAccessKey, saveBiliPcAccessKey, clearBiliPcAccessKey, BiliPcQrError,
  isSupportedChatContext, qrSessionKey, parseBiliPcLoginCommand } from '../model/biliPcQrLogin.js'
import { withBiliSession } from '../model/biliSession.js'
import { isQQBot, replyLimited } from '../model/qqBotDelivery.js'
import { sendBiliPcQr } from '../model/biliQrDelivery.js'

const sessions = new Map()
const textOnly = async (app, text) => app.reply(text)

function checkCancelled(signal) {
  if (signal?.aborted) throw new BiliPcQrError('cancelled', '已取消本次扫码。')
}

async function registerScannedUid(event, uid) {
  uid = String(uid || '').trim()
  if (!/^\d{8,12}$/.test(uid) || !event?.user_id) return false
  const user = await NoteUser.create(event)
  await user.addBiliPcUid(uid, 'gs')
  await user.setMainUid(uid, 'gs')
  return true
}

async function runGameEntry(app, event, accessKey, saved = false, expectedUid = '', signal) {
  checkCancelled(signal)
  const identity = { selfId: event.self_id ?? event.bot?.uin ?? event.bot?.self_id, userId: event.user_id }
  const sessionIdentity = { selfId: identity.selfId, userId: event.mainUserId ?? event.user_id }
  if (!saved) saveBiliPcAccessKey(identity, accessKey)
  if (!isQQBot(event)) await textOnly(app, saved ? '检测到已保存的 B服授权，正在连接原神游戏服。' : 'B站 App 扫码确认成功，B服渠道授权已加密保存。\n正在继续连接原神游戏服，请稍候。')
  const entered = await withBiliSession(sessionIdentity, async () => {
    checkCancelled(signal)
    const game = await loginBiliPcGame(accessKey, { signal })
    return enterBiliPcGame({ accountUid: game.openId, accountToken: game.comboToken, accountType: game.accountType, device: game.device, uid: expectedUid || undefined, discoverUid: !expectedUid, signal })
  })
  checkCancelled(signal)
  let persisted = true
  try { saveBiliPcAccessKey(identity, accessKey, entered.uid) } catch { persisted = false }
  const registered = await registerScannedUid(event, entered.uid)
  const b = entered.balances || {}
  await textOnly(app, `原神 B服已完成游戏服登录。\nUID ${entered.uid}${registered ? ' 已加入当前账号 #uid 列表并切为当前UID' : '；未能自动写入 #uid，请联系管理员核查。'}。\n只读进服测试：原石 ${Number.isSafeInteger(b.primogems) ? b.primogems : '未返回'}，摩拉 ${Number.isSafeInteger(b.mora) ? b.mora : '未返回'}。游戏 token 未回传 QQ、未落盘。${persisted ? '' : '\n本机授权记录保存失败，请稍后重新完成 B服扫码登录。'}`)
}

export class biliPcLogin extends plugin {
  constructor() {
    super({
      name: '原神 B服扫码登录',
      dsc: '通过 B站 App 扫码授权原神 B服账号',
      event: 'message',
      priority: 299,
      rule: [
        { reg: /^#{1,2}(?:原神)?(?:B服扫码登录|重新B服扫码登录)$/i, fnc: 'start' },
        { reg: /^#{1,2}取消B服扫码登录$/i, fnc: 'cancel' },
      ],
    })
  }

  async start() {
    const event = this.e
    const command = parseBiliPcLoginCommand(event?.msg)
    if (command?.action !== 'start') return false
    if (!isSupportedChatContext(event)) {
      await textOnly(this, '目前支持私聊或 QQ 群扫码；QQ 频道暂不开放，请在私聊或群聊中发起。')
      return true
    }
    const key = qrSessionKey(event)
    if (!key) {
      await textOnly(this, '暂时无法确认当前机器人和发起账号，本次未生成二维码。')
      return true
    }
    if (sessions.has(key)) {
      await textOnly(this, '你已经有一张 B服登录二维码正在等待；如需停止，请发送 #取消B服扫码登录。')
      return true
    }
    const controller = new AbortController()
    sessions.set(key, controller)
    try {
      checkBiliPcLoginReady()
      await checkBiliPcApiReady({ signal: controller.signal })
      checkCancelled(controller.signal)
      let currentUid = ''
      try { currentUid = String((await NoteUser.create(event)).getUid('gs') || '') } catch {}
      const identity = { selfId: event.self_id ?? event.bot?.uin ?? event.bot?.self_id, userId: event.user_id }
      if (!command.force) {
        const saved = loadBiliPcAccessKey(identity, { uid: currentUid, includePending: true })
        if (saved?.accessKey) {
          try { await runGameEntry(this, event, saved.accessKey, true, saved.gameUid, controller.signal); return true }
          catch (error) {
            if (error?.code === 'game_login_rejected' || error?.code === 'invalid_access_key') {
              clearBiliPcAccessKey(identity, { uid: saved.gameUid || currentUid, accessKey: saved.accessKey })
            } else if (['game_login_failed', 'game_login_incomplete', 'game_exchange_rejected'].includes(error?.code)) {
              await textOnly(this, `已找到并保留加密 B服授权，但本次免扫码进服失败：${error.message}\n未要求重新扫码，请稍后重试。`); return true
            } else throw error
          }
        }
      }
      const compact = isQQBot(event)
      if (!compact) await textOnly(this, '正在申请原神 B服官方扫码二维码…')
      const transaction = await createBiliPcQr({ signal: controller.signal })
      const image = await createBiliPcQrImage(transaction.qrUrl)
      const scopeWarning = event.isGroup || event.group_id != null || event.groupId != null || event.group_openid != null || event.raw_event?.d?.group_openid != null
        ? '此二维码会显示在当前群内，群成员都能看到并可能扫码；仅在可信群使用，建议由发起人本人扫码，不要转发。'
        : '此二维码仅发在当前私聊，请勿转发或替他人扫码。'
      checkCancelled(controller.signal)
      await sendBiliPcQr(event,
        `请用 B站 App 扫描下方二维码，并核对授权页面后由本人确认。\n${scopeWarning}\n同一手机可先保存图片，再从 B站 App 扫码。\nB服登录需由已配置的游戏 API 临时处理授权；请只在信任机器人与该 API 时扫码。`, image, message => this.reply(message))
      const accessKey = await waitForBiliPcQr({ transaction, signal: controller.signal,
        onState: state => { if (compact) return
          if (state === 'waiting_confirmation') this.reply('已检测到扫码，请在 B站 App 中完成确认。').catch(() => {})
          else if (state === 'waiting_result') this.reply('B站 App 已确认，官方正在返回游戏登录结果，请稍候。').catch(() => {}) } })
      await runGameEntry(this, event, accessKey, false, '', controller.signal)
    } catch (error) {
      if (error instanceof BiliPcQrError && ['config_invalid', 'storage_unavailable', 'storage_key_missing', 'storage_key_invalid'].includes(error.code)) {
        globalThis.logger?.warn?.(`[原神 B服扫码] 本机授权存储检查失败：${error.code}`)
      }
      const message = error instanceof BiliPcQrError ? error.message : '本次登录未完成；已保存的授权会保留，请稍后重试。'
      if (error?.code !== 'cancelled' && error?.code !== 'reply_limit' && !replyLimited(error)) await textOnly(this, message)
    } finally {
      if (sessions.get(key) === controller) sessions.delete(key)
    }
    return true
  }

  async cancel() {
    const event = this.e
    if (parseBiliPcLoginCommand(event?.msg)?.action !== 'cancel') return false
    if (!isSupportedChatContext(event)) {
      await textOnly(this, '请在发起扫码的私聊或群聊中取消。')
      return true
    }
    const key = qrSessionKey(event)
    const controller = key && sessions.get(key)
    if (!controller) await textOnly(this, '当前没有等待中的 B服扫码。')
    else {
      controller.abort()
      await textOnly(this, '已发出取消请求，扫码与游戏连接正在停止。')
    }
    return true
  }
}
