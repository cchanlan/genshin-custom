import NoteUser from './mys/NoteUser.js'

export async function prepareBalanceIdentity(e, game) {
  if (e.at && String(e.at) !== String(e.user_id)) return ''
  const user = await NoteUser.create(e)
  const explicit = e.mysSelfUid ? String(e.uid || '') : ''
  const uid = explicit || String(user.getUid(game) || user.getCkUid(game) || '')
  const binding = user.getUidData(uid, game)
  if (binding?.type !== 'ck') return ''
  const mys = user.mysUsers?.[binding.ltuid]
  if (!mys?.ck || !mys.getUids(game).map(String).includes(uid)) return ''
  e.uid = uid; e.mysSelfUid = true; e.game = game
  return uid
}
