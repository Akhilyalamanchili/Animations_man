import {FilesetResolver,HandLandmarker,FaceLandmarker,ImageSegmenter} from '@mediapipe/tasks-vision'
import wasm from '../camera/dissolve.wasm?url'
import {renderBurst,W,H,duration} from './flock.js'
import {signals} from './browser-signals.js'
import {effects} from './effects.js'

function surface(w,h){
  const c=document.createElement('canvas')
  c.width=w
  c.height=h
  return c.getContext('2d',{willReadFrequently:true})
}
const points=list=>list.map(p=>({x:p.x*640,y:p.y*360}))

export async function createTracker(video,canvas,draw,status){
  const files=await FilesetResolver.forVisionTasks('/vision/wasm')
  const kernel=await WebAssembly.compile(await (await fetch(wasm)).arrayBuffer())
  const loaded=[]
  const capture=document.querySelector('#capture')
  function close(){
    if(capture.onclick===captureRoom){
      capture.hidden=true
      capture.onclick=null
    }
    for(const task of loaded.splice(0)) task.close()
  }
  async function load(Task,name,options){
    const task=await Task.createFromOptions(files,{baseOptions:{modelAssetPath:'/vision/'+name},
      runningMode:'VIDEO',...options})
    loaded.push(task)
    return task
  }
  let hands,face,segment
  try{
    hands=await load(HandLandmarker,'hand.task',{numHands:2,minHandDetectionConfidence:.35,minHandPresenceConfidence:.35,minTrackingConfidence:.35})
    face=await load(FaceLandmarker,'face.task',{outputFaceBlendshapes:true,minFaceDetectionConfidence:.4,minFacePresenceConfidence:.4})
    segment=await load(ImageSegmenter,'selfie.tflite',{outputConfidenceMasks:true,outputCategoryMask:false})
  }catch(error){close();throw error}

  const input=surface(640,360),full=surface(W,H),out=canvas.getContext('2d')
  let classify,active,started,burst,hidden,plate,captureAt,last=-Infinity,lastVideo=-1
  const watching='Watching for gestures • Hold the sign shown above, then lower your hands.'
  let lastReport=-Infinity
  function reset(){
    classify=signals()
    active=burst=captureAt=null
    hidden=false
    capture.onclick=captureRoom
    capture.hidden=false
    status.textContent=watching
  }
  function captureRoom(){
    reset()
    captureAt=performance.now()+5000
  }
  function frame(ctx,w,h){
    const scale=Math.max(w/video.videoWidth,h/video.videoHeight)
    const width=video.videoWidth*scale,height=video.videoHeight*scale
    ctx.drawImage(video,(w-width)/2,(h-height)/2,width,height)
  }
  function snapshot(){
    frame(full,W,H)
    return full.getImageData(0,0,W,H)
  }
  function vanish(t,landmarks){
    const live=snapshot()
    const result=segment.segmentForVideo(input.canvas,t)
    let mask
    try{
      const m=result.confidenceMasks[0],values=m.getAsFloat32Array()
      const small=surface(m.width,m.height),pixels=small.createImageData(m.width,m.height)
      for(let i=0;i<values.length;i++){
        pixels.data[i*4]=values[i]*255
        pixels.data[i*4+3]=255
      }
      small.putImageData(pixels,0,0)
      full.drawImage(small.canvas,0,0,W,H)
      mask=full.getImageData(0,0,W,H)
    }finally{result.close()}
    if(!plate){
      // Estimate occluded rows from their visible edges until a room is captured.
      plate=new ImageData(live.data.slice(),W,H)
      for(let y=0;y<H;y++){
        const start=y*W*4,end=start+W*4-4
        let left=start,right=end
        while(left<end && mask.data[left]<15) left+=4
        while(right>start && mask.data[right]<15) right-=4
        if(right<left) continue
        left=Math.max(start,left-80)
        right=Math.min(end,right+80)
        for(let i=left;i<right;i+=4){
          const mix=(i-left)/(right-left)
          for(let c=0;c<3;c++) plate.data[i+c]=live.data[left+c]*(1-mix)+live.data[right+c]*mix
        }
      }
    }
    const eyes=[468,473].map(i=>[landmarks[i].x*2,landmarks[i].y*2])
    burst=renderBurst(kernel,ImageData,live,plate,mask,eyes,hidden)
    started=performance.now()
  }
  function paint(t){
    if(captureAt){
      if(t<captureAt) status.textContent='Step out of view • Capturing room in '+Math.ceil((captureAt-t)/1000)+' s'
      else{
        plate=snapshot()
        captureAt=null
        status.textContent='Room saved in memory. Step back in and make a gesture.'
      }
      return
    }
    if(!burst && t-last>=65 && lastVideo!==video.currentTime){
      last=t
      lastVideo=video.currentTime
      frame(input,640,360)
      const hand=hands.detectForVideo(input.canvas,t)
      const facial=face.detectForVideo(input.canvas,t)
      const landmarks=facial.faceLandmarks[0] && points(facial.faceLandmarks[0])
      const scores=Object.fromEntries((facial.faceBlendshapes[0]?.categories||[]).map(c=>[c.categoryName,c.score]))
      const palms=hand.landmarks.map(points)
      const cue=classify(t,palms,landmarks,scores)
      if(!cue && !active && !hidden && t-lastReport>=400){
        lastReport=t
        const count=palms.length
        const hint=count===2?'Hold the sign steady, then lower your hands.':
          count===1?'Keep both hands in frame for two-hand signs.':'Raise both open palms to try Snow.'
        status.textContent=(landmarks?'Face detected':'No face detected')+' • '+count+
          (count===1?' hand':' hands')+' • '+hint
      }
      if(cue==='genjutsu'){
        vanish(t,landmarks)
        active=null
        status.textContent='Crimson Genjutsu detected'
      }else if(cue && !hidden && (!active || cue!=='laugh')){
        active=cue
        started=t
        status.textContent=effects.find(e=>e.id===cue).title+' detected'
      }
    }
    const seconds=Math.max(0,(t-started)/1000)
    if(burst){
      burst(full,seconds)
      if(seconds>=duration){
        hidden=!hidden
        burst=null
        status.textContent=hidden?'Hidden • Lower your hand, then repeat the gesture to return.':watching
      }
    }
    if(hidden || burst) out.drawImage(full.canvas,0,0,960,540)
    else if(active && seconds<3) draw(out,active,seconds)
    else if(active){active=null;status.textContent=watching}
  }
  return {reset,paint,close}
}
