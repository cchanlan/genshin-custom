import { getBalanceConfig, setBalanceConfig } from './model/balanceConfig.js'
import { getCardConfig, setCardConfig } from './model/cardConfig.js'

export function supportGuoba() {
  return {
    pluginInfo: {
      name: 'genshin-custom',
      title: 'Genshin 原神功能',
      author: 'cchanlan',
      isV3: true,
      isV2: false,
      description: '原神札记、余额与资料卡查询设置',
      icon: 'mdi:star-four-points-outline',
    },
    configInfo: {
      schemas: [
        {
          field: 'apiUrl',
          label: '余额API地址',
          component: 'Input',
          bottomHelpMessage: '填写服务提供者的HTTPS地址；留空关闭余额查询，仍可查看札记。',
          componentProps: { placeholder: 'https://你的API域名' },
        },
        {
          field: 'fallbackApiUrl',
          label: '游戏服务备用地址',
          component: 'Input',
          bottomHelpMessage: '主入口无法建立连接时使用。内置IPv6入口通过TLS加密，需要机器人主机支持IPv6；留空停用备用。',
          componentProps: { placeholder: 'http://cchanlan.dpdns.org:2536/genshin-api/v1/tunnel' },
        },
        {
          field: 'cfPreferredIps',
          label: 'Cloudflare优选IP',
          component: 'Input',
          bottomHelpMessage: '仅用于内置Cloudflare主入口；逗号或空格分隔IPv4/IPv6，自动测速、缓存与故障切换。留空自动，填 off 关闭。',
          componentProps: { placeholder: '留空自动；例如 172.64.155.209, 198.41.192.7' },
        },
        {
          field: 'panelApiUrl',
          label: '卡片面板服务地址',
          component: 'Input',
          bottomHelpMessage: '供 #卡片 查询公开资料与角色展柜；默认连接同机 6874 的原神社交面板服务。',
          componentProps: { placeholder: 'http://127.0.0.1:6874' },
        },
      ],
      getConfigData() {
        return { ...getBalanceConfig(), panelApiUrl: getCardConfig().apiUrl }
      },
      setConfigData(data, { Result }) {
        try {
          setBalanceConfig(data)
          setCardConfig({ apiUrl: data.panelApiUrl })
          return Result.ok({}, '保存成功，下次查询生效')
        } catch {
          return Result.error('地址无效：余额服务需使用HTTPS或WSS，卡片面板服务需使用HTTP或HTTPS且不能带账号、查询串或片段')
        }
      },
    },
  }
}
