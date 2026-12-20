const STATE=Symbol.for('genshin.bili.session.v1')
const state=globalThis[STATE]||={tails:new Map()}

export function biliSessionKey(identity={}) {
 const selfId=String(identity?.selfId??'').trim(), userId=String(identity?.userId??'').trim()
 return selfId&&userId?selfId+'\0'+userId:''
}

export async function acquireBiliSession(identity={}) {
 const key=biliSessionKey(identity)
 if(!key)return ()=>{}
 const previous=state.tails.get(key)||Promise.resolve()
 let release
 const gate=new Promise(resolve=>{release=resolve})
 const current=previous.catch(()=>{}).then(()=>gate)
 state.tails.set(key,current)
 await previous.catch(()=>{})
 let released=false
 return ()=>{
  if(released)return
  released=true;release()
  if(state.tails.get(key)===current)state.tails.delete(key)
 }
}

export async function withBiliSession(identity,task){
 const release=await acquireBiliSession(identity)
 try{return await task()}finally{release()}
}
