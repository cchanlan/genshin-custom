import test from 'node:test'
import assert from 'node:assert/strict'
import {WebSocketServer} from 'ws'
import {runBalanceSession} from '../model/balanceTransport.js'
test('balance craft expedition share one UID device and starrail remains stable',async()=>{
 const server=new WebSocketServer({host:'127.0.0.1',port:0});await new Promise(r=>server.once('listening',r));const starts=[]
 server.on('connection',ws=>ws.once('message',raw=>{starts.push(JSON.parse(raw));ws.send(JSON.stringify({type:'result',result:{completed:true}}))}))
 try{for(const mode of ['balance','craft','expedition','balance','starrail','starrail'])await runBalanceSession({apiUrl:'http://127.0.0.1:'+server.address().port,uid:'100000009',owner:'99999999999999999997',mode,craftCount:1,requestId:'a'.repeat(64)});assert.ok(starts.every(x=>/^[a-f0-9]{32}$/.test(x.gameDevice)));assert.equal(new Set(starts.slice(0,4).map(x=>x.gameDevice)).size,1);assert.equal(starts[4].gameDevice,starts[5].gameDevice);assert.notEqual(starts[0].gameDevice,starts[4].gameDevice)}finally{await new Promise(r=>server.close(r))}
})
