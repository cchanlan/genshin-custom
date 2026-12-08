import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {localLegendRule,localLegendHelp,localLegendIdentity,localLegendView,localLegendText} from '../model/localLegend.js'
import {localLegendCatalog} from '../model/localLegendCatalog.js'
const raw=await fs.readFile(new URL('../apps/localLegend.js',import.meta.url),'utf8')
const code=raw.slice(raw.indexOf('export class')).replace('export class','return class').replaceAll('import.meta.url',JSON.stringify(new URL('../apps/localLegend.js',import.meta.url).href))
const snapshot=()=>({uid:100000001,completed:true,legend_snapshot_seen:true,queried_at:new Date().toISOString(),legends:localLegendCatalog.map(b=>({id:b.id,medals:Array.from({length:3},()=>({completed:true,claimed:true}))}))})
function setup({missing=false,throws=false,change=false,renderFails=false}={}){
 const user={qq:'42',getUid:()=>100000001,getUidData:()=>({type:'ck',ltuid:'7'}),mysUsers:{7:{ltuid:'7',ck:'ltuid=7;',getUids:()=>[100000001]}}}
 const replies=[];let renders=0,accesses=0
 class Plugin{constructor(o){Object.assign(this,o)}async reply(m){replies.push(m);return true}}
 const deps={plugin:Plugin,fs:{access:async()=>{accesses++;if(missing)throw Error('missing asset')}},puppeteer:{screenshot:async()=>{renders++;if(change)user.getUid=()=>100000002;if(renderFails)throw Error('browser down');return {type:'image',file:'fixture'}}},NoteUser:{create:async()=>user},fileURLToPath,localLegendRule,localLegendHelp,localLegendIdentity,localLegendView,localLegendText,queryLocalLegends:async()=>{if(throws)throw Error('config down');return snapshot()}}
 const H=new Function(...Object.keys(deps),code)(...Object.values(deps)),h=new H();h.e={user_id:'42',msg:'#查询地方传奇'}
 return {h,replies,stats:()=>({renders,accesses})}
}
test('所有本地素材齐全时发送图片',async()=>{const x=setup();await x.h.query();assert.equal(x.replies[0].type,'image');assert.equal(x.stats().renders,1)})
for(const flag of ['missing','renderFails'])test(flag+'时退回可读真实进度文字',async()=>{const x=setup({[flag]:true});await x.h.query();assert.match(x.replies[0],/徽章 48\/48/);assert.match(x.replies[0],/至冬/);assert.equal(x.replies.length,1)})
test('查询抛错也有明确回复',async()=>{const x=setup({throws:true});await x.h.query();assert.match(x.replies[0],/暂未完成/);assert.equal(x.stats().renders,0)})
test('渲染期间切换账号时不发旧账号图片',async()=>{const x=setup({change:true});await x.h.query();assert.deepEqual(x.replies,['账号绑定已变更，请重新查询。'])})
