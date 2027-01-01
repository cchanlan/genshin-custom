export const domainRule = '^#(?:圣遗物秘境|天赋秘境|武器秘境)(?:$|\\s*\\+?\\s*\\d{1,4}(?:\\s*\\+\\s*\\d{1,4})?(?=\\s*$)|\\s*\\+?\\s*(?:椛染之庭|罪祸的终末|虹灵的净土|褪色的剧场|逆悬的冰河|影蚀的遗伤|霜凝的机枢|山风的荆冕|荒废砌造坞|月童的库藏|忘却之峡|太山府|菫色之庭|昏识塔|苍白的遗荣|蕴火的幽墟|无光的深都|荒坠的圣迹|塞西莉亚苗圃|震雷连山密宫|砂流之庭|有顶塔|深潮的余响|深古瞭望所|失落的月庭|妄念的创痕)(?:\\s*\\+\\s*\\d{1,4})?(?=\\s*$))'
// 三条秘境指令（2027-01-01 主人要求）：圣遗物 / 天赋材料 / 武器材料；统一负责出图鉴与刷取。
export const domainMaxCount = 20
export const domainRunHelp = '格式：#圣遗物秘境+编号[+次数]（如 #圣遗物秘境+8、#圣遗物秘境8、#圣遗物秘境8+3）、#天赋秘境+编号（如 #天赋秘境+14、#天赋秘境昏识塔）、#武器秘境+编号（如 #武器秘境+19）。也可以先发 #圣遗物秘境、#天赋秘境、#武器秘境 看图，再直接回复编号或 编号+次数（如 8 或 2+10）。编号：圣遗物秘境 01～10，天赋秘境 11～18，武器秘境 19～26，也支持 dungeonId。不带次数时按当前浓缩树脂数量自动刷取（最多5次）；带次数时先用浓缩树脂，用完再用脆弱树脂（月亮，每次领奖1个、给3倍奖励），开始前按浓缩树脂和脆弱树脂检查是否够次数（浓缩数+脆弱数），不足不会进入秘境。天赋/武器秘境按当天星期只显示今天开放的材料，周日全部开放，请自行上号刷取。'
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

// 材料秘境（2027-01-01 新增，官方 74 点目录里的 MasteryDomain / ForgeryDomain）：
// 11～18 角色天赋材料（精通秘境），19～26 武器突破材料（炼武秘境）。
// icon 是插件本地 resources/img/domainMaterial/<id>.webp，图标对应最高档（哲学 / 五星）。
// days 为该套材料每周开放日（1=周一 … 7=周日），来源为 xhh wiki 秘境页的「概率掉落奖励」轮换表；
// 周日三种全部开放（在渲染时统一标注）。
export const materialDomains = Object.freeze([
  {index:11, name:'忘却之峡', region:'蒙德', pointId:44, dungeonId:4233, tone:'blue', kind:'talent', materials:[
    {id:104303, name:'「自由」的哲学', days:[1,4]}, {id:104306, name:'「抗争」的哲学', days:[2,5]}, {id:104309, name:'「诗文」的哲学', days:[3,6]}]},
  {index:12, name:'太山府', region:'璃月', pointId:131, dungeonId:5265, tone:'gold', kind:'talent', materials:[
    {id:104312, name:'「繁荣」的哲学', days:[1,4]}, {id:104315, name:'「勤劳」的哲学', days:[2,5]}, {id:104318, name:'「黄金」的哲学', days:[3,6]}]},
  {index:13, name:'菫色之庭', region:'稻妻', pointId:310, dungeonId:4423, tone:'violet', kind:'talent', materials:[
    {id:104322, name:'「浮世」的哲学', days:[1,4]}, {id:104325, name:'「风雅」的哲学', days:[2,5]}, {id:104328, name:'「天光」的哲学', days:[3,6]}]},
  {index:14, name:'昏识塔', region:'须弥', pointId:505, dungeonId:4453, tone:'gold', kind:'talent', materials:[
    {id:104331, name:'「诤言」的哲学', days:[1,4]}, {id:104334, name:'「巧思」的哲学', days:[2,5]}, {id:104337, name:'「笃行」的哲学', days:[3,6]}]},
  {index:15, name:'苍白的遗荣', region:'枫丹', pointId:865, dungeonId:4497, tone:'blue', kind:'talent', materials:[
    {id:104340, name:'「公平」的哲学', days:[1,4]}, {id:104343, name:'「正义」的哲学', days:[2,5]}, {id:104346, name:'「秩序」的哲学', days:[3,6]}]},
  {index:16, name:'蕴火的幽墟', region:'纳塔', pointId:1186, dungeonId:4457, tone:'violet', kind:'talent', materials:[
    {id:104349, name:'「角逐」的哲学', days:[1,4]}, {id:104352, name:'「焚燔」的哲学', days:[2,5]}, {id:104355, name:'「纷争」的哲学', days:[3,6]}]},
  {index:17, name:'无光的深都', region:'挪德卡莱', pointId:1690, dungeonId:4662, tone:'gold', kind:'talent', materials:[
    {id:104358, name:'「月光」的哲学', days:[1,4]}, {id:104361, name:'「乐园」的哲学', days:[2,5]}, {id:104364, name:'「浪迹」的哲学', days:[3,6]}]},
  {index:18, name:'荒坠的圣迹', region:'至冬', pointId:2074, dungeonId:4702, tone:'violet', kind:'talent', materials:[
    {id:104367, name:'「慈爱」的哲学', days:[1,4]}, {id:104370, name:'「坚忍」的哲学', days:[2,5]}, {id:104373, name:'「荣光」的哲学', days:[3,6]}]},
  {index:19, name:'塞西莉亚苗圃', region:'蒙德', pointId:50, dungeonId:4333, tone:'blue', kind:'weapon', materials:[
    {id:114004, name:'高塔孤王的碎梦', days:[1,4]}, {id:114008, name:'凛风奔狼的怀乡', days:[2,5]}, {id:114012, name:'狮牙斗士的理想', days:[3,6]}]},
  {index:20, name:'震雷连山密宫', region:'璃月', pointId:135, dungeonId:5225, tone:'gold', kind:'weapon', materials:[
    {id:114016, name:'孤云寒林的神体', days:[1,4]}, {id:114020, name:'雾海云间的转还', days:[2,5]}, {id:114024, name:'漆黑陨铁的一块', days:[3,6]}]},
  {index:21, name:'砂流之庭', region:'稻妻', pointId:368, dungeonId:4363, tone:'violet', kind:'weapon', materials:[
    {id:114028, name:'远海夷地的金枝', days:[1,4]}, {id:114032, name:'鸣神御灵的勇武', days:[2,5]}, {id:114036, name:'今昔剧画之鬼人', days:[3,6]}]},
  {index:22, name:'有顶塔', region:'须弥', pointId:509, dungeonId:4381, tone:'blue', kind:'weapon', materials:[
    {id:114040, name:'谧林涓露的金符', days:[1,4]}, {id:114044, name:'绿洲花园的真谛', days:[2,5]}, {id:114048, name:'烈日威权的旧日', days:[3,6]}]},
  {index:23, name:'深潮的余响', region:'枫丹', pointId:859, dungeonId:4507, tone:'gold', kind:'weapon', materials:[
    {id:114052, name:'悠古弦音的回响', days:[1,4]}, {id:114056, name:'纯圣露滴的真粹', days:[2,5]}, {id:114060, name:'无垢之海的金杯', days:[3,6]}]},
  {index:24, name:'深古瞭望所', region:'纳塔', pointId:1188, dungeonId:4393, tone:'violet', kind:'weapon', materials:[
    {id:114064, name:'贡祭炽心的荣膺', days:[1,4]}, {id:114068, name:'谵妄圣主的神面', days:[2,5]}, {id:114072, name:'神合秘烟的启示', days:[3,6]}]},
  {index:25, name:'失落的月庭', region:'挪德卡莱', pointId:1694, dungeonId:4682, tone:'blue', kind:'weapon', materials:[
    {id:114076, name:'奇巧秘器的真愿', days:[1,4]}, {id:114080, name:'长夜燧火的烈辉', days:[2,5]}, {id:114084, name:'终北遗嗣的煌熠', days:[3,6]}]},
  {index:26, name:'妄念的创痕', region:'至冬', pointId:2106, dungeonId:4718, tone:'gold', kind:'weapon', materials:[
    {id:114088, name:'苍星军势的征服', days:[1,4]}, {id:114092, name:'藏窖灵浆的恣意', days:[2,5]}, {id:114096, name:'凛雪帝皇的辞决', days:[3,6]}]},
])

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

export function materialIconPath(id) {
  const value = Number(id)
  if (!Number.isInteger(value) || value <= 0) return ''
  return `img/domainMaterial/${value}.webp`
}

// 北京时间（UTC+8）的星期：1=周一 … 7=周日。原神每日 04:00 换日，所以按 04:00 顺延。
export function beijingWeekday(date = new Date()) {
  const now = date instanceof Date ? date : new Date(date)
  const shifted = new Date(now.getTime() + 8 * 3600 * 1000 - 4 * 3600 * 1000)
  const day = shifted.getUTCDay()
  return day === 0 ? 7 : day
}

export const weekdayLabels = Object.freeze({1:'周一',2:'周二',3:'周三',4:'周四',5:'周五',6:'周六',7:'周日'})

export function domainData() {
  const artifacts = domainWhitelist.map(domain => ({
    ...domain,
    kind:'artifact',
    kindLabel:'圣遗物',
    number:String(domain.index).padStart(2,'0'),
    sets:domain.sets.map(setId => ({
      id:setId,
      name:domainInventory[setId].name,
      icons:[{...artifactSlots[0], src:artifactIconPath(setId, artifactSlots[0].label)}],
    })),
  }))
  const materials = materialDomains.map(domain => ({
    ...domain,
    number:String(domain.index).padStart(2,'0'),
    kindLabel:domain.kind === 'talent' ? '角色天赋' : '武器突破',
    materials:domain.materials.map(item => ({...item, src:materialIconPath(item.id)})),
  }))
  return {title:'选择秘境',domains:artifacts,materials,
    sections:[
      {key:'artifact', title:'圣遗物秘境', count:artifacts.length, domains:artifacts},
      {key:'talent', title:'天赋材料秘境', count:materials.filter(item => item.kind === 'talent').length, domains:materials.filter(item => item.kind === 'talent')},
      {key:'weapon', title:'武器突破材料秘境', count:materials.filter(item => item.kind === 'weapon').length, domains:materials.filter(item => item.kind === 'weapon')},
    ]}
}

// 三张分图鉴数据。kind = artifact | talent | weapon。
// 天赋/武器图鉴按当天（北京时间）渲染：只画今天能刷的秘境（周一到周六每个秘境只开一套，
// 周一/四=1，周二/五=2，周三/六=3）。周日不渲染材料图鉴，由指令回复文字说明自行上号刷。
export function galleryData(gallery = 'artifact', date = new Date()) {
  if (gallery === 'artifact') {
    const artifacts = domainWhitelist.map(domain => ({
      ...domain,
      kind:'artifact',
      number:String(domain.index).padStart(2,'0'),
      sets:domain.sets.map(setId => ({
        id:setId,
        name:domainInventory[setId].name,
        icons:[{...artifactSlots[0], src:artifactIconPath(setId, artifactSlots[0].label)}],
      })),
    }))
    return {title:'圣遗物秘境', subtitle:'全部开放', sections:[{key:'artifact', title:'圣遗物秘境', count:artifacts.length, domains:artifacts}]}
  }
  const kind = gallery === 'weapon' ? 'weapon' : 'talent'
  const weekday = beijingWeekday(date)
  const today = weekday === 7
  const domains = materialDomains.filter(item => item.kind === kind).map(domain => {
    const materials = domain.materials.map((item, i) => {
      const open = today || item.days.includes(weekday)
      return {...item, open, src:materialIconPath(item.id)}
    })
    const openMaterials = materials.filter(item => item.open)
    return {
      ...domain,
      // 2027-01-01：QQ 群图片审核会卡「深潮的余响」这张图（发送超时），图鉴卡片改显示「*潮的余响」；指令匹配仍用原名
      name: domain.name === '深潮的余响' ? '*潮的余响' : domain.name,
      number:String(domain.index).padStart(2,'0'),
      kindLabel:kind === 'talent' ? '角色天赋' : '武器突破',
      open: openMaterials.length > 0,
      materials: openMaterials,
    }
  }).filter(domain => domain.open)
  const title = kind === 'talent' ? '天赋材料秘境' : '武器突破材料秘境'
  const subtitle = today ? '周日 · 全部开放（每种材料带编号）' : weekdayLabels[weekday] + ' · 今日开放'
  return {title, subtitle, weekday, today, kind, sections:[{key:kind, title, count:domains.length, domains}], materials:domains.flatMap(d => d.materials.map(m => ({...m, domainName:d.name, domainIndex:d.index})))}
}

export function domainText() {
  const lines = domainWhitelist.map(domain => {
    const sets = domain.sets.map(id => domainInventory[id].name).join(' / ')
    return String(domain.index).padStart(2,'0')+' '+domain.name+'（'+domain.region+'）\n'+sets
  })
  const talent = materialDomains.filter(item => item.kind === 'talent')
  const weapon = materialDomains.filter(item => item.kind === 'weapon')
  const materialLine = item => String(item.index).padStart(2,'0')+' '+item.name+'（'+item.region+'）\n'+item.materials.map(m => m.name).join(' / ')
  return '秘境图鉴 · 圣遗物 10 个 / 天赋材料 8 个 / 武器材料 8 个\n\n'+
    '【圣遗物副本】\n'+lines.join('\n\n')+
    '\n\n【角色天赋材料】\n'+talent.map(materialLine).join('\n\n')+
    '\n\n【武器突破材料】\n'+weapon.map(materialLine).join('\n\n')+
    '\n\n发送 #圣遗物秘境、#天赋秘境、#武器秘境 可查看按当天轮换渲染的图鉴。'
}

const allDomains = () => [
  ...domainWhitelist.map(item => ({...item, kind:'artifact'})),
  ...materialDomains,
]

export function findDomainByRef(ref) {
  const raw = String(ref || '').trim()
  if (!raw) return null
  const value = Number(raw)
  const domains = allDomains()
  const byName = domains.find(item => item.name === raw)
  const domain = Number.isInteger(value)
    ? (domains.find(item => item.index === value) || domains.find(item => item.dungeonId === value))
    : byName
  return domain ? {...domain,order:domain.index,point_id:domain.pointId,dungeon_id:domain.dungeonId} : null
}

const galleryLabels = Object.freeze({artifact:'圣遗物秘境',talent:'天赋秘境',weapon:'武器秘境'})

export function sundayText(kind = 'talent') {
  return '今天是周日，' + (kind === 'weapon' ? '武器突破材料' : '天赋材料') + '秘境全都可以打，请自行上号刷。'
}

// 材料秘境周日三种全部开放，图鉴不出图、不代刷。
function isMaterialSunday(domain, date) {
  return (domain.kind === 'talent' || domain.kind === 'weapon') && beijingWeekday(date) === 7
}

function buildRunCommand(domain, count, date) {
  if (isMaterialSunday(domain, date)) return { action:'sunday', kind:domain.kind }
  return { action:'run', domain, count }
}

export function parseDomainReply(message = '', date = new Date()) {
  const text = String(message || '').trim().replaceAll('：', ':')
  const match = /^(\d{1,4})(?:\s*\+\s*(\d{1,4}))?$/.exec(text)
  if (!match) return null
  const domain = findDomainByRef(match[1])
  if (!domain) return { action:'invalid', message:'秘境编号不在白名单中。'+domainRunHelp }
  const count = match[2] === undefined ? null : Number(match[2])
  if (count !== null && (count < 1 || count > domainMaxCount)) return { action:'invalid', message:'次数须为1～'+domainMaxCount+'的整数。'+domainRunHelp }
  return buildRunCommand(domain, count, date)
}

export function parseDomainCommand(message = '', date = new Date()) {
  const text = String(message).trim()
  const head = /^#(圣遗物秘境|天赋秘境|武器秘境)(.*)$/.exec(text)
  if (!head) return { action:'invalid', message:domainRunHelp }
  const gallery = head[1] === '圣遗物秘境' ? 'artifact' : head[1] === '天赋秘境' ? 'talent' : 'weapon'
  const rest = head[2].trim()
  if (!rest) {
    if ((gallery === 'talent' || gallery === 'weapon') && beijingWeekday(date) === 7) return { action:'sunday', kind:gallery }
    return { action:'gallery', gallery }
  }
  const match = /^\+?\s*(\d{1,4}|[\u4e00-\u9fa5「」·]{2,12})(?:\s*\+\s*(\d{1,4}))?$/.exec(rest)
  if (!match) return { action:'invalid', message:domainRunHelp }
  const domain = findDomainByRef(match[1])
  if (!domain) return { action:'invalid', message:'秘境编号不在白名单中。'+domainRunHelp }
  const domainKind = domain.kind || 'artifact'
  if (domainKind !== gallery) return { action:'invalid', message:'「'+domain.name+'」属于'+(galleryLabels[domainKind] || '圣遗物秘境')+'，请发送 #'+(galleryLabels[domainKind] || '圣遗物秘境')+'+'+domain.index+'。' }
  const count = match[2] === undefined ? null : Number(match[2])
  if (count !== null && (count < 1 || count > domainMaxCount)) return { action:'invalid', message:'次数须为1～'+domainMaxCount+'的整数。'+domainRunHelp }
  return buildRunCommand(domain, count, date)
}

export function domainRunText(result = {}) {
  if (result?.completed === true) {
    const sets = Object.entries(result.five_star_by_set || {}).map(([name, count]) => name + ' ' + count + ' 件').join('；')
    const originalPoints = Number(result.original_resin_spent ?? (Number(result.original_resin_used) || 0) * 20) || 0
    const fragileUsed = Number(result.fragile_resin_used) || 0
    const resinText = '消耗浓缩树脂 ' + (result.condensed_resin_used ?? result.claims ?? 0) + ' 个' + (originalPoints ? '、原粹树脂 ' + originalPoints + ' 点' : '') + (fragileUsed ? '、脆弱树脂 ' + fragileUsed + ' 个' : '')
    const isArtifact = !result.domain?.kind || result.domain.kind === 'artifact' && !result.domain?.materials
    const head = '原神秘境完成：' + (result.domain?.name || '白名单秘境') + ' · ' + result.claims + '/' + result.runs + ' 次通关并领取，' + resinText + '。'
    if (isArtifact) return head + '\n五星圣遗物 ' + (result.five_star_total ?? 0) + ' 件' + (sets ? '（' + sets + '）' : '') + '。'
    const materials = Array.isArray(result.materials) ? result.materials : []
    const materialText = materials.map(item => item.name + ' ×' + item.count).join('、')
    return head + (materialText ? '\n材料：' + materialText + '。' : '')
  }
  return result?.message || '原神秘境暂未完成，请在游戏内核对；本次不会自动重试。'
}
