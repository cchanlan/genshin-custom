import { apiAddress } from './balanceEndpoint.js'
import { openBalanceSocket,markBalanceSocketFailure } from './balanceSocket.js'
import { getBalanceConfig } from './balanceConfig.js'
export { apiAddress } from './balanceEndpoint.js'
import { getGameDevice } from './gameDevice.js'
import https from 'node:https'
import dns from 'node:dns'
import net from 'node:net'
import dgram from 'node:dgram'
import WebSocket from 'ws'
import { UDP_BATCH, decodeBatch, createBatchSender } from './balanceUdpBatch.js'
import { UDP_EDGE_ACK, createUdpAck } from './balanceUdpAck.js'
import { UDP_BROTLI, createUdpCompression } from './balanceUdpCompression.js'
import { pruneEntries } from './boundedMap.js'
import { authHeadersForStart } from './apiTokenStore.js'

const MAX_BODY = 2 * 1024 * 1024
const RATE_KEY = Symbol.for('genshin.balance.api.session-rate.v1')
const API_RATE_WINDOW_MS = 61_000
async function reserveApiRateSlot(mode, owner) {
  if (!['balance', 'legends', 'starrail', 'starrail_redeem', 'craft', 'expedition', 'daily_claim', 'routine', 'domain'].includes(mode)) return
  const state = globalThis[RATE_KEY] ||= { last: new Map(), tails: new Map() }
  const key = `${mode}:${owner}`
  pruneEntries(state.last, lastAt => !Number.isFinite(lastAt) || lastAt + API_RATE_WINDOW_MS <= Date.now())
  const previous = state.tails.get(key) || Promise.resolve()
  let release
  const turn = new Promise(resolve => { release = resolve })
  state.tails.set(key, turn)
  await previous
  try {
    pruneEntries(state.last, lastAt => !Number.isFinite(lastAt) || lastAt + API_RATE_WINDOW_MS <= Date.now())
    const wait = Math.max(0, (state.last.get(key) || 0) + API_RATE_WINDOW_MS - Date.now())
    if (wait) await new Promise(resolve => setTimeout(resolve, wait))
    state.last.set(key, Date.now())
  } finally {
    release()
    if (state.tails.get(key) === turn) state.tails.delete(key)
  }
}
const routes = new Map([
  ['cngfdispatch.yuanshen.com/query_cur_region', ['GET', 2]],
  ['cnqddispatch.yuanshen.com/query_cur_region', ['GET', 2]],
  ['api-takumi.mihoyo.com/binding/api/getUserGameRolesByCookie', ['GET', 1]],
  ['api-takumi.mihoyo.com/account/binding/api/genAuthKeyByCookieToken', ['POST', 1]],
  ['public-operation-hkrpg.mihoyo.com/common/apicdkey/api/exchangeCdkey', ['GET', 1]],
  ['prod-gf-cn-dp01.bhsr.com/query_gateway', ['GET', 1]],
  ['hkrpg-sdk.mihoyo.com/hkrpg_cn/combo/panda/qrcode/fetch', ['POST', 1]],
  ['hkrpg-sdk.mihoyo.com/hkrpg_cn/combo/panda/qrcode/scan', ['POST', 1]],
  ['hkrpg-sdk.mihoyo.com/hkrpg_cn/combo/panda/qrcode/query', ['POST', 1]],
  ['hkrpg-sdk.mihoyo.com/hkrpg_cn/combo/granter/login/v2/login', ['POST', 1]],
  ...['scanQRLogin', 'confirmQRLogin'].map(p => [`passport-api.mihoyo.com/account/ma-cn-passport/app/${p}`, ['POST', 1]]),
  ...['fetch', 'scan', 'query'].map(p => [`hk4e-sdk.mihoyo.com/hk4e_cn/combo/panda/qrcode/${p}`, ['POST', 1]]),
  ['hk4e-sdk.mihoyo.com/hk4e_cn/combo/granter/login/v2/login', ['POST', 1]],
  ...['scanQRLogin', 'confirmQRLogin'].map(p => [`passport-api.mihoyo.com/account/ma-cn-passport/app/${p}`, ['POST', 1]])
])
export function publicIPv4(address) {
  if (net.isIP(address) !== 4) return false
  const [a, b] = address.split('.').map(Number)
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && [0, 168].includes(b)) ||
    (a === 198 && [18, 19, 51].includes(b)) || (a === 203 && b === 0))
}
export function officialRequest(message, credentials, counts) {
  const u = new URL(message.url)
  const key = u.hostname + u.pathname, rule = routes.get(key)
  if (u.protocol !== 'https:' || (u.port && u.port !== '443') || u.username || u.password || u.hash || !rule || message.method !== rule[0]) throw new Error('不允许的官方请求')
  const count = (counts.get(key) || 0) + 1
  if (count > rule[1]) throw new Error('重复登录请求已停止')
  counts.set(key, count)
  const headers = {}
  for (const [k, v] of Object.entries(message.headers || {})) {
    if (!/^(user-agent|content-type|accept|referer|ds|x-rpc-[a-z_]+)$/i.test(k) || typeof v !== 'string' || /[\r\n]/.test(v)) continue
    headers[k] = v
  }
  if (u.hostname === 'api-takumi.mihoyo.com') headers.Cookie = credentials.ck
  if (u.hostname === 'passport-api.mihoyo.com') {
    const e = credentials.entry
    if (!e?.stoken || !e.mid) throw new Error('缺少本人登录凭据')
    headers.Cookie = `stuid=${credentials.owner};stoken=${e.stoken};${e.ltoken ? `ltoken=${e.ltoken};` : ''}mid=${e.mid};`
  }
  const body = message.body === undefined || message.body === null ? undefined : String(message.body)
  if (body && Buffer.byteLength(body) > 32768) throw new Error('请求过大')
  if (Object.values(headers).some(v => typeof v !== 'string' || /[\r\n]/.test(v))) throw new Error('凭据格式不正确')
  return { url: u, method: message.method, headers, body }
}
function directHttp(spec, signal, agent) {
  return new Promise((resolve, reject) => {
    const request = https.request(spec.url, { method: spec.method, headers: spec.headers, agent, signal,
      lookup(host, options, cb) {
        dns.lookup(host, { family: 4 }, (err, address, family) => {
          if (err || !publicIPv4(address)) return cb(new Error('官方地址解析失败'))
          cb(null, options?.all ? [{ address, family }] : address, family)
        })
      }
    }, response => {
      const localAddress = response.socket?.localAddress
      const chunks = []; let size = 0
      response.on('data', b => { size += b.length; if (size > MAX_BODY) request.destroy(new Error('响应过大')); else chunks.push(b) })
      response.on('error', reject)
      response.on('end', () => {
        const allowNon200 = spec.url.hostname === 'public-operation-hkrpg.mihoyo.com' && spec.url.pathname === '/common/apicdkey/api/exchangeCdkey'
        if (response.statusCode !== 200 && !allowNon200) return reject(new Error('官方请求未成功'))
        resolve({ localAddress, status: response.statusCode, body: Buffer.concat(chunks).toString('base64') })
      })
    })
    request.setTimeout(20000, () => request.destroy(new Error('官方请求超时')))
    request.on('error', reject); request.end(spec.body)
  })
}
async function runBalanceAttempt({ apiUrl, uid, owner, device, fp, credentials = {}, channel = '', biliCredential = null, biliAccessKey, discoverUid = false, signal, mode = 'balance', redeemCode = '', craftCount, requestId, domainOrder, dungeonId, domainCount, onStats, beforeConnect, routineStep, onRoutineStep, progressAware = false, apiToken = '', botId = '', _skipRateSlot = false }) {
  const cancelledResult = () => ({ completed: false, code: 'cancelled', message: '已取消本次登录。' })
  if (signal?.aborted) return cancelledResult()
  let gameDevice=''
  if (['balance', 'legends','starrail','starrail_redeem','craft','expedition','daily_claim', 'routine', 'domain'].includes(mode)) {
    try { gameDevice=await getGameDevice({game:['starrail','starrail_redeem'].includes(mode)?'sr':'gs',owner,uid}) }
    catch { return {completed:false,message:'固定游戏设备记录读取失败，请联系管理员检查设备记录。'} }
  }
  // Match the API's per-owner/per-mode 60-second guard without returning a
  // misleading not_sent result for an operation already accepted into queue.
  if (!_skipRateSlot && /^https:\/\//i.test(String(apiUrl))) await reserveApiRateSlot(mode, owner)
  if (typeof beforeConnect === 'function' && !['craft_status','expedition_status','daily_status','daily_claim_status','realm_coin_status','realm_fetter_status','realm_resin_status','battlepass_status','mail_claim_status'].includes(mode)) {
    let allowed = false
    try { allowed = await beforeConnect() !== false } catch {}
    if (!allowed) {
      const base = { uid: Number(uid), requestId, completed: false, status: 'not_sent', message: '排队期间账号绑定或登录状态已变更，本次未发起新的游戏请求。' }
      if (mode === 'craft') return { ...base, count: craftCount }
      if (mode === 'domain') return { ...base, count: domainCount, domainOrder, dungeonId }
      if (mode === 'expedition') return { ...base, claimed: 0, redispatched: 0 }
      if (mode==='daily_claim') return { ...base, crafted: 0, stages: 0, bonus: false }
      return base
    }
  }
  let connected
  try { connected=await openBalanceSocket(apiUrl,{preferredIps:getBalanceConfig().cfPreferredIps}) } catch {
    try{globalThis.logger?.warn?.('[游戏连接] '+JSON.stringify({mode,stage:'api_connect',http:0,udpSent:0,udpReceived:0}))}catch{}
    return {completed:false,transportFailure:true,startSent:false,message:'游戏服务连接未建立，请稍后再试。'}
  }
  if (signal?.aborted) { connected.terminate(); return cancelledResult() }
  return new Promise(resolve => {
    let ws=connected, udp, opened = false, ended = false, ready = false, phase = false
    let binaryUdp = false, batch, compression, localAck, edgeAck = false
    let disconnectPacket, udpBytes = 0, totalBytes = 0, httpCount = 0
    const counts = new Map(), abort = new AbortController()
    const httpAgent = new https.Agent({ keepAlive: true, maxSockets: 4, maxFreeSockets: 2 })
    const startedAt = Date.now()
    let stage = 'api_ready', authRetcode
    const stats = { httpRequests: 0, udpSent: 0, udpReceived: 0 }
    const timeoutMessage = () => authRetcode === -100
      ? '登录凭据已失效，请私聊机器人发送 #扫码登录 后重试'
      : !ready ? '余额API连接超时，请联系机器人管理员检查网络'
        : phase ? '米游社登录接口响应超时，请稍后再试'
          : stats.udpSent > 0 && stats.udpReceived === 0 ? '游戏服务器未响应，请联系机器人管理员检查出站UDP网络'
            : '余额读取超时，请稍后再试'
    const cancelled = () => finish({completed:false,code:'cancelled',message:'已取消本次登录。'})
    const finish = result => {
      if (ended) return
      ended = true; batch?.close()
      if (localAck) { stats.udpLocalAck = localAck.stats(); localAck.close() }
      if (compression) { stats.udpCompression = compression.stats(); compression.close() }
      clearTimeout(timer); clearInterval(liveness); signal?.removeEventListener('abort', cancelled); abort.abort(); httpAgent.destroy()
      if (!result?.completed && !String(result?.code || '').startsWith('auth_')) {
        // Only local stage names and counters are logged. Never print errors,
        // account ids, URLs, cookies or official response bodies.
        try { globalThis.logger?.warn?.('[游戏连接] ' + JSON.stringify({ mode, stage, elapsedMs: Date.now() - startedAt,
          http: stats.httpRequests, udpSent: stats.udpSent, udpReceived: stats.udpReceived,
          ...(Number.isInteger(authRetcode) ? { authRetcode } : {}) })) } catch {}
      }
      // A dropped API link must also end the temporary game connection.
      if (udp && disconnectPacket) { try { udp.send(disconnectPacket, () => { try { udp.close() } catch {} }) } catch { try { udp.close() } catch {} } }
      else if (udp) { try { udp.close() } catch {} }
      if (ws) ws.terminate()
      onStats?.({ ...stats }); resolve(result)
    }
    const fail = () => finish({ completed: false, transportFailure:true, startSent:true, message: '余额API连接或本机网络请求未完成，请稍后再试' })
    const timer = setTimeout(() => finish({ completed: false, transportFailure:true, startSent:true, message: timeoutMessage() }), mode==='routine'?910000:mode==='domain'?1800000:240000)
    const send = message => {
      if (ended || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 4 * MAX_BODY) throw new Error('连接不可用')
      ws.send(JSON.stringify(message))
    }
    let lastInbound=Date.now()
    const liveness=setInterval(()=>{
      if(ended)return
      if(Date.now()-lastInbound>45000)return fail()
      try{ws.ping()}catch{fail()}
    },10000)
    liveness.unref?.()
    signal?.addEventListener('abort',cancelled,{once:true})
    if(signal?.aborted){cancelled();return}
    ws.on('ping',()=>{lastInbound=Date.now()});ws.on('pong',()=>{lastInbound=Date.now()})
    const startSession=()=>{ stage = 'api_ready'; const auth = ['routine','routine_info','domain'].includes(mode) && !apiToken ? authHeadersForStart(botId) : {}; send({ type: 'start', version: 1, transports: ['bili_login','starrail','balance', 'legends','craft','expedition','daily_claim', 'routine', 'domain'].includes(mode) ? [UDP_BROTLI, UDP_BATCH] : [UDP_BATCH], features: ['bili_login','starrail','balance', 'legends','craft','expedition','daily_claim', 'routine', 'domain'].includes(mode) ? [UDP_EDGE_ACK] : [], mode, ...(apiToken?{apiToken:String(apiToken),botId:String(botId||'')}:auth), gameDevice, ...(discoverUid?{discoverUid:true}:{}), ...(channel==='bilibili_pc'?{channel,credential:mode==='bili_auth'?{access_key:biliAccessKey}:{account_uid:String(biliCredential?.account_uid||''),account_token:String(biliCredential?.account_token||''),account_type:Number(biliCredential?.account_type||0),device:String(biliCredential?.device||'')}}:{}), ...(mode==='routine'?{step:routineStep,progressAware:progressAware===true}:{}), ...(mode==='starrail_redeem'?{code:String(redeemCode||'').toUpperCase()}:{}), ...(['expedition','expedition_status','daily_claim','daily_status', 'daily_claim_status','realm_coin_status','realm_fetter_status','realm_resin_status','battlepass_status','mail_claim_status'].includes(mode) ? { requestId } : ['craft','craft_status'].includes(mode) ? { count: craftCount, requestId } : mode==='domain' ? { count: domainCount, domainOrder, dungeonId, requestId } : {}), uid: String(uid || ''), owner: String(owner || ''), device: typeof device === 'string' ? device.slice(0, 128) : '', fp: fp?.data?.device_fp || '' }) }

    const receiveBatch = raw => {
      for (const data of decodeBatch(raw)) {
        if (ended) return
        udpBytes += data.length
        if (udpBytes > 24 * MAX_BODY) throw new Error('UDP traffic limit')
        stats.udpSent++; udp.send(data, err => { if (err) fail() })
      }
    }
    ws.on('error', () => { if(!ended)markBalanceSocketFailure(ws);fail() }); ws.on('close', () => { if (!ended) { markBalanceSocketFailure(ws); fail() } })
    ws.on('message', async (raw, isBinary) => {
      if (ended) return
      lastInbound=Date.now()
      try {
        totalBytes += raw.length
        if (totalBytes > 32 * MAX_BODY) throw new Error('流量超限')
        if (isBinary) {
          if (!ready || !binaryUdp || !udp) throw new Error('Unexpected UDP batch')
          if (compression) compression.receive(raw); else receiveBatch(raw)
          return
        }
        const m = JSON.parse(raw.toString())
        if (m.type === 'ready') {
          const transport = m.transport ?? 'json'
          if (ready || ![UDP_BROTLI, UDP_BATCH, 'json'].includes(transport) || (transport === UDP_BROTLI && !['bili_login','starrail','balance', 'legends','craft','expedition','daily_claim', 'routine', 'domain'].includes(mode))) throw new Error('Invalid transport negotiation')
          edgeAck = m.features?.includes(UDP_EDGE_ACK) === true && ['bili_login','starrail','balance', 'legends','craft','expedition','daily_claim', 'routine', 'domain'].includes(mode)
          stats.udpEdgeAck = edgeAck
          stage = 'official_login'; ready = true; binaryUdp = transport !== 'json'; stats.udpTransport = transport
          const sendBinary = data => {
            if (ended || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > 4 * MAX_BODY) throw new Error('Connection unavailable')
            ws.send(data)
          }
          if (transport === UDP_BROTLI) compression = createUdpCompression(sendBinary, receiveBatch, fail)
          if (binaryUdp) batch = createBatchSender(data => compression ? compression.send(data) : sendBinary(data), fail)
          return
        }
        if (m.type === 'result') {
          stage = 'api_result'
          return finish(m.result)
        }
        if(m.type==='routineStep'){
          if(mode!=='routine'||!ready||typeof onRoutineStep!=='function')throw Error('unexpected routine step')
          const next=await onRoutineStep(m)
          if(!ended)send({type:'routineNext',id:m.id,next:next??null})
          return
        }
        if (!ready) throw new Error('会话未就绪')
        if (m.type === 'http') {
          if (++httpCount > 10 || phase) throw new Error('非法请求顺序')
          phase = true; stage = 'official_http'
          const spec = officialRequest(m, { ...credentials, owner: String(owner) }, counts)
          let r
          try { r = await directHttp(spec, abort.signal, httpAgent) } catch (error) {
            globalThis.logger?.warn?.('[游戏连接] ' + JSON.stringify({ mode, stage: 'official_http', error: String(error?.code || error?.name || 'request_failed').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) }))
            throw error
          }
          if (new URL(spec.url).hostname === 'passport-api.mihoyo.com') {
            try {
              const code = JSON.parse(Buffer.from(r.body, 'base64').toString('utf8'))?.retcode
              if (Number.isInteger(code)) authRetcode = code
            } catch {}
          }
          stats.httpRequests++; stats.httpLocalAddress = r.localAddress
          if (!ended) send({ type: 'httpResult', id: m.id, status: r.status, body: r.body })
          phase = false; stage = 'api_wait'; return
        }
        if (m.type === 'udpOpen') {
          if (opened || !publicIPv4(m.host) || !Number.isInteger(m.port) || (['starrail','starrail_redeem'].includes(mode) ? m.port !== 23301 : (m.port < 20000 || m.port > 22999))) throw new Error('不允许的游戏网关')
          stage = 'game_udp'; opened = true; udp = dgram.createSocket('udp4')
          udp.on('error', fail)
          udp.on('message', data => {
            try {
              udpBytes += data.length; if (data.length > 4096 || udpBytes > 24 * MAX_BODY) throw new Error('UDP流量超限')
              if (data.length === 20 && data.readUInt32BE(0) === 0x145 && data.readUInt32BE(16) === 0x14514545) {
                disconnectPacket = Buffer.alloc(20); [0x194, data.readUInt32BE(4), data.readUInt32BE(8), 0, 0x19419494].forEach((n, i) => disconnectPacket.writeUInt32BE(n, i * 4))
                if (edgeAck && !localAck) {
                  const prefix = Buffer.alloc(8); prefix.writeUInt32LE(data.readUInt32BE(4)); prefix.writeUInt32LE(data.readUInt32BE(8),4)
                  localAck = createUdpAck(mode === 'starrail' ? 28 : 32, prefix, packet => { stats.udpSent++; udp.send(packet, error => { if (error) fail() }) })
                }
              }
              stats.udpReceived++; if (binaryUdp) batch.push(data); else send({ type: 'udp', data: data.toString('base64') })
              localAck?.receive(data)
            } catch { fail() }
          })
          udp.connect(m.port, m.host, () => {
            // Keep bursts of fragmented game replies in the local receive queue.
            try { udp.setRecvBufferSize(4 * MAX_BODY) } catch {}
            try { stats.udpReceiveBuffer = udp.getRecvBufferSize() } catch {}
            stats.udpLocalAddress = udp.address().address
            try { send({ type: 'udpReady', id: m.id }) } catch { fail() }
          }); return
        }
        if (m.type === 'udp') {
          const data = Buffer.from(m.data, 'base64'); udpBytes += data.length
          if (!udp || data.length > 4096 || udpBytes > 24 * MAX_BODY) throw new Error('无效UDP数据')
          stats.udpSent++; udp.send(data, err => { if (err) fail() }); return
        }
        throw new Error('未知API消息')
      } catch { fail() }
    })
    try { startSession() } catch { fail() }
  })
}

const ENDPOINT_STATE=Symbol.for('genshin.balance.endpoint.preference.v1')
export async function runBalanceSession(options){
 if(options.signal?.aborted)return {completed:false,code:'cancelled',message:'已取消本次登录。'}
 const config=getBalanceConfig()
 let fallback=options.fallbackApiUrl
 if(fallback===undefined)fallback=options.apiUrl===config.apiUrl?config.fallbackApiUrl:''
 const primary=apiAddress(options.apiUrl)
 const secondary=fallback?apiAddress(fallback):''
 const key=primary+'|'+secondary
 const state=globalThis[ENDPOINT_STATE]||=(new Map())
 const preference=state.get(key)||0
 if(state.size>32)for(const[k,until]of state)if(until<=Date.now())state.delete(k)
 const endpoints=secondary&&secondary!==primary?(preference>Date.now()?[secondary,primary]:[primary,secondary]):[primary]
 const readonly=['craft_status','expedition_status','daily_status','daily_claim_status','routine_info','bili_info','bili_auth','preflight','battlepass_status','mail_claim_status'].includes(options.mode)
 let result
 for(let i=0;i<endpoints.length;i++){
  result=await runBalanceAttempt({...options,apiUrl:endpoints[i],_skipRateSlot:i>0})
  if(!result?.transportFailure){if(endpoints[i]===secondary)state.set(key,Date.now()+120000);return result}
  if(secondary)state.set(key,Date.now()+120000)
  // A sent start may already have changed game resources. Only status reads
  // can switch after that point; callers reconcile the original request id.
  if(result.startSent!==false&&!readonly)break
 }
 return result
}