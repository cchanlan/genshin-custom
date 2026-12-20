import test from 'node:test'
import assert from 'node:assert/strict'
import {WebSocketServer} from 'ws'
import {DEFAULT_CF_PREFERRED_IPS,parseCloudflarePreferredIps,openPreferredWebSocket} from '../model/balanceSocket.js'

test('Cloudflare preferred IP list parses custom values and explicit off',()=>{
 assert.deepEqual(parseCloudflarePreferredIps(''),{disabled:false,ips:[]})
 assert.deepEqual(parseCloudflarePreferredIps('off'),{disabled:true,ips:[]})
 assert.deepEqual(parseCloudflarePreferredIps('172.64.155.209,\n198.41.192.7 104.21.96.133,172.64.155.209,bad'),{disabled:false,ips:['172.64.155.209','198.41.192.7','104.21.96.133']})
 assert.ok(DEFAULT_CF_PREFERRED_IPS.length>=6&&DEFAULT_CF_PREFERRED_IPS.every(ip=>/^\d+\.\d+\.\d+\.\d+$/.test(ip)))
})

test('preferred IP ranking skips an unreachable edge and rejects when all fail',async()=>{
 const server=new WebSocketServer({host:'127.0.0.1',port:0});await new Promise(resolve=>server.once('listening',resolve))
 const port=server.address().port,host='cf-race-'+Date.now()+'.invalid'
 try{
  const probe=async (_host,ip)=>{if(ip!=='127.0.0.1')throw Error('unreachable');return 5}
  const ws=await openPreferredWebSocket(`ws://${host}:${port}/v1/balance`,['127.0.0.2','127.0.0.1'],{timeout:2000,host,cache:false,probe})
  assert.equal(ws.__cfPreferredIp,'127.0.0.1')
  ws.terminate()
  await assert.rejects(()=>openPreferredWebSocket(`ws://${host}:${port}/v1/balance`,['127.0.0.2','127.0.0.3'],{timeout:1200,host,cache:false,probe:async()=>{throw Error('unreachable')}}))
 }finally{for(const client of server.clients)client.terminate();await new Promise(resolve=>server.close(resolve))}
})
