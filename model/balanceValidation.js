export const BALANCE_TTL = 3600000
export function validBalanceTime(value, now = Date.now(), maxAge = Infinity) {
  const at = Date.parse(value)
  return Number.isFinite(at) && at >= Date.UTC(2020, 0, 1) && at <= now + 60000 && now - at <= maxAge
}
export function validResourceBalances(result, uid, names, options = {}) {
  return result?.completed === true && String(result.uid) === String(uid) &&
    validBalanceTime(result.queried_at, options.now ?? Date.now(), options.maxAge ?? Infinity) &&
    names.every(name => Number.isSafeInteger(result.balances?.[name]) && result.balances[name] >= 0)
}
export function validStarRailCache(record, uid, identity, now = Date.now()) {
  if (record?.identity !== identity || String(record.uid) !== String(uid) || String(record.value?.uid) !== String(uid) ||
      record.value?.available !== true || !Number.isFinite(record.at) || record.at < Date.UTC(2020, 0, 1) || record.at > now + 60000 || now - record.at >= BALANCE_TTL) return false
  const number = value => typeof value === 'string' && /^(?:0|[1-9]\d{0,2}(?:,\d{3})*|[1-9]\d*)$/.test(value) && Number.isSafeInteger(Number(value.replaceAll(',', ''))) ? Number(value.replaceAll(',', '')) : NaN
  const jade = number(record.value.stellarJade), normal = number(record.value.normalPass), special = number(record.value.specialPass)
  return [jade, normal, special].every(n => Number.isSafeInteger(n) && n >= 0) &&
    number(record.value.gemWishes) === Math.floor(jade / 160) && number(record.value.wishes) === Math.floor(jade / 160) + special
}
