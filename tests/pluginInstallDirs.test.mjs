import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
async function sourceFiles(dir) {
  const result = []
  for (const entry of await fs.readdir(path.join(root, dir), {withFileTypes:true})) {
    const relative = path.posix.join(dir, entry.name)
    if (entry.isDirectory()) result.push(...await sourceFiles(relative))
    else if (entry.isFile() && /\.[cm]?js$/.test(entry.name)) result.push(relative)
  }
  return result
}

test('插件创建目录时兼容首次安装缺少父目录', async () => {
  const missing = []
  for (const file of [...await sourceFiles('apps'), ...await sourceFiles('model')]) {
    const source = await fs.readFile(path.join(root, file), 'utf8')
    for (const match of source.matchAll(/fs\.mkdirSync\([^,\n()]+\)/g)) missing.push(file + ': ' + match[0])
  }
  assert.deepEqual(missing, [], '以下目录创建未启用 recursive，首次安装可能因父目录缺失导致插件加载失败：\n' + missing.join('\n'))
})
