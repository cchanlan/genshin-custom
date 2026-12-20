import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import YAML from 'yaml'
import { apiAddress, DEFAULT_BALANCE_API } from './balanceEndpoint.js'
const defaults = new URL('../defSet/bot/balance.yaml', import.meta.url)
const local = new URL('../config/bot.balance.yaml', import.meta.url)
function read(file) { try { return YAML.parse(fs.readFileSync(file, 'utf8')) || {} } catch (e) { if (e.code === 'ENOENT') return {}; throw e } }
export function getBalanceConfig() {
 const overrides=read(local),value={apiUrl:'',fallbackApiUrl:'',...read(defaults),...overrides}
 // Never send a custom provider's requests to an unrelated default backup.
 if(value.apiUrl!==DEFAULT_BALANCE_API&&!Object.hasOwn(overrides,'fallbackApiUrl'))value.fallbackApiUrl=''
 return value
}
export function setBalanceConfig(data) {
  const apiUrl = String(data.apiUrl || '').trim()
  if (apiUrl) apiAddress(apiUrl)
  const current=read(local)
  const fallbackApiUrl=String(data.fallbackApiUrl??current.fallbackApiUrl??'').trim()
  if(fallbackApiUrl)apiAddress(fallbackApiUrl)
  const cfPreferredIps=String(data.cfPreferredIps??current.cfPreferredIps??'').trim()
  if(cfPreferredIps.length>2048)throw Error('Cloudflare优选IP配置过长')
  fs.mkdirSync(new URL('../config/', import.meta.url), { recursive: true })
  const target = fileURLToPath(local), tmp = `${target}.${process.pid}.tmp`
  fs.writeFileSync(tmp, YAML.stringify({ ...current, apiUrl, fallbackApiUrl, cfPreferredIps }), { mode: 0o600 }); fs.renameSync(tmp, target)
}
