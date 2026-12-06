import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

// Official full wish/warp splash art from the installed Miao game metadata.
// Keep game pools separate and retain bundled artwork when optional metadata is absent.
const metadataRoot = new URL('../../miao-plugin/resources/', import.meta.url)
const geometry = {
  gs: { width: 730, height: 438, top: 25, right: -90, fadeStart: 10, fadeEnd: 34 },
  sr: { width: 740, height: 438, top: 36, right: -70, fadeStart: 10, fadeEnd: 37 },
}
const originals = {
  gs: { name: '芙宁娜', width: 970, height: 388, top: 77, right: -189, fadeStart: 28, fadeEnd: 48 },
  sr: { name: '三月七', width: 650, height: 438, top: 49, right: -112, fadeStart: 10, fadeEnd: 37 },
}
const characters = {
  gs: [
    ["芙宁娜", 2047, 817],
    ["纳西妲", 1365, 787],
    ["雷电将军", 1240, 1024],
    ["神里绫华", 1552, 1024],
    ["胡桃", 1500, 1024],
    ["宵宫", 1138, 933],
    ["甘雨", 1133, 950],
    ["珊瑚宫心海", 1212, 957],
    ["钟离", 970, 1023],
    ["枫原万叶", 1299, 876],
    ["魈", 1268, 1021],
    ["那维莱特", 1649, 910],
  ],
  sr: [
    ["三月七", 2048, 1380],
    ["流萤", 2036, 974],
    ["卡芙卡", 2048, 1064],
    ["银狼", 2080, 1192],
    ["花火", 2096, 1264],
    ["黄泉", 2048, 1528],
    ["符玄", 2176, 1372],
    ["镜流", 2072, 1364],
    ["知更鸟", 2048, 1072],
    ["黑天鹅", 2017, 1165],
    ["丹恒•饮月", 2048, 1680],
    ["砂金", 2252, 1196],
  ],
}
export const ledgerArtworkCatalog = Object.fromEntries(Object.entries(characters).map(([game, pool]) => [game, pool.map(([name, sourceWidth, sourceHeight]) => {
  // Match the full image ratio so the top/bottom masks fade the actual artwork, not letterbox space.
  const base = geometry[game], width = Math.round(base.height * sourceWidth / sourceHeight)
  return {
    game, name, ...base, width, right: Math.round(base.right - (width - base.width) / 2),
    ...(name === originals[game].name ? originals[game] : {}),
    url: new URL('meta-' + game + '/character/' + encodeURIComponent(name) + '/imgs/splash.webp', metadataRoot).href,
  }
})]))
const fallback = Object.fromEntries(['gs', 'sr'].map(game => [game, {
  game, ...originals[game], url: new URL('../resources/img/ledger/' + (game === 'sr' ? 'march7th' : 'furina') + '.webp', import.meta.url).href,
}]))
const isFile = file => { try { return fs.statSync(file).isFile() } catch { return false } }

export function createLedgerArtworkPicker({ exists = isFile, random = Math.random } = {}) {
  const previous = new Map()
  return game => {
    const key = game === 'sr' ? 'sr' : 'gs'
    const available = ledgerArtworkCatalog[key].filter(art => exists(fileURLToPath(art.url)))
    if (!available.length) {
      previous.set(key, fallback[key].name)
      return { ...fallback[key] }
    }
    const choices = available.length > 1 ? available.filter(art => art.name !== previous.get(key)) : available
    const selected = choices[Math.floor(random() * choices.length)]
    previous.set(key, selected.name)
    return { ...selected }
  }
}
export const pickLedgerArtwork = createLedgerArtworkPicker()
