export function pruneEntries(map, isExpired) {
  let removed = 0
  for (const [key, value] of map) {
    if (isExpired(value, key)) {
      map.delete(key)
      removed++
    }
  }
  return removed
}

export function trimMap(map, maxSize) {
  const limit = Math.max(0, Math.floor(Number(maxSize) || 0))
  while (map.size > limit) map.delete(map.keys().next().value)
  return map.size
}

export function setBoundedEntry(map, key, value, maxSize) {
  map.delete(key)
  map.set(key, value)
  trimMap(map, maxSize)
  return value
}
