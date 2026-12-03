import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const source=await fs.readFile(new URL('../apps/ledger.js',import.meta.url),'utf8')
const start=source.indexOf('  async ledger() {'),end=source.indexOf('  /** 原石任务 */',start)
const method=source.slice(start,end)
for(const sr of [false,true])test('parallel ledger '+(sr?'SR':'GS')+' pins one identity',async()=>{
 let release,started=0,rendered
 const gate=new Promise(r=>release=r)
 const begin=()=>{if(++started===2)release()}
 class Ledger{constructor(e){this.e=e;this.screenData={game:sr?'sr':'gs'}}async get(){assert.equal(this.e.uid,'100780664');begin();await gate;return {uid:'100780664',game:sr?'sr':'gs'}}}
 const prepare=async e=>{e.uid='100780664';return e.uid}
 const get=async(e,uid)=>{assert.equal(uid,'100780664');begin();await gate;return {available:true,uid}}
 const make=new Function('Ledger','prepareBalanceIdentity','getLiveStarRailBalance','getLiveBalance','ledgerView','return class {'+method+'}')
 const Handler=make(Ledger,prepare,get,get,()=>({})),h=new Handler();h.e={msg:sr?'*星琼':'#原石',isSr:sr};h.renderImg=async(a,b,d)=>{rendered=d;return 'image'};h.reply=x=>x;await h.ledger();assert.equal(started,2);assert.equal(rendered.uid,rendered.balance.uid)
})
test('history never starts a game session',async()=>{
 class Ledger{constructor(){this.screenData={}}async get(){return {uid:'100780664',game:'sr'}}}
 const stop=()=>assert.fail('historical query triggered balance')
 const H=new Function('Ledger','prepareBalanceIdentity','getLiveStarRailBalance','getLiveBalance','ledgerView','return class {'+method+'}')(Ledger,stop,stop,stop,()=>({}));const h=new H();h.e={msg:'*星琼11月',isSr:true};h.renderImg=async()=>'';h.reply=x=>x;await h.ledger()
})
test('mismatched result UID is not rendered as available',async()=>{
 let rendered;class Ledger{constructor(){this.screenData={}}async get(){return {uid:'100780664',game:'sr'}}}
 const H=new Function('Ledger','prepareBalanceIdentity','getLiveStarRailBalance','getLiveBalance','ledgerView','return class {'+method+'}')(Ledger,async()=> '100780664',async()=>({available:true,uid:'107166631'}),()=>{},()=>({}));const h=new H();h.e={msg:'*星琼',isSr:true};h.renderImg=async(a,b,d)=>{rendered=d;return ''};h.reply=x=>x;await h.ledger();assert.equal(rendered.balance.available,false)
})
