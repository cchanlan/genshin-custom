const integer = value => Number.isInteger(value) && value >= 0

export function validDomainRoutineResult(result, uid) {
  if (!result || result.mode !== 'domain' || String(result.uid) !== String(uid) || result.completed !== true) return false
  if (!Number.isInteger(result.domainOrder) || result.domainOrder < 1 || result.domainOrder > 10 ||
    !Number.isInteger(result.dungeonId) || result.dungeonId <= 0) return false
  if (result.status === 'skipped') return result.reason === 'insufficient_condensed_resin' &&
    result.runs === 0 && result.clears === 0 && result.claims === 0 &&
    result.condensed_resin_used === 0 && result.five_star_total === 0
  if (result.status !== 'completed') return false
  return integer(result.runs) && result.runs >= 1 && result.runs <= 5 &&
    result.clears === result.runs && result.claims === result.runs &&
    result.condensed_resin_used === result.claims && integer(result.five_star_total)
}

export function domainRoutineText(result = {}) {
  const name = result.domain?.name || (result.domainOrder ? '图鉴 ' + String(result.domainOrder).padStart(2, '0') : '原神秘境')
  if (result.status === 'skipped') return '当前浓缩树脂为 0，已跳过' + name
  if (result.status === 'completed') {
    const sets = Object.entries(result.five_star_by_set || {}).map(([set, count]) => set + ' ' + count + ' 件').join('、')
    return name + '：已刷取 ' + result.runs + ' 次 · 领取 ' + result.claims + ' 次 · 消耗浓缩树脂 ' +
      result.condensed_resin_used + ' 个 · 五星圣遗物 ' + result.five_star_total + ' 件' + (sets ? '（' + sets + '）' : '')
  }
  return result.message || '原神秘境步骤尚未确认，将在结束时核查原请求，不重复进入或领取。'
}