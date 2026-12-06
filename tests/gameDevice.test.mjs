import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import {spawn} from 'node:child_process'
import {getGameDevice} from '../model/gameDevice.js'
async function temporary(fn){const root=await fs.mkdtemp(path.join(os.tmpdir(),'fixed-game-device-'));try{await fn(root)}finally{await fs.rm(root,{recursive:true,force:true})}}
const identity={game:'gs',owner:'7',uid:'102515702'}
test('all GS actions and concurrent callers reuse one persistent device',()=>temporary(async root=>{const values=await Promise.all(Array.from({length:32},()=>getGameDevice({...identity,root})));assert.equal(new Set(values).size,1);assert.match(values[0],/^[a-f0-9]{32}$/);assert.equal((await fs.readdir(root)).length,1)}))
test('identity is separated by game, owner and UID',()=>temporary(async root=>{const params=[identity,{...identity,game:'sr'},{...identity,owner:'8'},{...identity,uid:'149205998'}];const ids=await Promise.all(params.map(p=>getGameDevice({...p,root})));assert.equal(new Set(ids).size,4)}))
test('fresh processes share the published device atomically',()=>temporary(async root=>{const moduleUrl=new URL('../model/gameDevice.js',import.meta.url).href;const script='import {getGameDevice} from '+JSON.stringify(moduleUrl)+';console.log(await getGameDevice(JSON.parse(process.argv[1])))';const childRun=()=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,['--input-type=module','-e',script,JSON.stringify({...identity,root})]);let text='';child.stdout.on('data',b=>text+=b);child.on('error',reject);child.on('close',code=>code===0?resolve(text.trim()):reject(Error('child failed')))});const values=await Promise.all([childRun(),childRun(),childRun()]);assert.equal(new Set(values).size,1);assert.equal(await getGameDevice({...identity,root}),values[0])}))
test('corrupt persisted record is never replaced with a fresh device',()=>temporary(async root=>{await getGameDevice({...identity,root});const file=path.join(root,(await fs.readdir(root))[0]);await fs.writeFile(file,'{}');await assert.rejects(getGameDevice({...identity,root}),/invalid/);assert.equal(await fs.readFile(file,'utf8'),'{}')}))
test('invalid identities cannot create device files',()=>temporary(async root=>{await assert.rejects(getGameDevice({...identity,owner:'../other',root}));assert.deepEqual(await fs.readdir(root),[])}))
