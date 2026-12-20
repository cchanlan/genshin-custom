import { isOtherUserMention } from './queryIdentity.js'
import NoteUser from './mys/NoteUser.js'
import { resolveGenshinBindingChannel } from './gameChannel.js'

// Read only the sender's current account for this game; never switch to another CK UID.
export function balanceIdentity(user, e, game) {
  const name = game === 'sr' ? '星铁' : '原神'
  const bind = game === 'sr' ? '#星铁绑定uid你的星铁UID' : '#绑定uid你的原神UID'
  if (isOtherUserMention(e)) {
    return { message: '余额与札记仅支持查询本人绑定的账号，请让对方自行发送指令。' }
  }
  if (!e?.user_id || !user) return { message: '暂时无法确认本人账号，请稍后重试。' }
  const uid = String(user.getUid(game) || '')
  if (!uid) return { message: '尚未绑定' + name + 'UID，请发送 ' + bind + '，或私聊机器人发送 #扫码登录。' }
  const binding = user.getUidData(uid, game)
  const channel = resolveGenshinBindingChannel(binding)
  if (channel === null && binding?.source === 'bili_pc') return { message: '当前账号渠道记录异常，请重新绑定游戏账号。' }
  if (channel === 'bilibili_pc') return game === 'gs' ? { uid, source: 'bili_pc' } : { message: 'B服扫码账号目前仅支持原神游戏。' }
  const mys = binding?.type === 'ck' ? user.mysUsers?.[binding.ltuid] : null
  if (typeof mys?.ck !== 'string' || !mys.ck.trim() || !binding.ltuid ||
      String(mys.ltuid) !== String(binding.ltuid) || !mys.getUids(game).map(String).includes(uid)) {
    return { message: '当前' + name + 'UID尚未绑定本人CK，请私聊机器人发送 #扫码登录 后重试。' }
  }
  return { uid }
}

export async function prepareBalanceIdentity(e, game) {
  const user = e?.user_id ? await NoteUser.create(e) : null
  const identity = balanceIdentity(user, e, game)
  if (identity.uid) {
    e.uid = identity.uid
    e.mysSelfUid = true
    e.game = game
    e.biliPcUid = identity.source === 'bili_pc'
  }
  return identity
}
