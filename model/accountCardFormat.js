const ELEMENT_BY_PROTO = Object.freeze({
  1: "pyro",
  2: "hydro",
  3: "dendro",
  4: "electro",
  5: "cryo",
  7: "anemo",
  8: "geo",
})
const NOT_CHALLENGED = "尚未挑战"

export function parseCardUid(message) {
  const match = /^#卡片(?:[ |+]*(\d+))?$/.exec(String(message ?? "").trim())
  return { matched: Boolean(match), uid: match?.[1] || "" }
}

export function validPanelUid(uid) {
  return /^[1-9]\d{7,11}$/.test(String(uid ?? "").trim())
}

export function formatDuration(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0))
  return String(value) + "秒"
}

export function formatCardAbyss(playerInfo = {}) {
  const floor = Number(playerInfo.towerFloorIndex || 0)
  const level = Number(playerInfo.towerLevelIndex || 0)
  const stars = Number(playerInfo.towerStarCount || 0)
  const hasData = floor > 0 && level > 0
  return {
    hasData,
    floor: hasData ? `${floor}-${level}` : "",
    stars: hasData && stars > 0 ? String(stars) : "",
    text: hasData ? "" : NOT_CHALLENGED,
  }
}

export function formatCardTheater(playerInfo = {}) {
  const round = Number(playerInfo.roleCombatRound || 0)
  const stars = Number(playerInfo.roleCombatStarNum || 0)
  const difficulty = Number(playerInfo.roleCombatDifficultyId || 0)
  const hasData = round > 0 || stars > 0 || difficulty > 0
  if (!hasData) return { hasData: false, text: NOT_CHALLENGED, round: 0, difficultyText: "", stars: 0 }
  // 7.3 social data: ID 134 is the observed profile mode shown as “2” in the provided in-game reference.
  const difficultyText = difficulty === 134 ? "2" : ""
  const parts = []
  if (round > 0) parts.push(`第${round}幕`)
  if (difficultyText) parts.push(difficultyText)
  if (stars > 0) parts.push(`★${stars}`)
  return { hasData: true, text: parts.join(" · ") || "已挑战", round, difficultyText, stars }
}

export function formatCardStygian(playerInfo = {}) {
  const difficulty = Number(playerInfo.leyLineChallengeLastDifficulty || 0)
  const seconds = Number(playerInfo.leyLineChallengeLastBestTime || 0)
  const validTime = Number.isFinite(seconds) && seconds >= 1
  const hasData = difficulty > 0 || validTime
  // 只有难度 VI 在 180 秒内（含）通关才有月桂徽记，缺失用时不算速通。
  const fast = difficulty === 6 && validTime && seconds <= 180
  const badge = [3, 4, 5, 6].includes(difficulty) ? `stygian-d${difficulty}${fast ? "-fast" : ""}.png` : ""
  const timeText = validTime ? formatDuration(seconds) : ""
  return { hasData, badge, timeText, text: hasData ? (timeText || "已挑战") : NOT_CHALLENGED }
}

export function normalizeCardData(payload, context = {}) {
  const playerInfo = payload?.playerInfo || {}
  const avatarInfoList = Array.isArray(payload?.avatarInfoList) ? payload.avatarInfoList : []
  const detailById = new Map(avatarInfoList.map(item => [String(item?.avatarId || ""), item]))
  const showcase = Array.isArray(playerInfo.showAvatarInfoList) ? playerInfo.showAvatarInfoList : []
  const avatars = showcase.slice(0, 12).map(entry => {
    const avatarId = Number(entry?.avatarId || 0)
    const detail = avatarId ? detailById.get(String(avatarId)) : undefined
    const fact = context.resolveCharacter?.(avatarId) || {}
    const protoElement = ELEMENT_BY_PROTO[Number(entry?.avatarElementType)] || ""
    const level = Number(entry?.level || detail?.propMap?.["4001"]?.val || 0)
    // 公开详情可能缺人或乱序，命座只按角色 ID 取，缺详情时再用展柜摘要。
    const count = Array.isArray(detail?.talentIdList) ? detail.talentIdList.length : Number(entry?.talentLevel)
    const constellation = Number.isInteger(count) && count >= 1 && count <= 6 ? count : 0
    return {
      avatarId,
      name: fact.name || `角色${avatarId}`,
      elem: fact.elem || protoElement || "anemo",
      star: Number(fact.star) >= 5 ? 5 : 4,
      faceUrl: fact.faceUrl || "",
      level,
      levelClass: level >= 100 ? "max-level" : "",
      constellation,
    }
  })

  const profilePicture = playerInfo.profilePicture || {}
  const profile = context.resolveProfile?.(profilePicture) || {}
  const nameCardId = Number(playerInfo.nameCardId ?? playerInfo.nameCardID ?? 0)
  const namecardUrl = context.resolveNamecard?.(nameCardId) || ""
  const nickname = String(playerInfo.nickname ?? "").trim() || `UID ${context.uid || ""}`
  const signature = String(playerInfo.signature ?? "").trim()
  const nicknameClass = nickname.length > 8 ? "long" : nickname.length > 5 ? "medium" : ""

  return {
    uid: String(context.uid || ""),
    nickname,
    nicknameClass,
    adventureRank: Number(playerInfo.level || 0),
    worldLevel: Number(playerInfo.worldLevel || 0),
    signature: signature || "这个人很懒，什么都没留下",
    achievementText: String(Number(playerInfo.finishAchievementNum || 0)),
    friendshipText: `${Number(playerInfo.friendshipMaxCount || 0)}名`,
    abyss: formatCardAbyss(playerInfo),
    theater: formatCardTheater(playerInfo),
    stygian: formatCardStygian(playerInfo),
    avatars,
    emptySlots: Array.from({ length: Math.max(0, 12 - avatars.length) }, (_, index) => ({ index })),
    namecardUrl,
    profileImageUrl: profile.imageUrl || context.defaultProfile || "",
    profileFrameId: Number(profilePicture.profileFrameId || 0),
    hasShowcase: avatars.length > 0,
  }
}