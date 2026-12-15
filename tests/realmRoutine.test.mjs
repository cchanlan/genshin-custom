import test from 'node:test'
import assert from 'node:assert/strict'
import {validRealmResult,realmText} from '../model/realmValidation.mjs'
const uid='100000001'
const base={uid,claimed:0,purchased:0,mutationRequests:0}
test('zero pool and weekly skip are completed without a transaction',()=>{
 for(const mode of ['realm_coin','realm_fetter'])assert.ok(validRealmResult({...base,mode,completed:true,status:'empty'},mode,uid))
 assert.ok(validRealmResult({...base,mode:'realm_resin',completed:true,status:'skipped',reason:'weekly_limit'},'realm_resin',uid))
 assert.ok(!validRealmResult({...base,mode:'realm_resin',completed:true,status:'skipped',reason:'invented'},'realm_resin',uid))
})
test('coin success requires actual wallet delta and resource receipt, not only retcode',()=>{
 const v={...base,mode:'realm_coin',status:'completed',completed:true,claimed:30,mutationRequests:1,proof:{retcode:0,walletBefore:100,walletAfter:130,resourceBefore:{store_value:30},resourceAfter:{store_value:0}}}
 assert.ok(validRealmResult(v,v.mode,uid))
 for(const change of [{uid:'100000002'},{mutationRequests:0},{proof:{retcode:0}},{proof:{...v.proof,walletAfter:129}},{proof:{...v.proof,resourceBefore:{store_value:0}}}])assert.equal(validRealmResult({...v,...change},v.mode,uid),false)
})
test('purchase needs one item in inventory, exact debit and one consumed weekly slot',()=>{
 const v={...base,mode:'realm_resin',status:'completed',completed:true,purchased:1,mutationRequests:1,proof:{retcode:0,shopType:1048,goodsId:213102,itemId:107012,cost:1200,echoCount:1,walletBefore:1200,walletAfter:0,inventoryBefore:0,inventoryAfter:1,boughtBefore:0,boughtAfter:1}}
 assert.ok(validRealmResult(v,v.mode,uid))
 for(const key of ['retcode','shopType','goodsId','itemId','cost','echoCount','walletAfter','inventoryAfter','boughtBefore','boughtAfter'])assert.equal(validRealmResult({...v,proof:{...v.proof,[key]:999}},v.mode,uid),false)
})
test('fetter proof is a cleared independent pool, not a guessed per-avatar award',()=>{
 const v={...base,mode:'realm_fetter',status:'completed',completed:true,claimed:5,mutationRequests:1,proof:{retcode:0,resourceBefore:{store_value:5,store_limit:500},resourceAfter:{store_value:0,store_limit:500}}}
 assert.ok(validRealmResult(v,v.mode,uid));assert.match(realmText(v),/非每名角色/)
 assert.equal(validRealmResult({...v,proof:{...v.proof,resourceAfter:{store_value:0,store_limit:2400}}},v.mode,uid),false)
})
test('unconfirmed mutation never becomes success or a safe zero-effect result',()=>{
 for(const mode of ['realm_coin','realm_fetter','realm_resin']){
  assert.ok(validRealmResult({...base,mode,status:'unknown',completed:false,mutationRequests:1},mode,uid))
  assert.ok(!validRealmResult({...base,mode,status:'unknown',completed:true,mutationRequests:1},mode,uid))
  assert.ok(!validRealmResult({...base,mode,status:'server_rejected',completed:false,retcode:0},mode,uid))
 }
})
