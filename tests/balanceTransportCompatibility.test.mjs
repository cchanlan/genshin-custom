import test from 'node:test'
import assert from 'node:assert/strict'
import {WebSocketServer} from 'ws'
import {runBalanceSession} from '../model/balanceTransport.js'
for(const transport of ['udp-brotli-v1','udp-batch-v1','json',undefined])test('old service ready '+(transport||'unspecified')+' remains compatible',async()=>{
 const server=new WebSocketServer({host:'127.0.0.1',port:0});await new Promise(r=>server.once('listening',r));let stats
 server.on('connection',ws=>ws.once('message',()=>{ws.send(JSON.stringify({type:'ready',transport}));ws.send(JSON.stringify({type:'result',result:{completed:true,compatibility:true}}))}))
 try{const result=await runBalanceSession({apiUrl:'ws://127.0.0.1:'+server.address().port,mode:'balance',uid:'102515702',owner:'1',onStats:s=>stats=s});assert.equal(result.completed,true);assert.equal(stats.udpTransport,transport||'json');assert.equal(stats.udpEdgeAck,false)}finally{await new Promise(r=>server.close(r))}
})
