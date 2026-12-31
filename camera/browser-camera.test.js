import test from 'node:test'
import assert from 'node:assert/strict'
import {demoCamera} from '../src/browser-camera.js'

test('demo waits for a click, requests only video and releases camera and tracker on stop',async t=>{
  let requested,stopped=false,closed=false
  const track={stop(){stopped=true}}
  const elements={'#demo-video':{play:async()=>{}},'#camera':{classList:{add(){},remove(){}}},'#camera-status':{},
    '#demo-effects':{getContext:()=>({})}}
  const mocks={
    document:{querySelector:name=>elements[name]},window:{addEventListener(){}},
    requestAnimationFrame(){},cancelAnimationFrame(){},
    navigator:{mediaDevices:{async getUserMedia(options){
      requested=options
      return {getTracks:()=>[track],getVideoTracks:()=>[track]}
    }}}
  }
  for(const [key,value] of Object.entries(mocks)){
    const original=Object.getOwnPropertyDescriptor(globalThis,key)
    Object.defineProperty(globalThis,key,{value,configurable:true})
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key])
  }
  demoCamera(()=>{},async()=>({createTracker:async()=>({reset(){},close(){closed=true}})}))
  assert.equal(requested,undefined)
  await elements['#camera'].onclick()
  assert.deepEqual(requested,{video:true,audio:false})
  assert.equal(elements['#demo-video'].hidden,false)
  await elements['#camera'].onclick()
  assert.ok(stopped && closed)
  assert.equal(elements['#demo-video'].srcObject,null)
})

import {signals} from '../src/browser-signals.js'

function shape(name,x){
  const h=Array.from({length:21},()=>({x,y:250}))
  h[9]={x,y:150}
  for(const [i,dx] of [[8,-65],[12,-10],[16,25],[20,65]]){
    h[i-2]={x:x+dx,y:140}
    if(['spread','ok'].includes(name) || (name==='v' && i<=12)) h[i]={x:x+dx,y:75}
  }
  if(name==='ok') h[4]=h[8]
  if(['up','down'].includes(name)) h[4]={x,y:name==='up'?160:320}
  return h
}

test('held poses trigger once and map to their overlays',()=>{
  for(const [a,b,id] of [['spread','spread','snow'],['v','v','stars'],['ok','ok','petals'],
    ['up','up','confetti'],['down','down','rain'],['ok','v','bubbles'],['fist','v','party'],['up','v','fireflies']]){
    const classify=signals(),hands=[shape(a,150),shape(b,480)]
    assert.deepEqual(Array.from({length:10},(_,i)=>classify(i*100,hands)).filter(Boolean),[id])
  }
})

test('finger to lips requires release to trigger the return',()=>{
  const classify=signals(),face=Array.from({length:478},()=>({x:320,y:160}))
  face[33].x=270
  face[263].x=370
  const hand=shape('fist',320)
  hand[8].y=110
  const cues=[]
  for(let i=0;i<24;i++) cues.push(classify(i*100,i>=8&&i<16?[]:[hand],face))
  assert.equal(classify(6000,[hand],face),undefined)
  assert.equal(classify(6300,[hand],face),undefined)
  assert.deepEqual(cues.filter(Boolean),['genjutsu','genjutsu'])
})

test('two smile peaks trigger laughter and two contacts trigger applause',()=>{
  const classify=signals()
  const laugh=[.3,.22,.1,.12,.3].map((jawOpen,i)=>classify(i*100,[],null,{mouthSmileLeft:.9,mouthSmileRight:.9,jawOpen}))
  assert.equal(laugh.at(-1),'laugh')
  const clap=[300,90,300,90].map((gap,i)=>classify(1000+i*100,[shape('fist',100),shape('fist',100+gap)]))
  assert.equal(clap.at(-1),'claps')
})

test('natural open palms trigger snow on a slow camera without firing on isolated frames',()=>{
  const hands=[shape('spread',150),shape('spread',480)]
  for(const h of hands){
    h[8].x+=25
    h[20].x-=25
  }
  const classify=signals()
  assert.deepEqual([0,380,760,1140].map(t=>classify(t,hands)).filter(Boolean),['snow'])
  const isolated=signals()
  assert.ok([0,900,1800,2700].every(t=>!isolated(t,hands)))
})
