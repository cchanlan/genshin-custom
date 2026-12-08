import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { resolveRenderPaths, resourceRoot, withRenderPaths } from '../model/renderPaths.js'

function fixture(t, files) {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'genshin 路径-'))
 t.after(() => fs.rmSync(root, {recursive:true}))
 for (const file of files) { const target=path.join(root,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,'<html></html>') }
 return root
}
for(const [label,request,file] of [
 ['旧目录','html/abyss/abyss','html/abyss/abyss.html'],
 ['新目录','Genshin/html/abyss/challenge','Genshin/html/abyss/challenge.html'],
 ['新请求兼容旧目录','Genshin/html/abyss/abyss','html/abyss/abyss.html'],
 ['旧请求兼容新目录','html/abyss/abyss','Genshin/html/abyss/abyss.html'],
 ['Windows分隔符','Genshin\\html\\abyss\\abyss.html','html/abyss/abyss.html'],
 ['星铁独立目录','StarRail/html/mysNews/mysNews','StarRail/html/mysNews/mysNews.html'],
 ['绝区零独立目录','ZZZero/html/buddy/buddy','ZZZero/html/buddy/buddy.html']
]) test(label,t=>{const root=fixture(t,[file]),resolved=resolveRenderPaths(request,root);assert.equal(resolved.tplFile,path.join(root,file));const game=file.match(/^(Genshin|StarRail)\//)?.[1]||'';assert.equal(fileURLToPath(resolved._res_path),path.join(root,game)+path.sep);assert.equal(resolved.pluResPath,resolved._res_path)})
test('同名新旧模板并存时优先原请求',t=>{const root=fixture(t,['html/abyss/abyss.html','Genshin/html/abyss/abyss.html']);assert.equal(resolveRenderPaths('Genshin/html/abyss/abyss',root).tplFile,path.join(root,'Genshin/html/abyss/abyss.html'))})
test('缺少危战模板不误用深渊或另一游戏',t=>{const root=fixture(t,['html/abyss/abyss.html']);for(const request of ['Genshin/html/abyss/challenge','StarRail/html/abyss/abyss'])assert.throws(()=>resolveRenderPaths(request,root),/未找到出图模板/)})
test('拒绝越出资源目录',t=>{const root=fixture(t,[]);assert.throws(()=>resolveRenderPaths('../secret',root),/无效/);assert.throws(()=>resolveRenderPaths('/tmp/secret',root),/无效/)})
test('Common改写路由与模板之后恢复路径，保留回调、参数和原Runtime接收者',async()=>{
 let out,receiver,options,route
 const runtime={render(plugin,tpl,data,cfg){receiver=this;route=tpl;options=cfg;out=cfg.beforeRender({data:{...data,tplFile:'./plugins/genshin/resources/Genshin/html/abyss/abyss.html',pluResPath:'bad'}});return 'image'}}
 const e={runtime,user_id:123},event=withRenderPaths(e,'html/abyss/abyss')
 assert.equal(await event.runtime.render('genshin','Genshin/html/abyss/abyss',{uid:123},{retType:'base64',beforeRender:({data})=>({...data,sys:{scale:2},copyright:'test',_res_path:'bad'})}),'image')
 assert.equal(receiver,runtime);assert.equal(route,'Genshin/html/abyss/abyss');assert.equal(options.retType,'base64');assert.equal(out.uid,123);assert.equal(out.copyright,'test');assert.equal(out.sys.scale,2);assert.equal(out.tplFile,path.join(resourceRoot,'html/abyss/abyss.html'));assert.equal(out._res_path,pathToFileURL(resourceRoot).href);assert.equal(e.runtime,runtime);assert.notEqual(event.runtime,runtime)
})
test('没有beforeRender的宿主也能注入正确路径',async()=>{let out;const e={runtime:{render(a,b,data,cfg){out=cfg.beforeRender({data});return true}}};await withRenderPaths(e,'html/abyss/abyss').runtime.render('genshin','html/abyss/abyss',{saveId:'abc'});assert.equal(out.saveId,'abc');assert.ok(fs.existsSync(out.tplFile))})

test('截图默认数据允许调用方在选定模板前指定模型',t=>{const root=fixture(t,[]);assert.equal(resolveRenderPaths('html/player/player',root,{required:false}).tplFile,path.join(root,'html/player/player.html'))})
for(const tpl of ['html/abyss/abyss','html/abyss/combat','html/abyss/abyss-floor','html/player/role-card','html/player/role-list-sr','html/ledger/ledger-gs','html/ledger/ledger-sr','StarRail/html/mysNews-list/mysNews-list','ZZZero/html/buddy/buddy','ZZZero/html/dailyNote/note']) test(tpl+'真实模板CSS资源路径存在',()=>{
 const resolved=resolveRenderPaths(tpl),html=fs.readFileSync(resolved.tplFile,'utf8')
 const css=[...html.matchAll(/(?:href|src)="(\{\{(?:_res_path|pluResPath)\}\}[^"{}]+\.css)(?:\?[^" ]*)?"/g)]
 assert.ok(css.length || html.includes('<style'), '模板应含外部或内联CSS')
 for(const [,url] of css){const real=url.replace(/\{\{(_res_path|pluResPath)\}\}/g,(_,key)=>resolved[key]);assert.ok(fs.existsSync(fileURLToPath(real)),real)}
})
