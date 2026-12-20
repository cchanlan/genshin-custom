import tls from 'node:tls'
import net from 'node:net'
import dns from 'node:dns/promises'
import https from 'node:https'
import WebSocket,{createWebSocketStream}from 'ws'
import {apiAddress,isDirectApi,DIRECT_TLS_CA,DIRECT_TLS_NAME,DEFAULT_BALANCE_HOST}from './balanceEndpoint.js'

export const DEFAULT_CF_PREFERRED_IPS=Object.freeze([
 '172.64.155.209','104.18.32.7','198.41.192.7','198.41.200.33',
 '104.21.96.133','172.67.180.254','104.17.147.22'
])
const CF_STATE=Symbol.for('genshin.balance.cf.preferred.v1')
const cfState=globalThis[CF_STATE]||={best:new Map(),failed:new Map(),dns:new Map()}
const CACHE_TTL=10*60*1000,FAIL_TTL=60000,DNS_TTL=60000,MAX_CANDIDATES=12

export function parseCloudflarePreferredIps(value){
 const text=Array.isArray(value)?value.join(','):String(value??'').trim()
 if(!text)return {disabled:false,ips:[]}
 if(/^(?:off|false|none|0)$/i.test(text))return {disabled:true,ips:[]}
 const ips=[]
 for(const token of text.split(/[\s,;]+/)){
  const ip=token.trim()
  if(net.isIP(ip)&&!ips.includes(ip))ips.push(ip)
 }
 return {disabled:false,ips}
}

function failedKey(host,ip){return host+'\0'+ip}
function isFailed(host,ip,now=Date.now()){
 const key=failedKey(host,ip),until=cfState.failed.get(key)
 if(!until)return false
 if(until<=now){cfState.failed.delete(key);return false}
 return true
}
function markFailed(host,ip){
 if(!host||!ip)return
 cfState.failed.set(failedKey(host,ip),Date.now()+FAIL_TTL)
 if(cfState.best.get(host)?.ip===ip)cfState.best.delete(host)
 if(cfState.failed.size>128)for(const [key,until] of cfState.failed)if(until<=Date.now())cfState.failed.delete(key)
}
export function markBalanceSocketFailure(ws){
 const host=ws?.__cfPreferredHost,ip=ws?.__cfPreferredIp
 if(host&&ip)markFailed(host,ip)
}

async function resolveDnsIps(host){
 const cached=cfState.dns.get(host)
 if(cached&&Date.now()-cached.at<DNS_TTL)return cached.ips
 try{
  const rows=await dns.lookup(host,{all:true,family:4})
  const ips=[...new Set(rows.map(row=>row.address).filter(ip=>net.isIP(ip)))]
  cfState.dns.set(host,{at:Date.now(),ips})
  return ips
 }catch{return cached?.ips||[]}
}

function lookupFor(ip){
 const family=net.isIP(ip)
 return (hostname,options,callback)=>{
  if(typeof options==='function'){callback=options;options={}}
  if(options?.all)callback(null,[{address:ip,family}])
  else callback(null,ip,family)
 }
}

function webSocketForIp(address,ip,timeout){
 return new WebSocket(address,{
  maxPayload:6*1024*1024,perMessageDeflate:false,followRedirects:false,handshakeTimeout:timeout,lookup:lookupFor(ip)
 })
}

function probeTls(host,ip,port,timeout){
 return new Promise((resolve,reject)=>{
  const started=Date.now()
  const socket=tls.connect({host:ip,port,servername:net.isIP(host)?undefined:host,rejectUnauthorized:true,minVersion:'TLSv1.2'})
  let settled=false
  const finish=error=>{
   if(settled)return
   settled=true;clearTimeout(timer);socket.off('secureConnect',ready);socket.off('error',failed);try{socket.destroy()}catch{}
   error?reject(error):resolve(Date.now()-started)
  }
  const ready=()=>finish(),failed=error=>finish(error)
  const timer=setTimeout(()=>finish(Error('TLS probe timeout')),Math.max(300,timeout))
  socket.once('secureConnect',ready);socket.once('error',failed)
 })
}

function probeHealth(host,ip,port,timeout){
 return new Promise((resolve,reject)=>{
  const started=Date.now()
  const req=https.request(`https://${host}:${port}/healthz`,{
   method:'GET',agent:false,lookup:lookupFor(ip),timeout,
   headers:{'User-Agent':'Genshin-Balance-IP-Probe/1.0','Cache-Control':'no-cache'}
  },response=>{
   response.resume()
   if(response.statusCode!==200){response.destroy();reject(Error('health status '+response.statusCode));return}
   response.on('end',()=>resolve(Date.now()-started))
  })
  req.on('timeout',()=>req.destroy(Error('health timeout')))
  req.on('error',reject);req.end()
 })
}

function openViaIp(address,ip,timeout){
 return new Promise((resolve,reject)=>{
  const started=Date.now(),ws=webSocketForIp(address,ip,timeout)
  let settled=false
  const cleanup=()=>{ws.off('open',ready);ws.off('error',failed);ws.off('close',closed)}
  const ready=()=>{if(settled)return;settled=true;cleanup();resolve({ws,ip,ms:Date.now()-started})}
  const failed=error=>{if(settled)return;settled=true;cleanup();try{ws.terminate()}catch{};reject(error)}
  const closed=()=>failed(Error('websocket closed before open'))
  ws.once('open',ready);ws.once('error',failed);ws.once('close',closed)
 })
}

function attachPreferred(ws,host,ip){
 ws.__cfPreferredHost=host;ws.__cfPreferredIp=ip
 return ws
}

export async function openPreferredWebSocket(address,candidates,{timeout=12000,host=new URL(address).hostname,cache=true,probe}={}){
 const deadline=Date.now()+timeout
 const raw=[...new Set((candidates||[]).filter(ip=>net.isIP(ip)))]
 const now=Date.now(),best=cache?cfState.best.get(host):null
 if(cache&&best&&now-best.selectedAt<CACHE_TTL&&!isFailed(host,best.ip,now)){
  try{
   const winner=await openViaIp(address,best.ip,Math.max(1000,Math.min(6000,deadline-Date.now())))
   best.usedAt=Date.now()
   return attachPreferred(winner.ws,host,winner.ip)
  }catch{markFailed(host,best.ip)}
 }
 const allowed=raw.filter(ip=>!isFailed(host,ip,now))
 const pool=(allowed.length?allowed:raw).slice(0,MAX_CANDIDATES)
 if(!pool.length)throw Error('no preferred IP available')
 const url=new URL(address),port=Number(url.port)||(url.protocol==='wss:'?443:80)
 const probeTimeout=Math.max(300,Math.min(1200,deadline-Date.now()-500))
 const probeFn=probe||(host===DEFAULT_BALANCE_HOST?probeHealth:probeTls)
 const probed=await Promise.allSettled(pool.map(async ip=>({ip,ms:await probeFn(host,ip,port,probeTimeout)})))
 const ranked=probed.filter(item=>item.status==='fulfilled').map(item=>item.value).sort((a,b)=>a.ms-b.ms).map(item=>item.ip)
 const order=[...new Set([...ranked,...pool])]
 let lastError
 for(const ip of order){
  const left=deadline-Date.now()
  if(left<300)break
  try{
   const winner=await openViaIp(address,ip,Math.max(300,Math.min(2200,left)))
   if(cache){
    cfState.best.set(host,{ip:winner.ip,selectedAt:Date.now(),usedAt:Date.now()})
    if(cfState.best.size>32)for(const key of cfState.best.keys()){cfState.best.delete(key);if(cfState.best.size<=24)break}
   }
   return attachPreferred(winner.ws,host,winner.ip)
  }catch(error){lastError=error;markFailed(host,ip)}
 }
 throw lastError||Error('preferred IP unavailable')
}

function preferredPolicy(host,preferredIps){
 const parsed=parseCloudflarePreferredIps(preferredIps)
 if(parsed.disabled)return {enabled:false,ips:[]}
 if(parsed.ips.length)return {enabled:true,ips:parsed.ips}
 return host===DEFAULT_BALANCE_HOST?{enabled:true,ips:[...DEFAULT_CF_PREFERRED_IPS]}:{enabled:false,ips:[]}
}

export async function openBalanceSocket(address,{timeout=12000,ca=DIRECT_TLS_CA,servername=DIRECT_TLS_NAME,allowTestDirect=false,preferredIps=''}={}){
 const direct=isDirectApi(address)||allowTestDirect
 const endpoint=allowTestDirect?address:apiAddress(address)
 if(!direct){
  const url=new URL(endpoint),policy=preferredPolicy(url.hostname,preferredIps)
  if(url.protocol==='wss:'&&policy.enabled){
   const deadline=Date.now()+timeout
   const dnsIps=await Promise.race([resolveDnsIps(url.hostname),new Promise(resolve=>setTimeout(()=>resolve([]),250))])
   const candidates=[...new Set([...policy.ips,...dnsIps])].slice(0,MAX_CANDIDATES)
   try{return await openPreferredWebSocket(endpoint,candidates,{timeout:Math.max(1000,Math.min(7000,deadline-Date.now())),host:url.hostname})}catch{}
   const remaining=deadline-Date.now()
   if(remaining>800){
    try{return await openWebSocket(endpoint,{handshakeTimeout:remaining})}catch{}
   }
   throw Error('cloudflare preferred ip connection failed')
  }
  return openWebSocket(endpoint,{handshakeTimeout:timeout})
 }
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
