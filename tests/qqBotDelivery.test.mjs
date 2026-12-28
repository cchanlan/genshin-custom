import test from 'node:test'
import assert from 'node:assert/strict'
import {sendReportImage,qqImage,isQQBot} from '../model/qqBotDelivery.js'
const file=Buffer.from('fixture')
for(const [platform,method] of [['QQ-group','sendGroupMessage'],['QQ-private','sendPrivateMessage'],['guild-channel','sendGuildMessage'],['guild-private','sendDirectMessage']]){
 test('native QQBot image: '+platform,async()=>{
  const event={platform,bot:{adapter:{name:'QQBot'},sdk:{[method]() {}}},message_id:'origin',isGroup:platform==='QQ-group',user_id:'bot:opaque'}
  const sent=[]
  assert.equal(await sendReportImage(event,{type:'image',data:{file}},async m=>{sent.push(m);return {message_id:['sent'],error:[]}}),true)
  assert.deepEqual(sent,[{type:'raw',data:[{type:'image',file}]}]);assert.equal(event.message_id,'origin')
  assert.equal(qqImage({...event,bot:{adapter:'qqbot',sdk:{}}},file),null)
 })
}
test('limit, partial success, empty receipt and regular QQ are distinguished',async()=>{
 const e={bot:{version:{id:'QQBot'},sdk:{sendPrivateMessage(){}}}}
 const error=[{code:40034128}]
 assert.equal(await sendReportImage(e,file,async()=>({message_id:[],error})),null)
 assert.equal(await sendReportImage(e,file,async()=>({message_id:['ok'],error})),true)
 assert.equal(await sendReportImage(e,file,async()=>({message_id:[],error:[]})),false)
 assert.equal(await sendReportImage(e,file,async()=>({data:[{id:'ok'}]})),true)
 assert.equal(isQQBot({user_id:'qqbot:abc',bot:{adapter:'onebot'}}),false)
 assert.equal(await sendReportImage({},file,async image=>assert.equal(image,file)),true)
})
