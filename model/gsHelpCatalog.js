// One catalog supplies the image, plain-text fallback, README and legacy help data.
export const helpGroups = [
  {
    "id": "daily",
    "title": "日常 · 树脂与奖励",
    "subtitle": "先绑定本人账号，再开始今日旅程",
    "tone": "blue",
    "entries": [
      {
        "command": "#原石 / *星琼",
        "description": "原石、星琼有缓存时只读旧余额；B服扫码账号读取游戏内余额，不提供米游社札记/月历",
        "aliases": "原石＝札记；星琼也可用 #星琼 / #星铁星琼",
        "rules": [
          "ledger.ledger"
        ],
        "samples": [
          "#原石",
          "#札记",
          "札记",
          "*星琼",
          "#星琼",
          "星琼",
          "#星铁星琼",
          "#原石11月",
          "#札记十一月",
          "*星琼11月"
        ],
        "tag": ""
      },
      {
        "command": "#更新原石 / *更新星琼",
        "description": "重新登录读取最新余额；B服扫码账号更新游戏内余额，米游社札记/月历仍不可用",
        "aliases": "星铁也可用 #星铁更新星琼；更新可能使在线游戏下线",
        "rules": [
          "ledger.ledger"
        ],
        "samples": [
          "#更新原石",
          "*更新星琼",
          "#星铁更新星琼"
        ],
        "tag": "本人登录"
      },
      {
        "command": "#原石统计 / *星琼统计",
        "description": "查看已保存的年度收入统计",
        "aliases": "原石可换“札记”；星琼可加“星铁”",
        "rules": [
          "ledger.ledgerCount"
        ],
        "samples": [
          "#原石统计",
          "#札记统计",
          "札记统计",
          "*星琼统计",
          "#星琼统计",
          "#星铁星琼统计"
        ],
        "tag": ""
      },
      {
        "command": "#去年原石统计 / *今年星琼统计",
        "description": "按去年、今年或指定年份查看收入",
        "aliases": "年份示例：#2026年原石统计",
        "rules": [
          "ledger.ledgerCountHistory"
        ],
        "samples": [
          "#去年原石统计",
          "#今年札记统计",
          "#2026年原石统计",
          "*今年星琼统计",
          "#去年星铁星琼统计"
        ],
        "tag": ""
      },
      {
        "command": "#合成体力+3",
        "description": "按数量合成浓缩；每个需60树脂、1晶核、100摩拉",
        "aliases": "数量1～5；也可 #合成体力3 / #合成体力 3",
        "rules": [
          "resinCraft.craft"
        ],
        "samples": [
          "#合成体力+3",
          "#合成体力3",
          "#合成体力 3"
        ],
        "tag": "本人登录"
      },
      {
        "command": "#原神一条龙",
        "description": "官服 / B服均可：每次重查合成 → 到期派遣领取重派 → 委托 → 纪行任务经验 → 邮件附件 → 洞天宝钱/好感 → 周树脂 → 余额；普通约2～3分钟",
        "aliases": "需当前机器人已注册原神 API Token；B服先发送 #B服扫码登录；满180合3、满120合2\n库存3→再合2、库存2→再合3；周树脂限1份",
        "rules": [
          "genshinRoutine.routine"
        ],
        "samples": [
          "#原神一条龙"
        ],
        "tag": "本人登录"
      },
      {
        "command": "#原神一条龙秘境+8",
        "description": "带原神秘境的一条龙：先发 #原神一条龙秘境 出秘境图，请在1分钟内回复编号后再开始，超时或其他文字会立即取消；也可直接 #原神一条龙秘境+8。同一次登录，邮件后按浓缩树脂自动刷",
        "aliases": "需当前机器人已注册原神 API Token；秘境编号填图鉴01～10或dungeonId；官服/B服均可（B服需先 #B服扫码登录）；带秘境预计约5～8分钟，普通约2～3分钟",
        "rules": [
          "genshinRoutine.routine"
        ],
        "samples": [
          "#原神一条龙秘境+8",
          "#原神一条龙秘境+4690",
          "#开启自动+08:00+原神一条龙秘境+8"
        ],
        "tag": "官服/B服"
      },
      {
        "command": "#开启自动+08:00+原神一条龙",
        "description": "每日北京时间定时执行；首次从下个指定时间开始",
        "aliases": "兼容“原神自动一条龙”；加号可省略",
        "rules": [
          "genshinRoutine.routine"
        ],
        "samples": [
          "#开启自动+08:00+原神一条龙",
          "#开启自动08:00原神一条龙",
          "#开启自动+08:00+原神自动一条龙",
          "#开启自动08:00原神自动一条龙"
        ],
        "tag": "本人登录"
      },
      {
        "command": "#关闭自动原神一条龙",
        "description": "关闭自动；可带原时间，正在执行的步骤先核实",
        "aliases": "例：#关闭自动+08:00+原神自动一条龙",
        "rules": [
          "genshinRoutine.routine"
        ],
        "samples": [
          "#关闭自动原神一条龙",
          "#关闭自动原神自动一条龙",
          "#关闭自动+08:00+原神一条龙",
          "#关闭自动08:00原神自动一条龙"
        ],
        "tag": ""
      },
      {
        "command": "#原神一条龙状态",
        "description": "查看开启状态、下次执行时间与最近报告",
        "aliases": "任务记录和定时设置在重启后保留",
        "rules": [
          "genshinRoutine.routine"
        ],
        "samples": [
          "#原神一条龙状态"
        ],
        "tag": ""
      }
    ]
  },
  {
    "id": "account",
    "title": "账号 · UID与登录",
    "subtitle": "原神 / 星铁 / 绝区零可分别绑定",
    "tone": "violet",
    "entries": [
      {
        "command": "#绑定uid你的UID",
        "description": "绑定当前游戏UID；只绑UID不等于已登录",
        "aliases": "支持三游戏前缀；也可先 #绑定uid 再按提示发UID",
        "rules": [
          "user.bingUid"
        ],
        "samples": [
          "#绑定uid100000001",
          "#绑定100000001",
          "#原神绑定uid100000001",
          "#星铁绑定uid100000001",
          "#绝区零绑定uid10000001"
        ],
        "tag": ""
      },
      {
        "command": "#uid / #uid2",
        "description": "显示UID列表，或按序号选择账号",
        "aliases": "也可 #我的uid；支持三游戏前缀",
        "rules": [
          "user.showUid"
        ],
        "samples": [
          "#uid",
          "#uid2",
          "#我的uid",
          "#星铁uid",
          "#绝区零我的uid2"
        ],
        "tag": ""
      },
      {
        "command": "#删除uid2 / #解绑uid2",
        "description": "按 #uid 列表序号解绑UID，序号必须填写",
        "aliases": "删除＝解绑；支持空格、加号及三游戏前缀",
        "rules": [
          "user.delUid"
        ],
        "samples": [
          "#删除uid2",
          "#解绑uid2",
          "#删除uid+2",
          "#星铁删除uid2",
          "#绝区零解绑uid1"
        ],
        "tag": ""
      },
      {
        "command": "#B服扫码登录",
        "description": "在触发本指令的私聊或QQ群发送二维码，用B站App本人确认B服渠道授权",
        "aliases": "也可 #原神B服扫码登录；添加或重扫用 #重新B服扫码登录；QQ频道暂不开放；群二维码对群成员可见",
        "rules": [
          "biliPcLogin.start"
        ],
        "samples": [
          "#B服扫码登录",
          "#原神B服扫码登录",
          "#重新B服扫码登录",
          "#原神重新B服扫码登录"
        ],
        "tag": "本人扫码"
      },
      {
        "command": "#取消B服扫码登录",
        "description": "停止当前触发会话的B服扫码轮询",
        "aliases": "仅停止发起本次二维码的私聊或群聊会话",
        "rules": [
          "biliPcLogin.cancel"
        ],
        "samples": [
          "#取消B服扫码登录"
        ],
        "tag": ""
      },
      {
        "command": "#原神令牌注册+Token",
        "description": "主人私聊机器人绑定原神 API Token；首次注册自动绑定当前 Bot",
        "aliases": "一条龙与一条龙秘境需要 Token；群里发 Token 会泄露，必须私聊；没有 Token 请加群 972915804 找群主；仅主人",
        "rules": [
          "genshinToken.register"
        ],
        "samples": [
          "#原神令牌注册+gsb_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
        ],
        "tag": "私聊注册"
      },
      {
        "command": "#原神令牌状态",
        "description": "核实当前 Bot 的令牌绑定、权限和有效期",
        "aliases": "主人私聊可核对令牌 ID 和前缀",
        "rules": [
          "genshinToken.status"
        ],
        "samples": [
          "#原神令牌状态"
        ],
        "tag": ""
      },
      {
        "command": "#原神令牌解绑",
        "description": "主人私聊清除本机保存的原神 API Token；服务端绑定保留",
        "aliases": "重新发送 #原神令牌注册+原Token 可恢复",
        "rules": [
          "genshinToken.unbind"
        ],
        "samples": [
          "#原神令牌解绑"
        ],
        "tag": "私聊"
      },
      {
        "command": "#绑定Cookie",
        "description": "按提示私聊发送本人米游社Cookie完成绑定",
        "aliases": "Cookie / ck，不区分大小写",
        "rules": [
          "user.bingCk"
        ],
        "samples": [
          "#绑定Cookie",
          "#绑定ck",
          "#绑定CK"
        ],
        "tag": "私聊"
      },
      {
        "command": "#我的ck",
        "description": "私聊查看当前绑定的本人Cookie",
        "aliases": "可加原神 / 星铁 / 绝区零前缀",
        "rules": [
          "user.myCk"
        ],
        "samples": [
          "#我的ck",
          "#原神我的Cookie",
          "#星铁我的ck",
          "#绝区零我的ck"
        ],
        "tag": "私聊"
      },
      {
        "command": "#删除Cookie",
        "description": "删除当前游戏对应的Cookie绑定",
        "aliases": "Cookie可换ck；支持三游戏前缀",
        "rules": [
          "user.delCk"
        ],
        "samples": [
          "#删除Cookie",
          "#删除ck",
          "#星铁删除ck",
          "#绝区零删除Cookie"
        ],
        "tag": ""
      },
      {
        "command": "#检查ck状态 / #我的ck状态",
        "description": "检查Cookie绑定状态",
        "aliases": "也可 #检查ck / #ck状态；Cookie写法兼容",
        "rules": [
          "user.checkCkStatus"
        ],
        "samples": [
          "#检查ck状态",
          "#我的ck状态",
          "#检查ck",
          "#ck状态",
          "#检查Cookie状态"
        ],
        "tag": ""
      },
      {
        "command": "#Cookie代码",
        "description": "获取浏览器Cookie提取代码",
        "aliases": "也可 #ck代码；登录米游社后使用",
        "rules": [
          "user.ckCode"
        ],
        "samples": [
          "#Cookie代码",
          "#ck代码"
        ],
        "tag": ""
      },
      {
        "command": "#绑定用户",
        "description": "按回复流程关联主账号与子账号",
        "aliases": "绑定主/子用户；用户＝账户＝账号；接受绑定按提示发送",
        "rules": [
          "user.bindNoteUser"
        ],
        "samples": [
          "#绑定用户",
          "#绑定主用户[42]",
          "#绑定子账号",
          "#接受绑定子用户[42][VERIFY]"
        ],
        "tag": ""
      },
      {
        "command": "#解除绑定子用户",
        "description": "解除已关联的主账号或子账号，需写明“主 / 子”",
        "aliases": "删除绑定 / 取消绑定 / 解除绑定 / 解绑 / 删除 / 取消",
        "rules": [
          "user.bindNoteUser"
        ],
        "samples": [
          "#解除绑定子用户",
          "#删除绑定主用户",
          "#取消绑定子账户",
          "#解绑主账号",
          "#删除子用户",
          "#取消主用户"
        ],
        "tag": ""
      }
    ]
  },
  {
    "id": "roles",
    "title": "角色 · 探索与挑战",
    "subtitle": "部分查询可在指令后附UID",
    "tone": "blue",
    "entries": [
      {
        "command": "#角色卡片",
        "description": "查看原神角色卡片",
        "aliases": "也可 #角色3 / 角色",
        "rules": [
          "role.roleCard"
        ],
        "samples": [
          "#角色卡片",
          "#角色3",
          "角色"
        ],
        "tag": ""
      },
      {
        "command": "#卡片",
        "description": "查看原神社交资料卡与角色展柜",
        "aliases": "默认查自己；#卡片 @成员 查对方；#卡片 102515702 优先查指定 UID；忽略机器人自身的 @",
        "rules": [
          "accountCard.card"
        ],
        "samples": [
          "#卡片",
          "#卡片 102515702"
        ],
        "tag": "面板查询"
      },
      {
        "command": "#原神圣牌交换",
        "description": "查询本群已绑定米游社 Cookie 的账号，寻找双方可互补的圣牌",
        "aliases": "指定想要的牌：#原神圣牌交换 女皇；每种留一张，不登录游戏；没有双向匹配时列可求赠群友",
        "rules": [
          "holyCardExchange.exchange"
        ],
        "samples": [
          "#原神圣牌交换",
          "#原神圣牌交换 女皇"
        ],
        "tag": "本群匹配"
      },
      {
        "command": "#原神圣牌交换 联系 1 查询码",
        "description": "重新查询双方圣牌数量，再艾特本次结果第1位群友",
        "aliases": "按查询图填写序号和6位查询码；结果保留10分钟；查询本身不会自动艾特",
        "rules": [
          "holyCardExchange.exchange"
        ],
        "samples": [
          "#原神圣牌交换 联系 1 A1B2C3"
        ],
        "tag": ""
      },
      {
        "command": "#原神圣牌交换 第2页",
        "description": "查看自己在当前群的圣牌交换查询结果下一页",
        "aliases": "页码按查询图提示填写；查询结果保留10分钟",
        "rules": [
          "holyCardExchange.exchange"
        ],
        "samples": [
          "#原神圣牌交换 第2页"
        ],
        "tag": ""
      },
      {
        "command": "#原神圣牌交换 参与 / 退出",
        "description": "加入或退出当前群的圣牌交换匹配",
        "aliases": "默认参与；退出不影响账号绑定；各群独立保存",
        "rules": [
          "holyCardExchange.exchange"
        ],
        "samples": [
          "#原神圣牌交换 参与",
          "#原神圣牌交换 退出"
        ],
        "tag": ""
      },
      {
        "command": "#星铁角色列表",
        "description": "查看星铁角色、等级、星魂、光锥与遗器",
        "aliases": "也可 #星铁角色；后面可加UID",
        "rules": [
          "role.srRoleList"
        ],
        "samples": [
          "#星铁角色列表",
          "#星铁角色",
          "#星铁角色 100000001"
        ],
        "tag": ""
      },
      {
        "command": "#武器 / #五星武器",
        "description": "查看武器持有与培养情况",
        "aliases": "五星 / 四星 / 5星 / 4星筛选；可加UID",
        "rules": [
          "role.weapon"
        ],
        "samples": [
          "#武器",
          "#五星武器",
          "#四星武器",
          "#5星武器",
          "#4星武器"
        ],
        "tag": ""
      },
      {
        "command": "#探索 / #探险",
        "description": "查看地区探索、宝箱、神瞳、供奉等",
        "aliases": "宝箱 / 成就 / 尘歌壶 / 家园 / 声望 / 探险度 / 探索度",
        "rules": [
          "role.roleExplore"
        ],
        "samples": [
          "#探索",
          "#探险",
          "#宝箱",
          "#成就",
          "#尘歌壶",
          "#家园",
          "#声望",
          "#探险度",
          "#探索度"
        ],
        "tag": ""
      },
      {
        "command": "*探索 / #星铁探索",
        "description": "查看星铁各世界探索与累计战利品",
        "aliases": "后面可加星铁UID",
        "rules": [
          "role.srExplore"
        ],
        "samples": [
          "*探索",
          "#星铁探索",
          "#星铁探索 100000001"
        ],
        "tag": ""
      },
      {
        "command": "#深渊 / #上期深渊",
        "description": "查看深境螺旋记录与指定期数",
        "aliases": "深渊＝深境＝深境螺旋；上期 / 往期 / 本期",
        "rules": [
          "role.abyss"
        ],
        "samples": [
          "#深渊",
          "#上期深渊",
          "#往期深境",
          "#本期深境螺旋"
        ],
        "tag": ""
      },
      {
        "command": "#深渊十二层 / #上期深渊12层",
        "description": "查看第9～12层详细记录",
        "aliases": "深渊 / 深境 / 深境螺旋；第9～12层，数字或中文均可",
        "rules": [
          "role.abyssFloor"
        ],
        "samples": [
          "#深渊十二层",
          "#深境第12层",
          "#上期深渊12层",
          "#往期深境十一层",
          "#本期深境螺旋九层"
        ],
        "tag": ""
      },
      {
        "command": "#剧诗 / #幻想真境剧诗",
        "description": "查看幻想真境剧诗战绩",
        "aliases": "",
        "rules": [
          "role.combat"
        ],
        "samples": [
          "#剧诗",
          "#幻想真境剧诗"
        ],
        "tag": ""
      },
      {
        "command": "#绝区零邦布",
        "description": "查看邦布持有情况",
        "aliases": "绝区零可简写绝区；邦布＝人偶",
        "rules": [
          "buddy.note"
        ],
        "samples": [
          "#绝区零邦布",
          "#绝区人偶"
        ],
        "tag": ""
      },
      {
        "command": "#查询地方传奇 / #更新地方传奇",
        "description": "查看本人地方传奇Boss图片和三枚徽章进度；查询读取缓存，更新重新登录游戏",
        "aliases": "首次查询或更新可能使在线游戏下线；仅国服官服",
        "rules": [
          "localLegend.query"
        ],
        "samples": [
          "#查询地方传奇",
          "#更新地方传奇"
        ],
        "tag": "本人登录"
      },
      {
        "command": "#地方传奇帮助",
        "description": "查看地方传奇查询、更新与登录说明",
        "aliases": "",
        "rules": [
          "localLegend.help"
        ],
        "samples": [
          "#地方传奇帮助"
        ],
        "tag": ""
      }
    ]
  },
  {
    "id": "growth",
    "title": "养成 · 材料与攻略",
    "subtitle": "把示例角色换成你要查询的角色",
    "tone": "violet",
    "entries": [
      {
        "command": "#刻晴突破 / #刻晴素材",
        "description": "查询角色或武器培养材料",
        "aliases": "突破 / 材料 / 素材 / 培养；支持星铁前缀",
        "rules": [
          "material.material"
        ],
        "samples": [
          "#刻晴突破",
          "#刻晴材料",
          "#刻晴素材",
          "#刻晴培养",
          "#星铁克拉拉素材"
        ],
        "tag": ""
      },
      {
        "command": "#刻晴养成81 90 9 9 9",
        "description": "计算角色、武器与天赋目标等级所需材料",
        "aliases": "养成＝计算；空格或中英文逗号分隔",
        "rules": [
          "calculator.Calculator"
        ],
        "samples": [
          "#刻晴养成81 90 9 9 9",
          "#刻晴计算81,90,9,9,9"
        ],
        "tag": ""
      },
      {
        "command": "#星铁克拉拉养成75 80 6 9 9 9",
        "description": "星铁参数：角色 / 光锥 / 普攻 / 战技 / 终结技 / 天赋",
        "aliases": "同样支持“计算”和逗号分隔",
        "rules": [
          "calculator.Calculator"
        ],
        "samples": [
          "#星铁克拉拉养成75 80 6 9 9 9",
          "#星铁克拉拉计算75，80，6，9，9，9"
        ],
        "tag": ""
      },
      {
        "command": "#圣遗物秘境 / #天赋秘境 / #武器秘境 / #天赋秘境+14",
        "description": "三条指令分别查看三张秘境图鉴：圣遗物秘境（10个副本，全部开放）、天赋秘境（8个材料秘境）、武器秘境（8个材料秘境），共26个秘境；天赋/武器按当天星期只渲染今天开放的材料；出图后请在1分钟内回复编号或 编号+次数，超时或其他文字会立即取消，也可直接发送 #圣遗物秘境+8、#圣遗物秘境8、#天赋秘境昏识塔+3、#武器秘境19 等；周日天赋/武器不发图鉴，直接提示全都可以打、请自行上号刷",
        "aliases": "裸指令不登录、不消耗树脂；刷取填对应图鉴中的编号（圣遗物01～10、天赋11～18、武器19～26）或秘境名或dungeonId，官服/B服均可（B服需先 #B服扫码登录）；不带次数按当前浓缩树脂数量自动刷取（最多5次），没有浓缩则不会进入秘境；带次数先用浓缩树脂，用完再用脆弱树脂（月亮，每次领奖1个、给3倍奖励），开始前按浓缩树脂和脆弱树脂检查是否够次数（浓缩数+脆弱数），不足不进入秘境；周日天赋/武器秘境不代刷",
        "rules": [
          "genshinDomain.domain"
        ],
        "samples": [
          "#圣遗物秘境",
          "#圣遗物秘境+8",
          "#圣遗物秘境8",
          "#圣遗物秘境+4690",
          "#圣遗物秘境2+10",
          "#天赋秘境",
          "#天赋秘境+14",
          "#天赋秘境昏识塔",
          "#天赋秘境昏识塔+3",
          "#武器秘境",
          "#武器秘境19"
        ],
        "tag": "刷取需登录"
      },
      {
        "command": "#尘歌壶模数12345678901",
        "description": "查询10～15位摹本模数的材料需求",
        "aliases": "模数 / 养成 / 养成计算 后接编号",
        "rules": [
          "calculator.Blueprint"
        ],
        "samples": [
          "#尘歌壶模数12345678901",
          "#尘歌壶养成12345678901",
          "#尘歌壶养成计算12345678901"
        ],
        "tag": ""
      },
      {
        "command": "#刻晴攻略 / #刻晴攻略4",
        "description": "查询角色攻略；数字1～7选择来源",
        "aliases": "水主/火主/冰主也可查攻略；加“更新”刷新，例如 #更新刻晴攻略4",
        "rules": [
          "strategy.strategy"
        ],
        "samples": [
          "#刻晴攻略",
          "#刻晴攻略4",
          "#更新刻晴攻略4",
          "#水主攻略",
          "#火主攻略",
          "#冰主攻略",
          "#更新冰主攻略1"
        ],
        "tag": ""
      },
      {
        "command": "#设置默认攻略4",
        "description": "切换默认攻略来源（1～7）",
        "aliases": "西风 / 观测枢 / 派蒙 / 姜姜 / 曉K / 坤易 / 婧枫",
        "rules": [
          "strategy.strategy_setting"
        ],
        "samples": [
          "#设置默认攻略1",
          "#设置默认攻略4",
          "#设置默认攻略7"
        ],
        "tag": ""
      },
      {
        "command": "#刻晴别名",
        "description": "查看角色已有昵称与别名",
        "aliases": "别名＝昵称；星铁示例 #星铁克拉拉别名",
        "rules": [
          "abbrSet.abbrList"
        ],
        "samples": [
          "#刻晴别名",
          "#刻晴昵称",
          "#星铁克拉拉别名"
        ],
        "tag": ""
      },
      {
        "command": "#设置刻晴别名",
        "description": "发送后按提示输入新别名，多项用空格分隔",
        "aliases": "设置＝配置；别名＝昵称；支持星铁前缀",
        "rules": [
          "abbrSet.abbr"
        ],
        "samples": [
          "#设置刻晴别名",
          "#配置刻晴昵称",
          "#星铁设置克拉拉别名"
        ],
        "tag": "按配置授权"
      },
      {
        "command": "#删除别名昵称",
        "description": "删除已配置的别名",
        "aliases": "别名＝昵称；支持星铁前缀",
        "rules": [
          "abbrSet.delAbbr"
        ],
        "samples": [
          "#删除别名龟龟",
          "#删除昵称龟龟",
          "#星铁删除别名小克"
        ],
        "tag": "按配置授权"
      }
    ]
  },
  {
    "id": "gacha",
    "title": "记录 · 祈愿与跃迁",
    "subtitle": "原神查看与导入；星铁保留分池完整明细、统计与导出",
    "tone": "blue",
    "entries": [
      {
        "command": "#角色记录 / #武器记录",
        "description": "查看原神指定卡池的抽卡记录或分析",
        "aliases": "抽卡 / 抽奖 / 角色 / 武器 / 集录 / 常驻 / up / 新手 / 光锥",
        "rules": [
          "gcLog.getLog"
        ],
        "samples": [
          "#抽卡记录",
          "#抽奖祈愿",
          "#角色记录",
          "#武器记录",
          "#集录记录",
          "#常驻记录",
          "#up分析",
          "#新手记录",
          "#光锥记录"
        ],
        "tag": ""
      },
      {
        "command": "#角色联动记录 / #光锥联动记录",
        "description": "查看联动池记录；星铁可用 #星铁全部光锥记录 查看该池完整明细",
        "aliases": "记录＝祈愿＝分析；武器联动也支持",
        "rules": [
          "gcLog.getLog"
        ],
        "samples": [
          "#角色联动记录",
          "#武器联动记录",
          "#光锥联动记录",
          "#全部角色记录",
          "#全部记录",
          "#星铁全部光锥记录"
        ],
        "tag": ""
      },
      {
        "command": "#角色池统计 / #武器池统计",
        "description": "按卡池汇总抽卡数据",
        "aliases": "抽卡 / 抽奖 / 角色 / 武器 / 集录 / 常驻 / up / 新手 / 光锥",
        "rules": [
          "gcLog.logCount"
        ],
        "samples": [
          "#角色池统计",
          "#角色统计",
          "#武器池统计",
          "#抽卡统计",
          "#集录统计",
          "#常驻统计",
          "#up统计",
          "#新手统计",
          "#星铁光锥统计"
        ],
        "tag": ""
      },
      {
        "command": "#导入记录",
        "description": "发送后上传JSON记录文件，或提供文件链接",
        "aliases": "可加原神；群内使用“强制导入记录”；星铁文件导入由小火花提供",
        "rules": [
          "gcLog.logJson"
        ],
        "samples": [
          "#导入记录",
          "#导入记录json",
          "#原神导入记录",
          "#强制导入记录"
        ],
        "tag": "建议私聊"
      },
      {
        "command": "#导出记录v4",
        "description": "导出UIGF记录；默认v4，也支持v2",
        "aliases": "可加原神 / 星铁；群内使用“强制导出记录”",
        "rules": [
          "gcLog.exportLog"
        ],
        "samples": [
          "#导出记录",
          "#导出记录v2",
          "#导出记录jsonv4",
          "#星铁导出记录",
          "#强制导出记录"
        ],
        "tag": "建议私聊"
      },
      {
        "command": "#设置全量更新抽卡记录开",
        "description": "切换记录全量获取方式",
        "aliases": "更新＝获取；抽卡＝祈愿；开/关或on/off",
        "rules": [
          "gcLog.setFetchFullLog"
        ],
        "samples": [
          "#设置全量更新抽卡记录开",
          "#设置全量更新抽卡记录关",
          "#设置全量获取祈愿记录 on"
        ],
        "tag": ""
      },
      {
        "command": "私聊发送抽卡记录链接",
        "description": "导入本人的原神记录链接；星铁链接使用小火花",
        "aliases": "也可使用上方JSON导入，保留历史数据",
        "rules": [
          "gcLog.logUrl"
        ],
        "samples": [
          "https://example.invalid/?authkey=EXAMPLE"
        ],
        "tag": "链接识别"
      }
    ]
  },
  {
    "id": "news",
    "title": "资讯 · 公告与兑换",
    "subtitle": "跨游戏前缀按功能选择",
    "tone": "violet",
    "entries": [
      {
        "command": "#公告 / #资讯 / #活动",
        "description": "查看最新列表，后加编号查看内容",
        "aliases": "如 #公告2；支持“列表”及原神/星铁等游戏前缀",
        "rules": [
          "mysNews.news"
        ],
        "samples": [
          "#公告",
          "#资讯",
          "#活动",
          "#公告列表",
          "#公告2",
          "#星铁资讯",
          "#绝区零活动"
        ],
        "tag": ""
      },
      {
        "command": "#米游社七七 / #mys七七",
        "description": "搜索米游社帖子",
        "aliases": "直接发送米游社原神帖子链接也可解析",
        "rules": [
          "mysNews.mysSearch",
          "mysNews.mysUrl"
        ],
        "samples": [
          "#米游社七七",
          "#mys七七",
          "https://www.miyoushe.com/ys/article/123"
        ],
        "tag": ""
      },
      {
        "command": "#原石预估 / #星琼盘点",
        "description": "查看版本资源预估与盘点",
        "aliases": "预估＝盘点；原神/原石、星铁/星琼、崩三/水晶、绝区/菲林",
        "rules": [
          "mysNews.mysEstimate"
        ],
        "samples": [
          "#原石预估",
          "#星琼盘点",
          "#原神预估",
          "#星铁预估",
          "#崩三盘点",
          "#水晶预估",
          "#绝区零盘点",
          "#菲林预估"
        ],
        "tag": ""
      },
      {
        "command": "#开启公告推送 / #关闭资讯推送",
        "description": "设置本群的公告或资讯推送",
        "aliases": "开启/关闭 × 公告/资讯；可加游戏前缀",
        "rules": [
          "mysNews.setPush"
        ],
        "samples": [
          "#开启公告推送",
          "#关闭公告推送",
          "#开启资讯推送",
          "#关闭资讯推送",
          "#星铁开启公告推送"
        ],
        "tag": "群管理"
      },
      {
        "command": "#原神开启到期活动预警推送",
        "description": "设置到期活动提醒",
        "aliases": "原神/星铁 × 开启/关闭；“预警”“推送”可省略",
        "rules": [
          "mysNews.setActivityPush"
        ],
        "samples": [
          "#原神开启到期活动预警推送",
          "#原神关闭到期活动",
          "#星铁开启到期活动推送"
        ],
        "tag": "群管理"
      },
      {
        "command": "#兑换码 / #星铁前瞻兑换码",
        "description": "获取对应游戏兑换码",
        "aliases": "直播＝前瞻；原神/星铁/崩铁/崩三/崩坏三/崩坏3/绝区零",
        "rules": [
          "exchange.getCode"
        ],
        "samples": [
          "#兑换码",
          "#原神直播兑换码",
          "#星铁前瞻兑换码",
          "#崩铁兑换码",
          "#崩三兑换码",
          "#崩坏三兑换码",
          "#崩坏3兑换码",
          "#绝区零兑换码",
          "*兑换码"
        ],
        "tag": ""
      },
      {
        "command": "#兑换码使用 兑换码",
        "description": "向本人当前UID使用指定兑换码",
        "aliases": "也可 #cdk-u 兑换码；原神/星铁/绝区零前缀",
        "rules": [
          "exchange.useCode"
        ],
        "samples": [
          "#兑换码使用 EXAMPLE",
          "#cdk-u EXAMPLE",
          "#星铁兑换码使用 EXAMPLE",
          "#绝区零cdk-u EXAMPLE"
        ],
        "tag": ""
      }
    ]
  },
  {
    "id": "extra",
    "title": "玩法 · 七圣与留影",
    "subtitle": "模拟抽卡不会消耗真实游戏资源",
    "tone": "blue",
    "entries": [
      {
        "command": "#十连 / #十连武器 / #十连常驻",
        "description": "模拟抽卡；单抽可用 #单抽",
        "aliases": "也可 #10连 / #抽卡；角色池支持1、2、3",
        "rules": [
          "gacha.gacha"
        ],
        "samples": [
          "#十连",
          "#十连武器",
          "#十连常驻",
          "#单抽",
          "#10连",
          "#抽卡",
          "#十连1",
          "#十连2",
          "#十连3"
        ],
        "tag": ""
      },
      {
        "command": "#定轨",
        "description": "切换模拟武器池定轨；重复发送切换下一把或取消",
        "aliases": "仅模拟抽卡使用，切换会清零模拟命定值",
        "rules": [
          "gacha.weaponBing"
        ],
        "samples": [
          "#定轨"
        ],
        "tag": ""
      },
      {
        "command": "#七圣查询卡组列表",
        "description": "查看牌组列表，后加序号查看牌组",
        "aliases": "七圣召唤 / 牌组 / 卡组 写法兼容",
        "rules": [
          "sevenSaints.deckIndex"
        ],
        "samples": [
          "#七圣查询卡组列表",
          "#七圣查询卡组1",
          "#七圣召唤查询牌组列表"
        ],
        "tag": ""
      },
      {
        "command": "#七圣查询角色牌",
        "description": "查看七圣角色或行动牌列表",
        "aliases": "角色/行动可省略；也可带“卡”“列表”",
        "rules": [
          "sevenSaints.deck_cards"
        ],
        "samples": [
          "#七圣查询角色牌",
          "#七圣查询行动卡牌列表",
          "#七圣召唤查询牌列表"
        ],
        "tag": ""
      },
      {
        "command": "#留影 / #生日卡",
        "description": "领取角色生日留影",
        "aliases": "留影叙佳期 / 角色生日 / 领生日卡 / 领角色生日卡",
        "rules": [
          "takeBirthdayPhoto.birthdaystar"
        ],
        "samples": [
          "#留影",
          "#留影叙佳期",
          "#生日卡",
          "#角色生日",
          "#领生日卡",
          "#领角色生日卡"
        ],
        "tag": ""
      }
    ]
  },
  {
    "id": "billing",
    "title": "账单 · 充值与消费",
    "subtitle": "需当前本人UID及有效查询链接",
    "tone": "violet",
    "entries": [
      {
        "command": "#充值记录 / #消费统计",
        "description": "查看当前UID已保存的充值与消费数据",
        "aliases": "充值/消费 × 记录/统计",
        "rules": [
          "payLog.payLog"
        ],
        "samples": [
          "#充值记录",
          "#充值统计",
          "#消费记录",
          "#消费统计"
        ],
        "tag": ""
      },
      {
        "command": "#更新充值统计",
        "description": "使用已保存的查询凭据刷新账单",
        "aliases": "更新 + 充值/消费 + 记录/统计",
        "rules": [
          "payLog.updatePayLog"
        ],
        "samples": [
          "#更新充值记录",
          "#更新充值统计",
          "#更新消费记录",
          "#更新消费统计"
        ],
        "tag": ""
      },
      {
        "command": "私聊发送游戏账单查询链接",
        "description": "识别米游社反馈、账单或用户中心查询链接",
        "aliases": "按消息提示操作；链接必须属于当前账号",
        "rules": [
          "payLog.getAuthKey"
        ],
        "samples": [
          "https://example.invalid/user-game-search",
          "https://example.invalid/bill-record-user",
          "https://example.invalid/customer-claim",
          "https://example.invalid/player-log",
          "https://user.mihoyo.com/"
        ],
        "tag": "链接识别"
      }
    ]
  },
  {
    "id": "admin",
    "title": "管理 · 机器人主人",
    "subtitle": "以下功能沿用原有主人权限",
    "tone": "gold",
    "entries": [
      {
        "command": "#原神分发发令牌@群友",
        "description": "主人签发永久原神 API Token，并私聊发给被 @ 的群友；群里不显示 Token",
        "aliases": "签发默认权限为一条龙 + 一条龙秘境；私聊失败时令牌改发主人；首次注册绑定一个 Bot，可在管理台吊销",
        "rules": [
          "genshinToken.issue"
        ],
        "samples": [
          "#原神分发发令牌 @群友 备注",
          "#原神分发发令牌@群友"
        ],
        "tag": "仅主人"
      },
      {
        "command": "#原神令牌列表",
        "description": "主人私聊查看已签发的原神 API Token 列表",
        "aliases": "只显示前缀、绑定 Bot、权限和状态，不显示完整 Token",
        "rules": [
          "genshinToken.list"
        ],
        "samples": [
          "#原神令牌列表"
        ],
        "tag": "仅主人"
      },
      {
        "command": "#原神令牌吊销 t_1234abcd",
        "description": "主人私聊吊销一枚原神 API Token，吊销后立刻失效",
        "aliases": "令牌 ID 可在管理台或 #原神令牌列表 查看",
        "rules": [
          "genshinToken.revoke"
        ],
        "samples": [
          "#原神令牌吊销 t_1234abcd"
        ],
        "tag": "仅主人"
      },
      {
        "command": "#原石任务 / #星琼任务",
        "description": "保存已绑定账号的札记或开拓月历数据",
        "aliases": "星琼也可用 #星铁星琼任务",
        "rules": [
          "ledger.ledgerTask"
        ],
        "samples": [
          "#原石任务",
          "#星琼任务",
          "#星铁星琼任务"
        ],
        "tag": "仅主人"
      },
      {
        "command": "#原神推送公告 / #星铁推送资讯",
        "description": "手动触发游戏公告或资讯推送",
        "aliases": "支持已有游戏前缀",
        "rules": [
          "mysNews.mysNewsTask"
        ],
        "samples": [
          "#原神推送公告",
          "#星铁推送资讯",
          "#绝区零推送公告"
        ],
        "tag": "仅主人"
      },
      {
        "command": "#配置ck",
        "description": "配置公共查询Cookie",
        "aliases": "也可 #配置Cookie / #配置公共查询ck",
        "rules": [
          "setPubCk.setPubCk"
        ],
        "samples": [
          "#配置ck",
          "#配置Cookie",
          "#配置公共查询ck"
        ],
        "tag": "仅主人"
      },
      {
        "command": "#使用用户ck / #使用全部ck",
        "description": "将用户Cookie纳入公共查询池",
        "aliases": "",
        "rules": [
          "setPubCk.setUserCk"
        ],
        "samples": [
          "#使用用户ck",
          "#使用全部ck"
        ],
        "tag": "仅主人"
      },
      {
        "command": "#用户统计",
        "description": "查看用户绑定数量等统计",
        "aliases": "",
        "rules": [
          "userAdmin.userAdmin"
        ],
        "samples": [
          "#用户统计"
        ],
        "tag": "仅主人"
      },
      {
        "command": "#刷新用户缓存",
        "description": "刷新或重置用户缓存、统计、Cookie数据",
        "aliases": "刷新/重置 × 用户缓存/用户统计/用户ck",
        "rules": [
          "userAdmin.resetCache"
        ],
        "samples": [
          "#刷新用户缓存",
          "#重置用户缓存",
          "#刷新用户统计",
          "#重置用户ck"
        ],
        "tag": "仅主人"
      },
      {
        "command": "#删除失效ck",
        "description": "清理无效绑定用户或Cookie",
        "aliases": "无效/失效 × 用户/ck",
        "rules": [
          "userAdmin.delDisable"
        ],
        "samples": [
          "#删除失效ck",
          "#删除无效用户",
          "#删除无效CK",
          "#删除失效用户"
        ],
        "tag": "仅主人"
      }
    ]
  }
]

export const helpCoverage = {
  "passive": [
    {
      "rule": "user.noLogin",
      "reason": "未登录Cookie的错误识别，不是操作指令",
      "samples": [
        "_MHYUUID=EXAMPLE"
      ]
    }
  ],
  "removedHelp": [
    "user.ckHelp",
    "gcLog.help",
    "gcLog.helpPort",
    "payLog.payLogHelp",
    "calculator.calculatorHelp",
    "calculator.blueprintHelp",
    "strategy.strategy_help"
  ]
}
