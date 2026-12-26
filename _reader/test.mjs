import { DatabaseSync } from 'node:sqlite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {handle} from './api.js'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'))
const env={ADMIN:'admin',ORIGIN:'https://example.org',DB:{prepare:s=>({bind:(...values)=>{
  const st=db.prepare(s)
  return {first:()=>st.get(...values),all:()=>({results:st.all(...values)}),run:()=>st.run(...values)}
}})}}
const ask=async(action,data={},token='',expected=200)=>{
  const headers={Origin:env.ORIGIN,'Content-Type':'application/json'}
  if(token)headers.Authorization='Bearer '+token
  const res=await handle(new Request(env.ORIGIN,{method:'POST',headers,body:JSON.stringify({post:'essay',guest:'a'.repeat(36),action,...data})}),env,sub=>({sub,name:'Reader'}))
  assert.equal(res.status,expected,action)
  return res.json()
}
await ask('write',{body:'test'},'',401)
await ask('write',{body:'hello'},'one')
assert.equal((await ask('read')).comments[0].body,'hello')
await ask('edit',{id:1,body:'modified'},'two',403)
await ask('edit',{id:1,body:'modified'},'one')
assert.equal((await ask('read')).comments[0].body,'modified')
await ask('write',{body:'reply',parent:1},'two')
await ask('hide',{id:1},'admin')
await ask('edit',{id:1,body:'edited'},'one')
assert.equal((await ask('read')).comments.length,1)
await ask('approve',{id:1},'admin')
await ask('block',{id:1},'admin')
await ask('write',{body:'blocked'},'one',403)
await ask('unblock',{id:1},'admin')
await ask('mark',{quote:'first',on:true})
assert.equal((await ask('read')).marks[0].n,1)
await ask('mark',{quote:'first',on:false})
assert.equal((await ask('read')).marks.length,0)
await ask('clap',{n:49})
await ask('clap',{n:2})
assert.equal((await ask('read')).stats.total,50)
assert.equal((await ask('counts')).length,2)
await ask('delete',{id:2},'two')
assert.equal((await ask('read')).comments.length,1)
console.log('Passed')
