import { getBalanceConfig, setBalanceConfig } from './model/balanceConfig.js'
export function supportGuoba() {
  return {
    pluginInfo: { name: 'genshin-custom', title: 'Genshin 原神功能', author: 'cchanlan', isV3: true, isV2: false,
      description: '原神札记与余额查询设置', icon: 'mdi:star-four-points-outline' },
    configInfo: {
      schemas: [{ field: 'apiUrl', label: '余额API地址', component: 'Input',
        bottomHelpMessage: '填写服务提供者的HTTPS地址；留空关闭余额查询，仍可查看札记。', componentProps: { placeholder: 'https://你的API域名' } }],
      getConfigData() { return getBalanceConfig() },
      setConfigData(data, { Result }) {
        try { setBalanceConfig(data); return Result.ok({}, '保存成功，下次查询生效') }
        catch { return Result.error('地址无效，请填写HTTPS或WSS地址；本机和局域网可用HTTP') }
      }
    }
  }
}
