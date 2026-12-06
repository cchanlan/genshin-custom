export const craftRule = '^#合成体力(?!\\s*帮助)'
export const craftHelp = '发送 #合成体力+数量，例如 #合成体力+1。也支持 #合成体力1、#合成体力 1。\n数量为1～5的整数；每个消耗60点原粹树脂、1个晶核和100摩拉。只处理当前绑定的本人原神账号。'
export function parseCraftCount(message) {
  const text = String(message || '').trim()
  const match = /^#合成体力\s*(?:\+\s*)?([1-5])$/.exec(text)
  return match ? Number(match[1]) : null
}
export function craftIdentity(user, e) {
  if (e.at && String(e.at) !== String(e.user_id)) return { message: '合成体力仅支持当前绑定的本人账号，不能替他人合成。' }
  const uid = String(user.getUid('gs') || '')
  if (!uid) return { message: '请先发送 #绑定uid你的原神UID 绑定账号，或私聊机器人发送 #扫码登录。' }
  const binding = user.getUidData(uid, 'gs')
  const mys = binding?.type === 'ck' ? user.mysUsers?.[binding.ltuid] : null
  if (!mys?.ck || !mys.getUids('gs').map(String).includes(uid)) return { message: '当前原神UID尚未绑定本人CK，请私聊机器人发送 #扫码登录 后重试。' }
  if (!/^[1-3]\d{8}$/.test(uid)) return { message: '合成体力目前仅支持原神国服官服。' }
  return { uid, owner: String(mys.ltuid), ck: mys.ck, device: mys.device, userId: String(user.qq) }
}
export const craftResourceKeys = ['original_resin', 'crystal_core', 'mora', 'condensed_resin']
export function validCraftResult(r, uid, count, requestId) {
  if (!r || String(r.uid) !== String(uid) || r.count !== count || r.requestId !== requestId || !['verified_success', 'server_confirmed', 'reconciled_success', 'not_sent', 'server_rejected', 'unknown'].includes(r.status)) return false
  if (r.status === 'reconciled_success') {
    const c=r.confirmation
    return r.completed===true && Number.isFinite(Date.parse(r.queried_at)) && c?.source==='owner_confirmation_and_inventory' && c.uidVerified===true && c.count===count && ['before','after'].every(side=>['crystal_core','condensed_resin'].every(k=>Number.isSafeInteger(r[side]?.[k]) && r[side][k]>=0)) && r.before.crystal_core-r.after.crystal_core===count && r.after.condensed_resin-r.before.condensed_resin===count
  }
  if (r.status === 'server_confirmed') {
    const c=r.confirmation
    return r.completed===true && Number.isFinite(Date.parse(r.queried_at)) && c?.retcode===0 && c.combineId===22007 && c.count===count && c.productId===220007 && c.unitCount===1
  }
  if (r.status !== 'verified_success') return r.completed === false
  if (r.completed !== true || !Number.isFinite(Date.parse(r.queried_at))) return false
  if (!['before', 'after'].every(side => craftResourceKeys.every(k => Number.isSafeInteger(r[side]?.[k]) && r[side][k] >= 0))) return false
  return r.before.original_resin - r.after.original_resin === 60 * count && r.before.crystal_core - r.after.crystal_core === count && r.before.mora - r.after.mora === 100 * count && r.after.condensed_resin - r.before.condensed_resin === count
}
export function craftResultText(r) {
  if (r.status === 'reconciled_success') return '上次合成已核实：获得 ' + r.count + ' 个浓缩树脂。\n晶核：' + r.before.crystal_core + ' → ' + r.after.crystal_core + '\n浓缩树脂：' + r.before.condensed_resin + ' → ' + r.after.condensed_resin
  if (r.status === 'server_confirmed') return (r.replayed ? '上次合成已确认：获得 ' : '合成成功：获得 ') + r.count + ' 个浓缩树脂。\n游戏已确认成功，背包数量同步稍有延迟。'
  if (r.status === 'verified_success') return (r.replayed ? '上次合成已确认：获得 ' : '合成成功：获得 ') + r.count + ' 个浓缩树脂。\n原粹树脂：' + r.before.original_resin + ' → ' + r.after.original_resin + '\n晶核：' + r.before.crystal_core + ' → ' + r.after.crystal_core + '\n摩拉：' + r.before.mora + ' → ' + r.after.mora + '\n浓缩树脂：' + r.before.condensed_resin + ' → ' + r.after.condensed_resin
  return r.message || '合成结果暂未确认，请先在游戏内核对；再次发送指令只会核查原请求，不会重复合成。'
}
