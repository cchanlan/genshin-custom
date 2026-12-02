/** Preserve exact monthly income before legacy ledger formatting mutates it. */
export function ledgerSrView(data, month, now = new Date()) {
  const value = n => Number.isSafeInteger(n) && n >= 0 ? n : null
  const format = n => value(n) === null ? '—' : n.toLocaleString('en-US')
  const raw = Number(data?.data_month || month)
  const selected = raw > 10000 ? raw % 100 : raw
  const current = now.getMonth() + 1
  const year = raw > 10000 ? Math.floor(raw / 100) : now.getFullYear() - (selected > current ? 1 : 0)
  const m = data?.month_data || {}, d = data?.day_data || {}
  const names = { other: '其他', adventure_reward: '冒险奖励', space_reward: '周期积分奖励',
    daily_reward: '每日活跃', abyss_reward: '忘却之庭奖励', mail_reward: '邮件奖励', event_reward: '活动奖励', combat_reward: '战斗奖励' }
  const colors = ['#81a8e6', '#aa97d8', '#dda0c7', '#d5ab64', '#ae89c6', '#d78e9f', '#8ba687', '#9da8b7']
  const rows = (Array.isArray(m.group_by) ? m.group_by : []).filter(row => value(row.num) !== null && row.num > 0)
    .slice().sort((a, b) => b.num - a.num).map((row, i) => ({
      name: String(row.action_name || names[row.action] || '其他'), count: format(row.num),
      percent: Number.isFinite(Number(row.percent)) ? Math.max(0, Math.min(100, Number(row.percent))) : 0,
      color: colors[i % colors.length] }))
  return { available: !!data?.month_data, month: selected, lastMonth: selected === 1 ? 12 : selected - 1,
    period: `${year}年${selected}月`, isCurrent: year === now.getFullYear() && selected === current,
    nickname: String(data?.nickname || ''), currentGems: format(m.current_hcoin), lastGems: format(m.last_hcoin),
    currentTickets: format(m.current_rails_pass), lastTickets: format(m.last_rails_pass),
    todayGems: format(d.current_hcoin), todayTickets: format(d.current_rails_pass),
    gemWishes: value(m.current_hcoin) === null ? '—' : format(Math.floor(m.current_hcoin / 160)), rows }
}
