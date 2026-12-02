import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import YAML from 'yaml'
import { apiAddress } from './balanceTransport.js'
const defaults = new URL('../defSet/bot/balance.yaml', import.meta.url)
const local = new URL('../config/bot.balance.yaml', import.meta.url)
function read(file) { try { return YAML.parse(fs.readFileSync(file, 'utf8')) || {} } catch (e) { if (e.code === 'ENOENT') return {}; throw e } }
export function getBalanceConfig() { return { apiUrl: '', ...read(defaults), ...read(local) } }
export function setBalanceConfig(data) {
  const apiUrl = String(data.apiUrl || '').trim()
  if (apiUrl) apiAddress(apiUrl)
  fs.mkdirSync(new URL('../config/', import.meta.url), { recursive: true })
  const target = fileURLToPath(local), tmp = `${target}.${process.pid}.tmp`
  fs.writeFileSync(tmp, YAML.stringify({ ...read(local), apiUrl }), { mode: 0o600 }); fs.renameSync(tmp, target)
}
