import test from 'node:test'
import assert from 'node:assert/strict'
import { BUTTON_ACTIONS, buildQQBotMenu, menuForQQBotEvent, menuFallbackText, appendQQBotButtons, supportsQQBotButtons, qqbotCommandText } from '../model/qqBotButtons.js'

const qqbot = (extra = {}) => ({
  isGroup: true, group_id: 'GROUP_OPENID', user_id: 'USER_OPENID', msg: '#原神帮助', message_id: 'msg-1',
  bot: { adapter: { id: 'QQBot' }, uin: 3889007577 }, ...extra
})

function withSegment(fn) {
  const old = globalThis.segment
  globalThis.segment = { button: (...rows) => ({ type: 'button', rows }) }
  try { return fn() } finally { globalThis.segment = old }
}

test('仅 QQBot 被动消息附键盘：普通账号、频道、无消息 id 都不动', () => {
  withSegment(() => {
    const msg = { type: 'image' }
    const regular = qqbot({ bot: { adapter: { name: 'OneBot' } } })
    assert.equal(appendQQBotButtons(regular, msg), msg)
    const guild = qqbot({ guild_id: 'g-1' })
    assert.equal(appendQQBotButtons(guild, msg), msg)
    const noId = qqbot({ message_id: undefined })
    assert.equal(appendQQBotButtons(noId, msg), msg)
    assert.equal(supportsQQBotButtons(regular), false)
    assert.equal(supportsQQBotButtons(noId), false)
    assert.equal(supportsQQBotButtons(qqbot()), true)
  })
})

test('群聊键盘带 owner 权限，私聊不带；同一事件只附一次', () => {
  withSegment(() => {
    const e = qqbot()
    const out = appendQQBotButtons(e, { type: 'image' })
    assert.ok(Array.isArray(out) && out.length === 2)
    assert.equal(out[0].type, 'image')
    assert.equal(out[1].type, 'button')
    assert.equal(out[1].rows.length, 3)
    assert.ok(out[1].rows.every(row => row.length === 3))
    const first = out[1].rows[0][0]
    assert.equal(first.text, '日常'); assert.equal(first.callback, '#原神日常'); assert.equal(first.toCallback, true)
    assert.equal('input' in first, false); assert.equal('send' in first, false)
    assert.deepEqual(first.permission, ['USER_OPENID'])
    assert.equal(first.clicked_text, '日常')
    assert.equal(first.QQBot.action.unsupport_tips, '请发送 #原神日常')
    const again = appendQQBotButtons(e, { type: 'image' })
    assert.deepEqual(again, { type: 'image' })

    const privateEvent = qqbot({ isGroup: false, group_id: undefined })
    const pout = appendQQBotButtons(privateEvent, { type: 'text', text: 'hi' })
    assert.equal(pout.length, 2)
    assert.equal(pout[1].rows[0][0].permission, undefined)
  })
})

test('已有按钮的原消息不叠加键盘', () => {
  withSegment(() => {
    const e = qqbot()
    const original = [{ type: 'text', text: 'hi' }, { type: 'button' }]
    assert.equal(appendQQBotButtons(e, original), original)
  })
})

test('帮助与模块入口的菜单映射', () => {
  const root = menuForQQBotEvent(qqbot({ msg: '#原神帮助' }))
  assert.equal(root.rows.flat().length, 9)
  assert.deepEqual(root.rows.flat().map(b => b.text), ['日常', '账号', '角色', '养成', '记录', '资讯', '玩法', '账单', '管理'])
  assert.ok(root.rows.flat().every(b => b.input.startsWith('#原神')))

  const daily = menuForQQBotEvent(qqbot({ msg: '#原神日常' }))
  assert.ok(daily.rows.flat().some(b => b.input === '#原石'))
  assert.ok(daily.rows.flat().some(b => b.text === '总帮助' && b.input === '#原神帮助'))

  const account = menuForQQBotEvent(qqbot({ msg: '#绑定uid 123456' }))
  assert.ok(account.rows.flat().some(b => b.input === '#绑定Cookie '))
  const reg = menuForQQBotEvent(qqbot({ msg: '#原神令牌注册+tok' }))
  assert.ok(reg.rows.flat().some(b => b.input === '#原神令牌注册+'))

  const roles = menuForQQBotEvent(qqbot({ msg: '#角色卡片' }))
  assert.ok(roles.rows.flat().some(b => b.input === '#深渊'))
  const domain = menuForQQBotEvent(qqbot({ msg: '#武器秘境' }))
  assert.ok(domain.rows.flat().some(b => b.input === '#武器秘境'))

  const fallback = menuForQQBotEvent(qqbot({ msg: '#完全未知指令' }))
  assert.deepEqual(fallback.rows.flat().map(b => b.input), ['#原神帮助'])
  assert.equal(menuForQQBotEvent({ msg: '#原神帮助' }), null)
})

test('所有模块键盘都不超过 5 行 3 列，按钮指令都能被菜单匹配回来', () => {
  const menus = [buildQQBotMenu(''), ...Object.keys(BUTTON_ACTIONS).map(id => buildQQBotMenu(id))]
  for (const menu of menus) {
    assert.ok(menu.rows.length <= 5, 'rows ' + menu.rows.length)
    assert.ok(menu.rows.every(row => row.length >= 1 && row.length <= 3))
  }
  for (const [id, actions] of Object.entries(BUTTON_ACTIONS)) {
    for (const action of actions) {
      assert.equal(action.module, id)
      const got = menuForQQBotEvent(qqbot({ msg: action.input }))
      assert.equal(got.title, buildQQBotMenu(id).title, action.input)
    }
  }
  assert.equal(menuFallbackText(buildQQBotMenu('billing')).includes('#充值记录'), true)
})

test('官机重复 # 前缀只在原始文本佐证时恢复', () => {
  const e = qqbot({ msg: '##原神帮助', raw_message: '#原神帮助' })
  assert.equal(qqbotCommandText(e), '#原神帮助')
  const self = qqbot({ msg: '##原神帮助', raw_message: '##原神帮助' })
  assert.equal(qqbotCommandText(self), '##原神帮助')
  assert.equal(qqbotCommandText({ msg: '##abc' }), '##abc')
})

test('带参数的指令沿用所属模块键盘（#原神圣牌交换 等）', () => {
  for (const msg of ['#原神圣牌交换', '#原神圣牌交换 女皇', '#原神圣牌交换 联系 1 A1B2C3', '#原神圣牌交换 第2页', '#原神圣牌交换 参与']) {
    const menu = menuForQQBotEvent(qqbot({ msg }))
    assert.equal(menu.title, '角色', msg)
    assert.ok(menu.rows.flat().some(b => b.input === '#原神圣牌交换'), msg)
  }
  assert.equal(menuForQQBotEvent(qqbot({ msg: '#原石预估' })).title, '资讯')
  assert.equal(menuForQQBotEvent(qqbot({ msg: '#十连 2' })).title, '玩法')
  assert.equal(menuForQQBotEvent(qqbot({ msg: '#深渊十二层' })).title, '角色')
})


test('所有菜单的直接执行按钮走回调，填写与确认按钮不自动执行', () => {
  withSegment(() => {
    for (const id of ['', ...Object.keys(BUTTON_ACTIONS)]) {
      const menu = buildQQBotMenu(id)
      for (const isGroup of [true, false]) {
        const e = qqbot({ isGroup, group_id: isGroup ? 'GROUP_OPENID' : undefined })
        const buttons = appendQQBotButtons(e, '结果', menu).at(-1).rows.flat()
        assert.equal(buttons.length, menu.rows.flat().length)
        menu.rows.flat().forEach((action, i) => {
          const button = buttons[i]
          if (action.send) {
            assert.equal(button.callback, action.input)
            assert.equal(button.toCallback, true)
            assert.equal('input' in button, false)
            assert.equal('send' in button, false)
          } else {
            assert.equal(button.input, action.input)
            assert.equal(button.send, false)
            assert.equal('callback' in button, false)
            assert.equal('toCallback' in button, false)
          }
        })
      }
    }
  })
})

test('回调事件保留原事件上下文并可继续使用后续菜单', () => {
  withSegment(() => {
    for (const msg of ['#原神帮助', '#原神日常', '#原石']) {
      const e = qqbot({ msg, raw_message: msg, sub_type: 'callback', event_id: 'INTERACTION_CREATE_test', message_id: 'event_INTERACTION_CREATE_test' })
      const out = appendQQBotButtons(e, { type: 'image', file: 'fixture' })
      assert.equal(out.at(-1).type, 'button')
      assert.ok(out.at(-1).rows.flat().some(b => b.callback === (msg === '#原神帮助' ? '#原神日常' : '#原神帮助')))
      assert.equal(e.event_id, 'INTERACTION_CREATE_test')
      assert.equal(e.user_id, 'USER_OPENID')
    }
  })
})
