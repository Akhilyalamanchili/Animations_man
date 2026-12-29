import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,symlinkSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {cameras,selectCamera} from './devices.js'

test('camera setup lists usable physical nodes and skips capture metadata and loopbacks',t=>{
  const base=mkdtempSync(join(tmpdir(),'motion-inputs-'))
  t.after(()=>rmSync(base,{recursive:true,force:true}))
  const sys=join(base,'sys'),dev=join(base,'dev')
  mkdirSync(sys)
  mkdirSync(dev)
  for(const [id,index] of [['video2',0],['video3',1],['video10',0],['video15',0],['video20',0]]){
    const source=join(base,id==='video15'?'virtual':'usb',id)
    mkdirSync(source,{recursive:true})
    writeFileSync(join(source,'index'),String(index))
    writeFileSync(join(source,'name'),'Test camera')
    if(id!=='video20')writeFileSync(join(dev,id),'')
    symlinkSync(source,join(sys,id))
  }
  const inputs=cameras(sys,dev)
  assert.deepEqual(inputs.map(({id,allowed})=>[id,allowed]),[['video2',true],['video20',false]])
  assert.equal(selectCamera(undefined,inputs),'/dev/video2')
  for(const invalid of ['video3','video10','video15','video20','../../etc/passwd']){
    assert.throws(()=>selectCamera(invalid,inputs))
  }
})

test('the chosen external camera takes priority over the first webcam',()=>{
  const inputs=[{id:'video0',allowed:true},{id:'video4',allowed:true}]
  assert.equal(selectCamera('video4',inputs),'/dev/video4')
  assert.throws(()=>selectCamera('video4',inputs.slice(0,1)))
})
