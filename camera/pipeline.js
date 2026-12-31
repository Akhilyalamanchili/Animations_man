import {LiveBackground} from './background.js'
import { Worker } from 'node:worker_threads'
import { spawn } from 'node:child_process'
import {burst,expand,estimatedRoom,duration,smooth,W as width,H as height} from './genjutsu.js'
import { createCanvas, ImageData } from '@napi-rs/canvas'
import draw from '../src/draw.js'

const raw = ['-f','rawvideo','-pix_fmt','rgba']
const defaults = ['-nostdin','-hide_banner','-loglevel','error','-filter_threads','2']

// Keep the physical camera running while hidden so the return gesture still works.
export function pipeline({onPreview, onSample, onLive, onError,
  webcam,canSample,input,
  output = ['-f','v4l2','/dev/video10']}) {
  const surface = createCanvas(width,height)
  const context = surface.getContext('2d')
  const layer = createCanvas(960,540)
  const overlay = layer.getContext('2d')
  const current=createCanvas(width,height)
  const rawContext=current.getContext('2d')
  const tracking=createCanvas(640,360)
  const preview=createCanvas(960,540)
  let encoding=false
  const pixels = new ImageData(width,height)
  let source, effect, started, stopped=false, timer

  // The FFmpeg buffer can contain a partial next frame when a cue arrives.
  // Match the matte and iris positions to the exact frame sent to MediaPipe.
  const tracked=new ImageData(width,height)
  let render,plate,photo,returning,haveSample=false
  let frozen, refined, fadeStart, fadeCanvas
  // Freeze only the repair behind the person. Cut the tracked subject out
  // of the exact camera sample that produced each incoming segmentation.
  const scene=createCanvas(width,height)
  const sceneContext=scene.getContext('2d')
  const composite=new ImageData(width,height)
  let hasScene=false, silhouette, backgroundModel
  function background(encoded){
    if(stopped || effect!=='genjutsu' || !haveSample) return
    const mask=Buffer.from(encoded,'base64')
    if(mask.length!==320*180) return
    const fade=refined?smooth(fadeStart,fadeStart+600,performance.now()):0
    backgroundModel.compose(tracked.data,mask,plate.data,composite.data,refined?.data,fade)
    sceneContext.putImageData(composite,0,0)
    hasScene=true
  }
  function drawBackground(g,t){
    if(!hasScene) return
    // Keep the dissolving silhouette in front of the live room, even if
    // the person has already moved away from their gesture position.
    if(t<1.8){
      const ctx=silhouette.getContext('2d')
      ctx.globalCompositeOperation='source-in'
      ctx.drawImage(g.canvas,0,0)
      ctx.globalCompositeOperation='source-over'
      g.drawImage(scene,0,0)
      g.drawImage(silhouette,0,0)
    }else g.drawImage(scene,0,0)
  }
  function refine(data){
    if(!frozen || returning || stopped) return
    refined=estimatedRoom(frozen,data)
    fadeCanvas=createCanvas(width,height)
    fadeCanvas.getContext('2d').putImageData(refined,0,0)
    fadeStart=Math.max(started+duration*1000,performance.now())
  }
  function capture(){
    if(effect!=='plain' || stopped) return false
    if(!haveSample) return false
    photo=new ImageData(tracked.data.slice(),width,height)
    return true
  }

  function fail(message) {
    if(stopped) return
    stop()
    onError(message)
  }
  function stop(){
    stopped=true
    clearTimeout(timer)
    source?.postMessage(null)
    writer.kill('SIGKILL')
  }
  const writer=spawn('/usr/bin/ffmpeg',[...defaults,'-stats_period','0.25','-progress','pipe:1',
    ...raw,'-video_size',`${width}x${height}`,'-framerate','30','-i','pipe:0','-pix_fmt','yuyv422','-threads','1','-flush_packets','1',...output],
    {stdio:['pipe','pipe','inherit']})
  const outputFailed=()=>fail('Cannot write to CrowCam. Close other virtual camera producers and try again.')
  writer.stdin.on('error',outputFailed)
  writer.once('error',outputFailed)
  writer.once('exit',outputFailed)
  writer.stdout.on('data',chunk=>{
    if(!stopped && /frame=[1-9]/.test(chunk.toString())) onLive()
  })

  function compose(){
    const now=performance.now()
    const elapsed=(now-started)/1000
    const transition=effect==='genjutsu'
    const blend=transition && returning && elapsed>duration-.36
    const sample=onSample && (!canSample || canSample())
    if(!transition) context.putImageData(pixels,0,0)
    else if(sample || blend) rawContext.putImageData(pixels,0,0)
    if(sample){
      tracking.getContext('2d').drawImage(transition?current:surface,0,0,640,360)
      if(onSample(Buffer.from(tracking.data()))){
        tracked.data.set(pixels.data)
        haveSample=true
      }
    }
    if(transition){
      if(elapsed<duration) render(context,elapsed,drawBackground)
      else if(!returning){
        context.putImageData(plate,0,0)
        if(refined){
          context.save()
          context.globalAlpha=smooth(fadeStart,fadeStart+600,now)
          context.drawImage(fadeCanvas,0,0)
          context.restore()
          if(now>=fadeStart+600){
            plate=refined
            fadeCanvas=refined=frozen=null
          }
        }
        drawBackground(context,duration)
      }
      if(blend){
        context.save()
        context.globalAlpha=smooth(duration-.36,duration,elapsed)
        context.drawImage(current,0,0)
        context.restore()
      }
    }else if(effect!=='plain'){
      draw(overlay,effect,(now-started)/1000)
      context.drawImage(layer,0,0,width,height)
    }
    // Copy the snapshot before reusing the surface on the next frame.
    if(!writer.stdin.writableNeedDrain) writer.stdin.write(Buffer.from(surface.data()))
    // Encoding the browser feed must never stall the camera writer.
    if(onPreview && !encoding){
      encoding=true
      preview.getContext('2d').drawImage(surface,0,0,960,540)
      preview.encode('jpeg',84).then(jpeg=>{
        if(!stopped) onPreview(jpeg)
      }).catch(()=>fail('Cannot encode the camera preview.')).finally(()=>{encoding=false})
    }
  }

  function select(id,data){
    if(stopped) return
    if(id==='genjutsu'){
      returning=effect==='genjutsu'
      const live=new ImageData((haveSample?tracked:pixels).data.slice(),width,height)
      if(!returning){
        backgroundModel=new LiveBackground(live.data,width,height,data.registered || !!photo)
        frozen=photo?null:live
        plate=photo || estimatedRoom(live,data)
      }else{
        if(refined) plate=context.getImageData(0,0,width,height)
        fadeCanvas=refined=frozen=null
      }
      const mask=expand(data.mask,true)
      silhouette=createCanvas(width,height)
      const matte=new ImageData(mask.data.slice(),width,height)
      for(let k=0;k<matte.data.length;k+=4) matte.data[k+3]=matte.data[k]
      silhouette.getContext('2d').putImageData(matte,0,0)
      render=burst(live,plate,mask,data.eyes,returning)
    }else{
      hasScene=false
      backgroundModel=fadeCanvas=silhouette=refined=frozen=render=plate=null
    }
    effect=id
    started=performance.now()
    if(source) return
    source=new Worker(new URL('./capture.js',import.meta.url),{
      workerData:{width,height,webcam,defaults,input}
    })
    const failed=()=>fail('Cannot open the webcam. Close apps using it, then start again.')
    timer=setTimeout(failed,10000)
    source.once('error',failed)
    source.once('exit',failed)
    source.on('message',buffer=>{
      if(stopped) return
      timer.refresh()
      pixels.data.set(new Uint8ClampedArray(buffer))
      compose()
      source.postMessage(buffer,[buffer])
    })
  }
  return {select,stop,capture,refine,background}
}
