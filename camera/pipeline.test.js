import test from 'node:test'
import assert from 'node:assert/strict'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {trusted} from './server.js'
import {pipeline} from './pipeline.js'
import {effects} from '../src/effects.js'

test('camera is restricted to the local page',()=>{
  const request={headers:{origin:'http://localhost:5173',host:'localhost:5173'},socket:{remoteAddress:'::1'}}
  assert.ok(trusted(request))
  assert.ok(!trusted({...request,socket:{remoteAddress:'192.168.1.4'}}))
  request.headers.origin='https://example.org'
  assert.ok(!trusted(request))
  request.headers.origin='http://example.org'
  request.headers.host='example.org'
  assert.ok(!trusted(request))
})

test('one writer switches from a synthetic webcam through all overlays',{timeout:15000},async t=>{
  let live=false
  const ids=['plain',...effects.slice(1).map(effect=>effect.id)]
  const frames=[]
  await new Promise((resolve,reject)=>{
    const pipe=pipeline({
      output:['-f','null','-'],
      webcam:['-re','-f','lavfi','-i','color=c=blue:s=640x480:r=24'],
      onLive:()=>{live=true},
      onError:message=>reject(new Error(message)),
      onPreview:jpeg=>{
        frames.push(jpeg)
        const next=ids.shift()
        if(next) pipe.select(next)
        else {pipe.stop();resolve()}
      }
    })
    t.after(pipe.stop)
    pipe.select(ids.shift())
  })
  assert.ok(live)
  const ctx=createCanvas(960,540).getContext('2d')
  ctx.drawImage(await loadImage(frames[0]),0,0)
  assert.ok(ctx.getImageData(400,200,1,1).data[2]>240)
  for(const [i,frame] of frames.entries()){
    if(i!==0) assert.notDeepEqual(frame,frames[0], 'no effect in frame '+i)
  }
})

import {reactions} from './reactions.js'

test('only signals can trigger, and webcam-only cancels immediately',async t=>{
  const seen=[]
  let fire
  const session=reactions({onState(){}},{
    create:()=>({select:id=>seen.push(id),stop(){}}),
    recognize:trigger=>{fire=trigger;return {stop(){}}}
  })
  t.after(session.stop)
  session.mode('auto')
  session.mode('laugh')
  assert.deepEqual(seen,['plain'])
  fire('hearts')
  fire('laugh')
  assert.deepEqual(seen,['plain','hearts'])
  session.mode('plain')
  fire('laugh')
  assert.deepEqual(seen,['plain','hearts','plain'])
  session.mode('auto')
  fire('laugh')
  await new Promise(resolve=>setTimeout(resolve,3100))
  assert.deepEqual(seen,['plain','hearts','plain','laugh','plain'])
})

test('real vision worker stays quiet on a synthetic webcam',{timeout:25000},async t=>{
  let loaded=false, samples=0
  await new Promise((resolve,reject)=>{
    const session=reactions({
      webcam:['-re','-f','lavfi','-i','color=c=blue:s=640x480:r=24'],
      output:['-f','null','-'],
      onState:msg=>{
        if(msg.startsWith('Watching')) loaded=true
        if(msg.includes('unavailable') || msg.includes('detected')) reject(Error(msg))
      },
      onPreview:()=>{if(loaded && ++samples>=12) resolve()},
      onError:msg=>reject(Error(msg)),onLive(){}
    })
    t.after(session.stop)
    session.mode('auto')
  })
})

test('Crimson Genjutsu keeps sampling while hidden and returns only on the next sign',{timeout:13500},async t=>{
  const data={mask:Buffer.alloc(240*135,255).toString('base64'),
    room:Buffer.alloc(240*135*3,155).toString('base64'),eyes:[[440,215],[520,215]]}
  let trigger,ready=false,phase=0,hiddenSamples=0
  const ctx=createCanvas(960,540).getContext('2d')
  const snapshots=[]
  await new Promise((resolve,reject)=>{
    const session=reactions({
      output:['-f','null','-'],
      webcam:['-re','-f','lavfi','-i','color=c=blue:s=640x480:r=24'],
      onError:msg=>reject(new Error(msg)),
      onLive:()=>{ready=true},
      onState:msg=>{
        if(msg.startsWith('Hidden'))phase=2
        if(msg.startsWith('Watching') && phase===3)phase=4
      },
      onPreview:jpeg=>{
        if(!ready) return
        if(phase===0){
          snapshots.push(jpeg)
          phase=1
          trigger('genjutsu',data)
          trigger('refine',{room:Buffer.alloc(240*135*3,195).toString('base64')})
        }else if(phase===2 && hiddenSamples>=20){
          snapshots.push(jpeg)
          phase=3
          trigger('laugh')
          trigger('genjutsu',data)
        }else if(phase===4){
          snapshots.push(jpeg)
          resolve()
        }
      }
    },{recognize:(fn,state)=>{
      trigger=fn
      state('Watching')
      return {stop(){},sample(){if(phase===2) hiddenSamples++}}
    }})
    t.after(session.stop)
    session.mode('auto')
  })
  for(const [i,jpeg] of snapshots.entries()){
    ctx.drawImage(await loadImage(jpeg),0,0)
    const [r,g,b]=ctx.getImageData(400,200,1,1).data
    if(i===1) assert.ok(Math.abs(r-195)<5 && Math.abs(b-g)<5)
    else assert.ok(b>240 && r<10)
  }
})

test('a slow renderer skips to recent motion instead of replaying a backlog', {timeout:5000}, async t=>{
  const {Worker}=await import('node:worker_threads')
  const {once}=await import('node:events')
  // Luminance increases by three levels every frame. Holding the first
  // frame for 400 ms should skip about twelve frames at 30 fps.
  const worker=new Worker(new URL('./capture.js',import.meta.url),{workerData:{
    width:160,height:90,defaults:['-nostdin','-loglevel','error'],
    webcam:['-re','-f','lavfi','-i','nullsrc=s=160x90:r=30,geq=lum=30+3*N:cb=128:cr=128']
  }})
  t.after(()=>worker.postMessage(null))
  const [first]=await once(worker,'message')
  const before=new Uint8Array(first)[0]
  await new Promise(resolve=>setTimeout(resolve,400))
  const next=once(worker,'message')
  worker.postMessage(first,[first])
  const [latest]=await next
  const after=new Uint8Array(latest)[0]
  assert.ok(after-before>=21, 'Queued stale frames after a slow render')
})

test('a double clap interrupts Snow immediately',t=>{
  const seen=[]
  let fire
  const session=reactions({onState(){}},{
    create:()=>({select:id=>seen.push(id),stop(){}}),
    recognize:trigger=>{fire=trigger;return {stop(){}}}
  })
  t.after(session.stop)
  session.mode('auto')
  fire('snow')
  fire('claps')
  assert.deepEqual(seen,['plain','snow','claps'])
})

test('Genjutsu keeps background motion while masking the subject', {timeout:12000}, async t=>{
  const mask=Buffer.alloc(320*180)
  for(let y=0;y<180;y++) mask.fill(255,y*320+100,y*320+220)
  const liveMask=mask.toString('base64')
  const data={mask:liveMask,eyes:[],room:Buffer.alloc(320*180*3,145).toString('base64')}
  const frames=[]
  let hidden=false, fire, live=false, started=false
  await new Promise((resolve,reject)=>{
    const session=reactions({
      webcam:['-re','-f','lavfi','-i',
        "color=blue:s=640x360:r=24,drawbox=x=0:y=0:w=160:h=360:color=red:t=fill:enable='lt(mod(t,0.6),0.3)'"],
      output:['-f','null','-'],onLive(){live=true},
      onError:message=>reject(Error(message)),
      onState:message=>{if(message.startsWith('Hidden'))hidden=true},
      onPreview:jpeg=>{
        if(live && !started){started=true;fire('genjutsu',data)}
        if(hidden && frames.push(jpeg)>=22) resolve()
      }
    },{recognize:fn=>{
      fire=fn
      return {sample(frame,mode){
        if(mode===3) queueMicrotask(()=>fire('background',{liveMask}))
        return true
      },stop(){}}
    }})
    t.after(session.stop)
    session.mode('auto')
  })
  const ctx=createCanvas(960,540).getContext('2d')
  const colors=new Set()
  for(const jpeg of frames){
    ctx.drawImage(await loadImage(jpeg),0,0)
    const [r,,b]=ctx.getImageData(80,200,1,1).data
    colors.add(r>b?'red':'blue')
    const center=ctx.getImageData(480,270,1,1).data
    assert.ok(Math.abs(center[2]-145)<6,'subject leaked into the center')
  }
  assert.equal(colors.size,2)
})
