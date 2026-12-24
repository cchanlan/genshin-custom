import { isOtherUserMention, linkedScanId } from './queryIdentity.js'
import { resolveGenshinBindingChannel } from './gameChannel.js'

export const craftRule = '^#合成体力(?!\\s*帮助)'
export const craftHelp = '发送 #合成体力+数量，例如 #合成体力+1。也支持 #合成体力1、#合成体力 1。\n数量为1～5的整数；每个消耗60点原粹树脂、1个晶核和100摩拉。只处理当前绑定的本人原神账号。'
export function parseCraftCount(message) {
  const text = String(message || '').trim()
  const match = /^#合成体力\s*(?:\+\s*)?([1-5])$/.exec(text)
  return match ? Number(match[1]) : null
}
export function craftIdentity(user, e, selectedUid = '') {
  if (isOtherUserMention(e)) return { message: '合成体力仅支持当前绑定的本人账号，不能替他人合成。' }
  const uid = String(selectedUid || user.getUid('gs') || '')
  if (!uid) return { message: '请先发送 #绑定uid你的原神UID 绑定账号，或私聊机器人发送 #扫码登录。' }
  const binding = user.getUidData(uid, 'gs')
  const channel = resolveGenshinBindingChannel(binding)
  if (channel === null && binding?.source === 'bili_pc') return { message: '当前账号渠道记录异常，请重新绑定游戏账号。' }
  if (channel === 'bilibili_pc') {
    if (!/^\d{8,12}$/.test(uid)) return { message: '当前 B服游戏UID格式异常，请重新完成 B服扫码登录。' }
    return { uid, owner: String(user.qq), source: 'bili_pc', biliPc: true, selfId: String(e?.self_id ?? e?.bot?.uin ?? e?.bot?.self_id ?? ''), userId: String(user.qq), loginUserId: linkedScanId(user, e) }
  }
  const mys = binding?.type === 'ck' ? user.mysUsers?.[binding.ltuid] : null
  if (!mys?.ck || String(mys.ltuid) !== String(binding.ltuid) || !mys.getUids('gs').map(String).includes(uid)) return { message: '当前原神UID尚未绑定本人CK，请私聊机器人发送 #扫码登录 后重试。' }
  if (!/^[1-3]\d{8}$/.test(uid)) return { message: '合成体力目前仅支持原神国服官服。' }
  return { uid, owner: String(mys.ltuid), ck: mys.ck, device: mys.device, userId: String(user.qq), selfId: String(e?.self_id ?? e?.bot?.uin ?? e?.bot?.self_id ?? ''), loginUserId: linkedScanId(user, e) }
}
export const craftResourceKeys = ['original_resin', 'crystal_core', 'mora', 'condensed_resin']
export function validCraftResult(r, uid, count, requestId) {
  if (!r || String(r.uid) !== String(uid) || r.count !== count || r.requestId !== requestId || !['verified_success', 'server_confirmed', 'reconciled_success', 'routine_ready', 'not_sent', 'server_rejected', 'unknown'].includes(r.status)) return false
  if(r.status==='routine_ready'){
    if(r.craftPlanVersion===3)return validCurrentRoutineCraft(r,uid,count,requestId)
    if(count!==3||r.completed!==true||!Number.isInteger(r.crafted)||r.crafted<0||r.crafted>3||!Number.isInteger(r.priorCount)||r.priorCount<0||r.priorCount>3||!Number.isInteger(r.stock)||r.stock<0||r.stock>5||!/^\d{4}-\d{2}-\d{2}$/.test(r.day||'')||!Number.isFinite(Date.parse(r.queried_at)))return false
    // Historical results without a version used three as the stock target.
    const version=r.craftPlanVersion??1
    if(version!==1 && version!==2)return false
    const stockLimit=version===2?5:3
    const minBatch=version===2?2:1
    const planned=Math.min(3-r.priorCount,stockLimit-r.stock)
    if(r.crafted>0){
      if(r.crafted<minBatch)return false
      const proof=r.craftResult
      if(!['verified_success','server_confirmed','reconciled_success'].includes(proof?.status)||!validCraftResult(proof,uid,r.crafted,requestId))return false
      if(proof.before && proof.before.condensed_resin!==r.stock)return false
      if(version===2 || r.reason==='resin_fallback'){
        if(!Number.isSafeInteger(r.resinBefore)||r.resinBefore<120)return false
        if(proof.status==='verified_success'&&proof.before.original_resin!==r.resinBefore)return false
        if(planned===3 && r.resinBefore<180)return r.reason==='resin_fallback' && r.crafted===2
      }
      if(version===2 && r.reason==='material_fallback'){
        if(planned!==3 || r.crafted!==2)return false
        return proof.status!=='verified_success'||Math.min(proof.before.crystal_core,Math.floor(proof.before.mora/100))===2
      }
      return r.reason==='supplement' && r.crafted===planned
    }
    return (r.reason==='history_ready'&&3-r.priorCount<minBatch)||(r.reason==='stock_ready'&&stockLimit-r.stock<minBatch)||['daily_done','points_ready'].includes(r.reason)
  }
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
  if(r.status==='routine_ready')return routineCraftText(r)
  if (r.status === 'reconciled_success') return '上次合成已核实：获得 ' + r.count + ' 个浓缩树脂。\n晶核：' + r.before.crystal_core + ' → ' + r.after.crystal_core + '\n浓缩树脂：' + r.before.condensed_resin + ' → ' + r.after.condensed_resin
  if (r.status === 'server_confirmed') return (r.replayed ? '上次合成已确认：获得 ' : '合成成功：获得 ') + r.count + ' 个浓缩树脂。\n游戏已确认成功，背包数量同步稍有延迟。'
  if (r.status === 'verified_success') return (r.replayed ? '上次合成已确认：获得 ' : '合成成功：获得 ') + r.count + ' 个浓缩树脂。\n原粹树脂：' + r.before.original_resin + ' → ' + r.after.original_resin + '\n晶核：' + r.before.crystal_core + ' → ' + r.after.crystal_core + '\n摩拉：' + r.before.mora + ' → ' + r.after.mora + '\n浓缩树脂：' + r.before.condensed_resin + ' → ' + r.after.condensed_resin
  return r.message || '合成结果暂未确认，请先在游戏内核对；再次发送指令只会核查原请求，不会重复合成。'
}

export function routineCraftText(r){
 if(r.craftPlanVersion===3&&r.crafted===0)return ({stock_ready:'当前已有 '+r.stock+' 个浓缩树脂，空位不足 2 个，跳过合成。',low_resin:'当前树脂 '+r.resinBefore+'，不足 120，跳过合成。',material_shortfall:'当前晶核或摩拉不足以合成 2 个，跳过合成。',recipe_locked:'尚未解锁浓缩树脂配方，跳过合成。'})[r.reason]||'本轮未合成。'
 if(r.reason==='resin_fallback'&&r.crafted===2)return '已合成 2 个 · 消耗 120 树脂 / 2 晶核 / 200 摩拉'
 if(r.crafted>0)return '本次补合 '+r.crafted+' 个 · 消耗 '+(r.crafted*60)+' 树脂 / '+r.crafted+' 晶核 / '+(r.crafted*100)+' 摩拉'
 return ({history_ready:'今日已有已确认的合成记录，本次不再合成。',stock_ready:'当前已有 '+r.stock+' 个浓缩树脂，本次不再合成。',daily_done:'今日委托奖励已领完，本次不再为委托合成。',points_ready:'当前委托领奖进度已足够，本次不再合成。'})[r.reason]||'已有进度已核实，本次未合成。'
}

function validCurrentRoutineCraft(r,uid,count,requestId){
 const b=r.resourcesBefore
 if(count!==3||r.completed!==true||r.priorCount!==0||!Number.isInteger(r.crafted)||r.crafted<0||r.crafted>3||!craftResourceKeys.every(k=>Number.isSafeInteger(b?.[k])&&b[k]>=0)||b.condensed_resin>5||r.stock!==b.condensed_resin||r.resinBefore!==b.original_resin||typeof r.recipeUnlocked!=='boolean'||!/^\d{4}-\d{2}-\d{2}$/.test(r.day||'')||!Number.isFinite(Date.parse(r.queried_at)))return false
 const slots=5-r.stock,planned=Math.min(3,slots),resinCount=Math.floor(b.original_resin/60),materials=Math.min(b.crystal_core,Math.floor(b.mora/100))
 let expected=Math.min(planned,resinCount,materials),reason='supplement'
 if(slots<2){expected=0;reason='stock_ready'}
 else if(!r.recipeUnlocked){expected=0;reason='recipe_locked'}
 else if(b.original_resin<120){expected=0;reason='low_resin'}
 else if(materials<2){expected=0;reason='material_shortfall'}
 else if(expected<planned)reason=resinCount<expected+1?'resin_fallback':'material_fallback'
 if(r.crafted!==expected||r.reason!==reason)return false
 if(!expected)return r.craftResult===undefined
 const proof=r.craftResult
 return ['verified_success','server_confirmed','reconciled_success'].includes(proof?.status)&&validCraftResult(proof,uid,expected,requestId)&&(!proof.before||craftResourceKeys.every(k=>proof.before[k]===b[k]))
}
