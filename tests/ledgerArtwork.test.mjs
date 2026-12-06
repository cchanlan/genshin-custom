import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createLedgerArtworkPicker, ledgerArtworkCatalog } from '../model/ledgerArtwork.js'

for (const game of ['gs', 'sr']) {
  test(game + ' catalog contains twelve distinct official full splash assets from its own game', () => {
    const pool = ledgerArtworkCatalog[game]
    assert.equal(pool.length, 12)
    assert.equal(new Set(pool.map(art => art.name)).size, 12)
    for (const art of pool) {
      const url = new URL(art.url)
      assert.equal(url.protocol, 'file:')
      assert.ok(decodeURIComponent(url.pathname).includes('/meta-' + game + '/character/'))
      assert.ok(url.pathname.endsWith('/imgs/splash.webp'))
      assert.equal(art.game, game)
    }
  })
  test(game + ' consecutive selections avoid repeating while artwork is available', () => {
    const pick = createLedgerArtworkPicker({ exists: () => true, random: () => 0 })
    let previous
    for (let i = 0; i < 100; i++) {
      const art = pick(game)
      assert.equal(art.game, game)
      assert.notEqual(art.name, previous)
      previous = art.name
    }
  })
  test(game + ' missing metadata retains its bundled character and original crop', () => {
    const art = createLedgerArtworkPicker({ exists: () => false })(game)
    assert.equal(art.name, game === 'sr' ? '三月七' : '芙宁娜')
    assert.ok(art.url.endsWith(game === 'sr' ? '/march7th.webp' : '/furina.webp'))
    assert.ok(fs.statSync(fileURLToPath(art.url)).isFile())
  })
  test(game + ' partial or removed metadata cannot select missing files', () => {
    const one = ledgerArtworkCatalog[game][2]
    let present = true
    const pick = createLedgerArtworkPicker({ exists: p => present && p === fileURLToPath(one.url) })
    assert.equal(pick(game).name, one.name)
    assert.equal(pick(game).name, one.name)
    present = false
    assert.equal(pick(game).name, game === 'sr' ? '三月七' : '芙宁娜')
  })
}
test('game pools keep independent previous choices and returned values cannot mutate catalog', () => {
  const pick = createLedgerArtworkPicker({ exists: () => true, random: () => 0 })
  const gs = pick('gs'), sr = pick('sr')
  assert.equal(gs.name, '芙宁娜')
  assert.equal(sr.name, '三月七')
  assert.equal(pick('gs').name, '纳西妲')
  assert.equal(pick('sr').name, '流萤')
  gs.name = 'modified'
  assert.equal(ledgerArtworkCatalog.gs[0].name, '芙宁娜')
})
test('every candidate is reachable from a fresh random selection', () => {
  for (const game of ['gs', 'sr']) {
    const pool = ledgerArtworkCatalog[game]
    for (let index = 0; index < pool.length; index++) {
      const pick = createLedgerArtworkPicker({ exists: () => true, random: () => (index + 0.5) / pool.length })
      assert.equal(pick(game).name, pool[index].name)
    }
  }
})
