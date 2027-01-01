import {isQQBot,sendReportImage} from '../model/qqBotDelivery.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import lodash from 'lodash'
import { Sequelize, DataTypes } from 'sequelize'

const source=fs.readFileSync(new URL('../model/user.js',import.meta.url),'utf8').replace(/^import\b[\s\S]*?from\s+['"][^'"]+['"];?\r?$/gm,'').replace('export default class User','class User')
async function fixture(games=[]) {
  const sql=new Sequelize({dialect:'sqlite',storage:':memory:',logging:false})
  const Users=sql.define('Users',{id:{type:DataTypes.STRING,primaryKey:true},ltuids:DataTypes.STRING,games:DataTypes.JSON},{timestamps:false})
  const Mys=sql.define('MysUsers',{ltuid:{type:DataTypes.STRING,primaryKey:true},ck:DataTypes.STRING,uids:DataTypes.JSON,device:DataTypes.STRING},{timestamps:false})
  await sql.sync()
  const qq='123456789',sid='11',uid='149205998',other='22'
  await Users.create({id:qq,ltuids:`${sid},${other}`,games:{gs:{uid},sr:{uid:'100780664'}}})
  await Mys.bulkCreate([{ltuid:sid,ck:'old-a',device:'device',uids:{gs:[uid]}},{ltuid:other,ck:'other-account',device:'other',uids:{sr:['100780664']}}])
  const mysqlCache=new Map()
  const MysUser={async create(id,force=false){let m=mysqlCache.get(id);if(!m){m={};mysqlCache.set(id,m)};if(!m.db||force){m.db=await Mys.findByPk(id)||Mys.build({ltuid:id});m.ck=m.db.ck||m.ck;m.uids=m.db.uids||m.uids||{gs:[uid]}};Object.assign(m,{ltuid:id,setCkData(data){this.ck=data.ck},async reqMysUid(){this.uids={gs:[uid]};await this.save();return{status:0}},async save(){m.db.set({ck:m.ck,uids:m.uids,device:'device'});await m.db.save()},async initCache(){await this.save()},getUidInfo(){return `【原神】:${uid}`},hasGame(game){return games.includes(game)}});return m}}
  const user={db:await Users.findByPk(qq),mysUsers:{},async initDB(force){if(force||!this.db){this.db=await Users.findByPk(qq);this.mysUsers={};for(const id of(this.db.ltuids||'').split(',').filter(Boolean)){this.mysUsers[id]=await MysUser.create(id)}}},async addMysUser(m){this.mysUsers[m.ltuid]=m;await this.save()},async save(){this.db.ltuids=Object.keys(this.mysUsers).join(',');await this.db.save()}}
  await user.initDB(true)
  const replies=[]
  const e={user_id:qq,ck:`ltoken=token;ltuid=${sid};cookie_token=new-token;`,async reply(msg){replies.push(msg)}}
  const context=vm.createContext({isQQBot,sendReportImage,base:class{constructor(e){this.e=e;this.userId=e.user_id}reply(...args){return this.e.reply(...args)}},gsCfg:{getConfig(){return{}}},lodash,fs,common:{makeForwardMsg:async()=>({type:'node'})},MysInfo:{},NoteUser:{create:async()=>user},MysUser,promisify(){},YAML:{},Data:{},Player:{},UserDB:{},UserGameDB:{},sequelize:sql,segment:{button(){}},logger:{mark(){}}})
  vm.runInContext(source+'\nglobalThis.Result=User',context)
  return{sql,Users,Mys,user,MysUser,e,replies,sid,qq,uid,Model:context.Result}
}
test('rebind after external deletion restores both persisted account and owner binding despite cached objects',async()=>{
  const h=await fixture();try{
    await h.Mys.destroy({where:{ltuid:h.sid}});await h.Users.update({ltuids:'22'},{where:{id:h.qq}})
    assert.ok(h.user.mysUsers[h.sid].ck)
    await new h.Model(h.e).bing()
    const owner=await h.Users.findByPk(h.qq),account=await h.Mys.findByPk(h.sid)
    assert.ok(account?.ck.includes('new-token'));assert.deepEqual(owner.ltuids.split(',').sort(),['11','22'])
    assert.equal((await h.Mys.findByPk('22')).ck,'other-account');assert.ok(h.replies.some(msg=>String(msg).startsWith('绑定Cookie成功')))
  }finally{await h.sql.close()}
})
test('normal rebind persists the new credential while preserving the other account',async()=>{
  const h=await fixture();try{await new h.Model(h.e).bing();assert.ok((await h.Mys.findByPk(h.sid)).ck.includes('new-token'));assert.equal((await h.Mys.findByPk('22')).ck,'other-account');assert.deepEqual((await h.Users.findByPk(h.qq)).ltuids.split(',').sort(),['11','22'])}finally{await h.sql.close()}
})
test('incomplete cookie does not replace any stored account credential',async()=>{
  const h=await fixture();try{h.e.ck='ltuid=11;';await new h.Model(h.e).bing();assert.equal((await h.Mys.findByPk(h.sid)).ck,'old-a');assert.equal((await h.Mys.findByPk('22')).ck,'other-account');assert.ok(h.replies.some(msg=>String(msg).includes('Cookie不完整')))}finally{await h.sql.close()}
})

test('ctrlcvs v2 QR duplicated ltoken label is normalized before binding',async()=>{
  const h=await fixture();try{
    h.e.ck=`ltoken_v2=ltoken=qr-ticket;ltuid_v2=${h.sid};cookie_token_v2=qr-cookie;ltmid_v2=fixture-mid;`
    await new h.Model(h.e).bing()
    const ck=(await h.Mys.findByPk(h.sid)).ck
    assert.ok(ck.includes('ltoken_v2=qr-ticket;'));assert.ok(!ck.includes('ltoken_v2=ltoken='))
    assert.equal((await h.Mys.findByPk('22')).ck,'other-account')
    assert.ok(h.replies.some(msg=>String(msg).startsWith('绑定Cookie成功')))
  }finally{await h.sql.close()}
})

for(const platform of ['QQ-group','QQ-private','guild-channel','guild-private'])test(`QQBot ${platform}: one binding receipt, no forward or buttons`,async()=>{
 const h=await fixture(['gs','sr','zzz'])
 try{
  Object.assign(h.e,{platform,bot:{adapter:{id:'QQBot'}},message_id:'original-id',isPrivate:true})
  await new h.Model(h.e).bing()
  assert.equal(h.replies.length,1);assert.equal(typeof h.replies[0],'string')
  assert.match(h.replies[0],/绑定Cookie成功/);assert.match(h.replies[0],/#uid/);assert.match(h.replies[0],/\*uid/)
  assert.match(h.replies[0],/#绝区零uid/);assert.doesNotMatch(h.replies[0],/new-token|cookie_token/)
  assert.equal(h.e.message_id,'original-id');assert.ok((await h.Mys.findByPk(h.sid)).ck.includes('new-token'))
 }finally{await h.sql.close()}
})
test('ordinary QQ binding still sends UID list and forward separately',async()=>{
 const h=await fixture(['gs']);try{
  h.e.bot={adapter:{id:'OneBotv11'}};await new h.Model(h.e).bing()
  assert.equal(h.replies.length,2);assert.equal(h.replies[1].type,'node')
 }finally{await h.sql.close()}
})
test('QQBot UID uses the original reply and falls back to text only on recoverable failure',async()=>{
 const h=await fixture();try{
  h.user.getUidList=game=>game==='zzz'?[{uid:'19999999',bindingKey:'test'}]:[]
  h.user.getUid=()=>'';h.user.getMainBindingKey=()=> 'test'
  const file=Buffer.from('fixture'),sent=[]
  Object.assign(h.e,{bot:{adapter:{id:'QQBot'},sdk:{sendGroupMessage(){}}},isGroup:true,runtime:{render:async()=>({type:'image',file})}})
  for(const code of [40034128,1]){
   sent.length=0;h.e.reply=async m=>{sent.push(m);return {message_id:[],error:[{code}]}}
   await new h.Model(h.e).showUid();assert.equal(sent[0].type,'image');assert.equal(sent[0].file,file)
   assert.equal(sent.length,code===1?2:1);if(code===1)assert.match(sent[1],/19999999（当前）/)
  }
 }finally{await h.sql.close()}
})
