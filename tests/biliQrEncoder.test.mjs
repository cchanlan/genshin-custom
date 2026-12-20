import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { loadBiliQrEncoder } from '../model/biliQrEncoder.js'
const require=createRequire(import.meta.url)
test('clean JiuLi uses built-in zxing/sharp without qrcode or any sibling plugin; generated QR decodes correctly',async t=>{
 const missing=()=>{throw Error('not installed')}
 let sharp,jsQR
 try{sharp=require('sharp');jsQR=require('jsqr');require('@zxing/library')}catch{t.skip('optional JiuLi encoder dependencies unavailable');return}
 const encoder=loadBiliQrEncoder({requireModule:name=>name==='qrcode'?missing():require(name),requireSibling:missing})
 const url='https://game.bilibili.com/sdk/scanH5/?ticket=pc.synthetic-test&id=105667'
 const png=await encoder.toBuffer(url,{width:420,margin:4,errorCorrectionLevel:'M'})
 assert.ok(png.length<900000)
 const {data,info}=await sharp(png).ensureAlpha().raw().toBuffer({resolveWithObject:true})
 assert.equal(info.width,420);assert.equal(info.height,420)
 assert.equal(jsQR(new Uint8ClampedArray(data),info.width,info.height)?.data,url)
})