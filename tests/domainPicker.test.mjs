import test from 'node:test'
import assert from 'node:assert/strict'
import {parseDomainCommand,parseDomainReply,domainRule} from '../model/genshinDomain.js'
import {parseRoutineCommand,routineRule} from '../model/genshinRoutine.js'

test('秘境图鉴回复数字可选秘境并自动按浓缩树脂刷取',()=>{
 assert.match('#圣遗物秘境',new RegExp(domainRule))
 assert.match('#圣遗物秘境2',new RegExp(domainRule))
 assert.match('#圣遗物秘境2+10',new RegExp(domainRule))
 const one=parseDomainReply('8');assert.equal(one.action,'run');assert.equal(one.domain.order,8);assert.equal(one.count,null)
 const withCount=parseDomainReply('8+3');assert.equal(withCount.action,'run');assert.equal(withCount.domain.order,8);assert.equal(withCount.count,3)
 const ten=parseDomainReply('2+10');assert.equal(ten.action,'run');assert.equal(ten.domain.order,2);assert.equal(ten.count,10)
 assert.equal(parseDomainReply('2+0').action,'invalid')
 assert.equal(parseDomainReply('2+21').action,'invalid')
 assert.equal(parseDomainReply('99').action,'invalid')
 assert.equal(parseDomainReply('#圣遗物秘境'),null)
 assert.equal(parseDomainCommand('#圣遗物秘境+8').count,null)
 assert.equal(parseDomainCommand('#圣遗物秘境2').count,null)
 const cmd=parseDomainCommand('#圣遗物秘境2+10');assert.equal(cmd.action,'run');assert.equal(cmd.domain.order,2);assert.equal(cmd.count,10)
 const legacy=parseDomainCommand('#圣遗物秘境+8+3');assert.equal(legacy.action,'run');assert.equal(legacy.domain.order,8);assert.equal(legacy.count,3)
 assert.equal(parseDomainCommand('#圣遗物秘境2+21').action,'invalid')
})

test('一条龙秘境先出图再按数字选本',()=>{
 assert.equal(parseRoutineCommand('#原神一条龙秘境').action,'pick')
 const reply=parseRoutineCommand('8');assert.equal(reply.action,'run');assert.equal(reply.domain.order,8)
 assert.equal(parseRoutineCommand('#原神一条龙秘境+8').action,'run')
 assert.equal(new RegExp(routineRule).test('#原神一条龙秘境'),true)
 assert.equal(new RegExp(routineRule).test('8'),false)
})
