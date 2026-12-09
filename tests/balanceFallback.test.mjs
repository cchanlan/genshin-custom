import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import tls from 'node:tls'
import {WebSocketServer,createWebSocketStream}from 'ws'
import {pipeline}from 'node:stream'
import {runBalanceSession}from '../model/balanceTransport.js'
import {openBalanceSocket}from '../model/balanceSocket.js'
import {apiAddress,DIRECT_BALANCE_API,DIRECT_TLS_CA}from '../model/balanceEndpoint.js'

async function fixture(onStart){
 const server=new WebSocketServer({host:'127.0.0.1',port:0});await new Promise(r=>server.once('listening',r));const starts=[]
 server.on('connection',ws=>ws.on('message',raw=>{const m=JSON.parse(raw);starts.push(m);onStart(ws,m)}))
 return {server,starts,url:'ws://127.0.0.1:'+server.address().port,close:async()=>{for(const ws of server.clients)ws.terminate();await new Promise(r=>server.close(r))}}
}
const reply=(ws,m)=>ws.send(JSON.stringify({type:'result',result:{completed:true,uid:Number(m.uid),requestId:m.requestId,mode:m.mode}}))

test('only the pinned direct HTTP endpoint is accepted on public cleartext URLs',()=>{
 assert.equal(apiAddress(DIRECT_BALANCE_API),'ws://cchanlan.dpdns.org:2536/genshin-api/v1/tunnel')
 for(const u of ['http://evil.invalid:2536/genshin-api/v1/tunnel','http://cchanlan.dpdns.org:2537/genshin-api/v1/tunnel','http://cchanlan.dpdns.org:2536/v1/balance',DIRECT_BALANCE_API+'?token=x'])assert.throws(()=>apiAddress(u))
})
test('failed primary handshake switches to backup and sends exactly one original start',async()=>{
 const backup=await fixture(reply),primary=http.createServer();primary.on('upgrade',(q,s)=>s.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n'));await new Promise(r=>primary.listen(0,'127.0.0.1',r))
 try{const rid='a'.repeat(64);const result=await runBalanceSession({apiUrl:'http://127.0.0.1:'+primary.address().port,fallbackApiUrl:backup.url,mode:'expedition',uid:'100000001',owner:'7',requestId:rid});assert.equal(result.completed,true);assert.equal(backup.starts.length,1);assert.equal(backup.starts[0].requestId,rid);assert.equal(backup.starts[0].mode,'expedition')}finally{await backup.close();await new Promise(r=>primary.close(r))}
})
test('a sent mutation is never replayed but its exact status request can use backup',async()=>{
 const primary=await fixture(ws=>ws.terminate()),backup=await fixture(reply)
 try{const args={apiUrl:primary.url,fallbackApiUrl:backup.url,mode:'expedition',uid:'100000002',owner:'8',requestId:'b'.repeat(64)};const result=await runBalanceSession(args);assert.equal(result.completed,false);assert.equal(result.startSent,true);assert.equal(primary.starts.length,1);assert.equal(backup.starts.length,0);const status=await runBalanceSession({...args,mode:'expedition_status'});assert.equal(status.completed,true);assert.equal(backup.starts.length,1);assert.equal(backup.starts[0].mode,'expedition_status');assert.equal(backup.starts[0].requestId,args.requestId)}finally{await primary.close();await backup.close()}
})
test('read-only reconciliation can switch after primary closes without changing identity',async()=>{
 const primary=await fixture(ws=>ws.terminate()),backup=await fixture(reply)
 try{const args={apiUrl:primary.url,fallbackApiUrl:backup.url,mode:'daily_claim_status',uid:'100000003',owner:'9',requestId:'c'.repeat(64)};const result=await runBalanceSession(args);assert.equal(result.completed,true);assert.equal(primary.starts.length,1);assert.equal(backup.starts.length,1);assert.equal(backup.starts[0].owner,args.owner);assert.equal(backup.starts[0].requestId,args.requestId)}finally{await primary.close();await backup.close()}
})
test('an authoritative business failure does not switch endpoints',async()=>{
 const primary=await fixture(ws=>ws.send(JSON.stringify({type:'result',result:{completed:false,status:'not_sent',message:'rejected'}}))),backup=await fixture(reply)
 try{const result=await runBalanceSession({apiUrl:primary.url,fallbackApiUrl:backup.url,mode:'routine_info'});assert.equal(result.message,'rejected');assert.equal(backup.starts.length,0)}finally{await primary.close();await backup.close()}
})
