import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function methodFrom(file, name) {
  const source = await readFile(new URL(file, import.meta.url), 'utf8')
  const match = source.match(new RegExp(`^  (?:async )?${name}\\s*\\([\\s\\S]*?(?=^  (?:async )?[A-Za-z_$][\\w$]*\\s*\\(|^\\})`, 'm'))
  assert.ok(match, `${name} method must exist`)
  return match[0]
}
const lodash = {
  forEach(value, fn) {
    if (Array.isArray(value)) value.forEach(fn)
    else if (value && typeof value === 'object') Object.entries(value).forEach(([key, item]) => fn(item, key))
  },
  isEmpty(value) { return !value || Object.keys(value).length === 0 },
}
const noteMethods = {}
for (const name of ['save','getUidMapList','getUidData','hasUid','getCkUid','getCkUidData','getMainBindingKey','getUidList','getUid','getMysUser','getGameDs','setMainUid','addRegUid','addBiliPcUid']) {
  noteMethods[name] = new Function('lodash', `return ({${await methodFrom('../model/mys/NoteUser.js', name)}}).${name}`)(lodash)
}
const userDbSave = new Function('lodash', `return ({${await methodFrom('../model/db/UserDB.js', 'saveDB')}}).saveDB`)(lodash)
function fixture({ selected = 'bili_pc', uid = '501616623' } = {}) {
  const ck = { ltuid: 'ck-account', ck: 'not-a-real-cookie', uids: { gs: [uid] }, getUidData: value => ({ uid: String(value), type: 'ck', ltuid: 'ck-account', game: 'gs' }) }
  const game = { uid, bindingKey: selected === 'bili_pc' ? `bili_pc:${uid}` : `ck:${uid}:ck-account`, data: { [uid]: { uid, type: 'bili_pc' } } }
  const user = { _map: false, _games: { gs: game }, mysUsers: { 'ck-account': ck }, gameKey: value => value, db: null }
  for (const [name, fn] of Object.entries(noteMethods)) user[name] = fn
  return { user, uid, game }
}

test('same-number CK and B bindings share one visible row but retain separate channel records', () => {
  const { user, uid } = fixture()
  const state = user.getUidMapList('gs', 'all')
  const list = state.list
  assert.equal(list.length, 1)
  assert.equal(list[0].hasCk, true)
  assert.equal(list[0].hasBiliPc, true)
  assert.equal(state.bindingMap[`ck:${uid}:ck-account`].type, 'ck')
  assert.equal(state.bindingMap[`bili_pc:${uid}`].type, 'bili_pc')
  assert.equal(user.getUidData(uid, 'gs').type, 'bili_pc')
  assert.equal(user.getCkUidData(uid, 'gs').type, 'ck')
  assert.equal(user.getMysUser('gs').ltuid, 'ck-account')
  assert.equal(user.getMainBindingKey('gs'), `bili_pc:${uid}`)
  assert.equal(user.setMainUid(uid, 'gs', false, `ck:${uid}:ck-account`), true)
  assert.equal(user.getUidData(uid, 'gs').type, 'ck')
  assert.equal(user.setMainUid(uid, 'gs', false, `bili_pc:${uid}`), true)
  assert.equal(user.getUidData(uid, 'gs').type, 'bili_pc')
})

test('B扫码登记同号 UID 时只新增 B 绑定，不删 CK 登录', async () => {
  const { user, uid, game } = fixture({ selected: 'ck' })
  delete game.data[uid]
  assert.equal(user.getUidData(uid, 'gs').type, 'ck')
  await user.addBiliPcUid(uid, 'gs', false)
  const list = user.getUidList('gs')
  assert.equal(list.length, 1)
  assert.equal(list[0].hasCk, true)
  assert.equal(list[0].hasBiliPc, true)
  assert.equal(list[0].uid, uid)
  assert.equal(user.getUidData(uid, 'gs').type, 'bili_pc')
  assert.equal(user.getCkUidData(uid, 'gs').type, 'ck')
})

test('a distinct B UID coexists with the CK list and remains selectable', () => {
  const { user, game } = fixture({ uid: '501616623' })
  game.data['507903604'] = { uid: '507903604', type: 'bili_pc' }
  const list = user.getUidList('gs')
  assert.equal(list.length, 2)
  assert.equal(user.setMainUid(1, 'gs', false), true)
  assert.equal(user.getUid(), '507903604')
  assert.equal(user.getUidData('507903604', 'gs').type, 'bili_pc')
})

test('NoteUser save preserves the selected binding key instead of collapsing by UID', async () => {
  const { user, game } = fixture()
  let persisted
  user.db = { async saveDB(value) { persisted = { ...value._games.gs } } }
  await user.save()
  assert.equal(persisted.uid, game.uid)
  assert.equal(persisted.bindingKey, `bili_pc:${game.uid}`)
})

test('UID display explains CK coexistence and B in-game operation capability', async () => {
  const template = await readFile(new URL('../resources/html/user/uid-list.html', import.meta.url), 'utf8')
  assert.match(template, /CK \/ B服/)
  assert.match(template, /CK 登录保留 · B服可进游戏操作/)
  assert.match(template, /B服扫码账号 · 可进游戏操作（米游社数据不可用）/)
})

test('UserDB serialization keeps selected channel and B marker for reload', async () => {
  const { user, game } = fixture()
  let saved = false
  const db = { async save() { saved = true } }
  await userDbSave.call(db, user)
  assert.equal(saved, true)
  assert.equal(db.games.gs.bindingKey, `bili_pc:${game.uid}`)
  assert.equal(db.games.gs.data[game.uid].type, 'bili_pc')
  assert.equal(db.games.gs.data[game.uid].source, 'bili_pc')
})
