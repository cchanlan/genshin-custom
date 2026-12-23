import {domainInventory, artifactIconPath} from './genshinDomain.js'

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

function reportArtifact(artifact) {
  const setId = Number(artifact.set_id)
  return {
    setId,
    setName:artifact.set || domainInventory[setId]?.name || '未知套装',
    name:artifact.name || '未知圣遗物',
    slot:artifact.slot || '未知部位',
    rarity:Number(artifact.rarity) || 5,
    level:Number(artifact.level) || 0,
    tone:setTones[setId] || 'blue',
    icon:artifactIconPath(setId, artifact.slot),
    main:{prop:artifact.main?.prop || '未知主词条', text:artifact.main?.text || '-'},
    substats:Array.from({length:4}, (_, index) => {
      const substat = artifact.substats?.[index]
      if (!substat) return {empty:true, prop:'', text:'', className:'other'}
      return {empty:false, prop:substat.prop || '未知词条', text:substat.text || '-', className:domainSubstatTone(substat.prop)}
    }),
  }
}

export function buildDomainDropReport(record = {}) {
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
    total,
    date,
    byRun,
    summary,
    source:'官服回包 StoreItemChangeNotify(21789) · 4 星圣遗物已过滤',
    closing:(Number(record.claims) || 0)+' 次领取均成功'+(date?' · '+date:''),
  }
}
