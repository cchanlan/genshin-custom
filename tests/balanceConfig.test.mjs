import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {pathToFileURL,fileURLToPath}from 'node:url'

async function configFixture(overrides){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'balance-endpoint-config-'))
 await fs.mkdir(path.join(root,'model'));await fs.mkdir(path.join(root,'defSet/bot'),{recursive:true});await fs.mkdir(path.join(root,'config'))
 const source=new URL('../',import.meta.url)
 for(const name of ['balanceConfig.js','balanceEndpoint.js'])await fs.copyFile(new URL('model/'+name,source),path.join(root,'model',name))
 await fs.copyFile(new URL('defSet/bot/balance.yaml',source),path.join(root,'defSet/bot/balance.yaml'))
 const sourceDir=fileURLToPath(source)
 const modules=await fs.access(path.join(sourceDir,'node_modules')).then(()=>path.join(sourceDir,'node_modules'),()=>path.resolve(sourceDir,'../../node_modules'))
 await fs.symlink(modules,path.join(root,'node_modules'),'dir')
 await fs.writeFile(path.join(root,'package.json'),JSON.stringify({type:'module'}))
 if(overrides)await fs.writeFile(path.join(root,'config/bot.balance.yaml'),JSON.stringify(overrides))
 const config=await import(pathToFileURL(path.join(root,'model/balanceConfig.js')))
 return {config,close:()=>fs.rm(root,{recursive:true})}
}
test('default provider receives built-in IPv6 fallback and can explicitly disable it',async()=>{
 const f=await configFixture();try{assert.match(f.config.getBalanceConfig().fallbackApiUrl,/2536/);f.config.setBalanceConfig({apiUrl:'https://genshin.cchanlan.dpdns.org',fallbackApiUrl:''});assert.equal(f.config.getBalanceConfig().fallbackApiUrl,'')}finally{await f.close()}
})
test('custom provider never inherits an unrelated fallback',async()=>{
 const f=await configFixture({apiUrl:'https://custom.example'});try{assert.equal(f.config.getBalanceConfig().fallbackApiUrl,'')}finally{await f.close()}
})
test('an explicitly configured custom backup remains selected',async()=>{
 const f=await configFixture({apiUrl:'https://custom.example',fallbackApiUrl:'https://backup.example'});try{assert.equal(f.config.getBalanceConfig().fallbackApiUrl,'https://backup.example')}finally{await f.close()}
})
test('public plaintext fallback other than the pinned TLS tunnel is rejected',async()=>{
 const f=await configFixture();try{assert.throws(()=>f.config.setBalanceConfig({apiUrl:'https://custom.example',fallbackApiUrl:'http://backup.example'}));assert.match(f.config.getBalanceConfig().apiUrl,/genshin/)}finally{await f.close()}
})
test('Cloudflare preferred IP override persists and can be disabled',async()=>{
 const f=await configFixture();try{
  assert.equal(f.config.getBalanceConfig().cfPreferredIps,'')
  f.config.setBalanceConfig({apiUrl:'https://genshin.cchanlan.dpdns.org',fallbackApiUrl:'',cfPreferredIps:'172.64.155.209, 198.41.192.7'})
  assert.equal(f.config.getBalanceConfig().cfPreferredIps,'172.64.155.209, 198.41.192.7')
  f.config.setBalanceConfig({apiUrl:'https://genshin.cchanlan.dpdns.org',cfPreferredIps:'off'})
  assert.equal(f.config.getBalanceConfig().cfPreferredIps,'off')
 }finally{await f.close()}
})
