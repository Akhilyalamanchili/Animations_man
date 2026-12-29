import test from 'node:test'
import assert from 'node:assert/strict'
import {LiveBackground} from './background.js'

test('real window bars replace estimates after three clear samples',()=>{
  const frame=new Uint8ClampedArray(64*32*4).fill(60)
  const out=frame.slice(), plate=frame.slice().fill(90)
  const mask=new Uint8Array(16*8)
  const model=new LiveBackground(frame.slice(),64,32)
  const draw=()=>model.compose(frame,mask,plate,out)
  mask.fill(255)
  draw()
  assert.equal(out[0],90)
  mask.fill(0)
  frame.fill(210,0,64*4)
  draw()
  draw()
  mask.fill(255)
  draw()
  assert.equal(out[0],90)
  mask.fill(0)
  draw()
  draw()
  draw()
  frame.fill(250)
  mask.fill(255)
  draw()
  assert.equal(out[0],210)
  assert.equal(out[64*4],60)
})

test('the repaired region follows exposure without sampling the person',()=>{
  const frame=new Uint8ClampedArray(160*160*4).fill(60)
  const out=frame.slice(), plate=frame.slice()
  const model=new LiveBackground(frame.slice(),160,160)
  const mask=new Uint8Array(40*40)
  mask.fill(255,0,400)
  for(let i=0;i<frame.length;i+=4){
    frame.set(i<160*40*4?[240,240,240,255]:[86,74,51,255],i)
  }
  for(let i=0;i<14;i++) model.compose(frame,mask,plate,out)
  assert.deepEqual([...out.slice(0,4)],[86,74,51,255])
})

test('a registered room stays intact when the mask moves over learned tiles',()=>{
  const frame=new Uint8ClampedArray(64*32*4).fill(60)
  const out=frame.slice(), plate=frame.slice().fill(90)
  const mask=new Uint8Array(16*8)
  const model=new LiveBackground(frame.slice(),64,32,true)
  for(let i=0;i<4;i++) model.compose(frame,mask,plate,out)
  mask.fill(255)
  model.compose(frame,mask,plate,out)
  assert.equal(out[0],90)
})
