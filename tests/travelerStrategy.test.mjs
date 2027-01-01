import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import YAML from 'yaml';
const root=new URL('../',import.meta.url),raw=await fs.readFile(new URL('apps/strategy.js',root),'utf8');
const aliases=YAML.parse(await fs.readFile(new URL('defSet/role/name.yaml',root),'utf8'));
class Plugin{constructor(data){Object.assign(this,data)}}
const getRole=name=>['水主','火主','冰主','旅行者'].includes(name)?{roleId:20000000,name:'旅行者',alias:name}:false;
const Handler=new Function('plugin','gsCfg','fs','segment',raw.slice(raw.indexOf('export class')).replace('export class','return class'))(Plugin,{getConfig:()=>({defaultSource:1}),getRole},{existsSync:()=>false},{button:v=>v,image:v=>({type:'image',file:v})});
for(const name of ['水主','火主','冰主'])test(name+' resolves to its own guide across sources and update commands',async()=>{
 assert.equal(aliases[20000000].filter(x=>x===name).length,1)
 for(const command of ['#'+name+'攻略','#'+name+'攻略4','#更新'+name+'攻略1']){
  const h=new Handler(),calls=[],replies=[];h.e={msg:command,reply:v=>replies.push(v)};h.reply=async v=>replies.push(v);h.getImg=async(...args)=>{calls.push(args);return true};await h.strategy();
  assert.equal(calls.length,1);assert.equal(calls[0][0],name);assert.ok(h.sfPath.endsWith('/'+name+'.jpg'));assert.equal(replies[0][0].type,'image');assert.ok(replies[0][1].every(b=>b.callback.includes(name+'攻略')))
 }
})
test('unspecified traveler offers all seven element choices',async()=>{const h=new Handler(),replies=[];h.e={msg:'#旅行者攻略'};h.reply=v=>replies.push(v);await h.strategy();for(const name of ['风主','岩主','雷主','草主','水主','火主','冰主'])assert.ok(replies[0].includes(name+'攻略'))})
