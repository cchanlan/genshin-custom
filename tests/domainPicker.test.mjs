import test from 'node:test'
import assert from 'node:assert/strict'
import {parseDomainCommand,parseDomainReply,domainRule} from '../model/genshinDomain.js'
import {parseRoutineCommand,routineRule} from '../model/genshinRoutine.js'

test('原神秘境图鉴回复数字可选秘境并自动按浓缩树脂刷取',()=>{
 assert.match('#原神秘境',new RegExp(domainRule))
 assert.match('#原神秘境2',new RegExp(domainRule))
 const one=parseDomainReply('8');assert.equal(one.action,'run');assert.equal(one.domain.order,8);assert.equal(one.count,null)
 assert.equal(parseDomainReply('8+3'),null)
 assert.equal(parseDomainReply('99').action,'invalid')
 assert.equal(parseDomainReply('#原神秘境'),null)
 assert.equal(parseDomainCommand('#原神秘境+8').count,null)
 assert.equal(parseDomainCommand('#原神秘境2').count,null)
 assert.equal(parseDomainCommand('#原神秘境+8+3').action,'invalid')
})

test('一条龙秘境先出图再按数字选本',()=>{
 assert.equal(parseRoutineCommand('#原神一条龙秘境').action,'pick')
 const reply=parseRoutineCommand('8');assert.equal(reply.action,'run');assert.equal(reply.domain.order,8)
 assert.equal(parseRoutineCommand('#原神一条龙秘境+8').action,'run')
 assert.equal(new RegExp(routineRule).test('#原神一条龙秘境'),true)
 assert.equal(new RegExp(routineRule).test('8'),false)
})
