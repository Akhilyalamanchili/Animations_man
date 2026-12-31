import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {library} from './library.js'
import {reactions} from './reactions.js'
import {effects} from '../src/effects.js'

test('only approved local downloads enable signs, persist, and reach the renderer',async t=>{
  const dir=mkdtempSync(tmpdir()+'/crowcam-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=dir+'/effects.json',origin='https://example.test'
  let ready=false,fire
  const {server,installed}=library(origin,file,()=>ready)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const send=(id,site=origin)=>fetch('http://127.0.0.1:'+server.address().port+'/effects/'+id,
    {method:'POST',headers:{Origin:site,'X-Motion-Shelf':'1'}})
  assert.equal((await send('snow')).status,503)
  ready=true
  assert.equal((await send('snow','https://other.test')).status,403)
  assert.equal((await send('other')).status,404)
  const seen=[]
  const session=reactions({enabled:id=>installed.has(id),onState(){}},{
    create:()=>({select:id=>seen.push(id),stop(){}}),
    recognize:trigger=>{fire=trigger;return {stop(){}}}
  })
  t.after(session.stop)
  session.mode('auto')
  fire('snow')
  assert.deepEqual(seen,['plain'])
  for(const {id} of effects) assert.deepEqual(await (await send(id)).json(),{installed:id})
  fire('snow')
  assert.deepEqual(seen,['plain','snow'])
  assert.deepEqual(library(origin,file,()=>true).installed,installed)
})
