import tls from 'node:tls'
import WebSocket,{createWebSocketStream}from 'ws'
import {apiAddress,isDirectApi,DIRECT_TLS_CA,DIRECT_TLS_NAME}from './balanceEndpoint.js'

export async function openBalanceSocket(address,{timeout=12000,ca=DIRECT_TLS_CA,servername=DIRECT_TLS_NAME,allowTestDirect=false}={}){
 const direct=isDirectApi(address)||allowTestDirect
 const endpoint=allowTestDirect?address:apiAddress(address)
 if(!direct)return openWebSocket(endpoint,{handshakeTimeout:timeout})
 let outer,stream,secure,inner
 const close=()=>{inner?.terminate();secure?.destroy();stream?.destroy();outer?.terminate()}
 try {
  outer=await openWebSocket(endpoint,{handshakeTimeout:timeout,maxPayload:256*1024})
  stream=createWebSocketStream(outer,{highWaterMark:65536})
  stream.on('error',()=>{})
  secure=tls.connect({socket:stream,ca,servername,rejectUnauthorized:true,minVersion:'TLSv1.2'})
  secure.on('error',()=>{})
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('direct TLS timeout')),timeout)
   const finish=error=>{clearTimeout(timer);secure.off('secureConnect',ready);secure.off('error',failed);secure.off('close',ended);error?reject(error):resolve()}
   const ready=()=>finish(),failed=error=>finish(error),ended=()=>finish(Error('direct TLS closed'))
   secure.once('secureConnect',ready);secure.once('error',failed);secure.once('close',ended)
  })
  inner=await openWebSocket('wss://'+servername+'/v1/balance',{handshakeTimeout:timeout,createConnection:()=>secure,ca,servername})
  inner.once('close',()=>{secure.destroy();stream.destroy();outer.terminate()})
  outer.once('close',()=>inner.terminate())
  return inner
 }catch(error){close();throw error}
}
function openWebSocket(address,options){
 return new Promise((resolve,reject)=>{
  const ws=new WebSocket(address,{maxPayload:6*1024*1024,perMessageDeflate:false,followRedirects:false,...options})
  const failed=error=>{ws.off('open',opened);ws.terminate();reject(error)}
  const opened=()=>{ws.off('error',failed);ws.on('error',()=>{});resolve(ws)}
  ws.once('open',opened);ws.once('error',failed)
 })
}
