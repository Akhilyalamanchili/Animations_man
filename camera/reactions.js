import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
import {effects} from '../src/effects.js'
import {pipeline} from './pipeline.js'
import {duration} from './genjutsu.js'

const python=fileURLToPath(new URL('../../.venv/bin/python',import.meta.url))
const detector=fileURLToPath(new URL('./detect.py',import.meta.url))
const names=new Map(effects.map(({id,title})=>[id,title]))

// One in-flight frame bounds latency. Late results never trigger a reaction.
export function track(onSignal,onState,onEmpty=()=>{}){
  const child=spawn(python,[detector],{stdio:['pipe','pipe','inherit']})
  let ready=false, stopped=false, sent=0
  const timeout=setTimeout(failed,20000)
  function stop(){
    stopped=true
    clearTimeout(timeout)
    child.kill('SIGKILL')
  }
  function failed(){
    if(stopped) return
    stop()
    onState('Tracking unavailable. Webcam only. Check the CrowCam Python environment and face model.')
  }
  child.once('error',failed)
  child.once('exit',failed)
  child.stdin.on('error',failed)
  createInterface({input:child.stdout}).on('line',line=>{
    if(stopped) return
    clearTimeout(timeout)
    ready=true
    if(line==='ready') onState('Watching for gestures and laughter')
    else if(line.startsWith('seen:')){
      const [,face,hands]=line.split(':')
      onState('Watching • '+(face==='1'?'Face detected':'No face')+' • '+hands+
        (hands==='1'?' hand':' hands')+' • Hold both thumbs up for confetti')
    }
    else if(line==='empty' && performance.now()-sent<500) onEmpty()
    else if(line==='no-mask') onState('Move back so your upper body and room are visible, then repeat the gesture.')
    else if(line.startsWith('{')){
      const data=JSON.parse(line)
      if(data.liveMask && performance.now()-sent<500) onSignal('background',data)
      else if(data.liveMask) return
      else if(data.refine) onSignal('refine',data)
      else if(performance.now()-sent<500) onSignal('genjutsu',data)
    }else if(performance.now()-sent<500 && names.has(line) && line!=='genjutsu'){
      onSignal(line)
    }
  })
  function sample(frame,mode=0){
    if(stopped || !ready) return
    ready=false
    sent=performance.now()
    timeout.refresh()
    const header=Buffer.alloc(4)
    header.writeUInt32BE(frame.length)
    header[0]=mode | (frame.length===640*360*4 ? 128 : 0)
    child.stdin.write(header)
    child.stdin.write(frame)
    return true
  }
  return {sample,stop,ready:()=>ready && !stopped}
}

// Browser commands can only enable or pause recognition. Animation IDs
// come exclusively from local vision results on unmodified input frames.
export function reactions(options,{recognize=track,create=pipeline}={}){
  let active, timer, tracker, stopped=false, state
  let hidden=false, countdown, checking=false, captured=false
  const notify=()=>options.onState(active ? names.get(active)+' detected' :
    hidden ? 'Hidden • Repeat the finger-to-lips gesture to return' : state)
  const pipe=create({
    ...options,
    canSample:()=>tracker && (!tracker.ready || tracker.ready()),
    onSample:frame=>tracker?.sample(frame,checking?2:(hidden || active==='genjutsu')?3:captured?1:0),
    onError:message=>{stop();options.onError(message)}
  })
  function clear(){
    clearTimeout(timer)
    clearInterval(countdown)
    countdown=null
    checking=false
    if(active || hidden) pipe.select('plain')
    hidden=false
    active=null
  }
  function trigger(id,data){
    if(stopped || !tracker || countdown) return
    if(id==='background'){
      if(hidden || active==='genjutsu') pipe.background(data.liveMask)
      return
    }
    if(id==='refine'){
      if(!captured && (hidden || active==='genjutsu')) pipe.refine(data)
      return
    }
    if(!names.has(id) || (options.enabled && !options.enabled(id))) return
    // A deliberate new hand sign can replace an overlay. Incidental
    // laughter should not interrupt it, or restart the vanish sequence.
    if(active && (active==='genjutsu' || active===id || id==='laugh')) return
    const illusion=id==='genjutsu'
    if((hidden && !illusion) || (illusion && !data)) return
    clearTimeout(timer)
    active=id
    state='Watching for gestures and laughter'
    pipe.select(id,data)
    notify()
    timer=setTimeout(()=>{
      if(illusion && !hidden){
        active=null
        hidden=true
      }else clear()
      notify()
    },illusion?duration*1000:3000)
  }
  function verifiedEmpty(){
    if(!checking || stopped) return
    checking=false
    clearInterval(countdown)
    countdown=null
    if(pipe.capture()){
      captured=true
      state='Watching for gestures and laughter'
      options.onState('Empty room saved in memory. You can step back in.')
    }else options.onState('Room capture unavailable. Wait for tracking and try again.')
  }
  function captureRoom(){
    if(stopped || !tracker || countdown || active || hidden) return
    let left=5
    const tick=()=>{
      if(left>0) return options.onState('Step out of view • Room photo in '+left--+' s')
      if(left-- > -5){
        checking=true
        options.onState('Checking for an empty room. Stay out of view…')
        return
      }
      clearInterval(countdown)
      countdown=null
      checking=false
      options.onState('Could not verify an empty room. Step fully out of view and try again.')
    }
    countdown=setInterval(tick,1000)
    tick()
  }
  function mode(value){
    if(stopped) return
    if(value==='auto' && !tracker){
      state='Starting gesture detection…'
      tracker=recognize(trigger,message=>{
        if(state===message) return
        state=message
        notify()
      },verifiedEmpty)
    }else if(value==='plain'){
      tracker?.stop()
      tracker=null
      clear()
      state='Webcam only'
    }
    notify()
  }
  function stop(){
    stopped=true
    clearTimeout(timer)
    clearInterval(countdown)
    tracker?.stop()
    pipe.stop()
  }
  pipe.select('plain')
  return {mode,stop,captureRoom}
}
