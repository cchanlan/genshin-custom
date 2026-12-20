// A channel is selected only by the persisted binding type, never by the mere presence of a credential object.
export function resolveGenshinBindingChannel(binding) {
  if (!binding || typeof binding !== 'object') return null
  if (binding.type === 'bili_pc') return binding.source == null || binding.source === 'bili_pc' ? 'bilibili_pc' : null
  if (binding.type === 'ck' && binding.source !== 'bili_pc') return 'official'
  return null
}

// Official is the legacy/default path. B credentials cannot silently switch it to Bilibili.
export function resolveGenshinClientChannel(source, ck, biliCredential) {
  if (source === 'bili_pc') return ck == null || String(ck).trim() === '' ? 'bilibili_pc' : null
  if (source != null && source !== '' && source !== 'ck' && source !== 'official') return null
  if (biliCredential != null) return null
  return 'official'
}
