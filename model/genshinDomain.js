export const domainRule = '^#原神秘境(?:$|\\s*\\+?\\s*\\d{1,4}(?:\\s*\\+\\s*\\d{1,4})?$)'
export const domainMaxCount = 20
export const domainRunHelp = '格式：#原神秘境+秘境编号[+次数]，例如 #原神秘境+8、#原神秘境8、#原神秘境2+10。也可以先发 #原神秘境 看图，再直接回复秘境编号或 编号+次数（如 8 或 2+10）。秘境编号填图鉴中的 01～10，也支持 dungeonId。不带次数时按当前浓缩树脂数量自动刷取（最多5次）；带次数时先用浓缩树脂，用完再用脆弱树脂（月亮，每次领奖1个、给3倍奖励），开始前按浓缩树脂和脆弱树脂检查是否够次数（浓缩数+脆弱数），不足不会进入秘境。'
export const domainPickTimeoutSeconds = 60
export const domainPickPrompt = '请在1分钟内选择秘境编号，或者发送取消来取消此次秘境任务。'
export const domainPickTimeoutText = '1分钟内未选择秘境编号，已取消此次秘境任务。'
export const domainPickCancelText = '已取消此次秘境任务。'

// 小火花图鉴（xhh-TL）圣遗物部位编号：
// 1=空之杯，2=死之羽，3=理之冠，4=生之花，5=时之沙。
export const artifactSlots = Object.freeze([
  {key:'flower', label:'生之花', short:'花', code:'4'},
  {key:'plume', label:'死之羽', short:'羽', code:'2'},
  {key:'sands', label:'时之沙', short:'沙', code:'5'},
  {key:'goblet', label:'空之杯', short:'杯', code:'1'},
  {key:'circlet', label:'理之冠', short:'冠', code:'3'},
])

export const artifactSlotCodes = Object.freeze({'生之花':'4','死之羽':'2','时之沙':'5','空之杯':'1','理之冠':'3'})

export const domainInventory = Object.freeze({
  15020:{name:'绝缘之旗印'},15019:{name:'追忆之注连'},15031:{name:'逐影猎人'},15032:{name:'黄金剧团'},
  15038:{name:'黑曜秘典'},15037:{name:'烬城勇者绘卷'},15035:{name:'谐律异想断章'},15036:{name:'未竟的遐思'},
  15048:{name:'炉火融炼之心'},15047:{name:'血红之证'},15049:{name:'肇史之遗'},15050:{name:'遥天奉翠华引'},
  15041:{name:'穹境示现之夜'},15042:{name:'纺月的夜歌'},15046:{name:'影中沉凝的幻灭'},15045:{name:'天之美赐'},
  15039:{name:'长夜之誓'},15040:{name:'深廊终曲'},15043:{name:'晨星与月的晓歌'},15044:{name:'风起之日'},
})

export const domainWhitelist = Object.freeze([
  {index:1, name:'椛染之庭', region:'稻妻', pointId:361, dungeonId:5203, tone:'violet', sets:[15020,15019]},
  {index:2, name:'罪祸的终末', region:'枫丹', pointId:982, dungeonId:4483, tone:'blue', sets:[15031,15032]},
  {index:3, name:'虹灵的净土', region:'纳塔', pointId:1190, dungeonId:5021, tone:'gold', sets:[15038,15037]},
  {index:4, name:'褪色的剧场', region:'枫丹', pointId:1151, dungeonId:4513, tone:'violet', sets:[15035,15036]},
  {index:5, name:'逆悬的冰河', region:'至冬', pointId:2075, dungeonId:4706, tone:'blue', sets:[15048,15047]},
  {index:6, name:'影蚀的遗伤', region:'至冬', pointId:2364, dungeonId:4722, tone:'violet', sets:[15049,15050]},
  {index:7, name:'霜凝的机枢', region:'挪德卡莱', pointId:1692, dungeonId:4668, tone:'blue', sets:[15041,15042]},
  {index:8, name:'山风的荆冕', region:'蒙德', pointId:2003, dungeonId:4690, tone:'gold', sets:[15046,15045]},
  {index:9, name:'荒废砌造坞', region:'纳塔', pointId:1473, dungeonId:5025, tone:'blue', sets:[15039,15040]},
  {index:10, name:'月童的库藏', region:'挪德卡莱', pointId:1811, dungeonId:4686, tone:'violet', sets:[15043,15044]},
])

export function artifactIconPath(setId, slot) {
  const id = Number(setId)
  const code = typeof slot === 'number' ? artifactSlots.find(item => Number(item.code) === slot)?.code : artifactSlotCodes[String(slot || '').trim()]
  if (!Number.isInteger(id) || id <= 0 || !code) return ''
  return `img/artifact/UI_RelicIcon_${id}_${code}.webp`
}

export function domainData() {
  const domains = domainWhitelist.map(domain => ({
    ...domain,
    number:String(domain.index).padStart(2,'0'),
    sets:domain.sets.map(setId => ({
      id:setId,
      name:domainInventory[setId].name,
      icons:[{...artifactSlots[0], src:artifactIconPath(setId, artifactSlots[0].label)}],
    })),
  }))
  return {title:'选择秘境',domains}
}

export function domainText() {
  const lines = domainWhitelist.map(domain => {
    const sets = domain.sets.map(id => domainInventory[id].name).join(' / ')
    return String(domain.index).padStart(2,'0')+' '+domain.name+'（'+domain.region+'）\n'+sets
  })
  return '#原神秘境 · 白名单 10 个圣遗物副本\n\n'+lines.join('\n\n')+'\n\n每个副本展示两套圣遗物套装代表图标；不登录游戏，不消耗树脂。'
}


export function findDomainByRef(ref) {
  const value = Number(String(ref || '').trim())
  if (!Number.isInteger(value)) return null
  const domain = domainWhitelist.find(item => item.index === value) || domainWhitelist.find(item => item.dungeonId === value)
  return domain ? {...domain,order:domain.index,point_id:domain.pointId,dungeon_id:domain.dungeonId} : null
}

export function parseDomainReply(message = '') {
  const text = String(message || '').trim().replaceAll('：', ':')
  const match = /^(\d{1,4})(?:\s*\+\s*(\d{1,4}))?$/.exec(text)
  if (!match) return null
  const domain = findDomainByRef(match[1])
  if (!domain) return { action:'invalid', message:'秘境编号不在白名单中。'+domainRunHelp }
  const count = match[2] === undefined ? null : Number(match[2])
  if (count !== null && (count < 1 || count > domainMaxCount)) return { action:'invalid', message:'次数须为1～'+domainMaxCount+'的整数。'+domainRunHelp }
  return { action:'run', domain, count }
}
export function parseDomainCommand(message = '') {
  const text = String(message).trim()
  if (text === '#原神秘境') return {action:'guide'}
  const match = /^#原神秘境\s*\+?\s*(\d{1,4})(?:\s*\+\s*(\d{1,4}))?$/.exec(text)
  if (!match) return {action:'invalid',message:domainRunHelp}
  const domain = findDomainByRef(match[1])
  if (!domain) return {action:'invalid',message:'秘境编号不在白名单中。'+domainRunHelp}
  const count = match[2] === undefined ? null : Number(match[2])
  if (count !== null && (count < 1 || count > domainMaxCount)) return {action:'invalid',message:'次数须为1～'+domainMaxCount+'的整数。'+domainRunHelp}
  return {action:'run',domain,count}
}

export function domainRunText(result = {}) {
  if (result?.completed === true) {
    const sets = Object.entries(result.five_star_by_set || {}).map(([name, count]) => name + ' ' + count + ' 件').join('；')
    const originalPoints = Number(result.original_resin_spent ?? (Number(result.original_resin_used) || 0) * 20) || 0
    const fragileUsed = Number(result.fragile_resin_used) || 0
    const resinText = '消耗浓缩树脂 ' + (result.condensed_resin_used ?? result.claims ?? 0) + ' 个' + (originalPoints ? '、原粹树脂 ' + originalPoints + ' 点' : '') + (fragileUsed ? '、脆弱树脂 ' + fragileUsed + ' 个' : '')
    return '原神秘境完成：' + (result.domain?.name || '白名单秘境') + ' · ' + result.claims + '/' + result.runs + ' 次通关并领取，' + resinText + '。\n五星圣遗物 ' + (result.five_star_total ?? 0) + ' 件' + (sets ? '（' + sets + '）' : '') + '。'
  }
  return result?.message || '原神秘境暂未完成，请在游戏内核对；本次不会自动重试。'
}
