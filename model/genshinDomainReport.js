import {domainInventory, artifactIconPath, materialIconPath, materialDomains} from './genshinDomain.js'

const setTones = {15046:'violet', 15045:'teal'}

export function domainSubstatTone(prop='') {
  const name = String(prop)
  if (name.includes('暴击伤害')) return 'cdmg'
  if (name.includes('暴击率')) return 'crit'
  if (name.includes('元素精通')) return 'em'
  if (name.includes('元素充能效率')) return 'er'
  if (name.includes('攻击力')) return 'atk'
  if (name.includes('生命值')) return 'hp'
  if (name.includes('防御力')) return 'def'
  return 'other'
}

// 新掉落的五星可能是 3 条已生效 + 1 条预定，也可能原生 4 条。
// 不按位置猜测：只在原始 ID 能唯一对应且没有冲突时标注 +4。
function pendingSubstatId(artifact) {
  const active = artifact.raw_append_ids, pending = artifact.raw_definite_ids
  if (!Array.isArray(active) || active.length !== 3 || !Array.isArray(pending) || pending.length !== 1) return null
  const ids = [...active, ...pending].map(Number)
  if (!ids.every(id => Number.isSafeInteger(id) && id > 0) || new Set(ids).size !== 4) return null
  if (Number(artifact.level) >= 5 || !Array.isArray(artifact.substats)) return null
  const expected = ids[3]
  return artifact.substats.filter(row => Number(row?.id) === expected).length === 1 ? expected : null
}

function reportArtifact(artifact) {
  const setId = Number(artifact.set_id)
  const showCrit = setId !== 15045 && artifact.set !== '天之美赐'
  const pendingId = pendingSubstatId(artifact)
  const mainTone = domainSubstatTone(artifact.main?.prop)
  return {
    setId,
    setName:artifact.set || domainInventory[setId]?.name || '未知套装',
    name:artifact.name || '未知圣遗物',
    slot:artifact.slot || '未知部位',
    rarity:Number(artifact.rarity) || 5,
    level:Number(artifact.level) || 0,
    tone:setTones[setId] || 'blue',
    icon:artifactIconPath(setId, artifact.slot),
    main:{prop:artifact.main?.prop || '未知主词条', text:artifact.main?.text || '-',
      className:showCrit && ['crit','cdmg'].includes(mainTone) ? mainTone : ''},
    substats:Array.from({length:4}, (_, index) => {
      const substat = artifact.substats?.[index]
      if (!substat) return {empty:true, prop:'', text:'', className:'other'}
      const pending = pendingId !== null && Number(substat.id) === pendingId
      const tone = domainSubstatTone(substat.prop)
      const className = pending ? 'pending' : !showCrit && ['crit','cdmg'].includes(tone) ? 'other' : tone
      return {empty:false, prop:substat.prop || '未知词条', text:substat.text || '-', className, pending}
    }),
  }
}

// 材料秘境（天赋 / 武器突破）：只统计道具栏里出现的材料数量，没有五星圣遗物。
const materialNames = new Map(materialDomains.flatMap(domain => domain.materials.map(item => [String(item.id), item.name])))
export function buildMaterialDropReport(record = {}) {
  const items = Array.isArray(record.materials) ? record.materials : []
  const total = items.reduce((sum, item) => sum + (Number(item.count) || 0), 0)
  const date = String(record.generated_at || '').slice(0, 10)
  const domain = record.domain || {name:'未知秘境',dungeon_id:0}
  const kind = domain.kind === 'talent' ? '角色天赋材料' : domain.kind === 'weapon' ? '武器突破材料' : '材料秘境'
  return {
    uid:record.uid || '-',
    domain,title:domain.name || '原神秘境副本',
    runs:Number(record.runs) || 0,
    clears:Number(record.clears) || 0,
    claims:Number(record.claims) || 0,
    condensed:Number(record.condensed_resin_used) || 0,
    original:Number(record.original_resin_used) || 0,
    originalPoints:Number(record.original_resin_spent ?? (Number(record.original_resin_used) || 0) * 20) || 0,
    fragile:Number(record.fragile_resin_used) || 0,
    total,
    date,
    kind,
    isMaterial:true,
    summary:items.map(item => ({
      id:Number(item.id) || 0,
      name:materialNames.get(String(item.id)) || item.name || '材料',
      count:Number(item.count) || 0,
      percentage:total ? Math.round((Number(item.count) || 0) * 100 / total) : 0,
      icon:materialIconPath(item.id),
      tone:'blue',
    })),
    closing:(Number(record.claims) || 0)+' 次领取均成功'+(date?' · '+date:''),
  }
}

export function buildDomainDropReport(record = {}) {
  if (record?.domain?.kind) return buildMaterialDropReport(record)
  const all = Array.isArray(record.artifacts) ? record.artifacts : []
  const artifacts = all.filter(item => Number(item.rarity) === 5)
  const runCount = Math.max(0, Number(record.runs) || 0, ...artifacts.map(item => Number(item.run) || 0))
  const byRun = Array.from({length:runCount}, (_, index) => {
    const number = index + 1
    const items = artifacts.filter(item => Number(item.run) === number).map(reportArtifact)
    return {number, items, count:items.length}
  })

  const counts = new Map()
  for (const [name, count] of Object.entries(record.five_star_by_set || {})) counts.set(name, Number(count) || 0)
  for (const artifact of artifacts) {
    const name = reportArtifact(artifact).setName
    if (!counts.has(name)) counts.set(name, artifacts.filter(item => item.set === name).length)
  }
  const total = artifacts.length
  const summary = [...counts.entries()].map(([name, count]) => {
    const set = artifacts.find(item => item.set === name)
    const setId = Number(set?.set_id) || 0
    return {id:setId,name,count,percentage:total?Math.round(count*100/total):0,tone:setTones[setId]||'blue',icon:setId?artifactIconPath(setId,'生之花'):''}
  })

  const date = String(record.generated_at || '').slice(0, 10)
  const domain = record.domain || {name:'未知秘境',dungeon_id:0}
  const title = domain.name || '原神秘境副本'
  return {
    uid:record.uid || '-',
    domain,title,
    runs:runCount,
    clears:Number(record.clears) || 0,
    claims:Number(record.claims) || 0,
    condensed:Number(record.condensed_resin_used) || 0,
    original:Number(record.original_resin_used) || 0,
    originalPoints:Number(record.original_resin_spent ?? (Number(record.original_resin_used) || 0) * 20) || 0,
    fragile:Number(record.fragile_resin_used) || 0,
    total,
    date,
    byRun,
    summary,
    source:'官服回包 StoreItemChangeNotify(21789) · 4 星圣遗物已过滤',
    closing:(Number(record.claims) || 0)+' 次领取均成功'+(date?' · '+date:''),
  }
}
