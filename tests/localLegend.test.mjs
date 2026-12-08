import test from 'node:test'
import assert from 'node:assert/strict'
import {localLegendCatalog} from '../model/localLegendCatalog.js'
import {validLocalLegendResult,localLegendView,localLegendIdentity,localLegendRule} from '../model/localLegend.js'
const make = () => ({ uid:100000001, completed:true, legend_snapshot_seen:true, queried_at:new Date().toISOString(), legends:localLegendCatalog.map(b=>({id:b.id,medals:Array.from({length:3},()=>({completed:true,claimed:false}))})) })
test('完成未领取也计徽章；未知不变成零进度',()=>{
 const r=make();r.legends[0].medals[1]=null;r.legends[0].medals[2]={completed:false,claimed:false}
 assert.equal(validLocalLegendResult(r,r.uid),true)
 const v=localLegendView(r);assert.equal(v.earned,46);assert.equal(v.unknown,1);assert.equal(v.full,15)
 assert.equal(v.groups[0].bosses[0].countText,'1 + ?')
})
test('拒绝错账号、不完整目录、重复Boss和非法徽章',()=>{
 const r=make();assert.equal(validLocalLegendResult(r,100000002),false)
 r.legends.pop();assert.equal(validLocalLegendResult(r,r.uid),false)
 const d=make();d.legends[1].id=d.legends[0].id;assert.equal(validLocalLegendResult(d,d.uid),false)
 const b=make();b.legends[0].medals[0]={completed:false,claimed:true};assert.equal(validLocalLegendResult(b,b.uid),false)
})
test('缓存时间可读，实时结果限制新鲜度',()=>{
 const r=make();r.queried_at=new Date(Date.now()-600000).toISOString()
 assert.equal(validLocalLegendResult(r,r.uid),true);assert.equal(validLocalLegendResult(r,r.uid,{maxAge:300000}),false)
 r.queried_at=new Date(Date.now()+120000).toISOString();assert.equal(validLocalLegendResult(r,r.uid),false)
})
test('只允许当前本人的CK绑定账号',()=>{
 const user={qq:123,getUid:()=>100000001,getUidData:()=>({type:'ck',ltuid:456}),mysUsers:{456:{ltuid:456,ck:'ltuid=456;',getUids:()=>[100000001]}}}
 assert.equal(localLegendIdentity(user,{user_id:123}).uid,'100000001')
 assert.match(localLegendIdentity(user,{user_id:123,at:999}).message,/本人/)
 user.mysUsers[456].getUids=()=>[100000002];assert.match(localLegendIdentity(user,{user_id:123}).message,/本人CK/)
})
test('仅注册明确的查询和更新指令',()=>{
 const r=new RegExp(localLegendRule);assert.ok(r.test('#查询地方传奇'));assert.ok(r.test('#更新地方传奇'))
 for(const m of ['#查询地方传奇123','#查询地方传奇 @别人','#地方传奇帮助'])assert.equal(r.test(m),false)
})
