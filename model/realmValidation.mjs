export const realmModes=['realm_coin','realm_fetter','realm_resin']
export const realmReasons=['weekly_limit','insufficient_currency','shop_unavailable','goods_changed']
const n=v=>Number.isSafeInteger(v)&&v>=0
export function validRealmResult(v,mode,uid){
 if(!realmModes.includes(mode)||v?.mode!==mode||String(v.uid)!==String(uid)||!n(v.claimed)||!n(v.purchased)||!n(v.mutationRequests)||v.mutationRequests>1)return false
 if(['not_sent','server_rejected','unknown'].includes(v.status))return v.completed===false&&v.claimed===0&&v.purchased===0&&(v.status!=='server_rejected'||Number.isSafeInteger(v.retcode)&&v.retcode!==0)
 if(v.completed!==true)return false
 if(v.status==='empty')return mode!=='realm_resin'&&v.mutationRequests===0&&v.claimed===0&&v.purchased===0
 if(v.status==='skipped')return mode==='realm_resin'&&realmReasons.includes(v.reason)&&v.mutationRequests===0&&v.claimed===0&&v.purchased===0
 const p=v.proof
 if(v.status!=='completed'||v.mutationRequests!==1||p?.retcode!==0)return false
 if(mode==='realm_coin')return v.claimed>0&&v.purchased===0&&n(p.walletBefore)&&n(p.walletAfter)&&p.walletAfter-p.walletBefore===v.claimed&&n(p.resourceBefore?.store_value)&&p.resourceBefore.store_value<=v.claimed&&v.claimed<=p.resourceBefore.store_value+2&&p.resourceAfter?.store_value===0
 if(mode==='realm_fetter')return v.claimed>0&&v.purchased===0&&p.resourceBefore?.store_value===v.claimed&&p.resourceAfter?.store_value===0&&p.resourceBefore?.store_limit===p.resourceAfter?.store_limit
 return v.claimed===0&&v.purchased===1&&p.shopType===1048&&p.goodsId===213102&&p.itemId===107012&&p.cost===1200&&p.echoCount===1&&n(p.walletBefore)&&n(p.walletAfter)&&p.walletBefore-p.walletAfter===1200&&n(p.inventoryBefore)&&p.inventoryAfter===p.inventoryBefore+1&&p.boughtBefore===0&&p.boughtAfter===1
}
export function realmText(v){
 if(v.status==='empty')return v.mode==='realm_coin'?'财瓮暂无可领取宝钱':'暂无可领取的洞天角色好感'
 if(v.status==='skipped')return ({weekly_limit:'本周须臾树脂已兑换，不重复购买',insufficient_currency:'洞天宝钱不足，留待本周下次检查',shop_unavailable:'商店暂不可用，本次未兑换',goods_changed:'树脂货架或价格发生变化，本次未兑换'})[v.reason]
 if(v.status==='completed')return v.mode==='realm_coin'?'已领取 '+v.claimed+' 枚洞天宝钱':v.mode==='realm_fetter'?'已领取 '+v.claimed+' 点洞天好感（非每名角色所得）':'已兑换 1 份须臾树脂 · 消耗 1,200 宝钱 · 道具留在背包'
 if(v.status==='server_rejected')return '游戏明确拒绝本次'+(v.mode==='realm_resin'?'兑换':'领取')+'，未确认任何奖励'
 if(v.status==='not_sent')return v.message||'本次未开始尘歌壶操作'
 return '结果待核实，已停止后续步骤；不会重复领取或扣币'
}

export function safeRealmProof(value){
 if(!value||typeof value!=='object')return undefined
 const out={}
 for(const k of ['retcode','shopType','goodsId','itemId','cost','walletBefore','walletAfter','inventoryBefore','inventoryAfter','boughtBefore','boughtAfter','echoCount'])if(Number.isSafeInteger(value[k]))out[k]=value[k]
 for(const k of ['resourceBefore','resourceAfter'])if(value[k]&&typeof value[k]==='object')out[k]=Object.fromEntries(['store_value','store_limit','next_refresh_time'].filter(f=>Number.isSafeInteger(value[k][f])).map(f=>[f,value[k][f]]))
 return out
}
