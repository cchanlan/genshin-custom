import { getBalanceConfig, setBalanceConfig } from './model/balanceConfig.js'
export function supportGuoba() {
  return {
    pluginInfo: { name: 'genshin-custom', title: 'Genshin 原神功能', author: 'cchanlan', isV3: true, isV2: false,
      description: '原神札记与余额查询设置', icon: 'mdi:star-four-points-outline' },
    configInfo: {
      schemas: [{ field: 'apiUrl', label: '余额API地址', component: 'Input',
        bottomHelpMessage: '填写服务提供者的HTTPS地址；留空关闭余额查询，仍可查看札记。', componentProps: { placeholder: 'https://你的API域名' } },
        { field:'fallbackApiUrl',label:'游戏服务备用地址',component:'Input',bottomHelpMessage:'主入口无法建立连接时使用。内置IPv6入口通过TLS加密，需要机器人主机支持IPv6；留空停用备用。',componentProps:{placeholder:'http://cchanlan.dpdns.org:2536/genshin-api/v1/tunnel'} },
        { field:'cfPreferredIps',label:'Cloudflare优选IP',component:'Input',bottomHelpMessage:'仅用于内置Cloudflare主入口；逗号或空格分隔IPv4/IPv6，自动测速、缓存与故障切换。留空自动，填 off 关闭。',componentProps:{placeholder:'留空自动；例如 172.64.155.209, 198.41.192.7'} }],
      getConfigData() { return getBalanceConfig() },
      setConfigData(data, { Result }) {
        try { setBalanceConfig(data); return Result.ok({}, '保存成功，下次查询生效') }
        catch { return Result.error('地址无效，请填写HTTPS或WSS地址；本机、局域网及内置加密IPv6入口可用HTTP') }
      }
    }
  }
}
