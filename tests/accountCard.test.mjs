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
import { getOtherUserMention } from "../model/queryIdentity.js"

test("卡片只忽略机器人，不丢失同条消息里的群友", () => {
  const event = { self_id: 111, user_id: 222, atBot: true, at: 111 }
  assert.equal(getOtherUserMention(event), "")
  assert.equal(getOtherUserMention({ ...event, at: [111, 333] }), "333")
  assert.equal(getOtherUserMention({ ...event, message: [{ type: "at", data: { qq: 333 } }] }), "333")
})

test("官机触发前缀、频道和群聊原始提及不混淆 OpenID", () => {
  const bot = { adapter: { name: "QQBot" }, addPerfix: key => `app:${key}` }
  const event = { self_id: "bot", user_id: "app:sender", bot, bot_openid: "self-open", at: "app:self-open" }
  assert.equal(getOtherUserMention(event), "")
  const mentions = [{ member_openid: "self-open", is_you: true }, { member_openid: "00123ABC" }]
  assert.equal(getOtherUserMention({ ...event, mentions }), "app:00123ABC")
  const guild = { ...event, platform: "guild-channel", at: "qg_guild-self" }
  const self = { type: "at", qq: guild.at, is_you: true }
  assert.equal(getOtherUserMention({ ...guild, message: [self] }), "")
  assert.equal(getOtherUserMention({ ...guild, message: [self, { type: "at", qq: "qg_0005" }] }), "qg_0005")
})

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
  assert.deepEqual(formatCardTheater(info), { hasData: true, text: "第10幕 · 2 · ★12", round: 10, difficultyText: "2", stars: 12 })
  assert.deepEqual(formatCardStygian(info), { hasData: true, text: "300秒", badge: "stygian-d5.png", timeText: "300秒" })
})

test("幽境危战按实际难度选徽记，仅 VI 有 180 秒特殊版", () => {
  const badge = (difficulty, seconds) => formatCardStygian({
    leyLineChallengeLastDifficulty: difficulty,
    leyLineChallengeLastBestTime: seconds,
  }).badge
  for (const level of [3, 4, 5]) {
    assert.equal(badge(level, 100), `stygian-d${level}.png`)
    assert.equal(badge(level, 180), `stygian-d${level}.png`)
  }
  assert.equal(badge(6, 179), "stygian-d6-fast.png")
  assert.equal(badge("6", "180"), "stygian-d6-fast.png")
  for (const seconds of [181, 180.1, 0, -1, undefined, "invalid"]) {
    assert.equal(badge(6, seconds), "stygian-d6.png")
  }
  for (const level of [undefined, 1, 2, 5.5, 7]) assert.equal(badge(level, 99), "")
})

test("未挑战状态与公开展柜命座互不影响", () => {
  const info = { isShowConstellationNum: false }
  assert.equal(formatCardAbyss(info).text, "尚未挑战")
  assert.equal(formatCardTheater(info).text, "尚未挑战")
  assert.deepEqual(formatCardStygian({ leyLineChallengeLastDifficulty: 6, leyLineChallengeLastBestTime: 276 }), {
    hasData: true,
    text: "276秒",
    badge: "stygian-d6.png",
    timeText: "276秒",
  })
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
  assert.equal(data.emptySlots.length, 11)
  assert.equal(data.avatars[0].constellation, 6)
  assert.equal(data.achievementText, "1919")
  assert.equal(data.friendshipText, "99名")
})

test("命座按角色匹配，不受展示开关、详情顺序或缺项影响", () => {
  const showAvatarInfoList = [
    { avatarId: 1 }, { avatarId: 2 }, { avatarId: 3, talentLevel: "2" },
    { avatarId: 4 }, { avatarId: 5, talentLevel: 7 },
  ]
  const avatarInfoList = [
    { avatarId: 4, talentIdList: [] },
    { avatarId: 1, talentIdList: [11, 12, 13, 14, 15, 16] },
  ]
  for (const isShowConstellationNum of [false, true, undefined]) {
    const { avatars } = normalizeCardData({ playerInfo: { showAvatarInfoList, isShowConstellationNum }, avatarInfoList })
    assert.deepEqual(avatars.map(a => a.constellation), [6, 0, 2, 0, 0])
  }
})

test("卡片模板和本地资源完整，且不包含申请加入、三点菜单与右下角开关", async () => {
  const files = [
    "resources/html/player/account-card.css",
    "resources/data/namecards.json",
    "resources/data/profile-pictures.json",
    "resources/img/card/namecards/210112.jpg",
    "resources/img/card/profiles/10800.png",
    "resources/img/card/profile-frame-100018.png",
    "resources/img/card/empty-character-slot.png",
    "resources/img/card/icons/achievement.png",
    "resources/img/card/icons/friendship.png",
    "resources/img/card/icons/abyss.png",
    "resources/img/card/icons/theater.png",
    "resources/img/card/icons/stygian.png",
    "resources/img/card/icons/stygian-d3.png",
    "resources/img/card/icons/stygian-d4.png",
    "resources/img/card/icons/stygian-d5.png",
    "resources/img/card/icons/stygian-d6.png",
    "resources/img/card/icons/stygian-d6-fast.png",
    "resources/img/card/icons/theater-mark.png",
    "resources/img/card/icons/theater-difficulty.png",
    "resources/img/card/icons/theater-star.png",
    "resources/img/card/icons/star.png",
    "resources/img/card/book-frame.png",
  ]
  for (const rel of files) await fs.access(new URL(`../${rel}`, import.meta.url))
  const html = await fs.readFile(new URL("../resources/html/player/account-card.html", import.meta.url), "utf8")
  assert.match(html, /account-card\.css/)
  assert.match(html, /class="stygian-badge"/)
  assert.doesNotMatch(html, /申请加入|stygian\.difficultyText/)
  assert.doesNotMatch(html, /profile-menu|card-options|显示角色详情|隐藏命之座层数/)
})
