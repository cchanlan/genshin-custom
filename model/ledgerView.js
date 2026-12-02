/** Build the ledger view from unmodified official amounts; holdings are a separate source. */
export function ledgerView(data, month) {
  const value = n => Number.isSafeInteger(n) && n >= 0 ? n : null
  const format = n => value(n) === null ? '—' : n.toLocaleString('en-US')
  const m = data?.month_data || {}, d = data?.day_data || {}
  const selected = Number(data?.data_month) || Number(month)
  const colors = ['#81a8e6', '#aa97d8', '#dda0c7', '#d5ab64', '#ae89c6', '#d78e9f', '#8ba687', '#9da8b7']
  const rows = (Array.isArray(m.group_by) ? m.group_by : []).filter(row => value(row.num) !== null && row.num > 0)
    .slice().sort((a, b) => b.num - a.num).map((row, i) => ({ name: String(row.action || '其他'),
      count: format(row.num), percent: Number.isFinite(Number(row.percent)) ? Math.max(0, Math.min(100, Number(row.percent))) : 0,
      color: colors[i % colors.length] }))
  return { available: !!data?.month_data, month: selected, lastMonth: selected === 1 ? 12 : selected - 1,
    date: typeof data?.date === 'string' ? data.date : '', nickname: String(data?.nickname || ''),
    currentGems: format(m.current_primogems), currentMora: format(m.current_mora),
    lastGems: format(m.last_primogems), lastMora: format(m.last_mora),
    todayGems: format(d.current_primogems), todayMora: format(d.current_mora), rows }
}
