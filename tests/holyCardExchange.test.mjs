import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { CardExchangeError, parseExchangeCommand, normalizeCardState, matchCards, exchangeText, rankMatches } from '../model/holyCardExchange.js'
import { HolyCardService, groupMembers } from '../model/holyCardService.js'
const raw = (a = 2, b = 0) => ({ total_num: 2, list: [{ name: '皇帝', is_unlock: a > 0, unlock_num: a, icon: '' }, { name: '女皇', is_unlock: b > 0, unlock_num: b, icon: '' }] })
const state = (a, b) => normalizeCardState(raw(a, b), 1000)
const account = (uid, owner) => ({ uid, owner, ltuid: owner, ck: 'test-only' })
function harness({ other = raw(0, 2), members, queryFail = false, unsupported = 0 } = {}) {
  let now = 1000000
  const db = new Map(), hashes = new Map(), calls = [], users = new Map()
  users.set('A', { owner: 'A', currentUid: '111111111', currentType: 'ck', accounts: [account('111111111', 'A')], unsupported: 0 })
  users.set('B', { owner: 'B', currentUid: '222222222', currentType: 'ck', accounts: [account('222222222', 'B')], unsupported })
  const group = { members: members || new Map([['A', { id: 'A', name: '发起者' }], ['B', { id: 'B', name: '小白', qqLabel: '本群成员' }]]), complete: true }
  const event = { group_id: 'g1', self_id: 'bot', user_id: 'A', sender: { nickname: '发起者' } }
  const payload = new Map([['111111111', raw()], ['222222222', other]])
  const store = { get: async k => db.get(k), setEx: async (k, ttl, v) => db.set(k, v), hGetAll: async k => hashes.get(k) || {}, hSet: async (k, field, v) => hashes.set(k, { ...hashes.get(k), [field]: v }) }
  const service = new HolyCardService({ now: () => now, store: () => store, members: async () => group, user: async e => users.get(e.user_id), fetchState: async a => { calls.push(a.uid); if (queryFail && a.owner === 'B') throw Error('upstream down'); return { retcode: 0, data: { tarot_card_state: payload.get(a.uid) } } } })
  return { service, event, group, users, payload, calls, db, hashes, advance: n => now += n }
}
for (const [text, expected] of [['#原神圣牌交换', { action: 'query', keyword: '' }], ['#原神圣牌交换 女皇', { action: 'query', keyword: '女皇' }], ['#原神圣牌交换 联系 1', { action: 'contact', rank: 1 }], ['#原神圣牌交换 第2页', { action: 'page', page: 2 }], ['#原神圣牌交换 退出', { action: 'leave' }], ['#原神圣牌交换 参与', { action: 'join' }]]) test('指令 '+text, () => assert.deepEqual(parseExchangeCommand(text), expected))
test('不抢喵喵圣牌指令', () => assert.equal(parseExchangeCommand('#月谕圣牌交换'), null))
test('非法联系序号给操作提示', () => assert.throws(() => parseExchangeCommand('#原神圣牌交换 联系 0'), CardExchangeError))
test('皇帝2缺女皇 对应 女皇2缺皇帝', () => { const m = matchCards(state(2, 0), state(0, 2)); assert.equal(m.mutual, true); assert.equal(m.give[0].name, '皇帝'); assert.equal(m.receive[0].name, '女皇'); assert.equal(m.give[0].extra, 1) })
test('只留一张的牌不赠送', () => assert.equal(matchCards(state(2, 0), state(0, 1)), null))
test('没有可给的牌时只算求赠', () => assert.equal(matchCards(state(1, 0), state(0, 2)).mutual, false))
test('指定的是想要的牌而非虚报提供的牌', () => { assert.ok(matchCards(state(2, 0), state(0, 2), '女皇')); assert.equal(matchCards(state(2, 0), state(0, 2), '皇帝'), null) })
for (const invalid of [null, { list: [] }, { ...raw(), total_num: 3 }, { ...raw(), list: [raw().list[0], raw().list[0]] }, { total_num: 1, list: [{ name: '皇帝', is_unlock: true }] }, { total_num: 1, list: [{ name: '皇帝', is_unlock: false, unlock_num: 2 }] }, { total_num: 1, list: [{ name: '皇帝', is_unlock: true, unlock_num: '2' }] }]) test('缺字段/冲突数量不当作缺牌 '+JSON.stringify(invalid), () => assert.throws(() => normalizeCardState(invalid), CardExchangeError))
test('未提供的卡牌行不能视为缺牌', () => { const s = normalizeCardState({ total_num: 1, list: [raw().list[0]] }); assert.equal(matchCards(s, state(0, 2)), null) })
test('非官方远程图标和脚本图标使用默认牌背', () => { const r=raw(); r.list[0].icon='javascript:alert(1)'; assert.equal(normalizeCardState(r).cards[0].icon,'') })
test('自动查询群友，无须任何历史查询', async () => { const h=harness(),d=await h.service.query(h.event); assert.equal(d.matches.length,1);assert.deepEqual(h.calls,['111111111','222222222']);assert.equal(d.matches[0].member.name,'小白') })
test('不在群里的账号不会查询', async () => {const h=harness({members:new Map([['A',{id:'A',name:'A'}]])});await h.service.query(h.event);assert.deepEqual(h.calls,['111111111'])})
test('同一拥有者的小号不参与交换', async () => {const h=harness();h.users.get('B').owner='A';assert.equal((await h.service.query(h.event)).matches.length,0)})
test('自己的其他UID不参与候选', async () => {const h=harness();h.users.get('A').accounts.push(account('222222222','A'));await h.service.query(h.event);assert.deepEqual(h.calls,['111111111'])})
test('UID去重，多群友重复绑定只请求一次', async () => {const h=harness();h.group.members.set('C',{id:'C',name:'另一个QQ'});h.users.set('C',{...h.users.get('B'),owner:'C'});await h.service.query(h.event);assert.equal(h.calls.filter(x=>x==='222222222').length,1)})
test('群友多个角色独立匹配，不合并库存', async () => {const h=harness();h.users.get('B').accounts.push(account('333333333','B'));h.payload.set('333333333',raw(0,1));const d=await h.service.query(h.event);assert.equal(d.matches.length,1);assert.equal(h.calls.length,3)})
test('图片回退文字保留身份、交换方向、序号', async () => {const h=harness(),d=await h.service.query(h.event),t=exchangeText(d);for(const word of ['小白','皇帝','女皇','222222222','联系','每种留一张'])assert.ok(t.includes(word),word)})
test('失败和未查到不是零库存，不虚报无人可换', async () => {const h=harness({queryFail:true}),d=await h.service.query(h.event);assert.match(d.coverage,/失败 1/);assert.match(d.emptyText,/未取得/)})
test('短缓存复用且联系会强制刷新双方', async () => {const h=harness();await h.service.query(h.event);await h.service.query(h.event);assert.equal(h.calls.length,2);const c=await contact(h,1);assert.equal(h.calls.length,4);assert.equal(c.target,'B');assert.match(c.text,/交换圣牌/)})
test('交换后复核不再艾特', async () => {const h=harness();await h.service.query(h.event);h.payload.set('222222222',raw(0,1));await assert.rejects(contact(h,1),/数量已变化/)})
test('成员退群后不联系', async () => {const h=harness();await h.service.query(h.event);h.group.members.delete('B');await assert.rejects(contact(h,1),/不在可联系范围/)})
test('参与开关持久化且每群独立', async () => {const h=harness();await h.service.participation({...h.event,user_id:'B'},false);assert.equal((await h.service.query(h.event)).matches.length,0);assert.equal((await h.service.query({...h.event,group_id:'g2'})).matches.length,1);await h.service.participation({...h.event,user_id:'B'},true);assert.equal((await h.service.query(h.event)).matches.length,1)})
test('已有结果也尊重后来退出的群友', async () => {const h=harness();await h.service.query(h.event);await h.service.participation({...h.event,user_id:'B'},false);await assert.rejects(contact(h,1),/不在可联系范围/);assert.equal((await h.service.page(h.event,1)).matches.length,0)})
test('结果按群、机器人、发送者隔离', async () => {const h=harness();await h.service.query(h.event);for(const e of [{...h.event,group_id:'g2'},{...h.event,user_id:'B'},{...h.event,self_id:'bot2'}])await assert.rejects(h.service.contact(e,1,'A1B2C3'),/已过期/)})
test('十分钟到期不能联系', async () => {const h=harness();await h.service.query(h.event);h.advance(601000);await assert.rejects(contact(h,1),/已过期/)})
test('无Cookie不给别的账号代查，B服授权不触发游戏登录', async () => {const h=harness();h.users.get('A').currentType='bili_pc';await assert.rejects(h.service.query(h.event),/没有可用的米游社 Cookie/);assert.equal(h.calls.length,0)})
test('单向求赠明确区别互换', async () => {const h=harness();h.payload.set('111111111',raw(1,0));const d=await h.service.query(h.event);assert.equal(d.donationOnly,true);assert.equal(d.matches[0].mutual,false);assert.match((await contact(h,1)).text,/商量赠送/)})
test('未完整成员列表不声称全群', async () => {const h=harness();h.group.complete=false;assert.match((await h.service.query(h.event)).coverage,/仅覆盖已确认/)})
test('私聊与频道没有查询副作用', async () => {const h=harness();await assert.rejects(h.service.query({...h.event,group_id:null}),/仅支持/);await assert.rejects(h.service.query({...h.event,guild_id:'guild'}),/不支持频道/);assert.equal(h.calls.length,0)})
test('QQ群成员Map保留数字键但不把OpenID变数字', async () => {const m=await groupMembers({self_id:1,group_id:2,group:{getMemberMap:async()=>new Map([[23,{nickname:'玩家'}]])}});assert.equal(m.members.get('23').name,'玩家');assert.equal(m.complete,true)})
test('QQBot分页成员列表支持OpenID与错误尾行，正确标注局部覆盖', async () => {const bot={adapter:{name:'QQBot'},addPerfix:id=>id.startsWith('app:')?id:'app:'+id};const m=await groupMembers({self_id:'bot',group_id:'g',bot,group:{getMemberList:async()=>[{member_openid:'000ABCD',username:'甲'},{error:true}],getMemberMap:async()=>new Map()}});assert.ok(m.members.has('app:000ABCD'));assert.equal(m.complete,false)})
test('QQBot成功全量成员列表不误标仅覆盖局部', async () => {const bot={adapter:{name:'QQBot'},addPerfix:id=>id.startsWith('app:')?id:'app:'+id};const m=await groupMembers({self_id:'bot',group_id:'g',bot,group:{getMemberList:async()=>[{member_openid:'000ABCD',username:'甲'}]}});assert.equal(m.complete,true);assert.ok(m.members.has('app:000ABCD'))})
test('陌生或报错的成员返回不接受为完整名单', async () => {const m=await groupMembers({self_id:1,group_id:2,group:{getMemberList:async()=>({retcode:500,data:null})}});assert.equal(m.members.size,0);assert.equal(m.complete,false)})
async function contact(h, rank) { const {saved}=await h.service.session(h.event); return h.service.contact(h.event,rank,saved.queryId) }
const app=await fs.readFile(new URL('../apps/holyCardExchange.js',import.meta.url),'utf8')
function handler(service,deliver=async()=>true){const code=app.slice(app.indexOf('export class')).replace('export class','return class');const Plugin=class {constructor(o){Object.assign(this,o)}};return new (new Function('plugin','exchangeService','parseExchangeCommand','CardExchangeError','exchangeText','sendReportImage','replyLimited',code)(Plugin,service,parseExchangeCommand,CardExchangeError,exchangeText,deliver,()=>false))()}
test('QQBot被动超限后不补发文字',async()=>{const h=harness(),p=handler(h.service,async()=>null);p.e=h.event;p.e.msg='#原神圣牌交换';let sent=0;p.reply=async()=>sent++;p.renderImg=async()=>Buffer.from('x');await p.exchange();assert.equal(sent,0)})
test('渲染失败降级文字列表',async()=>{const h=harness(),p=handler(h.service);p.e={...h.event,msg:'#原神圣牌交换'};const sent=[];p.reply=async m=>sent.push(m);p.renderImg=async()=>false;await p.exchange();assert.equal(sent.length,1);assert.match(sent[0],/小白/)})
test('联系使用原始OpenID提及，且只有一条回复',async()=>{const h=harness();await h.service.query(h.event);const p=handler(h.service);p.e={...h.event,msg:'#原神圣牌交换 联系 1 '+(await h.service.session(h.event)).saved.queryId};const sent=[];p.reply=async m=>sent.push(m);globalThis.segment={at:id=>({type:'at',qq:id})};await p.exchange();assert.equal(sent.length,1);assert.equal(sent[0][0].qq,'B')})
test('源码不引用游戏登录或协议服务',()=>{assert.doesNotMatch(app,/balanceApi|gameCredentials|Udp|Session|authenticate/);assert.match(app,/holyCardQuery/)})

test('缺少查询码只给完整指令，不艾特',async()=>{const h=harness();await h.service.query(h.event);await assert.rejects(h.service.contact(h.event,1),/完整指令/)} )
test('旧查询图的序号不能误艾特新结果',async()=>{const h=harness(),old=await h.service.query(h.event);await h.service.query(h.event);await assert.rejects(h.service.contact(h.event,1,old.queryId),/查询结果已更新/)} )
test('联系指令识别并保留查询码',()=>assert.deepEqual(parseExchangeCommand('#原神圣牌交换 联系 1 a1b2c3'),{action:'contact',rank:1,queryId:'A1B2C3'}))

test('没有凭证的群友直接忽略，不请求也不展示缺Cookie人数',async()=>{const h=harness({unsupported:3});h.users.get('B').accounts=[];const d=await h.service.query(h.event);assert.deepEqual(h.calls,['111111111']);assert.equal(d.matches.length,0);assert.doesNotMatch(d.coverage,/Cookie|凭证/)} )
test('运行入口只接收非空Cookie，纯UID与B服扫码不进入米游社查询',async()=>{
 const fake={qq:'owner',getUid:()=> '111111111',getUidData:()=>({type:'ck'}),getCkUidList:()=>[{uid:'111111111',ltuid:'a'},{uid:'222222222',ltuid:'b'},{uid:'333333333',ltuid:'c'}],mysUsers:{a:{ck:'test-cookie',device:'device'},b:{ck:'  '}}}
 const source=app.slice(app.indexOf('const exchangeService ='),app.indexOf('export class'))+'\nreturn exchangeService'
 const runtime=new Function('HolyCardService','NoteUser','MysApi',source)(HolyCardService,{create:async()=>fake},class{})
 const person=await runtime.user({user_id:'owner'});assert.deepEqual(person.accounts.map(a=>a.uid),['111111111'])
})
