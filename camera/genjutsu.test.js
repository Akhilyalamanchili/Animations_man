import test from 'node:test'
import assert from 'node:assert/strict'
import {reactions} from './reactions.js'
import {W,H,estimatedRoom} from './genjutsu.js'
import {ImageData} from '@napi-rs/canvas'

test('estimated room preserves fine detail beyond the subject',()=>{
  const live=new ImageData(W,H)
  live.data.fill(214)
  const holes=Buffer.alloc(240*135)
  holes.fill(255,240*45,240*90)
  const room=estimatedRoom(live,{
    holes:holes.toString('base64'),room:Buffer.alloc(240*135*3,78).toString('base64')
  })
  assert.equal(room.data[W*4*12],214)
  assert.equal(room.data[W*4*360],78)
})

// Alternate a synthetic camera between a held shushing gesture and an
// empty room. Exercise the actual tracker, compositor and FFmpeg writer.
test('photographic gesture fixture vanishes and returns through MediaPipe',{timeout:32000},async t=>{
  let count=0,hidden=false,frames=0,begin
  await new Promise((resolve,reject)=>{
    const session=reactions({
      webcam:['-re','-f','lavfi','-i',
        "movie=camera/demo-plate.png:loop=0,setpts=N/(24*TB),crop=iw:ih/2:0:'if(between(t,11,15),ih/2,0)'"],
      output:['-f','null','-'],
      onLive(){},
      onError:msg=>reject(Error(msg)),
      onPreview:()=>{if(count)frames++},
      onState:msg=>{
        t.diagnostic(Math.round(performance.now())+" "+msg)
        if(msg.includes('unavailable'))reject(Error(msg))
        if(msg==='Crimson Genjutsu detected'){
          if(count===0)begin=performance.now()
          count++
        }
        if(msg.startsWith('Hidden'))hidden=true
        if(count===2 && msg.startsWith('Watching'))resolve()
      }
    })
    t.after(session.stop)
    session.mode('auto')
  })
  assert.ok(hidden)
  t.diagnostic('Mean browser preview rate '+(frames*1000/(performance.now()-begin)).toFixed(1)+' fps')
})

test('room capture rejects the person and accepts three empty frames',{timeout:12000},async t=>{
  const {track}=await import('./reactions.js')
  const {loadImage,createCanvas}=await import('@napi-rs/canvas')
  const fixture=await loadImage('camera/demo-plate.png')
  const canvas=createCanvas(640,360)
  function sample(panel){
    const height=fixture.height/2
    canvas.getContext('2d').drawImage(fixture,0,panel*height,fixture.width,height,0,0,640,360)
    return canvas.toBuffer('image/jpeg',90)
  }
  const person=sample(0),empty=sample(1)
  let accepted=0
  await new Promise((resolve,reject)=>{
    const worker=track(()=>reject(Error('Unexpected reaction in capture mode')),
      msg=>{if(msg.includes('unavailable')) reject(Error(msg))},
      ()=>resolve())
    const loop=setInterval(()=>{
      if(worker.sample(accepted<6?person:empty,2)) accepted++
    },100)
    t.after(()=>{clearInterval(loop);worker.stop()})
  })
  assert.ok(accepted>=9,'Room saved before the subject left')
})
