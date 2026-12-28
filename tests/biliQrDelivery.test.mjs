import test from 'node:test'
import assert from 'node:assert/strict'
import { sendBiliPcQr } from '../model/biliQrDelivery.js'
const png = Buffer.from([137,80,78,71,13,10,26,10,1,2,3])
for (const group of [false,true]) test('QQBot QR uses own native image and original context without xhh-TL: '+(group?'group':'private'),async()=>{
 const event={self_id:'bot:abc',user_id:'opaque-openid',isGroup:group,...(group?{group_id:'opaque-group'}:{isPrivate:true}),bot:{adapter:'qqbot',sdk:{[group?'sendGroupMessage':'sendPrivateMessage'](){}}}}
 let message
 const receipt=await sendBiliPcQr(event,'scan',png,async value=>{message=value;return {message_id:'native-id'}})
 assert.equal(receipt.message_id,'native-id')
 assert.equal(message[1].type,'raw');assert.equal(message[1].data[0].file,png)
 assert.equal(event.user_id,'opaque-openid');assert.equal(event.self_id,'bot:abc')
})
test('QQBot bot registry lookup is isolated to the current account',async()=>{
 const old=globalThis.Bot
 try {
  globalThis.Bot={bots:new Map([['bot:mine',{uin:'bot:mine',adapter:{id:'QQBot'},sdk:{sendPrivateMessage(){}}}],['other',{uin:'other',adapter:'qqbot',sdk:{sendPrivateMessage(){}}}]])}
  let sent=false
  await sendBiliPcQr({self_id:'bot:mine',user_id:'openid',isPrivate:true},'scan',png,async()=>{sent=true;return {id:'receipt'}})
  assert.equal(sent,true)
  await assert.rejects(()=>sendBiliPcQr({self_id:'unknown',adapter:{id:'qqbot'},isPrivate:true},'scan',png,async()=>assert.fail()),{code:'qqbot_image_unavailable'})
 }finally{globalThis.Bot=old}
})
test('native image capability must match the current QQBot chat, never borrow another method',async()=>{
 await assert.rejects(()=>sendBiliPcQr({isGroup:true,bot:{adapter:'qqbot',sdk:{sendPrivateMessage(){}}}},'scan',png,async()=>assert.fail()),{code:'qqbot_image_unavailable'})
})
test('ordinary QQ retains normal segment.image; explicit failures are not automatically resent',async()=>{
 const old=globalThis.segment
 try {
  globalThis.segment={image:file=>({type:'image',file})}
  let count=0
  await assert.rejects(()=>sendBiliPcQr({bot:{adapter:{id:'onebot'}}},'scan',png,async msg=>{count++;assert.equal(msg[1].type,'image');return {success:false}}),{code:'image_send_failed'})
  assert.equal(count,1)
  await sendBiliPcQr({},'scan',png,async()=>({success:false,message_id:'confirmed'}))
 }finally{globalThis.segment=old}
 await assert.rejects(()=>sendBiliPcQr({},'scan',Buffer.alloc(900000),async()=>assert.fail()),{code:'invalid_qr_image'})
})
test('QQBot exhausted passive receipt does not invite an additional QR reply',async()=>{
 const e={bot:{version:{id:'QQBot'},sdk:{sendGroupMessage(){}}},isGroup:true}
 await assert.rejects(()=>sendBiliPcQr(e,'scan',png,async()=>({message_id:[],error:[{code:40034128}]})),{code:'reply_limit'})
})
