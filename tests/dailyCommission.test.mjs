import test from 'node:test'
import assert from 'node:assert/strict'
import {WebSocketServer} from 'ws'
import {validDailyResult} from '../model/dailyCommission.js'
import {runBalanceSession} from '../model/balanceTransport.js'
const uid='102515702',id='a'.repeat(64)
test('counts are bounded and tied to the exact request',()=>{const r={uid,requestId:id,status:'completed',completed:true,crafted:0,stages:4,bonus:true,day:'2026-12-04',queried_at:new Date().toISOString()};assert.ok(validDailyResult(r,uid,id));assert.equal(validDailyResult({...r,crafted:1},uid,id),false);assert.equal(validDailyResult({...r,stages:5},uid,id),false);assert.equal(validDailyResult(r,uid,'b'.repeat(64)),false)})
for(const mode of ['daily_claim','daily_claim_status'])test('transport '+mode+' sends only identity and request',async()=>{const server=new WebSocketServer({host:'127.0.0.1',port:0});await new Promise(r=>server.once('listening',r));let start;server.on('connection',ws=>ws.once('message',b=>{start=JSON.parse(b);ws.send(JSON.stringify({type:'result',result:{completed:false}}))}));try{await runBalanceSession({apiUrl:'http://127.0.0.1:'+server.address().port,uid,owner:'7',mode,requestId:id,credentials:{ck:'SECRET',entry:{stoken:'SECRET',mid:'SECRET'}}});assert.equal(start.mode,mode);assert.equal(start.requestId,id);assert.equal(JSON.stringify(start).includes('SECRET'),false);if(mode==='daily_claim')assert.match(start.gameDevice,/^[a-f0-9]{32}$/)}finally{await new Promise(r=>server.close(r))}})
