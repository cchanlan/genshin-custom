import test from 'node:test'
import assert from 'node:assert/strict'
import {validResourceBalances,validStarRailCache} from '../model/balanceValidation.js'
const now=Date.parse('2026-12-03T21:00:00+08:00'),uid='107166631',identity='1:'+uid
const result=()=>({uid,completed:true,queried_at:new Date(now).toISOString(),balances:{jade:0,ticket:37}})
test('balance accepts exact UID safe integers and true zero',()=>assert.ok(validResourceBalances(result(),uid,['jade','ticket'],{now,maxAge:300000})))
test('balance rejects other UID and missing negative fractional unsafe fields',()=>{
 assert.equal(validResourceBalances(result(),'100780664',['jade','ticket'],{now}),false)
 for(const n of [undefined,-1,.1,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'37']){const r=result();r.balances.ticket=n;assert.equal(validResourceBalances(r,uid,['jade','ticket'],{now}),false)}
})
test('balance rejects future and stale fresh responses',()=>{for(const age of [-61000,300001]){const r=result();r.queried_at=new Date(now-age).toISOString();assert.equal(validResourceBalances(r,uid,['jade','ticket'],{now,maxAge:300000}),false)}})
const cached=()=>({uid,identity,at:now,value:{uid,available:true,stellarJade:'34,629',normalPass:'11',specialPass:'37',gemWishes:'216',wishes:'253'}})
test('star rail cache requires owner, UID and consistent arithmetic',()=>{assert.ok(validStarRailCache(cached(),uid,identity,now));for(const change of [c=>c.identity='2:'+uid,c=>c.uid='100780664',c=>c.value.stellarJade='garbage',c=>c.value.gemWishes='217',c=>c.value.wishes='254',c=>c.at=now+61000,c=>c.at=Date.UTC(2019,0,1)]){const c=cached();change(c);assert.equal(validStarRailCache(c,uid,identity,now),false)}})

test('star rail valid cache persists past one hour and across days',()=>{for(const age of [3600000,30*86400000,365*86400000]){const c=cached();c.at=now-age;assert.ok(validStarRailCache(c,uid,identity,now))}})
