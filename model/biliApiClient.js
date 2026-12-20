// Public client: no protocol signing, private keys or local worker paths.
export async function runBiliApiSession(options) {
  if (options.signal?.aborted) return { completed: false, code: 'cancelled', message: '已取消本次登录。' }
  const { getBalanceConfig } = await import('./balanceConfig.js')
  const { runBalanceSession } = await import('./balanceTransport.js')
  const { apiUrl } = getBalanceConfig()
  if (!apiUrl) return { completed: false, message: '当前机器人尚未配置游戏 API，请联系管理员。' }
  return runBalanceSession({ ...options, apiUrl, channel: 'bilibili_pc' })
}
