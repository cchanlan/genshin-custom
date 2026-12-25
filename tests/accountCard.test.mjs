import test from "node:test"
import fs from "node:fs/promises"
import assert from "node:assert/strict"
import {
  formatCardAbyss,
  formatCardStygian,
  formatCardTheater,
  normalizeCardData,
  parseCardUid,
  validPanelUid,
} from "../model/accountCardFormat.js"
import { DEFAULT_CARD_API } from "../model/cardConfig.js"

test("卡片默认面板地址", () => {
  assert.equal(DEFAULT_CARD_API, "http://123.207.244.165:668")
})

test("卡片指令解析 UID 并拒绝其他指令", () => {
  assert.deepEqual(parseCardUid("#卡片"), { matched: true, uid: "" })
  assert.deepEqual(parseCardUid("#卡片 102515702"), { matched: true, uid: "102515702" })
  assert.deepEqual(parseCardUid("#卡片+102515702"), { matched: true, uid: "102515702" })
  assert.equal(parseCardUid("#角色卡片").matched, false)
  assert.equal(validPanelUid("102515702"), true)
  assert.equal(validPanelUid("1025"), false)
})

test("102515702 的统计字段格式化正确", () => {
  const info = {
    towerFloorIndex: 12,
    towerLevelIndex: 3,
    towerStarCount: 36,
    roleCombatRound: 10,
    roleCombatDifficultyId: 134,
    roleCombatStarNum: 12,
    leyLineChallengeLastDifficulty: 5,
    leyLineChallengeLastBestTime: 300,
  }
  assert.deepEqual(formatCardAbyss(info), { hasData: true, floor: "12-3", stars: "36", text: "" })
  assert.deepEqual(formatCardTheater(info), { hasData: true, text: "第10幕 · ★12" })
  assert.deepEqual(formatCardStygian(info), { hasData: true, text: "难度Ⅴ · 05:00" })
})

test("未挑战状态和隐私开关不会伪造数据", () => {
  const info = { isShowConstellationNum: false }
  assert.equal(formatCardAbyss(info).text, "尚未挑战")
  assert.equal(formatCardTheater(info).text, "尚未挑战")
  assert.equal(formatCardStygian(info).text, "尚未挑战")
  const data = normalizeCardData({
    playerInfo: {
      ...info,
      nickname: "CChanlan",
      level: 60,
      worldLevel: 9,
      finishAchievementNum: 1919,
      friendshipMaxCount: 99,
      showAvatarInfoList: [
        { avatarId: 10000022, level: 90, avatarElementType: 7, talentLevel: 6 },
      ],
    },
    avatarInfoList: [{ avatarId: 10000022, talentIdList: [1, 2, 3, 4, 5, 6] }],
  }, {
    uid: "102515702",
    resolveCharacter: () => ({ name: "温迪", elem: "anemo", star: 5, faceUrl: "file:///face.webp" }),
  })
  assert.equal(data.nicknameClass, "medium")
  assert.equal(data.avatars.length, 1)
  assert.equal(data.avatars[0].constellation, 0)
  assert.equal(data.achievementText, "1919")
  assert.equal(data.friendshipText, "99名")
})

test("卡片模板和本地资源完整，且不包含申请加入与左上角菜单", async () => {
  const files = [
    "resources/html/player/account-card.css",
    "resources/data/namecards.json",
    "resources/data/profile-pictures.json",
    "resources/img/card/namecards/210112.jpg",
    "resources/img/card/profiles/10800.png",
    "resources/img/card/icons/achievement.png",
    "resources/img/card/icons/friendship.png",
    "resources/img/card/icons/abyss.png",
    "resources/img/card/icons/theater.png",
    "resources/img/card/icons/stygian.png",
    "resources/img/card/icons/star.png",
    "resources/img/card/corners/lbl.png",
    "resources/img/card/corners/lbr.png",
    "resources/img/card/corners/rtl.png",
    "resources/img/card/corners/rtr.png",
    "resources/img/card/corners/rbl.png",
    "resources/img/card/corners/rbr.png",
  ]
  for (const rel of files) await fs.access(new URL(`../${rel}`, import.meta.url))
  const html = await fs.readFile(new URL("../resources/html/player/account-card.html", import.meta.url), "utf8")
  assert.match(html, /account-card\.css/)
  assert.doesNotMatch(html, /申请加入/)
  assert.doesNotMatch(html, /corner tl/)
})
